# Observer Guard

**Observer OS / Guard — build 2026.12 / v0.1.2**

Observer Guard is a small, stubborn Manifest V3 extension for Chrome that sits between your browser and the tracking economy. It adds noise to canvas readbacks, strips known tracking parameters from links and addresses, nudges plain `http` navigations toward HTTPS, sends Global Privacy Control (with optional third-party Referer trimming), and can dim bright pages at night. Everything runs locally inside the browser: no account, no analytics, no telemetry, no remote code, no runtime network requests.

- **Privacy policy:** [PRIVACY.md](PRIVACY.md)
- **Chrome Web Store listing pack:** [STORE_LISTING.md](STORE_LISTING.md)
- **Code license:** [MIT](LICENSE)
- **Fonts:** Fraunces and Archivo under the SIL Open Font License 1.1; Departure Mono under the MIT License. License texts ship in `public/fonts/` and in the packaged extension under `fonts/`.

## Modules

| # | Module | Default | What it does | Per-site allowlist |
| - | ------ | ------- | ------------ | ------------------ |
| 01 | Canvas Guard | On | Perturbs up to 4 distinct visible/edge pixels (±1 per RGB channel, alpha untouched) in `CanvasRenderingContext2D.getImageData`, `HTMLCanvasElement.toDataURL` / `toBlob` (on a detached copy), `OffscreenCanvasRenderingContext2D.getImageData`, `OffscreenCanvas.convertToBlob`, and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA, RGB and LUMINANCE_ALPHA client buffers. Noise is deterministic per document, so repeat readbacks stay consistent. Displayed pixels are never changed. | Skips both page scripts; native canvas behavior remains. |
| 02 | Clean Links | On | Removes 105 exact tracking parameters plus `utm_`, `mtm_`, `pk_`, `hsa_`, `matomo_` and `_gac_` prefixes; unwraps Google AMP viewer and AMP cache URLs; strips link `ping` auditing attributes; cleans the address bar, SPA `history.pushState` / `replaceState` calls (same-origin only) and DOM mutations. | Removes DNR redirect exclusions and `excludeMatches` from page scripts. |
| 03 | HTTPS Upgrade | On | Upgrades top-level `http://` navigations to HTTPS with `upgradeScheme`, skipping local and private hosts (localhost, loopback, RFC 1918 ranges, link-local, CGNAT, `.local`, `.internal`, `.home.arpa`, single-label hosts and more). | Excludes the host from the upgrade rule; local/private exclusions still apply. |
| 04 | Dimmer | Off | Top-frame-only click-through overlay in an open shadow root, opacity `level / 100`, level 5–70 (default 35). A comfort tool, not a privacy control. | Page script is excluded on allowlisted hosts. |
| 05 | Signal | On | Sends `Sec-GPC: 1` on requests, defines `navigator.globalPrivacyControl === true` in page scripts, and removes the `Referer` header from third-party requests. GPC and Trim Referrer can be toggled separately. | Excludes the host as initiator and request domain for both rules, and skips the page getter. |

Defaults: Canvas Guard, Clean Links, HTTPS Upgrade and Signal are on. Dimmer is off. Signal's GPC and Trim Referer sub-toggles are on. Settings live in `chrome.storage.local` only; nothing syncs to an account.

### Deliberately out of scope for v0.1.2

Link destination preview, Fingerprint+ (audio farbling and broader WebGL spoofing beyond `readPixels`), cookie-banner rejection, link-bypass scripts, video downloading, tracker domain blocklists, clear-on-exit automation, remote rule fetching, telemetry/analytics, and any remote code. Observer Guard is not a content blocker; pair it with the tracker blocker you already trust.

## Install

### From the Chrome Web Store

Store listing URL: _placeholder — add after review_ (`https://chromewebstore.google.com/detail/...`).

### From a release build

1. Run `npm install` and `npm run build` (or download and unzip the release archive).
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `.output/chrome-mv3`.
3. On first install the Field Manual (`options.html`) opens. Site access is **optional** and is not requested on install: press **Grant site access** in the Field Manual or in the popup banner and accept Chrome's prompt.
4. Until site access is granted, Observer Guard stays idle: no scripts are registered, no network rules are applied, and no page data is read.

Production bundles declare `optional_host_permissions: ["http://*/*", "https://*/*"]` and never `host_permissions`. Site access can be revoked at any time from the Field Manual or Chrome's extension settings; revoking it unregisters page scripts and clears the dynamic network rules immediately.

## Using it

