# Chrome Web Store Listing Pack — Observer Guard

This file is the submission source of truth for Observer Guard v0.2.0 (build `2026.12 / v0.2.0`). Copy the fields below into the Chrome Web Store Developer Dashboard, attach the assets listed at the end, and complete the pre-submission checklist before pressing **Submit for review**.

Placeholders to replace before submission are marked `REPLACE_ME`.

---

## 1. Listing basics

| Dashboard field | Value |
| --------------- | ----- |
| Item name | `Observer Guard` |
| Short name (manifest `short_name`) | `Observer` |
| Summary / short description (max 132 characters) | `Blocks canvas fingerprints, strips tracking links, sends GPC and trims referrers. Local only, no telemetry.` (107 characters) |
| Version | `0.2.0` |
| Build stamp shown in UI | `2026.12 / v0.2.0` |
| Primary category | Privacy & Security |
| Secondary category | Tools (optional) |
| Language | English (United States) |
| Pricing | Free |
| Visibility | Public |
| Regions | All regions |
| Homepage URL | `https://crvzs.xyz` |
| Support URL | `https://github.com/Crvzs/ObserverGuard/issues` |
| Repository / source URL | `https://github.com/Crvzs/ObserverGuard` |
| Privacy policy URL | `https://github.com/Crvzs/ObserverGuard/blob/main/PRIVACY.md` |
| Chrome Web Store item URL | `REPLACE_ME` after approval (then add it to `README.md`) |

Do not add extra product names to the item name; keep it exactly `Observer Guard`.

---

## 2. Detailed description

Copy everything between the lines into the **Description** field (plain text, no HTML required; Chrome Web Store may normalize line endings).

---

**Nothing follows you out.**

Observer Guard is a small, stubborn door between your browser and the tracking economy. It gathers the jobs people used to install several separate extensions for and gives them one quiet switchboard — all inside this browser, with no account and nowhere to phone home.

It is local only. No analytics, no telemetry, no remote code, no remote rule lists, no runtime network requests. Fonts, scripts and icons ship inside the package.

**What it does**

- **01 / Canvas Guard** — Adds small, stable pixel noise to canvas readbacks (`getImageData`, `toDataURL`, `toBlob`, OffscreenCanvas and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA/RGB/LUMINANCE_ALPHA buffers) so a drawing cannot be turned into a tracking ID. Up to 4 visible/edge pixels are nudged by ±1 per RGB channel; alpha is never touched and pixels shown on screen are never changed.
- **02 / Clean Links** — Strips over 100 known tracking and campaign parameters plus your own custom parameter list (up to 100) from page URLs, links you click and SPA history entries. Unwraps Google AMP viewer and cache links and a fixed list of redirect wrappers (Facebook/Instagram, YouTube `/redirect`, Google `/url`, Reddit `out.reddit.com`, Outlook SafeLinks, Slack), chaining up to two unwrap passes. Strips `ping` auditing attributes and blocks `ping` requests through declarative network rules. Functional parameters such as IDs, search queries and pagination are left alone.
- **03 / HTTPS Upgrade** — Upgrades top-level `http://` navigations to HTTPS and leaves local and private hosts alone (localhost, loopback, private ranges, `.local`, `.internal`, single-label hosts and more).
- **04 / Dimmer** — An optional, off-by-default, click-through overlay for dimming bright pages at night. A comfort tool, not a privacy control.
- **05 / Signal** — Sends Global Privacy Control (`Sec-GPC: 1` request header and `navigator.globalPrivacyControl === true` in pages) and removes the `Referer` header from third-party requests. GPC and Referer trimming can be toggled separately.

**Everyday extras**

- Right-click any link and choose **Copy clean link** to copy its cleaned destination. Keyboard shortcuts: **Alt+Shift+D** toggles Dimmer; **Alt+Shift+C** copies a cleaned link for the current tab. A brief, click-through toast confirms the copy without blocking the page.

**Optional native Chrome controls**

After you press **Grant privacy controls** in the Field Manual and accept Chrome's optional `privacy` permission prompt, three switches can manage native Chrome settings for you: **Protect WebRTC IP** (disable non-proxied UDP), **Disable hyperlink auditing (ping)**, and **Turn off Chrome Ad privacy** (Ad topics, site-suggested ads and ad measurement). Observer Guard only touches settings Chrome reports it may control; settings locked by policy or another extension are left untouched. Revoke access at any time; the settings it controlled are released where Chrome permits.

