import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { browser } from 'wxt/browser';
import { MSG } from '../src/core/messages';

const CHANNEL = 'observerGuard.canvas';
const FLUSH_DELAY = 100;
const URL_POLL_MS = 800;
const MAX_DELTA_PER_MESSAGE = 5000;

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
  if (!isTopFrame()) return;

  let pendingReads = 0;
  let flushTimer: number | null = null;

  const flush = (): void => {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (pendingReads <= 0) return;
    const count = pendingReads;
    pendingReads = 0;
    send({ type: MSG.canvasStats, delta: { count } });
  };

  const reportReads = (delta: number): void => {
    pendingReads = Math.min(1_000_000, pendingReads + delta);
    if (flushTimer === null) flushTimer = window.setTimeout(flush, FLUSH_DELAY);
  };

  let lastCumulative = 0;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data as { __observerGuard?: unknown; type?: unknown; count?: unknown } | null;
    if (!data || data.__observerGuard !== CHANNEL) return;
    if (data.type === 'reads') {
      if (typeof data.count !== 'number' || !Number.isFinite(data.count)) return;
      const cumulative = Math.max(0, Math.min(1_000_000, Math.floor(data.count)));
      if (cumulative > lastCumulative) {
        reportReads(Math.min(cumulative - lastCumulative, MAX_DELTA_PER_MESSAGE));
        lastCumulative = cumulative;
      }
    }
  });

  // Ask the main-world script for its current count in case a read happened
  // before this listener attached. The main script rebroadcasts on query.
  const requestSnapshot = (): void => {
    try {
      window.postMessage({ __observerGuard: CHANNEL, type: 'query' }, '*');
    } catch {
      // Ignore teardown races.
    }
  };

  requestSnapshot();
  window.setTimeout(requestSnapshot, 250);
  window.addEventListener('load', requestSnapshot, { once: true });

  send({ type: MSG.pageStart, url: location.href });

  let lastSeenUrl = location.href;
  window.setInterval(() => {
    if (location.href === lastSeenUrl) return;
    lastSeenUrl = location.href;
    send({ type: MSG.urlChanged, url: lastSeenUrl });
  }, URL_POLL_MS);

  window.addEventListener('pagehide', flush, true);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    lastSeenUrl = location.href;
    send({ type: MSG.pageStart, url: lastSeenUrl });
  });
});
