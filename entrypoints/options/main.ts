import '../../src/styles/tokens.css';
import '../../src/styles/ui.css';
import './style.css';
import { browser } from 'wxt/browser';
import {
  addAllowlistHost,
  normalizeHost,
  removeAllowlistHost,
} from '../../src/core/allowlist';
import { MSG, type SyncResponse } from '../../src/core/messages';
import { hasSiteAccess, removeSiteAccess, requestSiteAccess } from '../../src/core/permissions';
import { loadSettings, onSettingsChanged, updateSettings } from '../../src/core/settings';
import type { ModuleId, PostureId, Settings } from '../../src/core/settings-model';
import { MODULE_ORDER, POSTURE_ITEMS, type ModuleMeta } from '../../src/modules/registry';
import { clear, el } from '../../src/ui/dom';
import { createToggle } from '../../src/ui/toggle';

const app = document.getElementById('app');
if (!app) throw new Error('Options root is missing.');

interface Feedback {
  text: string;
  kind: 'ok' | 'error';
}

interface OptionsState {
  settings: Settings;
  hasAccess: boolean;
  drafts: Partial<Record<ModuleId, string>>;
  allowFeedback: Partial<Record<ModuleId, Feedback>>;
  permissionFeedback: Feedback | null;
  postureFeedback: string;
  focusKey: string | null;
}

let state: OptionsState | null = null;
let savedSelection: { key: string; start: number | null; end: number | null } | null = null;

const POSTURE_ACTION_LABEL: Record<PostureId, string> = {
  httpsFirst: 'Open Security settings',
  safeBrowsing: 'Open Security settings',
  thirdPartyCookies: 'Open cookie settings',
  adPrivacy: 'Open Ad privacy settings',
  clearOnExit: 'Open Privacy settings',
  webrtc: 'Open Privacy settings',
};

const SECTION_LINKS: { id: string; number: string; label: string }[] = [
  { id: 'posture', number: '01', label: 'Posture' },
  { id: 'modules', number: '02', label: 'Modules' },
  { id: 'permissions', number: '03', label: 'Permissions' },
  { id: 'field-notes', number: '04', label: 'Field Notes' },
  { id: 'about', number: '05', label: 'About' },
];

function captureFocus(): void {
  if (!state) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  const key = active.dataset.focus;
  if (!key) return;
  state.focusKey = key;
  if (active instanceof HTMLInputElement && (active.type === 'text' || active.type === 'search')) {
    try {
      savedSelection = { key, start: active.selectionStart, end: active.selectionEnd };
    } catch {
      savedSelection = null;
    }
  }
}

function setFocusKey(key: string): void {
  if (state) state.focusKey = key;
}

async function requestSync(): Promise<SyncResponse | null> {
  try {
    return (await browser.runtime.sendMessage({ type: MSG.sync })) as SyncResponse;
  } catch {
    return null;
  }
}

async function persistOptions(mutator: (draft: Settings) => void): Promise<void> {
  if (!state) return;
  try {
    const next = await updateSettings(mutator);
    state.settings = next;
    render();
  } catch (error) {
    console.error('[Observer Guard] Could not save settings.', error);
  }
}

// --- Sections ------------------------------------------------------------

function renderMasthead(): HTMLElement[] {
  const header = el('header', 'masthead');
  const brand = el('div', 'masthead-brand');
  const icon = document.createElement('img');
  icon.src = browser.runtime.getURL('/icon/48.png');
  icon.alt = '';
  icon.width = 34;
  icon.height = 34;
  const brandText = el('div', 'masthead-brand-text');
  brandText.append(el('span', 'masthead-name', 'Observer Guard'), el('span', 'kicker', 'Observer OS / Guard · Field manual'));
  brand.append(icon, brandText);

  const nav = el('nav', 'toc');
  nav.setAttribute('aria-label', 'Sections');
  for (const link of SECTION_LINKS) {
    const a = el('a');
    a.href = `#${link.id}`;
    a.append(el('span', '', link.number), document.createTextNode(link.label));
    nav.append(a);
  }
  header.append(brand, nav);
  return [header, el('div', 'rainbow-rule')];
}