**What you see**

Open the toolbar popup on any site for the current host, a switch for every module, per-site "Disable here" exemptions, a clean-link preview with copy (including your custom parameters), and Field Notes. Field Notes is a collapsible drawer that answers one narrow question — what fired on this page? — with counts of canvas readbacks noised, links cleaned, pings removed, address updates cleaned, AMP links and redirect wrappers unwrapped, and parameter names stripped. Notes are kept in memory for that tab only and clear when you move on, close the tab or close the browser.

The Field Manual (opened automatically on first install) holds the longer story: a manual posture checklist for Chrome's own privacy settings plus the optional native controls card, every module (including the Clean Links custom-parameter editor), every permission, Field Notes, a **Backup & restore** card (local JSON export/import and two-step reset), and an honest limits section. Chrome already has strong locks such as HTTPS-First, Safe Browsing, third-party cookie blocking, Ad privacy and clear-on-exit; for those outside the three optional native controls, the checklist walks you through them in Chrome's own settings.

**Site access is optional**

Observer Guard installs with no host access and no privacy permission. It asks for site access only when you press "Grant site access" in the popup or Field Manual, and asks for native privacy controls only when you press "Grant privacy controls" in the Field Manual — never on install. You can turn site access off at any time and the extension goes completely idle: no page scripts run, no network rules apply, no page data is read. Revoking privacy access releases the native settings Observer Guard controlled.

**Permissions, plainly**

- `storage` — saves your settings, custom parameters, posture checklist and native privacy toggles locally, and keeps per-tab Field Notes in memory-only session storage.
- `scripting` — runs page scripts only for the modules you leave on, and injects the small clipboard-and-toast helper used by Copy clean link.
- `declarativeNetRequest` — applies the link query-stripping and ping-blocking, HTTPS and Signal network rules you enable.
- `activeTab` — lets the popup and the Copy clean link shortcut read the current tab's URL when you invoke them.
- `contextMenus` — adds the right-click Copy clean link action on links.
- Optional `privacy` — requested only when you press Grant privacy controls; manages only WebRTC IP handling, hyperlink auditing and Ad privacy, and is revocable.
- Optional `http://*/*` and `https://*/*` — needed to inject page scripts and apply network rules on websites, requested only on your click and revocable.

Observer Guard does not request `tabs`, `webRequest`, `downloads`, `history`, `cookies`, `management`, `debugger` or `offscreen`. It collects no data and sends nothing anywhere. Read the full policy at https://github.com/Crvzs/ObserverGuard/blob/main/PRIVACY.md.

**Honest limits**

- Canvas Guard covers 2D and OffscreenCanvas readbacks, HTML canvas `toDataURL`/`toBlob`, and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA/RGB/LUMINANCE_ALPHA client buffers. Other WebGL formats/types are left untouched, and a script running before page load can still observe pixels on screen.
- Signal adds the header and the page getter; workers receive the header but their `navigator` is not patched.
- HTTPS Upgrade acts on top-level navigations only and is not a replacement for Chrome's built-in HTTPS-First.
- Clean Links removes built-in and custom parameters on `https` navigations and cleans links and SPA addresses on enabled pages; it unwraps only a fixed list of known redirect wrappers (up to two nested passes), does not unwrap arbitrary or first-party click trackers, and leaves unknown parameters alone. Custom parameters are matched lowercased in pages; DNR query removal is case-sensitive.
- Native Chrome controls are optional, require the `privacy` permission, and cover only WebRTC IP handling, hyperlink auditing and Ad privacy. Chrome can lock individual settings through policy or another extension; locked settings are left untouched.
- Field Notes count the top frame only. Network-level modules show status rather than per-tab numbers because there is no honest way to count them without extra debugger permissions.
- Observer Guard is not a tracker blocker and ships no blocklists. Pair it with the content blocker you already trust.
- Every extension is off on `chrome://` and other browser-internal pages by Chrome policy.

**Observer OS**

Observer Guard is part of Observer OS, a small family of tools built on the idea that your browser should be yours to look at — and yours to leave alone. v0.2.0 is free and open source (MIT code; bundled fonts under their own licenses). Build `2026.12 / v0.2.0`.

