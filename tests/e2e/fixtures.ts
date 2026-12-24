import { test as base, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import http from 'node:http';
import https from 'node:https';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SETTINGS_KEY, createDefaultSettings, normalizeSettings, type Settings } from '../../src/core/settings-model';
import type { DnrRule } from '../../src/modules/dnr';
import type { TabNotes } from '../../src/background/notes';

export const ROOT = process.cwd();
export const E2E_EXT_PATH = path.resolve(ROOT, '.output-e2e/chrome-mv3');
export const PROD_EXT_PATH = path.resolve(ROOT, '.output/chrome-mv3');

export const HOST_RESOLVER_RULES = [
  'MAP ogtest.test 127.0.0.1',
  'MAP *.ogtest.test 127.0.0.1',
  'MAP google.com 127.0.0.1',
  'MAP www.google.com 127.0.0.1',
  'MAP *.google.com 127.0.0.1',
  'MAP *.cdn.ampproject.org 127.0.0.1',
  'MAP intranet 127.0.0.1',
  'MAP *.localhost 127.0.0.1',
].join(', ');

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7ZcZsAAAAASUVORK5CYII=',
  'base64',
);

const DEFAULT_HTML = '<!doctype html><html><head><meta charset="utf-8"><title>Observer Guard test page</title></head><body><h1>Test page</h1></body></html>';

export interface Hit {
  server: 'http' | 'https';
  method: string;
  host: string;
  path: string;
  headers: http.IncomingHttpHeaders;
}

export interface TabRef {
  id: number;
  url: string;
  title: string;
  windowId: number;
}

export interface RegisteredScript {
  id: string;
  js?: string[];
  matches?: string[];
  excludeMatches?: string[];
  runAt?: string;
  allFrames?: boolean;
  world?: string;
  persistAcrossSessions?: boolean;
}

export interface SyncResponse {
  ok: boolean;
  hasAccess: boolean;
  error?: string;
}

class TestServers {
  httpPort = 0;
  httpsPort = 0;
  readonly hits: Hit[] = [];
  private httpHtml = DEFAULT_HTML;
  private httpsHtml = DEFAULT_HTML;
  private readonly httpServer: http.Server;
  private readonly httpsServer: https.Server;

  constructor() {
    this.httpServer = http.createServer((req, res) => this.handle('http', req, res));
    const cert = readFileSync(path.join(ROOT, 'tests/fixtures/localhost-cert.pem'));
    const key = readFileSync(path.join(ROOT, 'tests/fixtures/localhost-key.pem'));
    this.httpsServer = https.createServer({ cert, key }, (req, res) => this.handle('https', req, res));
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.httpServer.listen(0, '127.0.0.1', resolve));
    await new Promise<void>((resolve) => this.httpsServer.listen(0, '127.0.0.1', resolve));
    this.httpPort = (this.httpServer.address() as { port: number }).port;
    this.httpsPort = (this.httpsServer.address() as { port: number }).port;
  }

  async stop(): Promise<void> {
    this.httpServer.closeAllConnections();
    this.httpsServer.closeAllConnections();
    await new Promise<void>((resolve) => this.httpServer.close(() => resolve()));
    await new Promise<void>((resolve) => this.httpsServer.close(() => resolve()));
  }

  setHtml(html: string, which: 'http' | 'https' = 'http'): void {
    if (which === 'http') this.httpHtml = html;
    else this.httpsHtml = html;
  }

  clearHits(): void {
    this.hits.length = 0;
  }

  hitsFor(pathname: string): Hit[] {
    return this.hits.filter((hit) => hit.path === pathname || hit.path.startsWith(`${pathname}?`));
  }

  private handle(server: 'http' | 'https', req: http.IncomingMessage, res: http.ServerResponse): void {
    const pathAndQuery = req.url ?? '/';
    const hit: Hit = {
      server,
      method: req.method ?? 'GET',
      host: req.headers.host ?? '',
      path: pathAndQuery,
      headers: req.headers,
    };
    this.hits.push(hit);

    if (pathAndQuery === '/favicon.ico') {
      res.writeHead(204, { 'cache-control': 'no-store' });
      res.end();
      return;
    }
    if (pathAndQuery === '/pixel.png' || pathAndQuery.startsWith('/pixel.png?')) {
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      res.end(PIXEL_PNG);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(server === 'http' ? this.httpHtml : this.httpsHtml);
  }
}

