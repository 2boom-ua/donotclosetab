// background.js

// Don't Close Last Tab - Chrome/Edge Extension
// Copyright 2boom, 2026

var NEW_TAB_URLS = new Set([
    'chrome://newtab/',
    'chrome://newtab',
    'edge://newtab/',
    'edge://newtab',
    'about:newtab'
]);

var creating = {};



// Intercept tab update to detect pinned status changes
var originalTabsUpdate = chrome.tabs.update;
chrome.tabs.update = function(tabId, updateProperties, callback) {
    if (updateProperties.pinned !== undefined) {
        console.log("[INTERCEPT] chrome.tabs.update called with pinned:", updateProperties.pinned);
        console.log("[INTERCEPT] tabId:", tabId);
        console.trace();
    }
    return originalTabsUpdate.call(chrome.tabs, tabId, updateProperties, callback);
};

var collapsedGroups = new Set();

// Monitor pinned tabs count every 5 seconds and remove duplicates
//setInterval(function() {
//    chrome.windows.getAll({ populate: true }, function(windows) {
//        windows.forEach(function(w) {
//            var pinned = w.tabs.filter(t => t.pinned);
//            if (pinned.length > 1) {
//                console.log("[MONITOR] Window", w.id, "has", pinned.length, "pinned tabs:", pinned.map(t => ({id: t.id, url: t.url})));
//                console.trace();
//                deduplicatePinnedTabs(w.id);
//            }
//        });
//    });
//}, 5000);

function initCollapsedGroups(callback) {
    console.log("[initCollapsedGroups] Started");
    if (typeof chrome.tabGroups === 'undefined' || !chrome.tabGroups.query) {
        console.log("[initCollapsedGroups] tabGroups API not available");
        if (callback) callback();
        return;
    }

    chrome.tabGroups.query({}, function(groups) {
        if (chrome.runtime.lastError) {
            console.log("[initCollapsedGroups] Error querying tab groups:", chrome.runtime.lastError.message);
            if (callback) callback();
            return;
        }

        console.log("[initCollapsedGroups] Found", groups.length, "groups");
        collapsedGroups.clear();
        for (var i = 0; i < groups.length; i++) {
            if (groups[i].collapsed) {
                collapsedGroups.add(groups[i].id);
                console.log("[initCollapsedGroups] Added collapsed group:", groups[i].id);
            }
        }
        console.log("[initCollapsedGroups] Total collapsed groups:", collapsedGroups.size);

        if (callback) callback();
    });
}

function deduplicatePinnedTabs(windowId) {
    console.log("[deduplicatePinnedTabs] Called for windowId:", windowId);
    chrome.windows.get(windowId, { populate: true }, function(window) {
        if (chrome.runtime.lastError) {
            console.log("[deduplicatePinnedTabs] Window not found, skipping:", windowId);
            return;
        }

        var pinnedTabs = window.tabs.filter(function(tab) {
            return tab.pinned;
        });

        console.log("[deduplicatePinnedTabs] Found", pinnedTabs.length, "pinned tabs in window:", windowId);

        if (pinnedTabs.length <= 1) {
            console.log("[deduplicatePinnedTabs] 0 or 1 pinned tabs, no action needed");
            return;
        }

        var newTabPinned = null;
        var otherPinned = [];

        for (var i = 0; i < pinnedTabs.length; i++) {
            var tab = pinnedTabs[i];
            if (NEW_TAB_URLS.has(tab.url)) {
                if (newTabPinned === null) {
                    newTabPinned = tab;
                } else {
                    otherPinned.push(tab.id);
                    console.log("[deduplicatePinnedTabs] Marked duplicate newtab for removal:", tab.id, tab.url);
                }
            } else {
                otherPinned.push(tab.id);
                console.log("[deduplicatePinnedTabs] Marked non-newtab pinned for removal:", tab.id, tab.url);
            }
        }

        if (otherPinned.length > 0) {
            console.log("[deduplicatePinnedTabs] ABOUT TO REMOVE tabs:", JSON.stringify(otherPinned));
            console.log("[deduplicatePinnedTabs] Removing", otherPinned.length, "extra pinned tabs");
            for (var i = 0; i < otherPinned.length; i++) {
                var tabId = otherPinned[i];
                chrome.tabs.get(tabId, function(tab) {
                    if (chrome.runtime.lastError) {
                        console.log("[deduplicatePinnedTabs] Tab already gone, skipping:", tabId);
                        return;
                    }
                    chrome.tabs.remove(tabId, function() {
                        if (chrome.runtime.lastError) {
                            console.log("[deduplicatePinnedTabs] Error removing tab:", chrome.runtime.lastError.message);
                        }
                    });
                });
            }
        }
    });
}