function renderHero(s: OptionsState): HTMLElement {
  const hero = el('section', 'hero');
  hero.append(el('span', 'kicker hero-kicker', 'Observer OS / Guard · Field manual'));
  const h1 = el('h1');
  h1.append(document.createTextNode('Nothing follows '), el('em', '', 'you'), document.createTextNode(' out.'));
  hero.append(h1);
  hero.append(
    el(
      'p',
      'hero-lede',
      'Observer Guard is a small, stubborn door between your browser and the tracking economy. It adds noise to canvas readbacks, clips tracking parameters off links, nudges plain http toward https, sends Global Privacy Control, and dims the screen when the night gets loud — all inside this browser, with no account and nowhere to phone home.',
    ),
  );
  const chips = el('ul', 'hero-chips');
  for (const label of ['Local only', 'No telemetry', 'No remote code']) {
    chips.append(el('li', '', label));
  }
  const access = el(
    'li',
    '',
    s.hasAccess ? 'Site access · granted' : 'Site access · not granted',
  );
  access.dataset.access = s.hasAccess ? 'granted' : 'missing';
  chips.append(access);
  hero.append(chips);
  return hero;
}

function renderSection(
  id: string,
  number: string,
  title: string,
  lede: string,
  body: HTMLElement[],
): HTMLElement {
  const section = el('section', 'section');
  section.id = id;
  const headingId = `${id}-heading`;
  section.setAttribute('aria-labelledby', headingId);
  const sectionMeta = SECTION_LINKS.find((link) => link.id === id);
  const head = el('header', 'section-head');
  head.append(el('span', 'section-num', `${number} / ${(sectionMeta?.label ?? title).toUpperCase()}`));
  const h2 = el('h2', 'section-title', title);
  h2.id = headingId;
  head.append(h2, el('p', 'section-lede', lede));
  section.append(head, ...body);
  return section;
}

function renderPosture(s: OptionsState): HTMLElement {
  const doneCount = POSTURE_ITEMS.filter((item) => s.settings.posture[item.id]).length;
  const progress = el('div', 'posture-progress');
  progress.append(
    el('span', 'mono', `${doneCount} / ${POSTURE_ITEMS.length} marked done`),
    el('span', 'mono', 'Manual checklist · stored locally'),
  );

  const grid = el('div', 'posture-grid');
  for (const item of POSTURE_ITEMS) {
    const done = s.settings.posture[item.id] === true;
    const card = el('article', `posture-card${done ? ' is-done' : ''}`);
    card.dataset.posture = item.id;

    const top = el('div', 'posture-top');
    const checkLabel = el('label', 'og-check');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = done;
    checkbox.dataset.focus = `posture-${item.id}`;
    checkbox.setAttribute('aria-label', `Mark ${item.title} as done`);
    checkbox.addEventListener('change', () => {
      setFocusKey(`posture-${item.id}`);
      const checked = checkbox.checked;
      void persistOptions((draft) => {
        draft.posture[item.id] = checked;
      });
    });
    checkLabel.append(checkbox, el('span', 'mono', item.number));
    top.append(checkLabel, el('h3', '', item.title), el('span', 'mono posture-state', done ? 'Marked done' : 'Open'));
    card.append(top);
    card.append(el('p', '', item.blurb));

    const steps = el('ol', 'posture-steps');
    for (const step of item.steps) steps.append(el('li', '', step));
    card.append(steps);

    const openBtn = el('button', 'og-btn og-btn--small', POSTURE_ACTION_LABEL[item.id]);
    openBtn.type = 'button';
    openBtn.dataset.openSettings = item.chromeUrl;
    openBtn.dataset.focus = `posture-open-${item.id}`;
    openBtn.addEventListener('click', () => {
      setFocusKey(`posture-open-${item.id}`);
      void openChromeSettings(item.chromeUrl);
    });
    card.append(openBtn);
    grid.append(card);
  }

  const feedback = el('p', 'posture-feedback', s.postureFeedback || ' ');
  feedback.setAttribute('aria-live', 'polite');
  feedback.dataset.postureFeedback = '';

  return renderSection(
    'posture',
    '01',
    'Chrome already has the locks. Turn them.',
    "Most of your privacy is decided in Chrome's own settings, not by an extension. Observer Guard cannot flip those switches for you; this is a manual checklist kept in your local storage. Mark items as you go, and remember that the checklist is a note to yourself, never a reading of your browser.",
    [progress, grid, feedback],
  );
}