export interface App {
  extPath: string;
  hasHostAccessBuild: boolean;
  context: BrowserContext;
  extId: string;
  control: Page;
  sw: Worker;
  httpPort: number;
  httpsPort: number;
  hits: Hit[];
  setHtml(html: string, which?: 'http' | 'https'): void;
  clearHits(): void;
  hitsFor(pathname: string): Hit[];
  newPage(): Promise<Page>;
  openOptions(): Promise<Page>;
  openPopup(target?: Page | TabRef): Promise<Page>;
  reset(): Promise<void>;
  closeTestPages(): Promise<void>;
  sync(): Promise<SyncResponse>;
  getSettings(): Promise<Settings>;
  patchSettings(mutator: (draft: Settings) => void): Promise<Settings>;
  getRules(): Promise<DnrRule[]>;
  getScripts(): Promise<RegisteredScript[]>;
  getSession(): Promise<Record<string, unknown>>;
  currentUrl(page: Page): Promise<string>;
  tabInfoFor(page: Page): Promise<TabRef>;
  notes(tabId: number): Promise<TabNotes | null>;
  currentTabId(page: Page): Promise<number>;
  dispose(): Promise<void>;
}

export interface LaunchOptions {
  extPath?: string;
  hasHostAccessBuild?: boolean;
}