- **Toolbar popup** (356px): current site host, module rows `01 / CANVAS` … `05 / SIGNAL` with global switches and per-site **Disable here / Enable here** actions, Signal sub-toggles, Dimmer strength slider, a clean-link preview with copy, the collapsible **Field Notes** drawer, and a compact **Field Manual ↗** button that opens `options.html`. Changing a site exemption for a page-script module shows an inline **Reload tab** prompt.
- **Field Manual** (`options.html`): editorial onboarding with five numbered sections — `01 / POSTURE`, `02 / MODULES`, `03 / PERMISSIONS`, `04 / FIELD NOTES`, `05 / ABOUT`. Posture is a manual checklist for native Chrome privacy settings (HTTPS-First, Safe Browsing, third-party cookies, Ad privacy, clear-on-exit and WebRTC IP leaks); Observer Guard never reads or flips Chrome settings. Section 04 also has an opt-in **Show event count on toolbar icon** toggle (off by default) for a per-tab badge with the current Field Notes total, capped at `999+`.
- **Field Notes:** per-tab counters for canvas readbacks noised, links cleaned, ping attributes removed, address updates cleaned, AMP links unwrapped, and removed tracking-parameter names, plus status lines for network-level modules. Notes come from the top frame only and live in `chrome.storage.session` under `og.notes.<tabId>`: replaced when the tab navigates to a new document, removed when the tab closes, and cleared when the browser session ends. They never touch disk or a network.
- **Allowlists:** per-module host lists (`settings.allowlist[module]`). A rule covers the exact host and its subdomains; IPs and single-label hosts match only themselves. Hostnames are validated DNS labels (no ports, paths, credentials or whitespace).

## Privacy and permissions

| Permission | Why it is needed |
| ---------- | ---------------- |
| `storage` | Saves module toggles, Dimmer level, per-module allowlists and the posture checklist in `chrome.storage.local`; keeps per-tab Field Notes in memory-only `chrome.storage.session`. |
| `scripting` | Registers/unregisters the page scripts for whichever modules are enabled, with `world: "MAIN"` / `"ISOLATED"` at `document_start`, and `excludeMatches` for allowlisted hosts. |
| `declarativeNetRequest` | Installs dynamic rules for Clean Links redirects, HTTPS upgrades/local exclusions, and Signal's header changes, reconciled on settings and host-permission changes. |
| `activeTab` | Lets the popup read the active tab's URL and title (for the site host and clean-link preview) without a persistent `tabs` permission. |
| `optional_host_permissions` (`http://*/*`, `https://*/*`) | Required to inject page scripts and apply network rules on websites. Requested only from a click on **Grant site access**, never on install; revocable at any time. |

Not requested: `tabs`, `webRequest`, `downloads`, `history`, `cookies`, `management`, `debugger` and `declarativeNetRequestFeedback`. There are no remote scripts, remote fonts, remote rule lists, analytics, telemetry, accounts or runtime network requests. See [PRIVACY.md](PRIVACY.md) for the full policy and [STORE_LISTING.md](STORE_LISTING.md) for the permission justifications submitted with the store listing.

## Development

Requirements: Node.js 20+ (built and verified on Node 26.13.1) and npm. For the end-to-end suite, a Playwright Chromium install (`npx playwright install chromium`).

```sh
npm install            # also runs `wxt prepare`
npm run dev            # WXT dev mode with hot reload
npm run build          # production bundle -> .output/chrome-mv3
npm run zip            # store archive -> .output/observer-guard-0.1.2-chrome.zip
npm run icons          # regenerate public/icon/{16,32,48,128}.png from assets/icon.svg
npm run typecheck      # tsc --noEmit
npm test               # Vitest unit suite
npm run test:e2e       # Playwright end-to-end suite
```

Build identity is fixed in `wxt.config.ts` (`name: "Observer Guard"`, `short_name: "Observer"`, `version: "0.1.2"`, build stamp `2026.12 / v0.1.2`, `homepage_url: "https://crvzs.xyz"`). The `__BUILD_STAMP__` Vite define feeds the popup and Field Manual footers. `minimum_chrome_version` is `120`.

### Architecture

