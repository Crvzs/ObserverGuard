import '../../src/styles/tokens.css';
import '../../src/styles/ui.css';
import './style.css';
import { browser } from 'wxt/browser';
import {
  addAllowlistHost,
  removeMatchingAllowlistHost,
} from '../../src/core/allowlist';
import { copyText } from '../../src/ui/clipboard';
import { el, clear } from '../../src/ui/dom';
import { MSG, type SyncResponse } from '../../src/core/messages';
import { hasSiteAccess, requestSiteAccess } from '../../src/core/permissions';
import { loadSettings, onSettingsChanged, updateSettings } from '../../src/core/settings';
import type { ModuleId, Settings } from '../../src/core/settings-model';
import { cleanUrl } from '../../src/core/urls';
import { notesKey, readTabNotes, totalTabEvents, type TabNotes } from '../../src/background/notes';
import {
  describeModuleStatus,
  displayHost,
  formatParamSummary,
  hostnameOf,
  isAllowlistedFor,
  pageInfoFromTab,
  type PageInfo,
} from '../../src/popup/model';
import { MODULE_ORDER, type ModuleMeta } from '../../src/modules/registry';
import { createToggle } from '../../src/ui/toggle';

const app = document.getElementById('app');
if (!app) throw new Error('Popup root is missing.');

interface PopupState {
  settings: Settings;
  hasAccess: boolean;
  tab: PageInfo;
  notes: TabNotes | null;
  notesMatch: boolean;
  notesOpen: boolean;
  copyFeedback: { text: string; kind: 'idle' | 'ok' | 'error' };
  permissionFeedback: string;
  /** Module whose site exemption changed and needs a tab reload, if any. */
  reloadPrompt: ModuleId | null;
  focusKey: string | null;
}

let state: PopupState | null = null;
let draggingRange = false;
let pendingNotesRender = false;

function comparableUrl(raw: string, extraParams: readonly string[]): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const result = cleanUrl(parsed.href, { amp: false, redirects: true, extraParams });
    const cleaned = new URL(result.changed ? result.url : parsed.href);
    return `${cleaned.origin}${cleaned.pathname}${cleaned.search}`;
  } catch {
    return null;
  }
}

function samePageUrl(
  a: string | null | undefined,
  b: string | null | undefined,
  extraParams: readonly string[],
): boolean {
  if (!a || !b) return false;
  const ca = comparableUrl(a, extraParams);
  const cb = comparableUrl(b, extraParams);
  return ca !== null && ca === cb;
}

async function getActiveTab(): Promise<PageInfo> {
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    return pageInfoFromTab(tabs[0] ?? null);
  } catch {
    return pageInfoFromTab(null);
  }
}

async function requestSync(): Promise<SyncResponse | null> {
  try {
    return (await browser.runtime.sendMessage({ type: MSG.sync })) as SyncResponse;
  } catch {
    return null;
  }
}

async function loadNotes(
  tab: PageInfo,
  extraParams: readonly string[],
): Promise<{ notes: TabNotes | null; match: boolean }> {
  if (!tab.isWeb || tab.tabId === null) return { notes: null, match: false };
  const notes = await readTabNotes(tab.tabId);
  if (!notes) return { notes: null, match: false };
  return { notes, match: samePageUrl(notes.url, tab.url, extraParams) };
}

async function refreshNotes(): Promise<void> {
  if (!state) return;
  const result = await loadNotes(state.tab, state.settings.modules.links.customParams);
  state.notes = result.notes;
  state.notesMatch = result.match;
}

function totalEvents(s: PopupState): number {
  if (!s.notesMatch || !s.notes) return 0;
  return totalTabEvents(s.notes);
}

function persist(mutator: (draft: Settings) => void, afterSave?: () => void): Promise<void> {
  return (async () => {
    if (!state) return;
    try {
      const next = await updateSettings(mutator);
      state.settings = next;
      afterSave?.();
      await refreshNotes();
      render();
    } catch (error) {
      console.error('[Observer Guard] Could not save settings.', error);
    }
  })();
}

/** Modules whose page scripts only change after a reload, not via live settings. */
function exemptionNeedsReload(id: ModuleId, action: 'exempt' | 'restore'): boolean {
  switch (id) {
    case 'canvas':
    case 'links':
    case 'signal':
      return true;
    case 'dimmer':
      // Dimmer removes its overlay live, but needs a reload to come back.
      return action === 'restore';
    case 'https':
      // HTTPS Upgrade is DNR-only.
      return false;
  }
}