---

---

## 3. Single purpose description

Dashboard field: **Single purpose** (max 1,000 characters).

```text
Observer Guard protects privacy while you browse, locally on your device: it adds noise to canvas readbacks, strips tracking parameters and fixed redirect wrappers from links and page addresses (with optional custom parameters), blocks ping auditing, upgrades top-level http navigations to HTTPS, optionally dims pages, sends Global Privacy Control plus trims third-party Referer headers, and can manage a few native Chrome privacy settings only after the user explicitly grants the optional privacy permission. All of these jobs serve one privacy-and-browsing-hygiene purpose, share one settings surface, and never transmit data off the device.
```

---

## 4. Permission justifications

Dashboard fields under **Privacy practices → Permissions**. Adjust labels to match the dashboard, but keep the substance.

### `storage`

```text
Saves the user's module toggles, Dimmer strength, per-module site allowlists, Clean Links custom parameter names (up to 100), manual posture checklist, optional native privacy toggles and badge preference in chrome.storage.local (key: observerGuard.settings). Keeps per-tab Field Notes (document ID, current page URL, and counters for each protection that fired) in chrome.storage.session, which is memory-only. Nothing is synced and nothing is transmitted anywhere.
```

### `scripting`

```text
Registers and unregisters the extension's page scripts at runtime (chrome.scripting.registerContentScripts) so scripts run only for modules the user leaves enabled, in the correct MAIN or ISOLATED world at document_start, with excludeMatches for allowlisted hosts. When site access is not granted or a module is off, no scripts are registered. This is why the manifest has no static content_scripts. It also injects a small self-contained helper into the active tab when the user chooses Copy clean link (context menu or keyboard shortcut) to write the cleaned URL to the clipboard and show a temporary confirmation toast; nothing is read from the page by that helper.
```

### `declarativeNetRequest`

```text
Applies the extension's user-configured network rules: removing known and optional custom tracking query parameters from top-level/sub-frame https navigations (Clean Links), blocking ping auditing requests while Clean Links is enabled, upgrading top-level http navigations to HTTPS while allowing local/private hosts and user allowlists (HTTPS Upgrade), and adding Sec-GPC: 1 / removing third-party Referer headers (Signal). Rules are dynamic, rebuilt from local settings, and removed when a module is turned off or site access is revoked.
```

### `activeTab`

```text
When the user opens the toolbar popup, activeTab lets the popup read the current tab's URL and title to show the site host, module status, a clean-link preview and that tab's Field Notes. It also lets the Copy clean link keyboard shortcut read the active tab's URL when the user invokes it. It is not used to track browsing and no persistent tabs permission is requested.
```

### `contextMenus`

```text
Adds a single right-click context menu item, "Copy clean link", shown on links. Clicking it cleans the clicked link URL locally (unwrapping known redirect wrappers and removing tracking parameters) and copies the result to the clipboard. It is registered only by the extension itself on install and startup; it does not read other menus or page content.
```

### Optional privacy permission — `privacy`

```text
Requested only when the user clicks "Grant privacy controls" in the Field Manual using chrome.permissions.request, never on install. Used solely to let the user optionally toggle three native Chrome privacy settings: WebRTC IP handling policy (disable_non_proxied_udp), hyperlink auditing (off), and Ad privacy topics/Fledge/ad measurement (off). The extension checks levelOfControl before setting or clearing, never overrides settings locked by enterprise policy or another extension, and clears the overrides it set when a switch is turned off or the permission is revoked. The permission is declared under optional_permissions and is revocable at any time.
```

### Optional host permissions — `http://*/*` and `https://*/*`

```text
Required to run the page scripts (Canvas Guard, Clean Links, Dimmer, Signal's navigator getter) and to let declarativeNetRequest rules match websites. Requested only from a user click on "Grant site access" in the popup or Field Manual using chrome.permissions.request, never on install. Declared as optional_host_permissions in the production manifest. Users can revoke access at any time from the Field Manual or Chrome's extension settings; revoking clears all dynamic rules and content-script registrations immediately.
```

### Minimum Chrome version

`minimum_chrome_version` is `120`. Reason (use if the dashboard asks):