```
entrypoints/
  background.ts          Install/startup/onMessage host; reconciles rules + scripts
  canvas-main.ts         MAIN world: canvas/WebGL monkeypatches, deterministic pixel noise
  canvas-isolated.ts     ISOLATED world: batches read counts via postMessage channel
  links-main.ts          MAIN world: History.prototype.pushState/replaceState guard
  links-isolated.ts      ISOLATED world: anchor/ping/DOM/AMP/address cleanup, notes
  dimmer.ts              ISOLATED world: top-frame click-through overlay
  signal-main.ts         MAIN world: navigator.globalPrivacyControl getter
  popup/                 Plain TS popup UI + styles
  options/               Plain TS Field Manual UI + styles
src/
  background/            badge.ts (toolbar badge formatting), notes.ts (Field Notes
                         queue + event total), registrations.ts, sync.ts
  core/                  settings model/store, allowlist, urls, permissions, messages
  modules/               dnr helpers, registry, links/params, per-module rules
  page/                  native.ts (native-looking MAIN-world patches), pixels.ts
                         (deterministic 2D + WebGL readback perturbation)
  popup/model.ts         Pure status/label logic shared with unit tests
  styles/                Observer OS tokens (dark-only #080a08, sodium, verdigris,
                         blood, rain, rainbow rule) and shared UI primitives
  ui/                    dom, clipboard, toggle helpers
public/
  fonts/                 Bundled WOFF2 files + license texts
  icon/                  Generated PNG icons
assets/icon.svg          OG monogram source
scripts/generate-icons.mjs
tests/unit/              138 Vitest tests across 8 files
tests/e2e/               42 Playwright tests across 9 specs + local HTTP(S) fixtures
```

Content scripts are emitted as WXT **unlisted scripts** at the extension root (`canvas-main.js`, `canvas-isolated.js`, `links-main.js`, `links-isolated.js`, `dimmer.js`, `signal-main.js`). The manifest has no static `content_scripts`; `src/background/registrations.ts` registers them manually with `chrome.scripting.registerContentScripts` and `persistAcrossSessions: true`:

| Registration ID | File(s) | World | Frames | Notes |
| --------------- | ------- | ----- | ------ | ----- |
| `og-canvas-main` | `canvas-main.js` | `MAIN` | all frames (`allFrames: true`) | Patches canvases in every frame; skipped on allowlisted hosts. |
| `og-canvas-isolated` | `canvas-isolated.js` | `ISOLATED` | all frames (`allFrames: true`) | Exits immediately in subframes; batches read counts and reports `pageStart` in the top frame. |
| `og-links-main` | `links-main.js` | `MAIN` | all frames (`allFrames: true`) | Patches same-origin `pushState` / `replaceState` per frame. |
| `og-links-isolated` | `links-isolated.js` | `ISOLATED` | all frames (`allFrames: true`) | Cleans anchors in every frame; top-frame-only AMP unwrap, address cleanup, SPA notes and URL polling. |
| `og-dimmer` | `dimmer.js` | `ISOLATED` | top frame only (`allFrames: false`) | `<og-dimmer>` host with open shadow root; no overlay in iframes. |
| `og-signal-main` | `signal-main.js` | `MAIN` | all frames (`allFrames: true`) | Registered only when Signal is on and the GPC sub-toggle is on; defines `navigator.globalPrivacyControl` getter. |

All run at `document_start`. Allowlisted modules stay registered with `excludeMatches` (for example `*://*.example.com/*` and `*://example.com/*`; single-label hosts and IPs get exact patterns only). Modules that are off are not registered at all. When site access is not granted, every registration and dynamic rule is cleared and the popup shows a permission banner until access is granted.

Background reconciliation (`src/background/sync.ts`) is serialized via `scheduleReconcile()` and runs on install, startup, permission add/remove and settings storage changes. It reconciles dynamic DNR rules, content-script registrations, script-allowlist state and toolbar badges (clearing them when the badge setting is off or site access is revoked).

### Dynamic network rules

| Rule ID | Module | Priority | Action | Match |
| ------- | ------ | -------- | ------ | ----- |
| `1001` | Clean Links | 10 | `redirect` with `queryTransform.removeParams` (105 exact keys) | `urlFilter: "\|https://"`, `main_frame` + `sub_frame`, allowlist excluded as initiator/request domains |
| `2001` | HTTPS Upgrade | 10 | `upgradeScheme` (`http` → `https`) | `urlFilter: "\|http://"`, `main_frame`, allowlist excluded |
| `2010`–`2021` | HTTPS Upgrade | 20 | `allow` (one split rule per local/private pattern) | Keeps local/private hosts on `http`; split to stay under Chrome's 2 KB compiled-regex limit |
| `3001` | Signal | 100 | `modifyHeaders`: set request header `Sec-GPC: 1` | All supported resource types, allowlist excluded |
| `3002` | Signal | 100 | `modifyHeaders`: remove request header `referer` | `domainType: "thirdParty"`, allowlist excluded |