function toggleSiteExemption(meta: ModuleMeta): void {
  if (!state || !state.tab.host) return;
  const host = state.tab.host;
  state.focusKey = `site-${meta.id}`;
  const allowed = isAllowlistedFor(state.settings, meta.id, host);
  const action = allowed ? 'restore' : 'exempt';
  void persist(
    (draft) => {
      if (allowed) {
        removeMatchingAllowlistHost(draft.allowlist, meta.id, host);
      } else {
        addAllowlistHost(draft.allowlist, meta.id, host);
      }
    },
    () => {
      if (!state || !state.tab.isWeb || state.tab.tabId === null) return;
      if (exemptionNeedsReload(meta.id, action)) state.reloadPrompt = meta.id;
    },
  );
}

function setFocusKey(key: string): void {
  if (state) state.focusKey = key;
}

function moduleHasSubcontrols(id: ModuleId): boolean {
  return id === 'signal' || id === 'dimmer';
}

function renderModule(meta: ModuleMeta, s: PopupState): HTMLElement {
  const status = describeModuleStatus(s.settings, meta.id, s.tab.host, s.hasAccess);
  const moduleSettings = s.settings.modules[meta.id];

  const root = el('article', `og-module og-module--${status.kind}`);
  root.dataset.module = meta.id;
  root.dataset.status = status.kind;

  const head = el('div', 'og-module-head');
  const idBox = el('div', 'og-module-id');
  idBox.append(
    el('span', 'mono og-module-num', `${meta.number} / ${meta.label}`),
    el('h2', 'og-module-title', meta.title),
  );

  const toggleKey = `toggle-${meta.id}`;
  const toggle = createToggle({
    checked: moduleSettings.enabled,
    label: `Enable ${meta.title} on all sites`,
    id: `toggle-${meta.id}`,
    focusKey: toggleKey,
    onChange: (next) => {
      setFocusKey(toggleKey);
      void persist((draft) => {
        draft.modules[meta.id].enabled = next;
      });
    },
  });
  head.append(idBox, toggle);
  root.append(head);

  root.append(el('p', 'og-module-blurb', meta.siteBlurb));

  const metaRow = el('div', 'og-module-meta');
  const statusEl = el('span', `og-status og-status--${status.kind}`);
  statusEl.dataset.role = 'status';
  const dot = el('i', 'og-dot');
  dot.setAttribute('aria-hidden', 'true');
  statusEl.append(dot, document.createTextNode(status.label));
  metaRow.append(statusEl);

  if (status.siteAction && s.tab.host) {
    const action = status.siteAction;
    const siteBtn = el(
      'button',
      'og-btn og-btn--small og-site-btn',
      action === 'restore' ? 'Enable here' : 'Disable here',
    );
    siteBtn.type = 'button';
    siteBtn.dataset.focus = `site-${meta.id}`;
    siteBtn.setAttribute(
      'aria-label',
      `${action === 'restore' ? 'Enable' : 'Disable'} ${meta.title} on ${displayHost(s.tab.host)}`,
    );
    siteBtn.addEventListener('click', () => toggleSiteExemption(meta));
    metaRow.append(siteBtn);
  }
  root.append(metaRow);

  if (moduleHasSubcontrols(meta.id)) {
    const sub = el('div', 'og-subrow');
    if (meta.id === 'signal') {
      const gpcOff = !s.settings.modules.signal.enabled;
      const gpcLabel = el('label', `og-check${gpcOff ? ' is-disabled' : ''}`);
      const gpcInput = document.createElement('input');
      gpcInput.type = 'checkbox';
      gpcInput.checked = s.settings.modules.signal.gpc;
      gpcInput.disabled = gpcOff;
      gpcInput.dataset.focus = 'signal-gpc';
      gpcInput.setAttribute('aria-label', 'Send Global Privacy Control signal');
      gpcInput.title = 'Send Sec-GPC: 1 and set navigator.globalPrivacyControl to true.';
      gpcInput.addEventListener('change', () => {
        setFocusKey('signal-gpc');
        const value = gpcInput.checked;
        void persist((draft) => {
          draft.modules.signal.gpc = value;
        });
      });
      gpcLabel.append(gpcInput, document.createTextNode('GPC signal'));

      const refLabel = el('label', `og-check${gpcOff ? ' is-disabled' : ''}`);
      const refInput = document.createElement('input');
      refInput.type = 'checkbox';
      refInput.checked = s.settings.modules.signal.trimReferrer;
      refInput.disabled = gpcOff;
      refInput.dataset.focus = 'signal-referrer';
      refInput.setAttribute('aria-label', 'Remove Referer from third-party requests');
      refInput.title = 'Remove the Referer header from third-party requests.';
      refInput.addEventListener('change', () => {
        setFocusKey('signal-referrer');
        const value = refInput.checked;
        void persist((draft) => {
          draft.modules.signal.trimReferrer = value;
        });
      });
      refLabel.append(refInput, document.createTextNode('Trim referrer'));
      sub.append(gpcLabel, refLabel);
    }

    if (meta.id === 'dimmer') {
      const row = el('div', 'og-range-row');
      const label = el('label', '', 'Dim');
      label.htmlFor = 'dimmer-level';
      const range = document.createElement('input');
      range.type = 'range';
      range.id = 'dimmer-level';
      range.min = '5';
      range.max = '70';
      range.step = '1';
      range.value = String(s.settings.modules.dimmer.level);
      range.disabled = !s.settings.modules.dimmer.enabled;
      range.dataset.focus = 'dimmer-level';
      range.setAttribute('aria-label', 'Dimmer strength in percent');
      const output = el('output', 'og-range-value', `${s.settings.modules.dimmer.level}%`);
      output.htmlFor = 'dimmer-level';
      range.addEventListener('pointerdown', () => {
        draggingRange = true;
      });
      const finishDrag = (): void => {
        if (!draggingRange) return;
        draggingRange = false;
        if (pendingNotesRender) {
          pendingNotesRender = false;
          void refreshNotes().then(render);
        }
      };
      range.addEventListener('pointerup', finishDrag);
      range.addEventListener('pointercancel', finishDrag);
      range.addEventListener('input', () => {
        const value = Number(range.value);
        if (state) state.settings.modules.dimmer.level = value;
        output.textContent = `${value}%`;
      });
      range.addEventListener('change', () => {
        setFocusKey('dimmer-level');
        const value = Number(range.value);
        void persist((draft) => {
          draft.modules.dimmer.level = value;
        });
      });
      row.append(label, range, output);
      sub.append(row);
    }

    root.append(sub);
  }

  return root;
}

