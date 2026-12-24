import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { cleanUrl } from '../src/core/urls';
import { isGuarded, patchMethod, reflectApply } from '../src/page/native';

const CHANNEL = 'observerGuard.links';

function sameOriginUrl(raw: string | URL): string | null {
  try {
    const absolute = new URL(raw instanceof URL ? raw.href : raw, location.href);
    if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return null;
    if (absolute.origin !== location.origin) return null;
    return absolute.href;
  } catch {
    return null;
  }
}

/**
 * Patch history.pushState/replaceState in the page's main world so SPAs
 * cannot put tracking parameters back into the address bar. Cleaned calls
 * notify the isolated companion through postMessage for Field Notes.
 */
function installHistoryGuard(): void {
  const proto = History.prototype;
  const post = window.postMessage.bind(window);

  for (const method of ['pushState', 'replaceState'] as const) {
    patchMethod(proto, method, (original, thisArg, args) => {
      const nextArgs = [...args] as Parameters<History['pushState']>;
      const rawUrl = nextArgs[2];
      let report: { url: string; removedParams: string[]; ampNormalized: boolean } | null = null;

      if (rawUrl !== undefined && rawUrl !== null) {
        const absolute = sameOriginUrl(rawUrl);
        if (absolute) {
          const result = cleanUrl(absolute, { amp: true });
          if (result.changed) {
            const cleaned = sameOriginUrl(result.url);
            if (cleaned) {
              nextArgs[2] = cleaned;
              report = {
                url: cleaned,
                removedParams: result.removedParams.map((name) => name.toLowerCase()),
                ampNormalized: result.ampNormalized,
              };
            }
          }
        }
      }

      const result = reflectApply(original, thisArg, nextArgs);
      if (report) {
        try {
          post({ __observerGuard: CHANNEL, type: 'spa', ...report }, '*');
        } catch {
          // Document teardown; ignore.
        }
      }
      return result;
    });
  }
}

export default defineUnlistedScript(() => {
  if (typeof History === 'undefined' || isGuarded(History.prototype.pushState)) return;
  installHistoryGuard();
});
