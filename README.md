<div align="center">  
    <img src="https://github.com/2boom-ua/donotclosetab/blob/main/icon_128.png?raw=true" alt="" width="96" height="96">
</div>

# Don't Close Last Tab
[![License](https://img.shields.io/badge/license-GPLv2-red.svg)](https://www.gnu.org/licenses/gpl-2.0.html)
![Version](https://img.shields.io/badge/version-1.0-green.svg)

Prevent accidentally closing the last tab in a browser window.

When only one regular (unpinned) tab remains, the extension automatically creates a pinned **New Tab**. If all regular tabs are closed, it creates a new active tab to keep the window open.

## Features

* Prevents closing the last tab in a browser window.
* Automatically creates a pinned **New Tab** when only one regular tab remains.
* Creates a new active tab if no regular tabs are left.
* Respects collapsed tab groups (when supported).
* Handles multiple browser windows independently.
* Works with tabs moved between browser windows.
* Lightweight background service with minimal permissions.

## Permissions

| Permission  | Purpose                                       |
| ----------- | --------------------------------------------- |
| `tabs`      | Monitor and create browser tabs.              |
| `tabGroups` | Detect collapsed tab groups (when supported). |
| `sessions`  |Detect session restore to run deduplication.   |

## Browser Support

* Google Chrome
* Microsoft Edge

## Installation

### From Chrome Web Store or Edge Add-ons
[![Available in the Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-blue?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/text-mini-menu/gealibgfjafhpednkbekefbhomkhdhfi) 
[![Available in Microsoft Edge Add-ons](https://img.shields.io/badge/Microsoft%20Edge%20Add--ons-Install-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/dont-close-last-tab/kedmmmmhjecagdmaifllmicianbkehfd)


### Manual Installation (Developer Mode)

1. Download or clone this repository.
2. Open your browser's Extensions page.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the extension folder.

## How It Works

The extension monitors browser events such as:

* Browser startup
* Creating browser windows
* Closing tabs
* Moving tabs between windows
* Tab group changes

When necessary, it automatically creates a **New Tab** so that a browser window never becomes empty.

Collapsed tab groups are excluded from the "last visible tab" calculation, preventing unnecessary tabs from being created.

## Privacy

This extension:

* Does **not** collect personal information.
* Does **not** transmit data over the network.
* Does **not** use external services.
* Runs entirely locally in your browser.

## License

This extention is licensed under the GPLv2 or later.