function addNoteGroup(parent: HTMLElement, label: string, value: string, detail?: string, accent = false): void {
  const group = el('div', 'og-note-group');
  group.append(el('span', 'og-note-label', label), el('span', 'og-note-value', value));
  if (detail) group.append(el('span', `og-note-detail${accent ? ' og-note-detail--accent' : ''}`, detail));
  parent.append(group);
}

function renderNotesDrawer(s: PopupState): HTMLElement {
  const drawer = el('div', 'og-notes-drawer');
  drawer.dataset.notesDrawer = '';

  if (!s.tab.isWeb) {
    drawer.append(el('p', 'og-note-empty', 'Open a website to read Field Notes for that page.'));
    return drawer;
  }

  if (!s.hasAccess) {
    drawer.append(
      el('p', 'og-note-empty', 'Grant site access and Observer Guard will start keeping notes for this page.'),
    );
    return drawer;
  }

  const notes = s.notesMatch ? s.notes : null;
  const canvasStatus = describeModuleStatus(s.settings, 'canvas', s.tab.host, s.hasAccess);
  const linksStatus = describeModuleStatus(s.settings, 'links', s.tab.host, s.hasAccess);
  const httpsStatus = describeModuleStatus(s.settings, 'https', s.tab.host, s.hasAccess);
  const dimmerStatus = describeModuleStatus(s.settings, 'dimmer', s.tab.host, s.hasAccess);
  const signalStatus = describeModuleStatus(s.settings, 'signal', s.tab.host, s.hasAccess);

  // 01 Canvas
  if (canvasStatus.kind === 'off' || canvasStatus.kind === 'allowed') {
    addNoteGroup(drawer, '01 / Canvas', canvasStatus.kind === 'allowed' ? 'Exempt on this site.' : 'Off everywhere.');
  } else {
    const reads = notes?.canvasReads ?? 0;
    addNoteGroup(
      drawer,
      '01 / Canvas',
      reads > 0 ? `${reads} canvas readback${reads === 1 ? '' : 's'} noised` : 'No canvas readbacks seen on this page.',
    );
  }

  // 02 Links
  if (linksStatus.kind === 'off' || linksStatus.kind === 'allowed') {
    addNoteGroup(drawer, '02 / Links', linksStatus.kind === 'allowed' ? 'Exempt on this site.' : 'Off everywhere.');
  } else if (notes) {
    const links = notes.links;
    const parts: string[] = [];
    if (links.linksCleaned > 0) parts.push(`${links.linksCleaned} link${links.linksCleaned === 1 ? '' : 's'} cleaned`);
    if (links.pingsRemoved > 0) parts.push(`${links.pingsRemoved} ping attribute${links.pingsRemoved === 1 ? '' : 's'} removed`);
    if (links.urlCleaned > 0) parts.push(`${links.urlCleaned} address update${links.urlCleaned === 1 ? '' : 's'} cleaned`);
    if (links.ampUnwrapped > 0) parts.push(`${links.ampUnwrapped} AMP link${links.ampUnwrapped === 1 ? '' : 's'} unwrapped`);
    if ((links.redirectsUnwrapped ?? 0) > 0) {
      const count = links.redirectsUnwrapped;
      parts.push(`${count} redirect${count === 1 ? '' : 's'} unwrapped`);
    }
    const paramSummary = formatParamSummary(links.params);
    if (parts.length === 0 && !paramSummary) {
      addNoteGroup(drawer, '02 / Links', 'No link cleanup seen on this page.');
    } else {
      addNoteGroup(
        drawer,
        '02 / Links',
        parts.length > 0 ? parts.join(' · ') : 'Tracking parameters stripped.',
        paramSummary ? `Params: ${paramSummary}` : undefined,
        true,
      );
    }
  } else {
    addNoteGroup(drawer, '02 / Links', 'No link cleanup seen on this page.');
  }

  // 03 HTTPS (network-level)
  addNoteGroup(
    drawer,
    '03 / HTTPS',
    httpsStatus.kind === 'active'
      ? 'Upgrading http pages to https. Local and private hosts are skipped.'
      : httpsStatus.kind === 'allowed'
        ? 'Exempt on this site.'
        : 'Not upgrading.',
    'Network rule · status shown, not per-page counts.',
  );

  // 04 Dimmer
  const dimmerOn = dimmerStatus.kind === 'active';
  addNoteGroup(
    drawer,
    '04 / Dimmer',
    dimmerOn
      ? `Dimming this page at ${s.settings.modules.dimmer.level}%.`
      : dimmerStatus.kind === 'allowed'
        ? 'Exempt on this site.'
        : 'Off.',
  );

  // 05 Signal (network-level)
  if (signalStatus.kind === 'active') {
    const gpc = s.settings.modules.signal.gpc;
    const ref = s.settings.modules.signal.trimReferrer;
    const bits: string[] = [];
    bits.push(gpc ? 'Sec-GPC sent + navigator.globalPrivacyControl' : 'GPC off');
    bits.push(ref ? 'third-party Referer removed' : 'Referer trimming off');
    addNoteGroup(drawer, '05 / Signal', bits.join(' · '), 'Network rule + page getter · status shown.');
  } else {
    addNoteGroup(
      drawer,
      '05 / Signal',
      signalStatus.kind === 'allowed' ? 'Exempt on this site.' : 'Off.',
    );
  }

  drawer.append(
    el(
      'p',
      'og-note-foot',
      'Page counts come from the top frame only. Memory-only for this tab; cleared on navigation, tab close or browser exit. Reload to apply site exemptions to page scripts.',
    ),
  );
  return drawer;
}

