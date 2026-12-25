import { browser } from 'wxt/browser';

/**
 * Injected into the active tab with chrome.scripting.executeScript. MUST stay
 * completely self-contained: no references to imports or module scope, because
 * the function is serialized and evaluated in the page's isolated world.
 */
export async function copyCleanLinkInPage(cleanedUrl: string, changed: boolean): Promise<boolean> {
  async function writeClipboard(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall back to execCommand below (also covers unfocused documents).
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '-9999px';
      area.style.opacity = '0';
      const parent = document.body ?? document.documentElement;
      if (!parent) return false;
      parent.appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }

  const copied = await writeClipboard(cleanedUrl);

  try {
    const hostId = 'og-copy-toast';
    const existing = document.getElementById(hostId);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = hostId;
    host.setAttribute('data-og-toast', '');
    host.style.position = 'fixed';
    host.style.right = '18px';
    host.style.bottom = '18px';
    host.style.zIndex = '2147483647';
    host.style.pointerEvents = 'none';

    const shadow = host.attachShadow({ mode: 'open' });
    const box = document.createElement('div');
    box.textContent = !copied
      ? 'Could not copy link'
      : changed
        ? 'Copied clean link'
        : 'Copied — already clean';
    box.setAttribute('role', 'status');
    box.style.pointerEvents = 'none';
    box.style.padding = '9px 13px';
    box.style.border = '1px solid #2a302a';
    box.style.borderLeft = `3px solid ${copied ? '#e3a34b' : '#d46a5e'}`;
    box.style.borderRadius = '6px';
    box.style.background = '#0b0d0b';
    box.style.color = '#e9e3d3';
    box.style.font =
      '12px/1.4 "Departure Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    box.style.letterSpacing = '0.02em';
    box.style.boxShadow = '0 8px 24px rgb(0 0 0 / 0.45)';
    shadow.append(box);

    const parent = document.body ?? document.documentElement;
    if (parent) parent.append(host);
    window.setTimeout(() => host.remove(), 2200);
  } catch {
    // The toast is best-effort; the clipboard write above is what matters.
  }

  return copied;
}

/** Copies a cleaned URL in a tab and shows the brief Shadow DOM toast. */
export async function copyCleanLinkInTab(
  tabId: number,
  cleanedUrl: string,
  changed: boolean,
): Promise<void> {
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      func: copyCleanLinkInPage,
      args: [cleanedUrl, changed],
    });
  } catch (error) {
    console.warn('[Observer Guard] Could not copy clean link into the tab.', error);
  }
}