async function openChromeSettings(url: string): Promise<void> {
  try {
    await browser.tabs.create({ url });
  } catch {
    if (!state) return;
    state.postureFeedback = 'Chrome blocked opening the settings tab. Follow the steps on the card instead.';
    render();
  }
}

function renderModuleCard(meta: ModuleMeta, s: OptionsState): HTMLElement {
  const moduleSettings = s.settings.modules[meta.id];
  const card = el('article', 'module-card');
  card.dataset.module = meta.id;

  const head = el('div', 'module-head');
  const idBox = el('div');
  idBox.append(el('span', 'module-num mono', `${meta.number} / ${meta.label}`));
  const title = el('h3', 'module-title', meta.title);
  title.id = `module-${meta.id}-title`;
  idBox.append(title);
  card.setAttribute('aria-labelledby', title.id);

  const toggle = createToggle({
    checked: moduleSettings.enabled,
    label: `Enable ${meta.title}`,
    id: `module-${meta.id}-toggle`,
    focusKey: `module-toggle-${meta.id}`,
    onChange: (next) => {
      setFocusKey(`module-toggle-${meta.id}`);
      void persistOptions((draft) => {
        draft.modules[meta.id].enabled = next;
      });
    },
  });
  head.append(idBox, toggle);
  card.append(head);

  card.append(el('p', 'module-blurb', meta.blurb));
  if (meta.replaces) card.append(el('p', 'module-replaces', `Replaces ${meta.replaces}.`));

  if (meta.id === 'signal') {
    const sub = el('div', 'module-subrow');
    const disabled = !s.settings.modules.signal.enabled;

    const gpcLabel = el('label', `og-check${disabled ? ' is-disabled' : ''}`);
    const gpc = document.createElement('input');
    gpc.type = 'checkbox';
    gpc.checked = s.settings.modules.signal.gpc;
    gpc.disabled = disabled;
    gpc.dataset.focus = 'signal-gpc';
    gpc.setAttribute('aria-label', 'Send Global Privacy Control signal');
    gpc.addEventListener('change', () => {
      setFocusKey('signal-gpc');
      const value = gpc.checked;
      void persistOptions((draft) => {
        draft.modules.signal.gpc = value;
      });
    });
    gpcLabel.append(gpc, document.createTextNode('GPC signal'));

    const refLabel = el('label', `og-check${disabled ? ' is-disabled' : ''}`);
    const ref = document.createElement('input');
    ref.type = 'checkbox';
    ref.checked = s.settings.modules.signal.trimReferrer;
    ref.disabled = disabled;
    ref.dataset.focus = 'signal-referrer';
    ref.setAttribute('aria-label', 'Remove Referer from third-party requests');
    ref.addEventListener('change', () => {
      setFocusKey('signal-referrer');
      const value = ref.checked;
      void persistOptions((draft) => {
        draft.modules.signal.trimReferrer = value;
      });
    });
    refLabel.append(ref, document.createTextNode('Trim third-party referrer'));
    sub.append(gpcLabel, refLabel);
    card.append(sub);
  }

  if (meta.id === 'dimmer') {
    const sub = el('div', 'module-subrow');
    const row = el('div', 'range-row');
    const label = el('label', '', 'Strength');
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
    const output = el('output', 'range-value', `${s.settings.modules.dimmer.level}%`);
    output.htmlFor = 'dimmer-level';
    range.addEventListener('input', () => {
      const value = Number(range.value);
      if (state) state.settings.modules.dimmer.level = value;
      output.textContent = `${value}%`;
    });
    range.addEventListener('change', () => {
      setFocusKey('dimmer-level');
      const value = Number(range.value);
      void persistOptions((draft) => {
        draft.modules.dimmer.level = value;
      });
    });
    row.append(label, range, output);
    sub.append(row);
    card.append(sub);
  }

  // Per-module site allowlist
  const allow = el('div', 'allowlist');
  const rules = s.settings.allowlist[meta.id] ?? [];
  const allowHead = el('div', 'allowlist-head');
  allowHead.append(
    el('span', 'mono', 'Off on these sites'),
    el('span', 'mono', `${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}`),
  );
  allow.append(allowHead);

  if (rules.length === 0) {
    allow.append(el('p', 'allowlist-empty', 'On everywhere — no site exemptions.'));
  } else {
    const chips = el('div', 'allowlist-chips');
    for (const host of rules) {
      const chip = el('span', 'allowlist-chip');
      chip.append(el('span', '', host));
      const remove = el('button', '', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${host} from ${meta.title} exemptions`);
      remove.addEventListener('click', () => {
        if (!state) return;
        setFocusKey(`allow-${meta.id}`);
        const target = host;
        void persistOptions((draft) => {
          removeAllowlistHost(draft.allowlist, meta.id, target);
        });
      });
      chip.append(remove);
      chips.append(chip);
    }
    allow.append(chips);
  }

  const form = el('form', 'allowlist-form');
  form.noValidate = true;
  form.dataset.allowlistForm = meta.id;
  const input = document.createElement('input');
  input.type = 'text';
  input.id = `allow-${meta.id}`;
  input.name = 'host';
  input.placeholder = 'example.com';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('inputmode', 'url');
  input.setAttribute('aria-label', `Exempt a site from ${meta.title}`);
  input.dataset.focus = `allow-${meta.id}`;
  input.value = s.drafts[meta.id] ?? '';
  input.addEventListener('input', () => {
    if (!state) return;
    state.drafts[meta.id] = input.value;
    state.focusKey = `allow-${meta.id}`;
  });
  const submit = el('button', 'og-btn og-btn--small', 'Exempt site');
  submit.type = 'submit';
  submit.dataset.focus = `allow-submit-${meta.id}`;
  form.append(input, submit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitAllowlist(meta.id, input.value);
  });
  allow.append(form);

  const feedback = s.allowFeedback[meta.id];
  const feedbackEl = el(
    'p',
    `allowlist-feedback${feedback ? ` is-${feedback.kind}` : ''}`,
    feedback?.text ?? ' ',
  );
  feedbackEl.dataset.allowFeedback = meta.id;
  feedbackEl.setAttribute('aria-live', 'polite');
  allow.append(feedbackEl);
  card.append(allow);

  return card;
}

async function submitAllowlist(module: ModuleId, raw: string): Promise<void> {
  if (!state) return;
  setFocusKey(`allow-${module}`);
  const host = normalizeHost(raw);
  if (!host) {
    state.allowFeedback[module] = { text: 'Enter a hostname like example.com.', kind: 'error' };
    render();
    return;
  }
  const result = { added: false };
  try {
    const next = await updateSettings((draft) => {
      result.added = addAllowlistHost(draft.allowlist, module, host);
    });
    state.settings = next;
    if (result.added) {
      state.drafts[module] = '';
      state.allowFeedback[module] = { text: `Exempted ${host}.`, kind: 'ok' };
    } else {
      state.allowFeedback[module] = { text: `${host} is already exempt.`, kind: 'error' };
    }
  } catch (error) {
    console.error('[Observer Guard] Could not save allowlist.', error);
    state.allowFeedback[module] = { text: 'Could not save that site.', kind: 'error' };
  }
  render();
}

function renderModules(s: OptionsState): HTMLElement {
  const grid = el('div', 'module-grid');
  for (const meta of MODULE_ORDER) grid.append(renderModuleCard(meta, s));
  return renderSection(
    'modules',
    '02',
    'Five small guards, each replaceable.',
    'Turn a module off and it stops completely. Exempt individual sites per module when a site breaks: network rules release as soon as the setting saves, and page scripts release on the next reload.',
    [grid],
  );
}

async function handleGrantAccess(): Promise<void> {
  if (!state) return;
  const granted = await requestSiteAccess();
  const response = await requestSync();
  state.hasAccess = response?.hasAccess ?? (await hasSiteAccess());
  if (!granted) state.hasAccess = await hasSiteAccess();
  state.permissionFeedback = granted
    ? { text: 'Site access granted. Rules and scripts are syncing.', kind: 'ok' }
    : { text: 'Site access was not granted.', kind: 'error' };
  setFocusKey(state.hasAccess ? 'permission-revoke' : 'permission-grant');
  render();
}

async function handleRevokeAccess(): Promise<void> {
  if (!state) return;
  const removed = await removeSiteAccess();
  const response = await requestSync();
  state.hasAccess = response?.hasAccess ?? (await hasSiteAccess());
  state.permissionFeedback = removed
    ? { text: 'Site access turned off. Observer Guard is idle until you grant it again.', kind: 'ok' }
    : { text: 'Chrome did not allow removing site access.', kind: 'error' };
  setFocusKey(state.hasAccess ? 'permission-revoke' : 'permission-grant');
  render();
}

function renderPermissions(s: OptionsState): HTMLElement {
  const card = el('div', 'permission-card');

  const status = el('div', 'permission-status');
  const pill = el('span', 'status-pill', s.hasAccess ? 'Granted' : 'Not granted');
  pill.dataset.access = s.hasAccess ? 'granted' : 'missing';
  pill.dataset.accessStatus = '';
  status.append(pill);
  status.append(el('h3', '', 'Site access'));
  status.append(
    el(
      'p',
      '',
      s.hasAccess
        ? 'Observer Guard can read and clean pages on http and https sites, and apply its network rules. Revoke it whenever you like; the extension goes quiet immediately.'
        : 'Observer Guard cannot read pages, run page scripts or apply network rules until you grant site access. It is requested only when you press the button — never on install.',
    ),
  );

  const actions = el('div', 'permission-actions');
  if (s.hasAccess) {
    const revoke = el('button', 'og-btn og-btn--small og-btn--danger', 'Turn off site access');
    revoke.type = 'button';
    revoke.dataset.permissionRevoke = '';
    revoke.dataset.focus = 'permission-revoke';
    revoke.addEventListener('click', () => {
      void handleRevokeAccess();
    });
    actions.append(revoke);
  } else {
    const grant = el('button', 'og-btn og-btn--small og-btn--primary', 'Grant site access');
    grant.type = 'button';
    grant.dataset.permissionGrant = '';
    grant.dataset.focus = 'permission-grant';
    grant.addEventListener('click', () => {
      void handleGrantAccess();
    });
    actions.append(grant);
  }
  status.append(actions);

  const feedback = s.permissionFeedback;
  const feedbackEl = el(
    'p',
    `permission-feedback${feedback ? ` is-${feedback.kind}` : ''}`,
    feedback?.text ?? ' ',
  );
  feedbackEl.dataset.permissionFeedback = '';
  feedbackEl.setAttribute('aria-live', 'polite');
  status.append(feedbackEl);
  card.append(status);

  const list = el('dl', 'perm-list');
  const permissions: [string, string][] = [
    ['storage', "Keeps your settings in this browser's local storage. Nothing syncs."],
    ['scripting', 'Registers page scripts only for the modules you leave on.'],
    ['declarativeNetRequest', 'Applies the link, HTTPS and Signal rules you enable.'],
    ['activeTab', 'Lets the popup read and clean the current tab when you open it.'],
    ['optional · http://*/* · https://*/*', 'Requested only when you press Grant site access.'],
  ];
  for (const [key, description] of permissions) {
    const row = el('div');
    row.append(el('dt', '', key), el('dd', '', description));
    list.append(row);
  }
  card.append(list);
  card.append(
    el(
      'p',
      'fine',
      'Observer Guard does not request tabs, webRequest, downloads, history, cookies or management permissions. There is no remote code, no analytics and no network request at runtime.',
    ),
  );

  return renderSection(
    'permissions',
    '03',
    'Access you can take back.',
    'Every permission here has one job. Site access is optional and requested only on your click; until it is granted, nothing is read, injected or rewritten.',
    [card],
  );
}

function renderFieldNotes(s: OptionsState): HTMLElement {
  const grid = el('div', 'notes-grid');

  const points = el('ul', 'notes-points');
  const items: [string, string][] = [
    [
      'Counted per tab:',
      'canvas readbacks noised, links cleaned, ping attributes removed, address updates cleaned, AMP links unwrapped, and the names of tracking parameters stripped.',
    ],
    [
      'Top frame only:',
      'notes come from the page in front of you, not from other frames, tabs or your browsing history.',
    ],
    [
      'Memory only:',
      'notes live in chrome.storage.session for the open tab, clear on navigation, tab close or browser exit, and never touch disk or a network.',
    ],
    [
      'Status, not invented numbers:',
      'HTTPS, Signal and Dimmer act across the browser or at the network layer. Without extra debugger permissions there is no honest per-tab counter, so the popup reports their state on the current site instead.',
    ],
    [
      'Where to read it:',
      'open the toolbar popup on any website and expand the Field Notes drawer at the bottom.',
    ],
  ];
  for (const [lead, text] of items) {
    const li = el('li');
    li.append(el('strong', '', lead), document.createTextNode(` ${text}`));
    points.append(li);
  }
  grid.append(points);

  const example = el('div', 'notes-example');
  example.setAttribute('aria-label', 'Example Field Notes entry');
  const exHead = el('div', 'notes-example-head');
  exHead.append(el('span', '', 'Field Notes'), el('span', '', 'example.com · sample'));
  example.append(exHead);
  const lines: [string, string, string][] = [
    ['01 / Canvas', '12 canvas readbacks noised', 'val'],
    ['02 / Links', '3 links cleaned · utm_source ×2, fbclid', 'val'],
    ['03 / HTTPS', 'Upgrading http pages to https', 'acc'],
    ['04 / Dimmer', 'Off', 'dim'],
    ['05 / Signal', 'Sec-GPC sent · third-party Referer removed', 'acc'],
  ];
  for (const [label, value, cls] of lines) {
    const row = el('div');
    row.append(el('span', 'dim', `${label} — `), el('span', cls, value));
    example.append(row);
  }
  grid.append(example);

  const badgeCard = el('div', 'notes-badge');
  const badgeCopy = el('div', 'notes-badge-copy');
  badgeCopy.append(
    el('h3', '', 'Show event count on toolbar icon'),
    el(
      'p',
      '',
      'Adds the current tab’s Field Notes total to the Observer Guard toolbar icon. Off by default; counts stay in memory and clear when the tab navigates or closes.',
    ),
  );
  const badgeToggle = createToggle({
    checked: s.settings.badge.enabled,
    label: 'Show event count on toolbar icon',
    id: 'badge-toggle',
    focusKey: 'badge-toggle',
    onChange: (next) => {
      setFocusKey('badge-toggle');
      void persistOptions((draft) => {
        draft.badge.enabled = next;
      });
    },
  });
  badgeCard.append(badgeCopy, badgeToggle);

  return renderSection(
    'field-notes',
    '04',
    'What fired, on this page, in memory.',
    'Field Notes is the popup drawer for the page in front of you. It answers one narrow question — what did Observer Guard actually do here? — without keeping a history of where you have been.',
    [grid, badgeCard],
  );
}

function renderAbout(): HTMLElement {
  const grid = el('div', 'about-grid');
  const copy = el('div', 'about-copy');

  copy.append(
    el(
      'p',
      '',
      'Observer Guard belongs to Observer OS, a small family of tools built on the idea that your browser should be yours to look at — and yours to leave alone. It gathers the jobs people used to install five separate extensions for and gives them one quiet switchboard.',
    ),
  );
  const p2 = el('p');
  p2.append(
    document.createTextNode(
      'It is deliberately narrow. No accounts, no analytics, no remote rule lists, no telemetry, no network requests at runtime. Fonts, scripts and icons ship inside the package. Everything it remembers about you fits in local storage, and the per-tab notes live only in memory. ',
    ),
  );
  const siteLink = el('a', '', 'crvzs.xyz');
  siteLink.href = 'https://crvzs.xyz';
  siteLink.target = '_blank';
  siteLink.rel = 'noopener noreferrer';
  p2.append(siteLink, document.createTextNode('.'));
  copy.append(p2);

  const limits = el('aside', 'limits-card');
  limits.append(el('h3', '', 'Honest limits of v0.1.2'));
  const list = el('ul');
  const limitItems = [
    'Canvas Guard perturbs 2D and OffscreenCanvas readbacks, HTML canvas toDataURL/toBlob, and WebGL/WebGL2 readPixels for UNSIGNED_BYTE RGBA, RGB and LUMINANCE_ALPHA buffers. Other WebGL formats/types are left untouched, and a script running before page load can still observe pixels on screen.',
    'Signal sends Sec-GPC on requests and defines navigator.globalPrivacyControl in pages. Workers receive the header but their navigator object is not patched.',
    'HTTPS Upgrade acts on top-level http navigations only, skips local and private hosts, and cannot match Chrome\'s built-in HTTPS-First. Use the Posture checklist for the stronger native setting.',
    'Links cleans tracking parameters, ping auditing and AMP viewer URLs. It does not rewrite redirects that hide their destination behind a first-party click tracker, and DNR only removes parameters from https navigations.',
    'Dimmer is a comfort tool for bright pages, not a privacy control. Every module is off on chrome:// pages by Chrome policy.',
    'Field Notes are counts from the top frame only. Network-level modules show status instead of per-tab counters because MV3 offers no honest way to count them without debugger permissions.',
  ];
  for (const text of limitItems) list.append(el('li', '', text));
  limits.append(list);
  grid.append(copy, limits);

  const colophon = el('div', 'colophon');
  colophon.append(
    el(
      'span',
      '',
      'Typefaces: Fraunces, Archivo and Departure Mono, bundled locally — Fraunces and Archivo under the SIL Open Font License, Departure Mono under the MIT License (license texts in /fonts).',
    ),
    el('span', '', `Observer Guard · Build ${__BUILD_STAMP__} · MIT`),
  );

  return renderSection(
    'about',
    '05',
    'A guard, not a gatekeeper.',
    'Observer Guard is part of Observer OS. It does a few boring things carefully, tells you what it did, and otherwise stays out of the way.',
    [grid, colophon],
  );
}

function renderFooter(): HTMLElement {
  const footer = el('footer', 'site-footer');
  footer.append(el('div', 'rainbow-rule'));
  const row = el('div', 'site-footer-row');
  row.append(
    el('span', '', `Local only · No telemetry · Build ${__BUILD_STAMP__}`),
    el('span', '', 'Observer Guard v0.1.2 · Observer OS / Crvzs'),
  );
  footer.append(row);
  return footer;
}

function render(): void {
  if (!state || !app) return;
  captureFocus();
  clear(app);
  const s = state;
  const page = el('div', 'page');
  for (const node of renderMasthead()) page.append(node);
  page.append(renderHero(s));
  const main = el('main');
  main.append(
    renderPosture(s),
    renderModules(s),
    renderPermissions(s),
    renderFieldNotes(s),
    renderAbout(),
  );
  page.append(main, renderFooter());
  app.append(page);

  if (s.focusKey) {
    const target = page.querySelector<HTMLElement>(`[data-focus="${s.focusKey}"]`);
    if (target) {
      if (!(target instanceof HTMLInputElement && target.disabled)) {
        target.focus({ preventScroll: true });
      }
      if (
        savedSelection &&
        savedSelection.key === s.focusKey &&
        target instanceof HTMLInputElement &&
        target.type === 'text'
      ) {
        try {
          if (savedSelection.start !== null && savedSelection.end !== null) {
            target.setSelectionRange(savedSelection.start, savedSelection.end);
          }
        } catch {
          // Selection restore is best-effort.
        }
      }
    }
  }
  savedSelection = null;
}

async function init(): Promise<void> {
  const [settings, hasAccess] = await Promise.all([loadSettings(), hasSiteAccess()]);
  state = {
    settings,
    hasAccess,
    drafts: {},
    allowFeedback: {},
    permissionFeedback: null,
    postureFeedback: '',
    focusKey: null,
  };
  render();

  onSettingsChanged((next) => {
    if (!state) return;
    state.settings = next;
    render();
  });

  const refreshAccess = (): void => {
    void hasSiteAccess().then((next) => {
      if (!state || state.hasAccess === next) return;
      state.hasAccess = next;
      render();
    });
  };
  browser.permissions.onAdded.addListener(refreshAccess);
  browser.permissions.onRemoved.addListener(refreshAccess);

  void requestSync().then((response) => {
    if (!state || !response) return;
    if (response.hasAccess !== state.hasAccess) {
      state.hasAccess = response.hasAccess;
      render();
    }
  });
}

void init();