function renderPopup(s: PopupState): void {
  if (!app) return;
  clear(app);

  const root = el('div', 'og-popup');

  const header = el('header', 'og-header');
  const icon = document.createElement('img');
  icon.src = browser.runtime.getURL('/icon/32.png');
  icon.alt = '';
  icon.width = 32;
  icon.height = 32;
  const brand = el('div', 'og-brand');
  brand.append(el('span', 'og-name', 'Observer Guard'), el('span', 'kicker', 'Observer OS / Guard'));
  const manual = el('button', 'og-btn og-btn--small og-manual-btn', 'Field Manual ↗');
  manual.type = 'button';
  manual.dataset.openOptions = '';
  manual.dataset.focus = 'open-options';
  manual.setAttribute('aria-label', 'Open Field Manual');
  manual.addEventListener('click', () => {
    void handleOpenOptions();
  });
  header.append(icon, brand, manual);
  root.append(header, el('div', 'rainbow-rule'));

  if (!s.hasAccess) {
    const banner = el('aside', 'og-banner');
    banner.setAttribute('role', 'status');
    banner.dataset.permissionBanner = '';
    banner.append(el('span', 'kicker', 'Site access off'));
    banner.append(
      el(
        'p',
        '',
        'Observer Guard needs your permission to read and clean pages. Everything stays in this browser.',
      ),
    );
    const grant = el('button', 'og-btn og-btn--primary', 'Grant site access');
    grant.type = 'button';
    grant.dataset.focus = 'grant';
    grant.addEventListener('click', () => {
      void handleGrant();
    });
    banner.append(grant);
    if (s.permissionFeedback) {
      banner.append(el('p', 'og-banner-feedback', s.permissionFeedback));
    }
    root.append(banner);
  }

  const site = el('section', 'og-site');
  site.setAttribute('aria-label', 'Current site');
  site.append(el('span', 'mono', 'Current site'));
  const hostEl = el('span', `og-site-host${s.tab.isWeb ? '' : ' is-muted'}`, displayHost(s.tab.host));
  hostEl.dataset.siteHost = '';
  site.append(hostEl);
  root.append(site);

  const modules = el('section', 'og-modules');
  modules.setAttribute('aria-label', 'Modules');
  for (const meta of MODULE_ORDER) modules.append(renderModule(meta, s));
  root.append(modules);

  if (s.reloadPrompt) {
    const reloadBar = el('aside', 'og-reload');
    reloadBar.setAttribute('role', 'status');
    reloadBar.dataset.reloadPrompt = '';
    reloadBar.append(el('p', '', 'Reload this page to apply site exemption changes.'));
    const reloadBtn = el('button', 'og-btn og-btn--small og-reload-btn', 'Reload tab');
    reloadBtn.type = 'button';
    reloadBtn.dataset.reloadTab = '';
    reloadBtn.dataset.focus = 'reload-tab';
    reloadBtn.setAttribute('aria-label', 'Reload tab to apply site exemption changes');
    reloadBtn.addEventListener('click', () => {
      void handleReloadTab();
    });
    reloadBar.append(reloadBtn);
    root.append(reloadBar);
  }

  // Copy clean link
  const copySection = el('section', 'og-copy');
  const cleaned = s.tab.url
    ? cleanUrl(s.tab.url, {
        amp: true,
        redirects: true,
        extraParams: s.settings.modules.links.customParams,
      })
    : null;
  const cleanHref = s.tab.isWeb && s.tab.url && cleaned ? (cleaned.changed ? cleaned.url : s.tab.url) : '';
  const copyBtn = el('button', 'og-btn og-btn--accent', 'Copy clean link');
  copyBtn.type = 'button';
  copyBtn.dataset.copyClean = '';
  copyBtn.dataset.focus = 'copy';
  copyBtn.disabled = !s.tab.isWeb || !cleanHref;
  copyBtn.addEventListener('click', () => {
    void handleCopy(cleanHref, Boolean(cleaned && cleaned.changed));
  });
  copySection.append(copyBtn);
  if (cleanHref) {
    const prefix = cleaned && cleaned.changed ? 'Clean · ' : 'Already clean · ';
    const preview = el('p', 'og-copy-preview', `${prefix}${cleanHref}`);
    preview.title = cleanHref;
    preview.dataset.copyPreview = '';
    copySection.append(preview);
  }
  const feedback = el(
    'p',
    `og-copy-feedback${s.copyFeedback.kind === 'ok' ? ' is-ok' : s.copyFeedback.kind === 'error' ? ' is-error' : ''}`,
    s.copyFeedback.text || ' ',
  );
  feedback.setAttribute('aria-live', 'polite');
  feedback.dataset.copyFeedback = '';
  copySection.append(feedback);
  root.append(copySection);

  // Field Notes
  const notesSection = el('section', 'og-notes');
  const notesToggle = el('button', 'og-notes-toggle');
  notesToggle.type = 'button';
  notesToggle.dataset.notesToggle = '';
  notesToggle.dataset.focus = 'notes-toggle';
  notesToggle.setAttribute('aria-expanded', s.notesOpen ? 'true' : 'false');
  notesToggle.setAttribute('aria-controls', 'field-notes-drawer');
  const events = totalEvents(s);
  const summary = el('span', 'og-notes-summary', `${events} EVENT${events === 1 ? '' : 'S'}`);
  const chevron = el('span', 'og-notes-chevron', s.notesOpen ? '−' : '+');
  chevron.setAttribute('aria-hidden', 'true');
  notesToggle.append(el('span', 'kicker', 'Field Notes'), summary, chevron);
  notesToggle.addEventListener('click', () => {
    void openOrRefreshNotes();
  });
  notesSection.append(notesToggle);
  if (s.notesOpen) {
    const drawer = renderNotesDrawer(s);
    drawer.id = 'field-notes-drawer';
    notesSection.append(drawer);
  }
  root.append(notesSection);

  const footer = el(
    'footer',
    'og-footer mono',
    `LOCAL ONLY · NO TELEMETRY · BUILD ${__BUILD_STAMP__}`,
  );
  root.append(footer);

  app.append(root);

  if (s.focusKey) {
    const target = app.querySelector<HTMLElement>(`[data-focus="${s.focusKey}"]`);
    if (target && !(target instanceof HTMLInputElement && target.disabled)) {
      target.focus({ preventScroll: true });
    }
  }
}

