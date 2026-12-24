import { describe, expect, it } from 'vitest';
import { createDefaultSettings, type Settings } from '../../src/core/settings-model';
import {
  describeModuleStatus,
  displayHost,
  formatParamSummary,
  hostnameOf,
  isAllowlistedFor,
  pageInfoFromTab,
} from '../../src/popup/model';
import { MODULE_IDS } from '../../src/core/settings-model';

function settingsWith(mutate: (settings: Settings) => void): Settings {
  const settings = createDefaultSettings();
  mutate(settings);
  return settings;
}

describe('hostnameOf', () => {
  it('returns a normalized hostname for http(s) URLs', () => {
    expect(hostnameOf('https://Example.com:8443/path?x=1')).toBe('example.com');
    expect(hostnameOf('http://news.example.com/')).toBe('news.example.com');
    expect(hostnameOf('https://[::1]:3000/')).toBe('[::1]');
    expect(hostnameOf('http://127.0.0.1:8080/')).toBe('127.0.0.1');
  });

  it('returns null for non-web URLs and invalid input', () => {
    expect(hostnameOf('chrome://settings')).toBeNull();
    expect(hostnameOf('chrome-extension://abc/options.html')).toBeNull();
    expect(hostnameOf('file:///tmp/page.html')).toBeNull();
    expect(hostnameOf('about:blank')).toBeNull();
    expect(hostnameOf('')).toBeNull();
    expect(hostnameOf(null)).toBeNull();
    expect(hostnameOf(undefined)).toBeNull();
    expect(hostnameOf('not a url')).toBeNull();
  });
});

describe('pageInfoFromTab', () => {
  it('extracts id, url, host and web status', () => {
    expect(pageInfoFromTab({ id: 7, url: 'https://example.com/a' })).toEqual({
      tabId: 7,
      url: 'https://example.com/a',
      host: 'example.com',
      isWeb: true,
    });
  });

  it('handles tabs without a URL or with privileged pages', () => {
    expect(pageInfoFromTab(null)).toEqual({ tabId: null, url: null, host: null, isWeb: false });
    expect(pageInfoFromTab(undefined)).toEqual({ tabId: null, url: null, host: null, isWeb: false });
    expect(pageInfoFromTab({ id: 3 })).toEqual({ tabId: 3, url: null, host: null, isWeb: false });
    expect(pageInfoFromTab({ id: 3, url: 'chrome://extensions' })).toEqual({
      tabId: 3,
      url: 'chrome://extensions',
      host: null,
      isWeb: false,
    });
  });
});

describe('describeModuleStatus', () => {
  const host = 'news.example.com';

  it('reports no-site without a web host', () => {
    for (const id of MODULE_IDS) {
      expect(describeModuleStatus(createDefaultSettings(), id, null, true)).toEqual({
        kind: 'no-site',
        label: 'NO SITE',
        siteAction: null,
      });
    }
  });

  it('reports active for an enabled, non-exempt module with site access', () => {
    const settings = settingsWith((s) => {
      s.modules.dimmer.enabled = true;
    });
    for (const id of MODULE_IDS) {
      expect(describeModuleStatus(settings, id, host, true)).toEqual({
        kind: 'active',
        label: 'ACTIVE',
        siteAction: 'exempt',
      });
    }
    // Dimmer is the one module that defaults to off.
    expect(describeModuleStatus(createDefaultSettings(), 'dimmer', host, true)).toEqual({
      kind: 'off',
      label: 'OFF',
      siteAction: 'exempt',
    });
  });

  it('reports no-access when the module is on but host access is missing', () => {
    const status = describeModuleStatus(createDefaultSettings(), 'canvas', host, false);
    expect(status).toEqual({ kind: 'no-access', label: 'NO ACCESS', siteAction: 'exempt' });
  });

  it('reports off for a disabled module and still offers a per-site exemption', () => {
    const settings = settingsWith((s) => {
      s.modules.dimmer.enabled = false;
      s.modules.links.enabled = false;
    });
    expect(describeModuleStatus(settings, 'dimmer', host, true)).toEqual({
      kind: 'off',
      label: 'OFF',
      siteAction: 'exempt',
    });
    expect(describeModuleStatus(settings, 'links', host, false)).toEqual({
      kind: 'off',
      label: 'OFF',
      siteAction: 'exempt',
    });
  });

  it('reports allowed for an allowlisted site, taking precedence over module state', () => {
    const settings = settingsWith((s) => {
      s.allowlist.links = ['example.com'];
      s.modules.canvas.enabled = false;
      s.allowlist.canvas = ['news.example.com'];
    });
    expect(describeModuleStatus(settings, 'links', host, true)).toEqual({
      kind: 'allowed',
      label: 'OFF HERE',
      siteAction: 'restore',
    });
    expect(describeModuleStatus(settings, 'links', host, false)).toEqual({
      kind: 'allowed',
      label: 'OFF HERE',
      siteAction: 'restore',
    });
    expect(describeModuleStatus(settings, 'canvas', host, true)).toEqual({
      kind: 'allowed',
      label: 'OFF HERE',
      siteAction: 'restore',
    });
  });
});

describe('isAllowlistedFor', () => {
  it('matches exact hosts and subdomains, ignoring null hosts and other modules', () => {
    const settings = settingsWith((s) => {
      s.allowlist.canvas = ['example.com'];
    });
    expect(isAllowlistedFor(settings, 'canvas', 'example.com')).toBe(true);
    expect(isAllowlistedFor(settings, 'canvas', 'news.example.com')).toBe(true);
    expect(isAllowlistedFor(settings, 'canvas', 'notexample.com')).toBe(false);
    expect(isAllowlistedFor(settings, 'canvas', null)).toBe(false);
    expect(isAllowlistedFor(settings, 'links', 'example.com')).toBe(false);
  });
});

describe('displayHost', () => {
  it('returns the host or a friendly fallback', () => {
    expect(displayHost('example.com')).toBe('example.com');
    expect(displayHost(null)).toBe('Not a website');
  });
});

describe('formatParamSummary', () => {
  it('formats counts sorted by frequency then name, omitting single counts', () => {
    expect(formatParamSummary({ utm_source: 3, fbclid: 1, gclid: 2, zero: 0, gbraid: 1 })).toBe(
      'utm_source ×3, gclid ×2, fbclid, gbraid',
    );
  });

  it('returns an empty string when nothing was counted', () => {
    expect(formatParamSummary({})).toBe('');
    expect(formatParamSummary({ utm_source: 0 })).toBe('');
  });
});