function ensureNewTab(windowId) {
    console.log("[ensureNewTab] Called for windowId:", windowId);
    console.log("[ensureNewTab] creating[windowId]:", creating[windowId]);

    if (creating[windowId]) {
        console.log("[ensureNewTab] Already creating for windowId:", windowId, "- skipping");
        return;
    }

    chrome.windows.get(windowId, { populate: true }, function(window) {
        console.log("[ensureNewTab] Got window data for windowId:", windowId);
        console.log("[ensureNewTab] Window has", window.tabs.length, "tabs total");

        if (chrome.runtime.lastError) {
            console.log("[ensureNewTab] Window not found, skipping:", windowId);
            return;
        }

        // Skip popup/panel windows (e.g., Bitwarden passkey, extension popups)
        if (window.type === 'popup' || window.type === 'panel') {
            console.log("[ensureNewTab] Skipping popup/panel window:", windowId, "type:", window.type);
            return;
        }

        if (creating[windowId]) {
            console.log("[ensureNewTab] creating[windowId] set during async call, skipping for windowId:", windowId);
            return;
        }

        var normalTabs = window.tabs.filter(function(tab) {
            return !tab.pinned && !collapsedGroups.has(tab.groupId);
        });

        console.log("[ensureNewTab] normalTabs count:", normalTabs.length);
        console.log("[ensureNewTab] current collapsedGroups:", Array.from(collapsedGroups));

        for (var i = 0; i < normalTabs.length; i++) {
            console.log("[ensureNewTab] normalTab", i, "url:", normalTabs[i].url, "groupId:", normalTabs[i].groupId);
        }

        var pinnedTabExists = window.tabs.some(function(tab) {
            return tab.pinned;
        });

        console.log("[ensureNewTab] pinnedTabExists:", pinnedTabExists);

        if (normalTabs.length === 1) {
            var lastTab = normalTabs[0];
            console.log("[ensureNewTab] normalTabs.length === 1, lastTab.url:", lastTab.url);

            var hasCollapsedGroupInWindow = window.tabs.some(function(tab) {
                return collapsedGroups.has(tab.groupId);
            });
            console.log("[ensureNewTab] hasCollapsedGroupInWindow:", hasCollapsedGroupInWindow);

            if (!pinnedTabExists && !hasCollapsedGroupInWindow) {
                console.log("[ensureNewTab] BEFORE CREATING PINNED - windowId:", windowId, "pinnedTabExists:", pinnedTabExists, "hasCollapsedGroupInWindow:", hasCollapsedGroupInWindow);
                console.log("[ensureNewTab] ALL TABS IN WINDOW:", window.tabs.map(t => ({id: t.id, pinned: t.pinned, url: t.url})));
                console.log("[ensureNewTab] Creating PINNED new tab for windowId:", windowId);
                console.trace();
                creating[windowId] = true;
                chrome.tabs.create({
                    windowId: windowId,
                    url: "chrome://newtab/",
                    pinned: true,
                    active: false
                }, function(createdTab) {
                    if (chrome.runtime.lastError) {
                        console.log("[ensureNewTab] Error creating pinned new tab:", chrome.runtime.lastError.message);
                        delete creating[windowId];
                        return;
                    }

                    chrome.windows.get(windowId, { populate: true }, function(window) {
                        if (chrome.runtime.lastError) {
                            delete creating[windowId];
                            return;
                        }
                        var pinnedTabs = window.tabs.filter(function(tab) {
                            return tab.pinned;
                        });
                        if (pinnedTabs.length > 1) {
                            console.log("[ensureNewTab] More than 1 pinned tab after creation, removing created tab:", createdTab.id);
                            chrome.tabs.remove(createdTab.id);
                        }
                        delete creating[windowId];
                        console.log("[ensureNewTab] PINNED creation complete, deleted creating for windowId:", windowId);
                    });
                });
            } else {
                console.log("[ensureNewTab] NOT creating pinned tab - conditions not met");
            }
        } else if (normalTabs.length === 0) {
            console.log("[ensureNewTab] normalTabs.length === 0");
            var hasCollapsedGroupInWindow = window.tabs.some(function(tab) {
                return collapsedGroups.has(tab.groupId);
            });

            console.log("[ensureNewTab] hasCollapsedGroupInWindow:", hasCollapsedGroupInWindow);

            if (!hasCollapsedGroupInWindow) {
                console.log("[ensureNewTab] Creating UNPINNED new tab for windowId:", windowId);
                console.log("[ensureNewTab] ACTUALLY CALLING chrome.tabs.create for pinned tab, windowId:", windowId);
                creating[windowId] = true;
                chrome.tabs.create({
                    windowId: windowId,
                    url: "chrome://newtab/",
                    pinned: false,
                    active: true
                }, function(createdTab) {
                    if (chrome.runtime.lastError) {
                        console.log("[ensureNewTab] Error creating new tab:", chrome.runtime.lastError.message);
                        delete creating[windowId];
                        return;
                    }

                    chrome.windows.get(windowId, { populate: true }, function(window) {
                        if (chrome.runtime.lastError) {
                            delete creating[windowId];
                            return;
                        }
                        var pinnedTabs = window.tabs.filter(function(tab) {
                            return tab.pinned;
                        });
                        if (pinnedTabs.length > 1) {
                            console.log("[ensureNewTab] More than 1 pinned tab after creation, removing created tab:", createdTab.id);
                            chrome.tabs.remove(createdTab.id);
                        }
                        delete creating[windowId];
                        console.log("[ensureNewTab] UNPINNED creation complete, deleted creating for windowId:", windowId);
                    });
                });
            } else {
                console.log("[ensureNewTab] NOT creating unpinned tab - has collapsed group in window");
            }
        } else {
            console.log("[ensureNewTab] normalTabs.length:", normalTabs.length, "- no action needed");
        }
    });
}