function render(): void {
  if (state) renderPopup(state);
}

async function handleOpenOptions(): Promise<void> {
  setFocusKey('open-options');
  try {
    await browser.runtime.openOptionsPage();
  } catch (error) {
    console.warn('[Observer Guard] Could not open Field Manual.', error);
  }
}

async function handleReloadTab(): Promise<void> {
  if (!state) return;
  const tabId = state.tab.tabId;
  const prompt = state.reloadPrompt;
  state.reloadPrompt = null;
  if (prompt) state.focusKey = `site-${prompt}`;
  render();
  if (tabId === null) return;
  try {
    await browser.tabs.reload(tabId);
  } catch (error) {
    console.warn('[Observer Guard] Could not reload tab.', error);
  }
}

async function handleGrant(): Promise<void> {
  if (!state) return;
  setFocusKey('grant');
  const granted = await requestSiteAccess();
  if (granted) {
    const response = await requestSync();
    state.hasAccess = response?.hasAccess ?? (await hasSiteAccess());
    state.permissionFeedback = '';
  } else {
    state.hasAccess = await hasSiteAccess();
    state.permissionFeedback = 'Site access was not granted.';
  }
  await refreshNotes();
  render();
}

async function handleCopy(cleanHref: string, changed: boolean): Promise<void> {
  if (!state) return;
  setFocusKey('copy');
  const ok = await copyText(cleanHref);
  if (ok) {
    state.copyFeedback = {
      text: changed ? 'Copied clean link.' : 'Copied — link was already clean.',
      kind: 'ok',
    };
  } else {
    state.copyFeedback = { text: 'Copy failed. Select the link above instead.', kind: 'error' };
  }
  render();
}

