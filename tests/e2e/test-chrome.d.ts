/**
 * Minimal typing for the `chrome.*` APIs called from Playwright evaluate
 * callbacks against the installed extension. Test-only; never imported by
 * extension code.
 */
interface TestChromeTab {
  id?: number;
  url?: string;
  title?: string;
  windowId?: number;
  active?: boolean;
}

interface TestChromeApi {
  storage: {
    local: {
      get(keys: string | null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
    session: {
      clear(): Promise<void>;
      get(keys: string | null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(key: string): Promise<void>;
    };
  };
  runtime: {
    sendMessage(message: unknown): Promise<unknown>;
    openOptionsPage?: () => Promise<void>;
  };
  action: {
    getBadgeText(details: { tabId?: number }): Promise<string>;
  };
  tabs: {
    query(queryInfo: Record<string, unknown>): Promise<TestChromeTab[]>;
    query(queryInfo: Record<string, unknown>, callback: (tabs: TestChromeTab[]) => void): void;
  };
  declarativeNetRequest: {
    getDynamicRules(): Promise<unknown[]>;
  };
  scripting: {
    getRegisteredContentScripts(): Promise<unknown[]>;
  };
}

declare const chrome: TestChromeApi;