```text
Chrome 120 is the minimum baseline for the Manifest V3 APIs this build targets and is tested against: dynamic content-script registration via chrome.scripting, declarativeNetRequest dynamic rules (queryTransform, modifyHeaders, upgradeScheme), chrome.storage.session, optional host and privacy permissions requested from a user gesture, the privacy API for WebRTC/hyperlink-auditing/Ad privacy settings, contextMenus, commands and scripting.executeScript.
```

---

## 5. Remote code

Dashboard question: **Are you using remote code?**

Answer: **No, I am not using remote code.**

Justification:

```text
No remote code is used. All HTML, CSS, JavaScript, fonts and icons are bundled in the extension package. The extension does not use eval, new Function, remote script tags, remote configuration, remote rule lists or remotely hosted fonts. Updates are delivered only through the Chrome Web Store.
```

---

## 6. Privacy practices / data use disclosures

Dashboard section **Privacy practices → Data collection and use**.

### Data categories

Select **none** for every category (do not check any box):

| Category | Selection |
| -------- | --------- |
| Personally identifiable information | Not collected |
| Health information | Not collected |
| Financial and payment information | Not collected |
| Authentication information | Not collected |
| Personal communications | Not collected |
| Location | Not collected |
| Web history | Not collected |
| User activity | Not collected |
| Website content | Not collected |

### Required privacy practice answers

- **Do you sell or transfer user data to third parties?** No.
- **Do you use or transfer user data for purposes unrelated to the item's single purpose?** No.
- **Do you use or transfer user data to determine creditworthiness or for lending purposes?** No.
- **Do you collect or use user data for any purpose not disclosed?** No.
- **Are you using remote code?** No.

### Explanation to include if the dashboard offers a notes field

```text
Observer Guard performs all processing on the user's device and transmits no data. It has no server, no analytics, no telemetry and no runtime network requests. Local storage holds only the user's settings, custom parameters, posture checklist, optional native privacy toggles and badge preference (chrome.storage.local). Per-tab Field Notes (document ID, current page URL, and local counters) live in memory-only chrome.storage.session, are replaced on navigation, and are deleted on tab close and session end. Website URLs, link hrefs, redirect-wrapper targets, canvas pixels and headers are processed locally to provide the protection the user enabled and are never sent to the developer or any third party. Copy clean link writes a cleaned URL to the local clipboard and shows a temporary in-page toast; it never reads the clipboard. JSON export/import creates and reads local files only. Optional host access and optional privacy access are requested only on a user click and are revocable; native Chrome privacy settings are set or cleared only when the user grants privacy access and enables a switch, and locked settings are left untouched.
```

### Limited Use affirmation

If the dashboard presents the Limited Use statement as checkboxes, confirm each applicable statement:

- Data is not used or transferred for purposes unrelated to the item's single purpose.
- Data is not used or transferred to determine creditworthiness or for lending purposes.
- No data is sold or transferred to third parties except as necessary to provide or improve the single purpose (in practice: no data leaves the device at all).
- The extension does not collect or use data for personalized advertising, retargeting or interest-based advertising.

---

## 7. Distribution and store settings

| Setting | Value |
| ------- | ----- |
| Visibility | Public |
| Regions | All regions |
| Pricing | Free |
| Mature content | No |
| Account / sign-in required | No |
| In-app purchases | No |
| Deceptive installation tactics | No |
| Affiliate ads | No |
| Uses remote code | No |

---

## 8. Reviewer notes / test instructions

Put the following in the **Notes for reviewers** field (or the "Test instructions" field if shown). No account or credentials are needed.