async function openOrRefreshNotes(): Promise<void> {
  if (!state) return;
  state.focusKey = 'notes-toggle';
  state.notesOpen = !state.notesOpen;
  if (state.notesOpen) await refreshNotes();
  render();
}

async function init(): Promise<void> {
  const [settings, hasAccess, tab] = await Promise.all([
    loadSettings(),
    hasSiteAccess(),
    getActiveTab(),
  ]);
  state = {
    settings,
    hasAccess,
    tab,
    notes: null,
    notesMatch: false,
    notesOpen: false,
    copyFeedback: { text: '', kind: 'idle' },
    permissionFeedback: '',
    reloadPrompt: null,
    focusKey: null,
  };
  await refreshNotes();
  render();

  onSettingsChanged((next) => {
    if (!state) return;
    state.settings = next;
    void refreshNotes().then(render);
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'session' || !state || state.tab.tabId === null) return;
    if (!Object.prototype.hasOwnProperty.call(changes, notesKey(state.tab.tabId))) return;
    if (draggingRange) {
      pendingNotesRender = true;
      return;
    }
    void refreshNotes().then(render);
  });

  const refreshAccess = (): void => {
    void hasSiteAccess().then(async (next) => {
      if (!state || state.hasAccess === next) return;
      state.hasAccess = next;
      await refreshNotes();
      render();
    });
  };
  browser.permissions.onAdded.addListener(refreshAccess);
  browser.permissions.onRemoved.addListener(refreshAccess);

  // Ask the background worker to reconcile in case rules drifted while the
  // worker was asleep (for example after permissions changed elsewhere).
  void requestSync().then(async (response) => {
    if (!state || !response) return;
    if (response.hasAccess !== state.hasAccess) {
      state.hasAccess = response.hasAccess;
      await refreshNotes();
      render();
    }
  });
}

void init();