export async function launchApp(options: LaunchOptions = {}): Promise<App> {
  const extPath = options.extPath ?? E2E_EXT_PATH;
  const hasHostAccessBuild = options.hasHostAccessBuild ?? true;
  const userDataDir = mkdtempSync(path.join(tmpdir(), 'og-e2e-'));
  const servers = new TestServers();
  await servers.start();

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    ignoreHTTPSErrors: true,
    acceptDownloads: false,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      '--ignore-certificate-errors',
      `--host-resolver-rules=${HOST_RESOLVER_RULES}`,
      '--disable-background-networking',
      '--no-first-run',
    ],
  });

  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 20_000 });
  const extId = new URL(sw.url()).host;

  // Let the install handler finish opening its onboarding tab, then close
  // everything except a dedicated control page.
  await new Promise((resolve) => setTimeout(resolve, 500));
  const control = await context.newPage();
  await control.goto(`chrome-extension://${extId}/options.html`);
  await control.waitForLoadState('domcontentloaded');
  for (const page of context.pages()) {
    if (page !== control && !page.isClosed()) await page.close().catch(() => undefined);
  }

  const app: App = {
    extPath,
    hasHostAccessBuild,
    context,
    extId,
    control,
    sw,
    httpPort: servers.httpPort,
    httpsPort: servers.httpsPort,
    hits: servers.hits,

    setHtml(html, which = 'http') {
      servers.setHtml(html, which);
    },
    clearHits() {
      servers.clearHits();
    },
    hitsFor(pathname) {
      return servers.hitsFor(pathname);
    },

    async newPage() {
      return context.newPage();
    },

    async openOptions() {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extId}/options.html`);
      await page.waitForSelector('.page');
      return page;
    },

    async openPopup(target) {
      let tab: TabRef;
      if (!target) {
        tab = await app.tabInfoFor(control);
      } else if (typeof (target as Page).url === 'function') {
        tab = await app.tabInfoFor(target as Page);
      } else {
        tab = target as TabRef;
      }
      const page = await context.newPage();
      await page.setViewportSize({ width: 356, height: 900 });
      await page.addInitScript((tabInfo) => {
        const tabsApi = chrome.tabs;
        const originalQuery = tabsApi.query.bind(tabsApi);
        // Test-only: emulate the action popup being anchored to a specific tab.
        const patchedQuery = (
          query?: { active?: boolean; currentWindow?: boolean },
          callback?: (result: unknown[]) => void,
        ): Promise<unknown[]> | void => {
          if (query && query.active && query.currentWindow) {
            const result = [tabInfo];
            if (typeof callback === 'function') {
              callback(result);
              return;
            }
            return Promise.resolve(result);
          }
          return (originalQuery as (...args: unknown[]) => Promise<unknown[]> | void)(query, callback);
        };
        (tabsApi as unknown as { query: typeof patchedQuery }).query = patchedQuery;
      }, tab);
      await page.goto(`chrome-extension://${extId}/popup.html`);
      await page.waitForSelector('.og-popup');
      return page;
    },

    async closeTestPages() {
      for (const page of context.pages()) {
        if (page !== control && !page.isClosed()) {
          await page.close().catch(() => undefined);
        }
      }
    },

    async reset() {
      await app.closeTestPages();
      servers.clearHits();
      servers.setHtml(DEFAULT_HTML, 'http');
      servers.setHtml(DEFAULT_HTML, 'https');
      const defaults = createDefaultSettings();
      await control.evaluate(
        async ({ key, value }) => {
          await chrome.storage.session.clear();
          await chrome.storage.local.set({ [key]: value });
        },
        { key: SETTINGS_KEY, value: defaults },
      );
      await app.sync();
    },

    async sync() {
      const response = (await control.evaluate(() =>
        chrome.runtime.sendMessage({ type: 'og:sync' }),
      )) as SyncResponse;
      if (!response || response.ok !== true) {
        throw new Error(`Reconcile failed: ${JSON.stringify(response)}`);
      }
      return response;
    },

    async getSettings() {
      const raw = await control.evaluate(async (key) => {
        const stored = await chrome.storage.local.get(key);
        return stored[key] as unknown;
      }, SETTINGS_KEY);
      return normalizeSettings(raw);
    },

    async patchSettings(mutator) {
      const draft = await app.getSettings();
      mutator(draft);
      await control.evaluate(
        async ({ key, value }) => {
          await chrome.storage.local.set({ [key]: value });
        },
        { key: SETTINGS_KEY, value: draft },
      );
      await app.sync();
      return app.getSettings();
    },

    async getRules() {
      return (await control.evaluate(() =>
        chrome.declarativeNetRequest.getDynamicRules(),
      )) as unknown as DnrRule[];
    },

    async getScripts() {
      return (await control.evaluate(() =>
        chrome.scripting.getRegisteredContentScripts(),
      )) as unknown as RegisteredScript[];
    },

    async getSession() {
      return (await control.evaluate(() => chrome.storage.session.get(null))) as Record<string, unknown>;
    },

    async currentUrl(page) {
      return page.evaluate(() => location.href);
    },

    async tabInfoFor(page) {
      const url = await app.currentUrl(page);
      const tabs = (await control.evaluate(async () => {
        const all = await chrome.tabs.query({});
        return all.map((tab) => ({
          id: tab.id as number,
          url: tab.url ?? '',
          title: tab.title ?? '',
          windowId: tab.windowId,
          active: tab.active,
        }));
      })) as (TabRef & { active: boolean })[];
      const activeMatch = tabs.find((tab) => tab.active && tab.url === url);
      const match = activeMatch ?? tabs.find((tab) => tab.url === url);
      if (!match) throw new Error(`No tab found for ${url}: ${JSON.stringify(tabs)}`);
      return { id: match.id, url: match.url, title: match.title, windowId: match.windowId };
    },

    async notes(tabId) {
      const value = await control.evaluate(
        async (key) => {
          const stored = await chrome.storage.session.get(key);
          return (stored[key] ?? null) as unknown;
        },
        `og.notes.${tabId}`,
      );
      return (value as TabNotes | null) ?? null;
    },

    async currentTabId(page) {
      return (await app.tabInfoFor(page)).id;
    },

    async dispose() {
      await context.close().catch(() => undefined);
      await servers.stop().catch(() => undefined);
      try {
        rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        // Temp directory cleanup is best-effort on Windows.
      }
    },
  };

  if (hasHostAccessBuild) await app.reset();
  return app;
}

export const test = base.extend<{ _reset: void }, { app: App }>({
  app: [
    async ({}, use) => {
      const app = await launchApp();
      await use(app);
      await app.dispose();
    },
    { scope: 'worker' },
  ],
  _reset: [
    async ({ app }, use) => {
      await app.reset();
      await use();
      await app.closeTestPages();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';

export function testUserAgentLabel(): string {
  return 'Observer Guard E2E';
}