function checkAllWindows() {
    console.log("[checkAllWindows] Started");
    initCollapsedGroups(function() {
        chrome.windows.getAll({ populate: true }, function(windows) {
            console.log("[checkAllWindows] Found", windows.length, "windows");
            for (var i = 0; i < windows.length; i++) {
                console.log("[checkAllWindows] Calling deduplicatePinnedTabs for window:", windows[i].id);
                deduplicatePinnedTabs(windows[i].id);
                console.log("[checkAllWindows] Calling ensureNewTab for window:", windows[i].id);
                ensureNewTab(windows[i].id);
            }
            
            console.log("[checkAllWindows] Completed. Current pinned tabs in all windows:");
            chrome.windows.getAll({ populate: true }, function(allWindows) {
                allWindows.forEach(function(w) {
                    var pinned = w.tabs.filter(t => t.pinned);
                    if (pinned.length > 0) {
                        console.log("[checkAllWindows] Window", w.id, "pinned tabs:", pinned.map(t => ({id: t.id, url: t.url})));
                    }
                });
            });
        });
    });
}

setTimeout(function() {
    console.log("[setTimeout] Initial check after 1 second");
    checkAllWindows();
}, 1000);

chrome.runtime.onStartup.addListener(function() {
    console.log("[onStartup] Event fired");
    setTimeout(function() {
        console.log("[onStartup] Checking all windows after startup");
        checkAllWindows();
    }, 1000);
});

chrome.runtime.onInstalled.addListener(function() {
    console.log("[onInstalled] Event fired");
    setTimeout(function() {
        console.log("[onInstalled] Checking all windows after install");
        checkAllWindows();
    }, 1000);
});

chrome.windows.onCreated.addListener(function(window) {
    console.log("[onCreated] Window created, id:", window.id, "tabs:", window.tabs ? window.tabs.length : "unknown");
    deduplicatePinnedTabs(window.id);
    ensureNewTab(window.id);
});