```text
Observer Guard has no account, no sign-in and no server. All features work locally.

INSTALL AND PERMISSIONS
1. Install. The Field Manual (options.html) opens on install. In the production manifest, network access is optional_host_permissions and privacy is optional_permissions; neither host access nor privacy permission is granted at install. The popup shows a "Site access off" banner until site access is granted.
2. To grant site access: in the Field Manual section "03 / PERMISSIONS", click "Grant site access" (or the same button in the popup banner) and accept Chrome's prompt. The prompt is native to Chrome and must be clicked in a normal browser window; it cannot be auto-accepted by reviewer tooling.
3. To revoke: click "Turn off site access" in the Field Manual. Dynamic rules and content-script registrations clear immediately and the popup banner returns.
4. Native Chrome controls are separately optional: in section "01 / POSTURE" under "Native Chrome controls (optional)", click "Grant privacy controls" and accept Chrome's prompt. Three switches appear: Protect WebRTC IP, Disable hyperlink auditing (ping), and Turn off Chrome Ad privacy. Toggle them on/off to see Chrome's settings change in chrome://settings (settings locked by policy or another extension are left untouched). Click "Revoke privacy access" to release the overrides; the saved switch choices remain and re-apply when granted again. Never requested on install.

QUICK CHECKS (after granting site access)
- Clean Links: visit https://example.com/?utm_source=observer_guard_review&keep=1 — the address should become https://example.com/?keep=1 (utm_source removed, functional param kept). Open the popup: the clean-link preview offers Copy clean link, and Field Notes -> 02 / Links reports the cleaned address update and parameter name.
- Clean Links redirects: open a page with a link such as https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fstory%3Futm_source%3Dfb%26id%3D1 or https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fstory%3Futm_source%3Dx%26id%3D1 — the anchor href should unwrap to the destination with tracking removed. Links' ping attributes are removed and ping requests are blocked while Links is enabled (DNR rule 1002).
- Clean Links custom params: in Field Manual -> 02 / MODULES -> Clean Links -> Extra tracking params, add ref_code. Visit https://example.com/?ref_code=abc&keep=1 -> https://example.com/?keep=1. Page links and SPA history entries clean it live; invalid names show inline validation; remove the chip to stop cleaning it.
- Signal: open DevTools -> Network and reload any page; the main document request has the request header Sec-GPC: 1. In the page console, navigator.globalPrivacyControl returns true. Reload with a third-party request and observe its Referer header removed. Allowlist a host for Signal in the Field Manual -> 02 / MODULES to see the getter return false and headers left alone on that host.
- Canvas Guard: on a normal https page, open DevTools console and run:
    const c = document.createElement('canvas'); c.width = 32; c.height = 32; const x = c.getContext('2d', {willReadFrequently:true}); x.fillStyle = '#ff0000'; x.fillRect(0,0,32,32); Array.from(x.getImageData(0,0,32,32).data.slice(0,40)).join(',')
  With Canvas Guard on, up to 10 pixels differ from pure red (255,0,0) by 1-3 per RGB channel and alpha stays 255. Repeating the read in the same page returns identical values. Allowlist the host for Canvas Guard and reload: values are pure red (255,0,0). Open the popup -> Field Notes shows canvas readbacks noised.
- HTTPS Upgrade: set the Field Manual/posture aside; visit http://example.com (top-level) with HTTPS Upgrade on; the navigation upgrades to https://example.com. Local hosts such as http://localhost or http://192.168.1.1 are intentionally not upgraded.
- Dimmer: off by default. Open the popup and switch 04 / Dimmer on (or turn it on in the Field Manual, or press Alt+Shift+D); the page dims with a click-through overlay. The strength slider runs 5-70, default 35. Links remain clickable. Dimmer does not inject inside iframes.
- Clean Links extras: page anchors are cleaned on load and on DOM changes (utm_* and the listed click IDs are removed; ping attributes are dropped). https://www.google.com/amp/s/example.com/story/amp unwraps to https://example.com/story/amp. history.pushState in the console with ?utm_source=x is cleaned in the address bar.
- Everyday actions: right-click a link and choose "Copy clean link" (or press Alt+Shift+C on a tab) — the clipboard receives the cleaned URL and a brief toast appears bottom-right, then disappears. Press Alt+Shift+C on an already-clean URL to see "Copied — already clean". Press Alt+Shift+D to toggle Dimmer.
- Backup & restore: Field Manual -> 05 / ABOUT -> Backup & restore. Export JSON downloads observer-guard-settings.json; change a setting; Import JSON with that file restores it. Invalid JSON shows an error and changes nothing. Reset to defaults asks for a second click ("Confirm reset") before restoring defaults.
- Popup: shows the active host, five module rows with statuses (ACTIVE / OFF / OFF HERE / NO SITE), per-site "Disable here" / "Enable here" actions, Signal sub-toggles, Dimmer slider, Copy clean link, and the collapsible Field Notes drawer.
- Field Manual: section 01 POSTURE is a manual checklist (0 / 6 marked done) plus the optional Native Chrome controls card (Not granted until you press Grant privacy controls). Section 02 MODULES toggles modules, edits custom tracking params and per-module site allowlists. Section 03 PERMISSIONS explains each permission. Section 04 FIELD NOTES explains the drawer. Section 05 ABOUT lists limits, Backup & restore and licenses.
- No telemetry or remote requests: extension pages load only packaged files; no remote font/CSS/JS/analytics traffic is generated.

NOTES
- Every module is disabled by Chrome on chrome:// and browser-internal pages.
- Local and private hosts are deliberately excluded from HTTPS Upgrade.
- No tracker blocklist is included; Observer Guard is not a content blocker.
- The optional privacy permission is used only for the three native switches listed above and is never requested on install.
```

