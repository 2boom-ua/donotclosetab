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

function initCollapsedGroups(callback) {
    if (typeof chrome.tabGroups === 'undefined' || !chrome.tabGroups.query) {
        if (callback) callback();
        return;
    }

    chrome.tabGroups.query({}, function(groups) {
        if (chrome.runtime.lastError) {
            console.log("Error querying tab groups:", chrome.runtime.lastError.message);
            if (callback) callback();
            return;
        }

        collapsedGroups.clear();
        for (var i = 0; i < groups.length; i++) {
            if (groups[i].collapsed) {
                collapsedGroups.add(groups[i].id);
            }
        }

        if (callback) callback();
    });
}

function ensureNewTab(windowId) {
    if (creating[windowId]) {
        return;
    }

    chrome.windows.get(windowId, { populate: true }, function(window) {
        if (chrome.runtime.lastError) {
            console.log("Window not found, skipping:", windowId);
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

            if (lastTab.url && !NEW_TAB_URLS.has(lastTab.url) && !pinnedTabExists) {
                creating[windowId] = true;
                chrome.tabs.create({
                    windowId: windowId,
                    url: "chrome://newtab/",
                    pinned: true,
                    active: false
                }, function() {
                    if (chrome.runtime.lastError) {
                        console.log("Error creating pinned new tab:", chrome.runtime.lastError.message);
                    }
                    delete creating[windowId];
                });
            }
        } else if (normalTabs.length === 0) {
            var hasCollapsedGroupInWindow = window.tabs.some(function(tab) {
                return collapsedGroups.has(tab.groupId);
            });

            if (!hasCollapsedGroupInWindow) {
                creating[windowId] = true;
                chrome.tabs.create({
                    windowId: windowId,
                    url: "chrome://newtab/",
                    pinned: false,
                    active: true
                }, function() {
                    if (chrome.runtime.lastError) {
                        console.log("Error creating new tab:", chrome.runtime.lastError.message);
                    }
                    delete creating[windowId];
                });
            }
        }
    });
}

function checkAllWindows() {
    initCollapsedGroups(function() {
        chrome.windows.getAll({ populate: true }, function(windows) {
            for (var i = 0; i < windows.length; i++) {
                ensureNewTab(windows[i].id);
            }
        });
    });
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
    ensureNewTab(window.id);
});

chrome.tabs.onRemoved.addListener(function(tabId, removeInfo) {
    if (removeInfo.isWindowClosing) {
        return;
    }
    setTimeout(function() {
        ensureNewTab(removeInfo.windowId);
    }, 300);
});

function checkWindowAfterDelay(windowId, context) {
    setTimeout(function() {
        chrome.windows.get(windowId, function(window) {
            if (chrome.runtime.lastError) {
                console.log("Window already closed, skipping", context, "for windowId:", windowId);
                return;
            }
            ensureNewTab(windowId);
        });
    }, 300);
}

chrome.tabs.onDetached.addListener(function(tabId, detachInfo) {
    checkWindowAfterDelay(detachInfo.oldWindowId, "onDetached");
});

chrome.tabs.onAttached.addListener(function(tabId, attachInfo) {
    checkWindowAfterDelay(attachInfo.newWindowId, "onAttached");
});

chrome.windows.onRemoved.addListener(function(windowId) {
    delete creating[windowId];
});

chrome.tabGroups.onCreated.addListener(function(group) {
    if (group.collapsed) {
        collapsedGroups.add(group.id);
    }
});

chrome.tabGroups.onUpdated.addListener(function(group) {
    if (group.collapsed) {
        collapsedGroups.add(group.id);
    } else {
        collapsedGroups.delete(group.id);
    }
});

chrome.tabGroups.onRemoved.addListener(function(group) {
    collapsedGroups.delete(group.id);
});