import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { isAllowlisted, normalizeHost } from '../src/core/allowlist';
import { loadSettings, onSettingsChanged } from '../src/core/settings';
import type { Settings } from '../src/core/settings-model';

const HOST_TAG = 'og-dimmer';
const HOST_ATTR = 'data-observer-guard';
const LAYER_ATTR = 'data-og-dimmer-layer';
const FLAG = '__observerGuardDimmerInstalled';

const HOST_STYLE: Record<string, string> = {
  position: 'fixed',
  inset: '0',
  display: 'block',
  width: '100vw',
  height: '100vh',
  margin: '0',
  padding: '0',
  border: '0',
  background: 'transparent',
  'pointer-events': 'none',
  'z-index': '2147483647',
  opacity: '1',
  visibility: 'visible',
  transform: 'none',
  filter: 'none',
};

const LAYER_STYLE: Record<string, string> = {
  position: 'fixed',
  inset: '0',
  display: 'block',
  width: '100%',
  height: '100%',
  margin: '0',
  padding: '0',
  border: '0',
  background: '#000',
  'pointer-events': 'none',
  transition: 'opacity 120ms cubic-bezier(0.2, 0.7, 0.2, 1)',
};

function setImportant(style: CSSStyleDeclaration, property: string, value: string): void {
  style.setProperty(property, value, 'important');
}

function ensureOverlay(): { host: HTMLElement; layer: HTMLElement } | null {
  const root = document.documentElement;
  if (!root) return null;

  const existing = root.querySelector<HTMLElement>(`${HOST_TAG}[${HOST_ATTR}]`);
  if (existing) {
    const layer = existing.shadowRoot?.querySelector<HTMLElement>(`[${LAYER_ATTR}]`);
    if (layer) return { host: existing, layer };
    existing.remove();
  }

  const host = document.createElement(HOST_TAG);
  host.setAttribute(HOST_ATTR, 'dimmer');
  host.setAttribute('aria-hidden', 'true');
  for (const [property, value] of Object.entries(HOST_STYLE)) setImportant(host.style, property, value);

  const layer = document.createElement('div');
  layer.setAttribute(LAYER_ATTR, '');
  layer.setAttribute('aria-hidden', 'true');
  for (const [property, value] of Object.entries(LAYER_STYLE)) setImportant(layer.style, property, value);

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.appendChild(layer);
  root.appendChild(host);
  return { host, layer };
}

function removeOverlay(): void {
  document.querySelectorAll(`${HOST_TAG}[${HOST_ATTR}]`).forEach((node) => node.remove());
}

function isActiveOnThisSite(settings: Settings): boolean {
  if (!settings.modules.dimmer.enabled) return false;
  const host = normalizeHost(location.hostname);
  return !isAllowlisted(settings.allowlist, 'dimmer', host);
}

export default defineUnlistedScript(() => {
  const marker = window as unknown as Record<string, unknown>;
  if (marker[FLAG]) return;
  marker[FLAG] = true;

  // Registration is top-frame only, but guard against accidental frames too.
  try {
    if (window.top !== window) return;
  } catch {
    return;
  }

  let desired: Settings | null = null;
  let waitingForRoot = false;

  const apply = (settings: Settings): void => {
    desired = settings;
    if (!isActiveOnThisSite(settings)) {
      removeOverlay();
      return;
    }
    if (!document.documentElement) {
      waitingForRoot = true;
      return;
    }
    waitingForRoot = false;
    const overlay = ensureOverlay();
    if (!overlay) return;
    const opacity = settings.modules.dimmer.level / 100;
    setImportant(overlay.layer.style, 'opacity', String(opacity));
  };

  if (!document.documentElement) {
    const observer = new MutationObserver(() => {
      if (!document.documentElement) return;
      observer.disconnect();
      if (waitingForRoot && desired) apply(desired);
    });
    observer.observe(document, { childList: true, subtree: true });
    window.addEventListener(
      'DOMContentLoaded',
      () => {
        if (waitingForRoot && desired) apply(desired);
      },
      { once: true },
    );
  }

  let disposed = false;
  let stopListening: (() => void) | null = onSettingsChanged((settings) => apply(settings));

  window.addEventListener('pagehide', (event) => {
    if (stopListening) {
      stopListening();
      stopListening = null;
    }
    if (!event.persisted) disposed = true;
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    disposed = false;
    stopListening ??= onSettingsChanged((settings) => apply(settings));
    void loadSettings()
      .then((settings) => {
        if (!disposed) apply(settings);
      })
      .catch(() => undefined);
  });

  void loadSettings()
    .then((settings) => {
      if (!disposed) apply(settings);
    })
    .catch(() => undefined);
});
