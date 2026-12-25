# Privacy Policy — Observer Guard

**Effective date:** 22 December 2026
**Applies to:** Observer Guard for Chrome, version 0.1.2 (build 2026.12 / v0.1.2)
**Publisher:** Observer Guard is an independent, open-source project in the Observer OS family, maintained by Crvzs.

> Publication note for the Chrome Web Store listing: host this policy at a public HTTPS URL before submitting. The recommended URL is `https://crvzs.xyz/observer-guard/privacy`. When the hosted copy and this file differ, the hosted copy is the policy users see.

## The short version

Observer Guard does not collect, transmit, sell, share or rent your data. There is no account, no analytics, no telemetry, no remote code, no remote configuration, no remote rule list and no request from the extension to any server. Everything the extension does happens inside your browser on your device.

## 1. Who we are

Observer Guard is a Chrome extension that adds local privacy protections while you browse, including canvas readback noise, link and address parameter cleaning, optional HTTPS upgrades, an optional page dimmer, and Global Privacy Control / Referer header handling. It is published by the maintainer of the Observer OS project ("we", "us"). You can reach us through the project's public issue tracker at `https://github.com/Crvzs/ObserverGuard/issues` or through `https://crvzs.xyz`.

## 2. Data we collect or transmit

**None.**

- We do not operate any server, API, analytics service, crash reporter or advertising network for Observer Guard.
- The extension does not send browsing history, page content, URLs, canvas pixels, link data, settings, notes, identifiers or any other information to us or to any third party.
- We do not sell, share, rent or transfer data to anyone.
- We do not use or transfer data for purposes unrelated to the extension's single purpose, and we do not use or transfer data to determine creditworthiness or for lending purposes.
- We do not ask for or store your name, email address, account credentials, payment information or location.

## 3. Information processed on your device

Observer Guard only processes the following locally, to provide the features you turn on:

### 3.1 Settings and posture checklist

Stored in `chrome.storage.local` under the key `observerGuard.settings`:

- which modules are on or off (Canvas Guard, Clean Links, HTTPS Upgrade, Dimmer, Signal), and Signal's GPC and Trim Referer switches;
- the Dimmer strength level (5–70);
- your per-module site allowlists (hostnames you exempt from a module);
- your five manual posture checklist marks for Chrome's own privacy settings.

This information stays on your device, is not synced by Observer Guard, and remains until you change it, clear extension data, or uninstall the extension. Observer Guard never reads or changes Chrome's actual privacy settings; the posture checklist is only a checklist you tick yourself.

### 3.2 Field Notes (per-tab, memory only)

Stored in `chrome.storage.session` under the key `og.notes.<tabId>` while a tab is open:

- the tab ID, the document ID for the current page, and the current page URL;
- when notes for this document started and were last updated;
- counters for canvas readbacks noised, links cleaned, ping attributes removed, address updates cleaned, AMP links unwrapped, and the names of tracking parameters stripped (with counts).

Field Notes are collected from the top frame only, are replaced when the tab navigates to a new document, are deleted when the tab closes, and are cleared when the browser session ends or the extension is disabled or reloaded. `chrome.storage.session` is held in memory by Chrome; Observer Guard does not write these notes to disk or transmit them anywhere, and does not keep a browsing history across tabs or sessions.

### 3.3 Page-level processing

When you grant optional site access and enable a module, the extension processes the current page locally:

- **Canvas Guard** adds small random noise to pixel data read back by canvas APIs (`getImageData`, `toDataURL`, `toBlob`, OffscreenCanvas equivalents, and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA/RGB/LUMINANCE_ALPHA client buffers). The noise stays in the returned copy or detached readback; pixels shown on screen are not changed, and no pixel data is stored or transmitted.
- **Clean Links** reads link URLs, `ping` attributes, AMP URLs and the page address; removes recognized tracking parameters and ping attributes; and rewrites the address bar or same-origin SPA history entries where needed. Removed parameter names and counts may be reflected in Field Notes as described above.
- **HTTPS Upgrade** upgrades top-level `http` navigations to `https` using Chrome's declarative network rules.
- **Dimmer** draws a local dark overlay over the top frame of a page when you enable it; it reads no page content.
- **Signal** asks Chrome to add `Sec-GPC: 1` to requests and remove the `Referer` header from third-party requests, and defines `navigator.globalPrivacyControl` in page scripts. These are standard privacy signals sent to websites you choose to visit; Observer Guard does not receive or log them.

### 3.4 Active tab information

