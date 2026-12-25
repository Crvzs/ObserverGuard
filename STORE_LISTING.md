# Chrome Web Store Listing Pack — Observer Guard

This file is the submission source of truth for Observer Guard v0.1.2 (build `2026.12 / v0.1.2`). Copy the fields below into the Chrome Web Store Developer Dashboard, attach the assets listed at the end, and complete the pre-submission checklist before pressing **Submit for review**.

Placeholders to replace before submission are marked `REPLACE_ME`.

---

## 1. Listing basics

| Dashboard field | Value |
| --------------- | ----- |
| Item name | `Observer Guard` |
| Short name (manifest `short_name`) | `Observer` |
| Summary / short description (max 132 characters) | `Blocks canvas fingerprints, strips tracking links, sends GPC and trims referrers. Local only, no telemetry.` (107 characters) |
| Version | `0.1.2` |
| Build stamp shown in UI | `2026.12 / v0.1.2` |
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

Observer Guard is a small, stubborn door between your browser and the tracking economy. It gathers five jobs people used to install five separate extensions for and gives them one quiet switchboard — all inside this browser, with no account and nowhere to phone home.

It is local only. No analytics, no telemetry, no remote code, no remote rule lists, no runtime network requests. Fonts, scripts and icons ship inside the package.

**What it does**

- **01 / Canvas Guard** — Adds small, stable pixel noise to canvas readbacks (`getImageData`, `toDataURL`, `toBlob`, OffscreenCanvas and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA/RGB buffers) so a drawing cannot be turned into a tracking ID. Up to 4 visible/edge pixels are nudged by ±1 per RGB channel; alpha is never touched and pixels shown on screen are never changed.
- **02 / Clean Links** — Strips over 100 known tracking and campaign parameters from page URLs, links you click and SPA history entries, unwraps Google AMP viewer and cache links, and removes `ping` auditing attributes. Functional parameters such as IDs, search queries and pagination are left alone.
- **03 / HTTPS Upgrade** — Upgrades top-level `http://` navigations to HTTPS and leaves local and private hosts alone (localhost, loopback, private ranges, `.local`, `.internal`, single-label hosts and more).
- **04 / Dimmer** — An optional, off-by-default, click-through overlay for dimming bright pages at night. A comfort tool, not a privacy control.
- **05 / Signal** — Sends Global Privacy Control (`Sec-GPC: 1` request header and `navigator.globalPrivacyControl === true` in pages) and removes the `Referer` header from third-party requests. GPC and Referer trimming can be toggled separately.

**What you see**

Open the toolbar popup on any site for the current host, a switch for every module, per-site "Disable here" exemptions, a clean-link preview with copy, and Field Notes. Field Notes is a collapsible drawer that answers one narrow question — what fired on this page? — with counts of canvas readbacks noised, links cleaned, pings removed, address updates cleaned, AMP links unwrapped and parameter names stripped. Notes are kept in memory for that tab only and clear when you move on, close the tab or close the browser.

The Field Manual (opened automatically on first install) holds the longer story: a posture checklist for Chrome's own privacy settings, every module, every permission, Field Notes, and an honest limits section. Chrome already has strong locks such as HTTPS-First, Safe Browsing, third-party cookie blocking and Ad privacy; Observer Guard cannot flip those switches for you, so the checklist walks you through them.

**Site access is optional**

Observer Guard installs with no host access. It asks for site access only when you press "Grant site access" in the popup or Field Manual, and never on install. You can turn site access off at any time and the extension goes completely idle: no page scripts run, no network rules apply, no page data is read.

**Permissions, plainly**

- `storage` — saves your settings and posture checklist locally, and keeps per-tab Field Notes in memory-only session storage.
- `scripting` — runs page scripts only for the modules you leave on.
- `declarativeNetRequest` — applies the link, HTTPS and Signal network rules you enable.
- `activeTab` — lets the popup read the current tab's URL for the site host and clean-link preview.
- Optional `http://*/*` and `https://*/*` — needed to inject page scripts and apply network rules on websites, requested only on your click and revocable.

