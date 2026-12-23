// background.js

// Don't Close Last Tab - Chrome/Edge Extension
// Copyright 2boom, 2026

var NEW_TAB_RE = /^(about:newtab|[a-z-]+:\/\/(newtab|new-tab-page|startpage))/;

var queues = {};
var timers = {};

var collapsedGroups = new Set();
var collapsedGroupsReady = false;
var loadingCallbacks = null;

function isNewTab(tab) {
    var url = tab.url || tab.pendingUrl || '';
    return NEW_TAB_RE.test(url);
}

function initCollapsedGroups(callback) {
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
    chrome.storage.session.set({ collapsedGroups: Array.from(collapsedGroups) }, function() {
        void chrome.runtime.lastError; // read it so Chrome doesn't log an "unchecked" warning
        if (callback) callback();
    });
}

function enqueue(windowId, task) {
    queues[windowId] = (queues[windowId] || Promise.resolve())
        .then(task)
        .catch(function(e) { console.error('[queue] task failed', e); });
    return queues[windowId];
}

function deduplicatePinnedTabs(windowId) {
    var removed = false;
    return chrome.windows.get(windowId, { populate: true }).then(function(win) {
        var pinnedTabs = win.tabs.filter(function(tab) {
            return tab.pinned;
        });

        if (pinnedTabs.length <= 1) {
            return;
        }

        var newTabs = pinnedTabs.filter(isNewTab);
        var toRemove = newTabs.slice(1);

        var chain = Promise.resolve();
        if (toRemove.length > 0) removed = true;
        toRemove.forEach(function(tab) {
            chain = chain.then(function() {
                return chrome.tabs.remove(tab.id);
            }).catch(function(e) {
                var keep = newTabs[0];
                if (keep && keep.id !== tab.id) {
                    return chrome.tabs.remove(keep.id).catch(function(e2) {
                        console.error('[dedupe] fallback failed', keep.id, e2);
                    });
                }
            });
        });
        return chain;
    }).then(function() {
        return moveNewTabFirst(windowId);
    }).then(function() {
        if (removed) return focusNormalTab(windowId);
    }).catch(function(e) { console.error('[dedupe] failed', e); });
}

function dedupeNowAndLater(windowId) {
    return deduplicatePinnedTabs(windowId).then(function() {
        setTimeout(function() {
            enqueue(windowId, function() { return deduplicatePinnedTabs(windowId); });
        }, 250);
    });
}

function moveNewTabFirst(windowId) {
    return chrome.tabs.query({ windowId: windowId, pinned: true }).then(function(tabs) {
        var nt = tabs.filter(isNewTab)[0];
        if (nt && nt.index !== 0) {
            return chrome.tabs.move(nt.id, { index: 0 });
        }
    });
}

function focusNormalTab(windowId) {
    return new Promise(function(r) { setTimeout(r, 150); }).then(function() {
        return chrome.tabs.query({ windowId: windowId });
    }).then(function(tabs) {
        var cur = tabs.filter(function(t) { return t.active; })[0];
        if (!cur || !cur.pinned || !isNewTab(cur)) return;

        var normal = tabs.filter(function(t) { return !t.pinned; });
        if (!normal.length) return;

        normal.sort(function(a, b) { return (b.lastAccessed || 0) - (a.lastAccessed || 0); });
        return chrome.tabs.update(normal[0].id, { active: true });
    }).catch(function() {});
}

function replaceExtensionPinned(windowId) {
    return chrome.windows.get(windowId, { populate: true }).then(function(win) {
        if (win.type === 'popup' || win.type === 'panel') return;

        function isStale(t) {
            var url = t.url || t.pendingUrl || '';
            return t.pinned && url.indexOf('chrome-extension://') === 0;
        }

        var stale = win.tabs.filter(isStale);
        var hasOtherPinned = win.tabs.some(function(t) {
            return t.pinned && !isStale(t);
        });

        var chain = Promise.resolve();
        stale.forEach(function(t) {
            chain = chain.then(function() {
                if (hasOtherPinned) return;
                return createWithRetry({
                    windowId: windowId,
                    pinned: true,
                    active: false
                }, 3);
            }).then(function() {
                return chrome.tabs.remove(t.id);
            }).catch(function(e) {
                console.error('[replace] failed', e);
            });
        });
        return chain;
    }).catch(function(e) { console.error('[replace] failed', e); });
}