Signal's priority 100 sits above the local/private allow rules (20), so GPC and Referer trimming still apply on localhost and LAN pages. Clean Links' DNR redirect handles top-level `https` navigations; the page scripts additionally clean anchors, SPA history calls and the address bar on `http` pages (where DNR's `|https://` redirect filter does not match).

### Testing

```sh
npm run typecheck   # clean
npm test            # 138 unit tests, 8 files
npm run test:e2e    # 42 Playwright tests, 9 specs, 1 worker
```

- **Unit tests** (`tests/unit/`) cover URL cleaning and AMP unwrapping, allowlist normalization/matching, settings normalization, DNR rule shapes, content-script registrations, popup status logic, badge formatting/event totals and the extracted 2D/WebGL pixel perturbation helpers (RGBA, RGB, LUMINANCE_ALPHA, `dstOffset`, bounds, determinism).
- **End-to-end tests** (`tests/e2e/`) launch real Chromium with the built extension against local HTTP and HTTPS test servers on `127.0.0.1` (ephemeral ports) with a fixture certificate whose SANs cover `localhost`, `*.localhost`, `ogtest.test`, `*.ogtest.test`, `google.com`, `www.google.com`, `*.google.com`, `*.cdn.ampproject.org`, `intranet` and `127.0.0.1`. `--host-resolver-rules` maps those names to loopback so no external network is required.
  - `global-setup.ts` builds two bundles: the **production** bundle (optional host permissions, verified by `prod.spec.ts`) and a **test-only** bundle with `OG_E2E_HOST_ACCESS=1` that declares host access as required so granted behavior can be exercised without clicking Chrome's native permission prompt. The E2E bundle is written to `.output-e2e/` and is never shipped.
  - Coverage: Canvas noise/determinism/tainted-canvas errors/OffscreenCanvas/WebGL `readPixels`/allowlists; Clean Links DOM, SPA history, AMP viewer/cache unwrap, allowlists; Dimmer overlay, click-through, live settings, iframes; Signal headers/getter/sub-toggles/allowlists; DNR redirects, HTTPS upgrade/exclusions, rule reconciliation; popup flows (Field Manual shortcut, reload prompt, Field Notes); toolbar badge toggle, updates, clears and persistence; Field Manual persistence, validation, focus/selection retention; production manifest, bundled assets, ungranted UX and zero remote requests from extension pages.
  - `sharp` decodes PNG output to verify noise pixels and bounds.

## Known limitations of v0.1.2

- **Canvas Guard** perturbs 2D and OffscreenCanvas readbacks, HTML canvas `toDataURL`/`toBlob`, and WebGL/WebGL2 `readPixels` for `UNSIGNED_BYTE` RGBA, RGB and LUMINANCE_ALPHA client buffers. Other WebGL formats/types (single-channel/depth, float/half-float, WebGL2 PBO offset reads) are left untouched so GPGPU and WebGL apps keep working, and a script running before page load can still observe pixels on screen. Tainted-canvas `SecurityError` behavior is preserved and failed reads are not counted.
- **Signal** adds `Sec-GPC: 1` to requests and defines `navigator.globalPrivacyControl` in pages. Workers receive the header but their `navigator` object is not patched. The extension does not attempt to enforce GPC requests legally; it only sends the signal.
- **HTTPS Upgrade** acts on top-level `http://` navigations only, skips local and private hosts, and cannot match the reach of Chrome's built-in HTTPS-First. Use the Posture checklist for the stronger native setting.
- **Clean Links** removes known parameters from `https` top-level navigations, cleans page links and SPA addresses on all enabled sites, removes `ping` attributes, and unwraps AMP viewer/cache URLs. It does not rewrite redirects that hide their destination behind a first-party click tracker, and DNR parameter removal applies to `https` navigations only. Tracking parameters not on the list are left intact, and functional parameters are deliberately preserved.
- **Dimmer** is a comfort tool for bright pages, not a privacy control. Every module is off on `chrome://` and other browser-internal pages by Chrome policy.
- **Field Notes** count only the top frame. Network-level modules (HTTPS, Signal, Dimmer) show status rather than invented per-tab counters, because MV3 offers no honest way to count them without debugger permissions.

## Release checklist

1. `npm run typecheck && npm test && npm run test:e2e && npm run build && npm run zip`.
2. Verify `.output/chrome-mv3/manifest.json`: MV3, optional host permissions only, permissions `storage`, `scripting`, `declarativeNetRequest`, `activeTab`, no static `content_scripts`, `minimum_chrome_version: "120"`.
3. Publish [PRIVACY.md](PRIVACY.md) at the public privacy URL (recommended: `https://crvzs.xyz/observer-guard/privacy`) and fill the remaining placeholders in [STORE_LISTING.md](STORE_LISTING.md).
4. Upload `.output/observer-guard-0.1.2-chrome.zip` with listing copy, permission justifications, screenshots and promo tiles as described in [STORE_LISTING.md](STORE_LISTING.md).
5. After review, add the Chrome Web Store URL to this README and the Field Manual link if desired.

## License

MIT © 2026 Crvzs. Bundled font licenses: see `public/fonts/`.