---

## 9. Graphic assets

Repository-ready assets:

- **Store icon (128×128 PNG):** `public/icon/128.png` (also in the built bundle at `icon/128.png`). Source: `assets/icon.svg`.
- **Additional icon sizes:** `16`, `32`, `48` are already packed in the extension; regenerate with `npm run icons`.

Assets to capture before submission (not stored in this repository yet — capture from the real built extension at 1280×800 PNG, or 640×400 if needed; up to 5 screenshots):

| # | Screen to capture | Suggested caption |
| - | ----------------- | ----------------- |
| 1 | Toolbar popup on a real website with a few canvas/link events, Field Notes drawer expanded | "One quiet switchboard. What fired on this page, in memory." |
| 2 | Field Manual hero + `01 / POSTURE` checklist and optional native controls card | "Chrome's own locks, in one place. Manual checklist or optional native controls." |
| 3 | Field Manual `02 / MODULES` cards with populated allowlist and custom-param chips | "Five small guards. Turn any one off, exempt a site, or add your own tracking params." |
| 4 | Field Manual `03 / PERMISSIONS` with site access granted and the permission list | "Access you can take back. Optional site access and privacy controls, requested only on your click." |
| 5 | Field Manual `04 / FIELD NOTES` + `05 / ABOUT` limits, backup and colophon | "Honest limits, local backup, bundled fonts, no telemetry." |

Tips for captures: use the built `.output/chrome-mv3` bundle in a normal Chrome window (E2E test build is not for screenshots), keep the Observer OS dark theme, avoid showing unrelated personal tabs or bookmarks, and keep captions consistent with the listing voice. Screenshots must show the extension's actual UI in use; do not add fake browser chrome or unshipped features.

Optional promotional assets:

- **Small promo tile (440×280):** Observer Guard icon + wordmark `Observer Guard` + short line "Local only · No telemetry · No remote code" on `#080a08` with the sodium/verdigris accents and rainbow hairline rule.
- **Marquee promo tile (1400×560, optional):** same motif as the Field Manual hero.
- **YouTube video (optional):** not required.

---

## 10. Pre-submission checklist

- [ ] Public privacy policy URL is live and matches `PRIVACY.md`; replace `REPLACE_ME` here and in the dashboard (recommended URL: `https://crvzs.xyz/observer-guard/privacy`).
- [ ] Repository `https://github.com/Crvzs/ObserverGuard` is public and includes this code, `README.md`, `PRIVACY.md`, `STORE_LISTING.md`, `LICENSE` and `public/fonts/` license texts.
- [ ] Support URL and Homepage URL resolve (`https://github.com/Crvzs/ObserverGuard/issues`, `https://crvzs.xyz`).
- [ ] `npm run typecheck` is clean.
- [ ] `npm test` passes (175 unit tests, 9 files).
- [ ] `npm run test:e2e` passes (52 tests, 10 specs; rebuilds both bundles).
- [ ] `npm run build` succeeds and `.output/chrome-mv3/manifest.json` shows: `manifest_version: 3`, `name: "Observer Guard"`, `short_name: "Observer"`, `version: "0.2.0"`, `permissions: ["storage","scripting","declarativeNetRequest","activeTab","contextMenus"]`, `optional_permissions: ["privacy"]`, `optional_host_permissions: ["http://*/*","https://*/*"]`, `commands` for `toggle-dimmer` (`Alt+Shift+D`) and `copy-clean-link` (`Alt+Shift+C`), no `host_permissions`, no `content_scripts`, `minimum_chrome_version: "120"`, `action.default_popup: "popup.html"`, `options_ui: {open_in_tab: true, page: "options.html"}`.
- [ ] `npm run zip` produces `.output/observer-guard-0.2.0-chrome.zip` (about 245 KB) and the archive contains only bundled files (no source map, tests, docs or `.output-e2e`).
- [ ] Upload the zip (not the folder); confirm the dashboard parses version `0.2.0` and lists the permissions above.
- [ ] Fill every listing field from sections 1–6; summary is 107 characters (limit 132).
- [ ] Upload store icon (128×128), at least one screenshot (1280×800), and optional promo tiles from section 9.
- [ ] Paste reviewer notes from section 8.
- [ ] Confirm visibility Public, all regions, free.
- [ ] After approval: replace the store URL placeholder in `README.md` and, if desired, add it to the Field Manual About section.

