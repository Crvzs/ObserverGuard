import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { browser } from 'wxt/browser';
import { emptyLinksDelta, MSG, type LinksDelta } from '../src/core/messages';
import { loadSettings, onSettingsChanged } from '../src/core/settings';
import type { Settings } from '../src/core/settings-model';
import { cleanUrl } from '../src/core/urls';

const CHANNEL = 'observerGuard.links';
const ANCHOR_SELECTOR = 'a[href], area[href]';
const FLUSH_DELAY = 150;
const URL_POLL_MS = 800;
const MAX_PENDING_PARAMS = 200;

const isTopFrame = (): boolean => {
  try {
    return window.top === window;
  } catch {
    return false;
  }
};

function send(message: unknown): void {
  try {
    void Promise.resolve(browser.runtime.sendMessage(message)).catch(() => undefined);
  } catch {
    // Extension context invalidated; nothing to report.
  }
}

export default defineUnlistedScript(() => {
  const top = isTopFrame();
  let extraParams: readonly string[] = [];

  // Unwrap top-frame AMP viewer/cache and redirect-wrapper URLs before
  // attaching any DOM observers or listeners to a document that is
  // immediately being replaced.
  if (top) {
    const startUrl = location.href;
    const start = cleanUrl(startUrl, { amp: true, redirects: true });
    if ((start.ampNormalized || start.redirectUnwrapped) && start.url !== startUrl) {
      try {
        location.replace(start.url);
        return;
      } catch {
        // Fall through to regular cleaning if the navigation is refused.
      }
    }
  }

  let pending: LinksDelta | null = null;
  let flushTimer: number | null = null;

  const flush = (): void => {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!pending) return;
    const delta = pending;
    pending = null;
    send({ type: MSG.linksStats, delta });
  };

  const reportDelta = (partial: Partial<LinksDelta>): void => {
    if (!top) return;
    pending ??= emptyLinksDelta();
    pending.linksCleaned += partial.linksCleaned ?? 0;
    pending.pingsRemoved += partial.pingsRemoved ?? 0;
    pending.urlCleaned += partial.urlCleaned ?? 0;
    pending.ampUnwrapped += partial.ampUnwrapped ?? 0;
    pending.redirectsUnwrapped += partial.redirectsUnwrapped ?? 0;
    if (partial.params) {
      for (const name of partial.params) {
        if (pending.params.length >= MAX_PENDING_PARAMS) break;
        pending.params.push(name);
      }
    }
    if (flushTimer === null) flushTimer = window.setTimeout(flush, FLUSH_DELAY);
  };

  const reportUrlChanged = (url: string): void => {
    if (!top) return;
    send({ type: MSG.urlChanged, url });
  };

  let configAnnounced = false;
  const postConfig = (): void => {
    if (extraParams.length === 0 && !configAnnounced) return;
    configAnnounced = true;
    try {
      window.postMessage(
        { __observerGuard: CHANNEL, type: 'config', extraParams: [...extraParams] },
        '*',
      );
    } catch {
      // Document teardown; ignore.
    }
  };

  // --- 1. Clean anchors and remove ping auditing -------------------------

  type Anchor = HTMLAnchorElement | HTMLAreaElement;

  const cleanAnchor = (anchor: Anchor): void => {
    if (anchor.hasAttribute('ping')) {
      anchor.removeAttribute('ping');
      reportDelta({ pingsRemoved: 1 });
    }

    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#')) return;

    let result;
    try {
      const resolved = new URL(rawHref, document.baseURI);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      result = cleanUrl(resolved.href, { amp: true, redirects: true, extraParams });
    } catch {
      return;
    }
    if (!result.changed) return;

    anchor.setAttribute('href', result.url);
    reportDelta({
      linksCleaned: 1,
      ampUnwrapped: result.ampNormalized ? 1 : 0,
      redirectsUnwrapped: result.redirectUnwrapped ? 1 : 0,
      params: result.removedParams.map((name) => name.toLowerCase()),
    });
  };

  const cleanElement = (element: Element): void => {
    if (element instanceof HTMLAnchorElement || element instanceof HTMLAreaElement) {
      cleanAnchor(element);
    }
  };

  const cleanSubtree = (root: ParentNode): void => {
    if (root instanceof Element) cleanElement(root);
    root.querySelectorAll(ANCHOR_SELECTOR).forEach((element) => cleanElement(element));
  };

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest(ANCHOR_SELECTOR);
      if (anchor) cleanAnchor(anchor as Anchor);
    },
    true,
  );

  document.addEventListener(
    'auxclick',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest(ANCHOR_SELECTOR);
      if (anchor) cleanAnchor(anchor as Anchor);
    },
    true,
  );

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        if (
          mutation.target instanceof HTMLAnchorElement ||
          mutation.target instanceof HTMLAreaElement
        ) {
          cleanAnchor(mutation.target);
        }
        continue;
      }
      for (const added of mutation.addedNodes) {
        if (added.nodeType !== Node.ELEMENT_NODE) continue;
        const element = added as Element;
        if (!element.isConnected) continue;
        cleanSubtree(element);
      }
    }
  });
  observer.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'ping'],
  });

  const initialSweep = (): void => cleanSubtree(document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialSweep, { once: true });
  } else {
    initialSweep();
  }

  // --- 2. Top-frame duties: URL cleanup, SPA events ----------------------

  let lastSeenUrl = location.href;

  const cleanAddress = (): string | null => {
    if (!top) return null;
    const current = location.href;
    const result = cleanUrl(current, { amp: true, redirects: true, extraParams });
    if (!result.changed || result.ampNormalized) return null;
    // history.replaceState only accepts same-origin destinations; a
    // cross-origin redirect wrapper on a later SPA update is left alone.
    if (result.redirectUnwrapped) {
      try {
        if (new URL(result.url).origin !== location.origin) return null;
      } catch {
        return null;
      }
    }
    try {
      history.replaceState(history.state, '', result.url);
      reportDelta({
        urlCleaned: 1,
        ampUnwrapped: 0,
        redirectsUnwrapped: result.redirectUnwrapped ? 1 : 0,
        params: result.removedParams.map((name) => name.toLowerCase()),
      });
      return result.url;
    } catch {
      // Some documents disallow history manipulation; leave the address as-is.
      return null;
    }
  };

  if (top) {
    const cleanedOnStart = cleanAddress();
    // Report the cleaned address on pageStart; two isolated scripts share this
    // document, so only a trailing urlChanged survives either arrival order.
    send({ type: MSG.pageStart, url: cleanedOnStart ?? location.href });
    if (cleanedOnStart !== null) reportUrlChanged(cleanedOnStart);

    window.addEventListener('popstate', () => {
      const cleaned = cleanAddress();
      lastSeenUrl = cleaned ?? location.href;
      reportUrlChanged(lastSeenUrl);
    });

    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data as
        | {
            __observerGuard?: unknown;
            type?: unknown;
            url?: unknown;
            removedParams?: unknown;
            ampNormalized?: unknown;
            redirectUnwrapped?: unknown;
          }
        | null;
      if (!data || data.__observerGuard !== CHANNEL || data.type !== 'spa') return;
      if (typeof data.url !== 'string') return;
      const params = Array.isArray(data.removedParams)
        ? data.removedParams
            .filter((name): name is string => typeof name === 'string')
            .slice(0, MAX_PENDING_PARAMS)
        : [];
      reportUrlChanged(data.url);
      reportDelta({
        urlCleaned: 1,
        ampUnwrapped: data.ampNormalized === true ? 1 : 0,
        redirectsUnwrapped: data.redirectUnwrapped === true ? 1 : 0,
        params,
      });
    });

    window.setInterval(() => {
      if (location.href === lastSeenUrl) return;
      lastSeenUrl = location.href;
      reportUrlChanged(lastSeenUrl);
    }, URL_POLL_MS);
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      lastSeenUrl = location.href;
      send({ type: MSG.pageStart, url: lastSeenUrl });
    });
  }

  // --- 3. Live settings: custom tracking params -------------------------

  let lastCustomKey: string | null = null;
  const applySettings = (settings: Settings): void => {
    const next = settings.modules.links.customParams;
    const key = next.join('\n');
    const changed = key !== lastCustomKey;
    lastCustomKey = key;
    extraParams = next;
    postConfig();
    if (!changed) return;

    // Re-clean links and address now that custom params are known (also runs
    // once on startup so params saved before page load apply immediately).
    cleanSubtree(document);
    const cleaned = cleanAddress();
    if (cleaned !== null) {
      lastSeenUrl = cleaned;
      reportUrlChanged(cleaned);
    }
  };

  void loadSettings()
    .then((settings) => applySettings(settings))
    .catch(() => undefined);
  onSettingsChanged(applySettings);

  window.addEventListener('pagehide', flush, true);
});
