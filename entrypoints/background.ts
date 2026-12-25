import { defineBackground } from 'wxt/utils/define-background';
import { browser, type Browser } from 'wxt/browser';
import {
  MSG,
  type OgMessage,
  type SyncResponse,
} from '../src/core/messages';
import { hasSiteAccess } from '../src/core/permissions';
import { ensureSettings, loadSettings, updateSettings } from '../src/core/settings';
import { SETTINGS_KEY, type Settings } from '../src/core/settings-model';
import { cleanUrl } from '../src/core/urls';
import {
  addCanvasReads,
  addLinksDelta,
  recordPageStart,
  recordUrlChanged,
  removeTabNotes,
  type NotesSender,
} from '../src/background/notes';
import { copyCleanLinkInTab } from '../src/background/copy';
import { scheduleReconcile, scheduleReconcileInBackground } from '../src/background/sync';

export const CONTEXT_MENU_COPY = 'og-copy-clean-link';

function senderToNotesSender(sender: Browser.runtime.MessageSender): NotesSender | null {
  const tabId = sender.tab?.id;
  // Field Notes are collected from the top frame only.
  if (tabId === undefined || tabId < 0 || sender.frameId !== 0) return null;
  const url = typeof sender.url === 'string' ? sender.url : '';
  const docId = sender.documentId ?? url;
  if (!docId) return null;
  return { tabId, docId, url };
}

async function handleSync(): Promise<SyncResponse> {
  try {
    await scheduleReconcile();
    return { ok: true, hasAccess: await hasSiteAccess() };
  } catch (error) {
    let hasAccess = false;
    try {
      hasAccess = await hasSiteAccess();
    } catch {
      // Permission state is best-effort while reporting the failure.
    }
    return {
      ok: false,
      hasAccess,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function cleanLinkForSettings(rawUrl: string, settings: Settings) {
  return cleanUrl(rawUrl, {
    amp: true,
    redirects: true,
    extraParams: settings.modules.links.customParams,
  });
}

async function registerContextMenus(): Promise<void> {
  const menus = browser.contextMenus;
  if (!menus) return;
  try {
    await menus.removeAll();
  } catch {
    // Nothing registered yet, or the API is unavailable; creation still gets a try.
  }
  try {
    menus.create(
      {
        id: CONTEXT_MENU_COPY,
        title: 'Copy clean link',
        contexts: ['link'],
      },
      () => {
        // Reading lastError suppresses "duplicate id" noise from Chrome.
        void browser.runtime.lastError;
      },
    );
  } catch (error) {
    console.warn('[Observer Guard] Could not register the context menu.', error);
  }
}

async function handleToggleDimmerCommand(): Promise<void> {
  try {
    await updateSettings((draft) => {
      draft.modules.dimmer.enabled = !draft.modules.dimmer.enabled;
    });
    scheduleReconcileInBackground();
  } catch (error) {
    console.warn('[Observer Guard] Could not toggle Dimmer from the keyboard shortcut.', error);
  }
}

async function handleCopyCleanLinkCommand(): Promise<void> {
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab || typeof tab.id !== 'number' || typeof tab.url !== 'string') return;
    if (!/^https?:\/\//i.test(tab.url)) return;
    const settings = await loadSettings();
    const result = cleanLinkForSettings(tab.url, settings);
    await copyCleanLinkInTab(tab.id, result.url, result.changed);
  } catch (error) {
    console.warn('[Observer Guard] Could not copy the current tab link from the shortcut.', error);
  }
}

async function handleContextMenuCopyCleanLink(
  info: Browser.contextMenus.OnClickData,
  tab?: Browser.tabs.Tab,
): Promise<void> {
  if (info.menuItemId !== CONTEXT_MENU_COPY) return;
  if (typeof info.linkUrl !== 'string' || info.linkUrl.length === 0) return;
  if (!tab || typeof tab.id !== 'number') return;
  try {
    const settings = await loadSettings();
    const result = cleanLinkForSettings(info.linkUrl, settings);
    await copyCleanLinkInTab(tab.id, result.url, result.changed);
  } catch (error) {
    console.warn('[Observer Guard] Could not copy clean link from the context menu.', error);
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener((details) => {
    void (async () => {
      await ensureSettings().catch((error) => {
        console.error('[Observer Guard] Could not initialize settings.', error);
      });
      await registerContextMenus();
      if (details.reason === 'install') {
        try {
          await browser.tabs.create({ url: browser.runtime.getURL('/options.html') });
        } catch {
          // Opening onboarding is a convenience; the toolbar button still works.
        }
      }
      scheduleReconcileInBackground();
    })();
  });

  browser.runtime.onStartup.addListener(() => {
    void (async () => {
      await ensureSettings().catch((error) =>
        console.error('[Observer Guard] Could not initialize settings.', error),
      );
      await registerContextMenus();
      scheduleReconcileInBackground();
    })();
  });

  browser.permissions.onAdded.addListener(() => scheduleReconcileInBackground());
  browser.permissions.onRemoved.addListener(() => scheduleReconcileInBackground());

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (Object.prototype.hasOwnProperty.call(changes, SETTINGS_KEY)) scheduleReconcileInBackground();
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void removeTabNotes(tabId).catch(() => undefined);
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    void handleContextMenuCopyCleanLink(info, tab);
  });

  browser.commands.onCommand.addListener((command) => {
    if (command === 'toggle-dimmer') {
      void handleToggleDimmerCommand();
    } else if (command === 'copy-clean-link') {
      void handleCopyCleanLinkCommand();
    }
  });

  browser.runtime.onMessage.addListener((raw, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return undefined;
    if (!raw || typeof raw !== 'object') return undefined;
    const message = raw as Partial<OgMessage> & { type?: unknown };
    const type = message.type;
    if (typeof type !== 'string') return undefined;

    if (type === MSG.sync) {
      void handleSync().then(sendResponse);
      return true;
    }

    if (
      type !== MSG.pageStart &&
      type !== MSG.urlChanged &&
      type !== MSG.canvasStats &&
      type !== MSG.linksStats
    ) {
      return undefined;
    }

    let meta = senderToNotesSender(sender);
    if (!meta) {
      sendResponse({ ok: false });
      return false;
    }
    // Prefer the URL the page script reported (e.g. the cleaned address) over
    // the request URL the browser attached to the message.
    const reportedUrl = (message as { url?: unknown }).url;
    if (typeof reportedUrl === 'string' && reportedUrl.length > 0) {
      meta = { ...meta, url: reportedUrl };
    }

    let task: Promise<void>;
    if (type === MSG.pageStart) {
      task = recordPageStart(meta);
    } else if (type === MSG.urlChanged) {
      task = recordUrlChanged(meta, meta.url);
    } else if (type === MSG.canvasStats) {
      const delta = (message as { delta?: { count?: unknown } }).delta;
      task = addCanvasReads(meta, typeof delta?.count === 'number' ? delta.count : 0);
    } else {
      const delta = (message as { delta?: unknown }).delta as Parameters<typeof addLinksDelta>[1];
      task = addLinksDelta(meta, delta);
    }

    task
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        console.warn('[Observer Guard] Field Notes update failed.', error);
        sendResponse({ ok: false });
      });
    return true;
  });
});