When you open the toolbar popup, Chrome's `activeTab` permission lets the extension read the active tab's URL and title so the popup can show the site host, module status, a clean-link preview and Field Notes for that tab. This information is processed locally in the popup and is not sent anywhere.

## 4. Permissions

Observer Guard requests the minimum permissions needed for its features:

- **`storage`** — save your local settings and checklist, and keep Field Notes in memory-only `chrome.storage.session`.
- **`scripting`** — register and unregister page scripts at runtime only for the modules you leave on.
- **`declarativeNetRequest`** — apply the link, HTTPS and Signal network rules you enable.
- **`activeTab`** — let the popup inspect the current tab for the site host and clean-link preview.
- **Optional host permissions (`http://*/*`, `https://*/*`)** — needed to run page scripts and apply network rules on websites. These are requested only when you click **Grant site access** in the popup or Field Manual, never on install. You can revoke them at any time from the Field Manual ("Turn off site access") or Chrome's extension settings; when revoked, all page scripts are unregistered and all dynamic network rules are cleared.

Observer Guard does not request `tabs`, `webRequest`, `downloads`, `history`, `cookies`, `management`, `debugger` or network-feedback permissions.

## 5. Network activity and remote code

- The extension package contains all of its HTML, CSS, JavaScript, fonts and icons. It does not load scripts, styles, fonts, images, configuration or rule lists from the internet.
- It does not use `eval` or load remote code at runtime. Updates are delivered only through the Chrome Web Store's normal extension update mechanism.
- The extension makes no network requests of its own. Websites you visit continue to make their own requests as usual; enabled modules may modify those requests (for example by removing tracking parameters, adding `Sec-GPC: 1`, or removing a third-party `Referer` header).
- The Field Manual contains links to Chrome's own settings pages (`chrome://settings/...`), to `https://crvzs.xyz`, and to this policy. Those open only when you click them, and visiting any website is governed by that website's own privacy policy.

## 6. Data sharing, sale and legal basis

We do not receive your data, so we do not share, sell or transfer it. Observer Guard does not process personal data on our behalf, and there is nothing on our servers to access, correct or delete. Local storage on your device is used only to provide the features you ask for (the extension's settings, checklist and in-memory per-tab notes). To the extent data protection laws such as the GDPR or CCPA/CPRA apply, no personal information is collected, sold or shared by the maintainer; local processing is strictly necessary to provide the extension's requested single purpose on your device.

## 7. Your choices and control

- Turn any module off, adjust Dimmer, change Signal sub-toggles, or add/remove site allowlists in the popup or Field Manual.
- Revoke optional site access at any time in the Field Manual; the extension becomes idle until you grant it again.
- Clear the posture checklist or change settings at any time; they are just local storage entries.
- Uninstall Observer Guard in Chrome to remove the extension and its local data. There is no server-side copy for us to delete.
- Field Notes clear automatically on navigation to a new document, on tab close and when the browser session ends.

## 8. Security and integrity

Observer Guard is designed with least privilege: optional host access, no remote code, no telemetry and a small, auditable codebase. Page scripts run in Chrome's isolated worlds and the extension's MAIN-world patches are limited to the functions described above. No method of browser extension software can be guaranteed to be uninterrupted or error-free; you are responsible for deciding whether to grant site access and which modules to enable. To report a security issue, please use the repository's issue tracker or GitHub security advisories rather than posting exploit details publicly.

## 9. Children

Observer Guard is not directed to children under 13 (or the equivalent age in your jurisdiction) and does not knowingly collect any information from anyone, including children.

## 10. Changes to this policy

We may update this policy as the extension changes. The updated version will be posted in the project repository and at the public privacy URL, with a new effective date. If a change materially affects privacy (for example, if a future version ever added a network feature), it will be described clearly in the extension's release notes and store listing before that feature ships. This version (0.1.2) contains no network feature.

## 11. Contact

Questions about this policy or Observer Guard's privacy practices: open an issue at `https://github.com/Crvzs/ObserverGuard/issues` or use the contact details at `https://crvzs.xyz`.

## 12. Third-party components

Observer Guard bundles the following typefaces locally under their own licenses; they are not services or trackers:

- **Fraunces** — Copyright 2018 The Fraunces Project Authors, SIL Open Font License 1.1.
- **Archivo** — Copyright 2020 The Archivo Project Authors, SIL Open Font License 1.1.
- **Departure Mono** — Copyright (c) 2024 Helena Zhang & Tobias Fried, MIT License.

License texts are included with the extension in `/fonts`.
