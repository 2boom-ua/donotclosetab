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

var collapsedGroups = new Set();

var collapsedGroupsReady = false;

var loadingCallbacks = null;

function initCollapsedGroups(callback) {
    if (typeof chrome.tabGroups === 'undefined' || !chrome.tabGroups.query) {
        if (callback) callback();
        return;
    }

    chrome.tabGroups.query({}, function(groups) {
        if (chrome.runtime.lastError) {
            if (callback) callback();
            return;
        }

        collapsedGroups.clear();
        for (var i = 0; i < groups.length; i++) {
            if (groups[i].collapsed) {
                collapsedGroups.add(groups[i].id);
            }
        }

        saveCollapsedGroups(function() {
            collapsedGroupsReady = true;
            if (callback) callback();
        });
    });
}

function loadCollapsedGroups(callback) {
    if (typeof chrome.storage === 'undefined' || !chrome.storage.session) {
        if (callback) callback();
        return;
    }

    chrome.storage.session.get(['collapsedGroups'], function(result) {
        if (chrome.runtime.lastError) {
            if (callback) callback();
            return;
        }

        collapsedGroups.clear();
        if (result.collapsedGroups && Array.isArray(result.collapsedGroups)) {
            for (var i = 0; i < result.collapsedGroups.length; i++) {
                collapsedGroups.add(result.collapsedGroups[i]);
            }
        }

        collapsedGroupsReady = true;
        if (callback) callback();
    });
}

function ensureCollapsedGroupsReady(callback, forceLive) {
    if (collapsedGroupsReady && !forceLive) {
        if (callback) callback();
        return;
    }
    if (loadingCallbacks) {
        loadingCallbacks.push(callback);
        return;
    }
    loadingCallbacks = [callback];
    var loader = forceLive ? initCollapsedGroups : loadCollapsedGroups;
    loader(function() {
        var callbacks = loadingCallbacks;
        loadingCallbacks = null;
        callbacks.forEach(function(cb) { if (cb) cb(); });
    });
}

function saveCollapsedGroups(callback) {
    if (typeof chrome.storage === 'undefined' || !chrome.storage.session) {
        if (callback) callback();
        return;
    }

    var groupsArray = Array.from(collapsedGroups);
    chrome.storage.session.set({ collapsedGroups: groupsArray }, function() {
        if (chrome.runtime.lastError) {
            // Silent fail
        }
        if (callback) callback();
    });
}

function deduplicatePinnedTabs(windowId) {
    chrome.windows.get(windowId, { populate: true }, function(window) {
        if (chrome.runtime.lastError) {
            return;
        }

        var pinnedTabs = window.tabs.filter(function(tab) {
            return tab.pinned;
        });

        if (pinnedTabs.length <= 1) {
            return;
        }

        var newTabPinned = null;
        var tabsToRemove = [];

        for (var i = 0; i < pinnedTabs.length; i++) {
            var tab = pinnedTabs[i];
            if (NEW_TAB_URLS.has(tab.url)) {
                if (newTabPinned === null) {
                    newTabPinned = tab;
                } else {
                    tabsToRemove.push(tab.id);
                }
            } else {
                tabsToRemove.push(tab.id);
            }
        }

        // If there is no newtab among pinned tabs, keep all pinned tabs
        if (newTabPinned === null) {
            return;
        }

        // Remove all other pinned tabs (duplicate newtabs + any non-newtab)
        if (tabsToRemove.length > 0) {
            for (let tabId of tabsToRemove) {
                chrome.tabs.remove(tabId, function() {
                    if (chrome.runtime.lastError) {
                        // Silent fail
                    }
                });
            }
        }
    });
}