---

## 11. Version notes / "What's new"

Release v0.2.0 (build `2026.12 / v0.2.0`):

- **Optional native Chrome privacy controls.** A new card in `01 / POSTURE` requests the optional `privacy` permission only from a click, never on install. Three switches manage WebRTC IP handling (`disable_non_proxied_udp`), hyperlink auditing (off) and Ad privacy topics/site-suggested ads/measurement (off), respecting `levelOfControl` so policy or other-extension locks are left untouched. Turning switches off, resetting defaults or revoking privacy access releases Observer Guard's overrides where permitted; privacy reconciliation never blocks DNR or content-script reconciliation.
- **Clean Links upgrades.** Unwraps a fixed list of redirect wrappers (Facebook/Instagram, YouTube `/redirect`, Google `/url`, Reddit `out.reddit.com`, Outlook SafeLinks, Slack) with target validation, tracking-parameter stripping and up to two chained passes, plus Google AMP unwrap. Adds a DNR `ping`-block rule (1002) aligned with the Links allowlist. Adds up to 100 custom tracking parameters, trimmed/lowercased and validated (`a-z`, `0-9`, `_`, `.`, `-`, 1–48 chars) with a chip editor in the Field Manual, live updates to page scripts and SPA history, popup preview, and DNR `removeParams`. Field Notes now count redirect wrappers unwrapped.
- **Everyday UX.** Right-click **Copy clean link** context-menu action; **Alt+Shift+D** toggles Dimmer and **Alt+Shift+C** copies a cleaned current-tab link, both with a brief self-dismissing Shadow DOM toast and clipboard fallback. Field Manual **Backup & restore** card adds local JSON export, validated import and two-step reset to defaults. New `contextMenus` permission; `commands` declared in the manifest.
- **Tests and docs.** Expanded unit coverage (175 tests, 9 files) including wrapper/redirect validation, custom params, ping rule, native privacy reconciliation and settings normalization; expanded E2E coverage (52 tests, 10 specs) including redirects, custom params, ping rule, native privacy UI, custom-param editor, backup/restore, commands, context menu and clipboard toast. Documentation, privacy policy and store listing updated for v0.2.0.

Initial baseline (v0.1.2):

- Canvas Guard (2D + OffscreenCanvas + WebGL `readPixels` readback noise, deterministic per document).
- Clean Links (105 tracking parameters + prefixes, ping attribute removal, AMP unwrap, SPA history cleanup).
- HTTPS Upgrade (top-level navigations, local/private exclusions).
- Dimmer (opt-in, 5–70 strength, top-frame click-through overlay).
- Signal (`Sec-GPC: 1`, `navigator.globalPrivacyControl`, third-party Referer trimming).
- Field Manual onboarding with posture checklist and per-module allowlists.
- Field Notes popup drawer (memory-only per-tab notes).
- Optional host access, no telemetry, no remote code, no runtime network requests.

---

## 12. Post-publish follow-ups

- Add the Chrome Web Store item URL to `README.md` (and optionally the Field Manual About copy; bump build stamp/version when changing the UI).
- Tag the repository release `v0.2.0` and attach `.output/observer-guard-0.2.0-chrome.zip`.
- Watch the support issue tracker for permission or site-compatibility reports; allowlists are the first-line workaround.
- Any future network feature or data collection would require updating `PRIVACY.md`, the dashboard privacy disclosures, and this file before shipping; v0.2.0 has none.
