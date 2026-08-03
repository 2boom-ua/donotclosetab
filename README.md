<div align="center">  
    <img src="https://github.com/2boom-ua/donotclosetab/blob/main/icon_128.png?raw=true" alt="" width="96" height="96">
</div>

# Don't Close Last Tab

Prevent accidentally closing the last tab in a browser window.

When only one regular (unpinned) tab remains, the extension automatically creates a pinned **New Tab**. If all regular tabs are closed, it creates a new active tab to keep the window open.

Supports both **Google Chrome** and **Microsoft Edge**.

## Features

* Prevents closing the last tab in a browser window.
* Automatically creates a pinned **New Tab** when only one regular tab remains.
* Creates a new active tab if no regular tabs are left.
* Respects collapsed tab groups (they are not treated as regular visible tabs).
* Handles multiple browser windows independently.
* Works with tab moving between windows.
* Lightweight background service with minimal permissions.

## Permissions

| Permission  | Purpose                                       |
| ----------- | --------------------------------------------- |
| `tabs`      | Monitor and create browser tabs.              |
| `tabGroups` | Detect collapsed tab groups (when supported). |

## Browser Support

* Google Chrome
* Microsoft Edge

## How It Works

The extension monitors tab events such as:

* Closing tabs
* Moving tabs between windows
* Creating browser windows
* Browser startup

When necessary, it automatically creates a **New Tab** to ensure that a browser window never becomes empty.

Collapsed tab groups are detected through the Tab Groups API and are excluded from the "last visible tab" calculation.

## Privacy

This extension:

* does **not** collect any personal information;
* does **not** send data anywhere;
* does **not** use remote servers;
* works entirely locally in your browser.

## License