chrome.tabs.onRemoved.addListener(function(tabId, removeInfo) {
    console.log("[onRemoved] Tab removed, tabId:", tabId, "windowId:", removeInfo.windowId, "isWindowClosing:", removeInfo.isWindowClosing);
    if (removeInfo.isWindowClosing) {
        console.log("[onRemoved] Window is closing, skipping");
        return;
    }
    setTimeout(function() {
        chrome.windows.get(removeInfo.windowId, function(window) {
            if (chrome.runtime.lastError) {
                console.log("[onRemoved] Window already closed, skipping for windowId:", removeInfo.windowId);
                return;
            }
            console.log("[onRemoved] Delayed ensureNewTab for windowId:", removeInfo.windowId);
            ensureNewTab(removeInfo.windowId);
        });
    }, 300);
});

function checkWindowAfterDelay(windowId, context) {
    console.log("[checkWindowAfterDelay] Called for windowId:", windowId, "context:", context);
    setTimeout(function() {
        chrome.windows.get(windowId, function(window) {
            if (chrome.runtime.lastError) {
                console.log("[checkWindowAfterDelay] Window already closed, skipping", context, "for windowId:", windowId);
                return;
            }
            if (!window || !window.tabs) {
                console.log("[checkWindowAfterDelay] Window or tabs undefined, skipping for windowId:", windowId);
                return;
            }
            console.log("[checkWindowAfterDelay] Delayed ensureNewTab for windowId:", windowId, "context:", context);
            ensureNewTab(windowId);
        });
    }, 300);
}

chrome.tabs.onDetached.addListener(function(tabId, detachInfo) {
    console.log("[onDetached] Tab detached, tabId:", tabId, "oldWindowId:", detachInfo.oldWindowId);
    checkWindowAfterDelay(detachInfo.oldWindowId, "onDetached");
});

chrome.tabs.onAttached.addListener(function(tabId, attachInfo) {
    console.log("[onAttached] Tab attached, tabId:", tabId, "newWindowId:", attachInfo.newWindowId);
    checkWindowAfterDelay(attachInfo.newWindowId, "onAttached");
});

chrome.tabs.onCreated.addListener(function(tab) {
    if (tab.pinned) {
        console.log("[tabs.onCreated] New pinned tab detected, windowId:", tab.windowId, "tabId:", tab.id, "url:", tab.url);
        deduplicatePinnedTabs(tab.windowId);
    }
});

chrome.windows.onRemoved.addListener(function(windowId) {
    console.log("[onRemoved] Window removed, windowId:", windowId, "deleting creating[windowId]");
    console.log("[onRemoved] Current creating state:", JSON.stringify(creating));
    delete creating[windowId];
});

chrome.tabGroups.onCreated.addListener(function(group) {
    console.log("[tabGroups.onCreated] Group created, id:", group.id, "collapsed:", group.collapsed);
    if (group.collapsed) {
        collapsedGroups.add(group.id);
        console.log("[tabGroups.onCreated] Added group to collapsedGroups:", group.id);
    }
});

chrome.tabGroups.onUpdated.addListener(function(group) {
    console.log("[tabGroups.onUpdated] Group updated, id:", group.id, "collapsed:", group.collapsed);
    if (group.collapsed) {
        collapsedGroups.add(group.id);
        console.log("[tabGroups.onUpdated] Added group to collapsedGroups:", group.id);
    } else {
        collapsedGroups.delete(group.id);
        console.log("[tabGroups.onUpdated] Removed group from collapsedGroups:", group.id);
    }
});

chrome.tabGroups.onRemoved.addListener(function(group) {
    console.log("[tabGroups.onRemoved] Group removed, id:", group.id);
    collapsedGroups.delete(group.id);
    console.log("[tabGroups.onRemoved] Removed group from collapsedGroups:", group.id);
});

if (chrome.sessions && chrome.sessions.onRestored) {
    chrome.sessions.onRestored.addListener(function() {
        console.log("[sessions.onRestored] Session restored, running deduplicate on all windows");
        chrome.windows.getAll({ populate: true }, function(windows) {
            windows.forEach(function(w) {
                deduplicatePinnedTabs(w.id);
            });
        });
    });
}