Observer Guard does not request `tabs`, `webRequest`, `downloads`, `history`, `cookies`, `management` or `debugger`. It collects no data and sends nothing anywhere. Read the full policy at https://github.com/Crvzs/ObserverGuard/blob/main/PRIVACY.md.

**Honest limits**

- Canvas Guard covers 2D and OffscreenCanvas readbacks, HTML canvas `toDataURL`/`toBlob`, and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA/RGB/LUMINANCE_ALPHA client buffers. Other WebGL formats/types are left untouched, and a script running before page load can still observe pixels on screen.
- Signal adds the header and the page getter; workers receive the header but their `navigator` is not patched.
- HTTPS Upgrade acts on top-level navigations only and is not a replacement for Chrome's built-in HTTPS-First.
- Clean Links removes known parameters on `https` navigations and cleans links and SPA addresses on enabled pages; it does not rewrite redirects hidden behind first-party click trackers, and unknown parameters are left alone.
- Field Notes count the top frame only. Network-level modules show status rather than per-tab numbers because there is no honest way to count them without extra debugger permissions.
- Observer Guard is not a tracker blocker and ships no blocklists. Pair it with the content blocker you already trust.
- Every extension is off on `chrome://` and other browser-internal pages by Chrome policy.

**Observer OS**

Observer Guard is part of Observer OS, a small family of tools built on the idea that your browser should be yours to look at — and yours to leave alone. v0.1.2 is free and open source (MIT code; bundled fonts under their own licenses). Build `2026.12 / v0.1.2`.

---

---

## 3. Single purpose description

Dashboard field: **Single purpose** (max 1,000 characters).

```text
Observer Guard protects privacy while you browse, locally on your device: it adds noise to canvas readbacks, strips tracking parameters from links and page addresses, upgrades top-level http navigations to HTTPS, optionally dims pages, and sends Global Privacy Control plus trims third-party Referer headers. All five jobs serve one privacy-and-browsing-hygiene purpose, share one settings surface, and never transmit data off the device.
```

---

## 4. Permission justifications

Dashboard fields under **Privacy practices → Permissions**. Adjust labels to match the dashboard, but keep the substance.

### `storage`

```text
Saves the user's module toggles, Dimmer strength, per-module site allowlists and manual posture checklist in chrome.storage.local (key: observerGuard.settings). Keeps per-tab Field Notes (document ID, current page URL, and counters for each protection that fired) in chrome.storage.session, which is memory-only. Nothing is synced and nothing is transmitted anywhere.
```

### `scripting`

```text
Registers and unregisters the extension's page scripts at runtime (chrome.scripting.registerContentScripts) so scripts run only for modules the user leaves enabled, in the correct MAIN or ISOLATED world at document_start, with excludeMatches for allowlisted hosts. When site access is not granted or a module is off, no scripts are registered. This is why the manifest has no static content_scripts.
```

### `declarativeNetRequest`

```text
Applies the extension's user-configured network rules: removing known tracking query parameters from top-level https navigations (Clean Links), upgrading top-level http navigations to HTTPS while allowing local/private hosts and user allowlists (HTTPS Upgrade), and adding Sec-GPC: 1 / removing third-party Referer headers (Signal). Rules are dynamic, rebuilt from local settings, and removed when a module is turned off or site access is revoked.
```

### `activeTab`

```text
When the user opens the toolbar popup, activeTab lets the popup read the current tab's URL and title to show the site host, module status, a clean-link preview and that tab's Field Notes. It is not used to track browsing and no persistent tabs permission is requested.
```

### Optional host permissions — `http://*/*` and `https://*/*`

```text
Required to run the page scripts (Canvas Guard, Clean Links, Dimmer, Signal's navigator getter) and to let declarativeNetRequest rules match websites. Requested only from a user click on "Grant site access" in the popup or Field Manual using chrome.permissions.request, never on install. Declared as optional_host_permissions in the production manifest. Users can revoke access at any time from the Field Manual or Chrome's extension settings; revoking clears all dynamic rules and content-script registrations immediately.
```

### Minimum Chrome version

`minimum_chrome_version` is `120`. Reason (use if the dashboard asks):