function createWithRetry(opts, tries) {
    return chrome.tabs.create(opts).catch(function(e) {
        console.warn('tabs.create failed', e);
        if (tries <= 1) throw e;
        return new Promise(function(r) { setTimeout(r, 400); })
            .then(function() { return createWithRetry(opts, tries - 1); });
    });
}

var DEBOUNCE_DEFAULT = 300;
var DEBOUNCE_FAST = 100;

function ensureNewTab(windowId, delay) {
    clearTimeout(timers[windowId]);
    timers[windowId] = setTimeout(function() {
        enqueue(windowId, function() { return doEnsureNewTab(windowId); });
    }, delay || DEBOUNCE_DEFAULT);
}

function doEnsureNewTab(windowId) {
    return chrome.windows.get(windowId, { populate: true }).then(function(win) {
        if (win.type === 'popup' || win.type === 'panel') {
            return;
        }

        var normalTabs = win.tabs.filter(function(tab) {
            return !tab.pinned && !collapsedGroups.has(tab.groupId);
        });

        var pinnedTabExists = win.tabs.some(function(tab) {
            return tab.pinned;
        });

        var hasCollapsedGroupInWindow = win.tabs.some(function(tab) {
            return collapsedGroups.has(tab.groupId);
        });

        if (normalTabs.length === 1 && !pinnedTabExists && !hasCollapsedGroupInWindow) {
            return createWithRetry({
                windowId: windowId,
                pinned: true,
                active: false
            }, 3).then(function() {
                return dedupeNowAndLater(windowId);
            });
        }

        if (normalTabs.length === 0 && !hasCollapsedGroupInWindow) {
            return createWithRetry({
                windowId: windowId,
                pinned: false,
                active: true
            }, 3).then(function() {
                return dedupeNowAndLater(windowId);
            });
        }
    });
}

function checkWindow(windowId, delay) {
    ensureCollapsedGroupsReady(function() {
        ensureNewTab(windowId, delay);
    });
}

function checkAllWindows(replaceStale) {
    ensureCollapsedGroupsReady(function() {
        chrome.windows.getAll({ populate: true }, function(windows) {
            for (var i = 0; i < windows.length; i++) {
                (function(wId) {
                    if (replaceStale) {
                        enqueue(wId, function() { return replaceExtensionPinned(wId); });
                    }
                    enqueue(wId, function() { return deduplicatePinnedTabs(wId); });
                    ensureNewTab(wId);
                })(windows[i].id);
            }
        });
    }, true);
}

chrome.storage.session.get(['startupDone']).then(function(r) {
    if (r.startupDone) return;
    return chrome.storage.session.set({ startupDone: true }).then(function() {
        setTimeout(function() {
            checkAllWindows(true);
        }, 1000);
    });
});

chrome.runtime.onInstalled.addListener(function() {
    setTimeout(function() {
        checkAllWindows(true);
    }, 500);
});

// onRestored isn't available in every Chrome/Edge build, so the guard is required.
if (chrome.sessions && chrome.sessions.onRestored) {
    chrome.sessions.onRestored.addListener(function() {
        checkAllWindows(true);
    });
}

chrome.windows.onCreated.addListener(function(win) {
    enqueue(win.id, function() { return deduplicatePinnedTabs(win.id); });
    checkWindow(win.id);
});

chrome.windows.onRemoved.addListener(function(windowId) {
    delete queues[windowId];
    clearTimeout(timers[windowId]);
    delete timers[windowId];
});

chrome.tabs.onRemoved.addListener(function(tabId, removeInfo) {
    if (removeInfo.isWindowClosing) {
        return;
    }
    checkWindow(removeInfo.windowId, DEBOUNCE_FAST);
});

chrome.tabs.onDetached.addListener(function(tabId, detachInfo) {
    checkWindow(detachInfo.oldWindowId);
});

chrome.tabs.onAttached.addListener(function(tabId, attachInfo) {
    checkWindow(attachInfo.newWindowId);
});

chrome.tabs.onUpdated.addListener(function(tabId, changeInfo, tab) {
    // Order matters: replace stale extension pinned tab first, dedupe after.
    if (tab.pinned && (changeInfo.url || changeInfo.status === 'complete')) {
        var url = tab.url || tab.pendingUrl || '';
        if (url.indexOf('chrome-extension://') === 0) {
            enqueue(tab.windowId, function() { return replaceExtensionPinned(tab.windowId); });
        }
    }
    if (changeInfo.pinned === true) {
        enqueue(tab.windowId, function() { return deduplicatePinnedTabs(tab.windowId); });
    }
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