function ensureNewTab(windowId) {
    if (creating[windowId]) {
        return;
    }

    chrome.windows.get(windowId, { populate: true }, function(window) {
        if (chrome.runtime.lastError) {
            return;
        }

        if (window.type === 'popup' || window.type === 'panel') {
            return;
        }

        if (creating[windowId]) {
            return;
        }

        var normalTabs = window.tabs.filter(function(tab) {
            return !tab.pinned && !collapsedGroups.has(tab.groupId);
        });

        var pinnedTabExists = window.tabs.some(function(tab) {
            return tab.pinned;
        });

        if (normalTabs.length === 1) {
            var lastTab = normalTabs[0];

            var hasCollapsedGroupInWindow = window.tabs.some(function(tab) {
                return collapsedGroups.has(tab.groupId);
            });

            if (!pinnedTabExists && !hasCollapsedGroupInWindow) {
                creating[windowId] = true;
                
                var newTabUrl = location.protocol === 'chrome-extension:' &&
                                navigator.userAgent.includes('Edg/')
                    ? 'edge://newtab/'
                    : 'chrome://newtab/';
                
                chrome.tabs.create({
                    windowId: windowId,
                    url: newTabUrl,
                    pinned: true,
                    active: false
                }, function(createdTab) {
                    if (chrome.runtime.lastError) {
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
                            chrome.tabs.remove(createdTab.id);
                        }
                        delete creating[windowId];
                    });
                });
            }
        } else if (normalTabs.length === 0) {
            var hasCollapsedGroupInWindow = window.tabs.some(function(tab) {
                return collapsedGroups.has(tab.groupId);
            });

            if (!hasCollapsedGroupInWindow) {
                creating[windowId] = true;
                
                var newTabUrl = location.protocol === 'chrome-extension:' &&
                                navigator.userAgent.includes('Edg/')
                    ? 'edge://newtab/'
                    : 'chrome://newtab/';
                
                chrome.tabs.create({
                    windowId: windowId,
                    url: newTabUrl,
                    pinned: false,
                    active: true
                }, function(createdTab) {
                    if (chrome.runtime.lastError) {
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
                            chrome.tabs.remove(createdTab.id);
                        }
                        delete creating[windowId];
                    });
                });
            }
        }
    });
}

function checkAllWindows() {
    ensureCollapsedGroupsReady(function() {
        chrome.windows.getAll({ populate: true }, function(windows) {
            for (var i = 0; i < windows.length; i++) {
                deduplicatePinnedTabs(windows[i].id);
                ensureNewTab(windows[i].id);
            }
        });
    }, true);
}

setTimeout(function() {
    checkAllWindows();
}, 1000);

chrome.runtime.onStartup.addListener(function() {
    setTimeout(function() {
        checkAllWindows();
    }, 1000);
});

chrome.runtime.onInstalled.addListener(function() {
    setTimeout(function() {
        checkAllWindows();
    }, 1000);
});

chrome.windows.onCreated.addListener(function(window) {
    deduplicatePinnedTabs(window.id);
    ensureCollapsedGroupsReady(function() {
        ensureNewTab(window.id);
    });
});

chrome.tabs.onRemoved.addListener(function(tabId, removeInfo) {
    if (removeInfo.isWindowClosing) {
        return;
    }
    setTimeout(function() {
        chrome.windows.get(removeInfo.windowId, function(window) {
            if (chrome.runtime.lastError) {
                return;
            }
            ensureCollapsedGroupsReady(function() {
                ensureNewTab(removeInfo.windowId);
            });
        });
    }, 300);
});

function checkWindowAfterDelay(windowId) {
    setTimeout(function() {
        chrome.windows.get(windowId, function(window) {
            if (chrome.runtime.lastError) {
                return;
            }
            if (!window || !window.tabs) {
                return;
            }
            ensureCollapsedGroupsReady(function() {
                ensureNewTab(windowId);
            });
        });
    }, 300);
}

chrome.tabs.onDetached.addListener(function(tabId, detachInfo) {
    checkWindowAfterDelay(detachInfo.oldWindowId);
});

chrome.tabs.onAttached.addListener(function(tabId, attachInfo) {
    checkWindowAfterDelay(attachInfo.newWindowId);
});

chrome.tabs.onCreated.addListener(function(tab) {
    if (tab.pinned) {
        deduplicatePinnedTabs(tab.windowId);
    }
});

chrome.windows.onRemoved.addListener(function(windowId) {
    delete creating[windowId];
});

chrome.tabGroups.onCreated.addListener(function(group) {
    ensureCollapsedGroupsReady(function() {
        if (group.collapsed) {
            collapsedGroups.add(group.id);
            saveCollapsedGroups();
        }
    });
});

chrome.tabGroups.onUpdated.addListener(function(group) {
    ensureCollapsedGroupsReady(function() {
        if (group.collapsed) {
            collapsedGroups.add(group.id);
        } else {
            collapsedGroups.delete(group.id);
        }
        saveCollapsedGroups();
    });
});

chrome.tabGroups.onRemoved.addListener(function(group) {
    ensureCollapsedGroupsReady(function() {
        collapsedGroups.delete(group.id);
        saveCollapsedGroups();
    });
});

if (chrome.sessions && chrome.sessions.onRestored) {
    chrome.sessions.onRestored.addListener(function() {
        chrome.windows.getAll({ populate: true }, function(windows) {
            windows.forEach(function(w) {
                deduplicatePinnedTabs(w.id);
            });
        });
    });
}