```text
Chrome 120 is the minimum baseline for the Manifest V3 APIs this build targets and is tested against: dynamic content-script registration via chrome.scripting, declarativeNetRequest dynamic rules (queryTransform, modifyHeaders, upgradeScheme), chrome.storage.session and optional host permissions requested from a user gesture.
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
Observer Guard performs all processing on the user's device and transmits no data. It has no server, no analytics, no telemetry and no runtime network requests. Local storage holds only the user's settings and checklist (chrome.storage.local). Per-tab Field Notes (document ID, current page URL, and local counters) live in memory-only chrome.storage.session, are replaced on navigation, and are deleted on tab close and session end. Website URLs, link hrefs, canvas pixels and headers are processed locally to provide the protection the user enabled and are never sent to the developer or any third party. Optional host access is requested only on a user click and is revocable.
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
1. Install. The Field Manual (options.html) opens on install. In the production manifest, network access is optional_host_permissions; no host access is granted at install. The popup shows a "Site access off" banner until access is granted.
2. To grant site access: in the Field Manual section "03 / PERMISSIONS", click "Grant site access" (or the same button in the popup banner) and accept Chrome's prompt. The prompt is native to Chrome and must be clicked in a normal browser window; it cannot be auto-accepted by reviewer tooling.
3. To revoke: click "Turn off site access" in the Field Manual. Dynamic rules and content-script registrations clear immediately and the popup banner returns.

QUICK CHECKS (after granting site access)
- Clean Links: visit https://example.com/?utm_source=observer_guard_review&keep=1 — the address should become https://example.com/?keep=1 (utm_source removed, functional param kept). Open the popup: the clean-link preview offers Copy clean link, and Field Notes -> 02 / Links reports the cleaned address update and parameter name.
- Signal: open DevTools -> Network and reload any page; the main document request has the request header Sec-GPC: 1. In the page console, navigator.globalPrivacyControl returns true. Reload with a third-party request and observe its Referer header removed. Allowlist a host for Signal in the Field Manual -> 02 / MODULES to see the getter return false and headers left alone on that host.
- Canvas Guard: on a normal https page, open DevTools console and run:
    const c = document.createElement('canvas'); c.width = 32; c.height = 32; const x = c.getContext('2d', {willReadFrequently:true}); x.fillStyle = '#ff0000'; x.fillRect(0,0,32,32); Array.from(x.getImageData(0,0,32,32).data.slice(0,40)).join(',')
  With Canvas Guard on, up to 10 pixels differ from pure red (255,0,0) by 1-3 per RGB channel and alpha stays 255. Repeating the read in the same page returns identical values. Allowlist the host for Canvas Guard and reload: values are pure red (255,0,0). Open the popup -> Field Notes shows canvas readbacks noised.
- HTTPS Upgrade: set the Field Manual/posture aside; visit http://example.com (top-level) with HTTPS Upgrade on; the navigation upgrades to https://example.com. Local hosts such as http://localhost or http://192.168.1.1 are intentionally not upgraded.
- Dimmer: off by default. Open the popup and switch 04 / Dimmer on (or turn it on in the Field Manual); the page dims with a click-through overlay. The strength slider runs 5-70, default 35. Links remain clickable. Dimmer does not inject inside iframes.
- Clean Links extras: page anchors are cleaned on load and on DOM changes (utm_* and the listed click IDs are removed; ping attributes are dropped). https://www.google.com/amp/s/example.com/story/amp unwraps to https://example.com/story/amp. history.pushState in the console with ?utm_source=x is cleaned in the address bar.
- Popup: shows the active host, five module rows with statuses (ACTIVE / OFF / OFF HERE / NO SITE), per-site "Disable here" / "Enable here" actions, Signal sub-toggles, Dimmer slider, Copy clean link, and the collapsible Field Notes drawer.
- Field Manual: section 01 POSTURE is a local manual checklist (0 / 5 marked done). Section 02 MODULES toggles modules and per-module site allowlists. Section 03 PERMISSIONS explains each permission. Section 04 FIELD NOTES explains the drawer. Section 05 ABOUT lists limits and licenses.
- No telemetry or remote requests: extension pages load only packaged files; no remote font/CSS/JS/analytics traffic is generated.

NOTES
- Every module is disabled by Chrome on chrome:// and browser-internal pages.
- Local and private hosts are deliberately excluded from HTTPS Upgrade.
- No tracker blocklist is included; Observer Guard is not a content blocker.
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
| 2 | Field Manual hero + `01 / POSTURE` checklist | "Nothing follows you out. Turn Chrome's own locks with the posture checklist." |
| 3 | Field Manual `02 / MODULES` cards with a populated allowlist chip | "Five small guards. Turn any one off, or exempt a site per module." |
| 4 | Field Manual `03 / PERMISSIONS` with site access granted and the permission list | "Access you can take back. Optional site access, requested only on your click." |
| 5 | Field Manual `04 / FIELD NOTES` + `05 / ABOUT` limits/colophon | "Honest limits, bundled fonts, no telemetry." |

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
- [ ] `npm test` passes (138 unit tests, 8 files).
- [ ] `npm run test:e2e` passes (42 tests, 9 specs; rebuilds both bundles).
- [ ] `npm run build` succeeds and `.output/chrome-mv3/manifest.json` shows: `manifest_version: 3`, `name: "Observer Guard"`, `short_name: "Observer"`, `version: "0.1.2"`, `permissions: ["storage","scripting","declarativeNetRequest","activeTab"]`, `optional_host_permissions: ["http://*/*","https://*/*"]`, no `host_permissions`, no `content_scripts`, `minimum_chrome_version: "120"`, `action.default_popup: "popup.html"`, `options_ui: {open_in_tab: true, page: "options.html"}`.
- [ ] `npm run zip` produces `.output/observer-guard-0.1.2-chrome.zip` (about 235 KB) and the archive contains only bundled files (no source map, tests, docs or `.output-e2e`).
- [ ] Upload the zip (not the folder); confirm the dashboard parses version `0.1.2` and lists the permissions above.
- [ ] Fill every listing field from sections 1–6; summary is 107 characters (limit 132).
- [ ] Upload store icon (128×128), at least one screenshot (1280×800), and optional promo tiles from section 9.
- [ ] Paste reviewer notes from section 8.
- [ ] Confirm visibility Public, all regions, free.
- [ ] After approval: replace the store URL placeholder in `README.md` and, if desired, add it to the Field Manual About section.

---

## 11. Version notes / "What's new"

Release v0.1.2 (build `2026.12 / v0.1.2`):

- Hardened page-world wrappers to use plain non-constructable functions without touching `Function.prototype.toString`, sanitized `Error.stack` against `chrome-extension://` leaks, prevented premultiplied-alpha noise erasure on transparent 2D/WebGL canvases with subtler ±1 edge-preferred noise and reused scratch buffers, covered cross-realm `Uint8Array` views in WebGL `readPixels`, and added WebRTC IP-leak guidance to the Posture checklist.
- Canvas Guard (2D + OffscreenCanvas + WebGL `readPixels` readback noise, deterministic per document).
- Clean Links (105 tracking parameters + prefixes, ping removal, AMP unwrap, SPA history cleanup).
- HTTPS Upgrade (top-level navigations, local/private exclusions).
- Dimmer (opt-in, 5–70 strength, top-frame click-through overlay).
- Signal (`Sec-GPC: 1`, `navigator.globalPrivacyControl`, third-party Referer trimming).
- Field Manual onboarding with posture checklist and per-module allowlists.
- Field Notes popup drawer (memory-only per-tab notes).
- Optional host access, no telemetry, no remote code, no runtime network requests.

---

## 12. Post-publish follow-ups

- Add the Chrome Web Store item URL to `README.md` (and optionally the Field Manual About copy; bump build stamp/version when changing the UI).
- Tag the repository release `v0.1.2` and attach `.output/observer-guard-0.1.2-chrome.zip`.
- Watch the support issue tracker for permission or site-compatibility reports; allowlists are the first-line workaround.
- Any future network feature or data collection would require updating `PRIVACY.md`, the dashboard privacy disclosures, and this file before shipping; v0.1.2 has none.
