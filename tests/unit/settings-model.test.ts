import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIMMER_LEVEL,
  MAX_DIMMER_LEVEL,
  MIN_DIMMER_LEVEL,
  SETTINGS_SCHEMA_VERSION,
  clampDimmerLevel,
  createDefaultSettings,
  normalizeSettings,
  setModuleEnabled,
} from '../../src/core/settings-model';
import {
  MAX_CUSTOM_PARAMS,
  normalizeCustomParam,
  normalizeCustomParams,
} from '../../src/modules/links/params';

describe('settings model', () => {
  it('creates privacy-protective defaults, with Dimmer off', () => {
    const settings = createDefaultSettings();
    expect(settings).toMatchObject({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      modules: {
        canvas: { enabled: true },
        links: { enabled: true, customParams: [] },
        https: { enabled: true },
        dimmer: { enabled: false, level: DEFAULT_DIMMER_LEVEL },
        signal: { enabled: true, gpc: true, trimReferrer: true },
      },
      allowlist: { canvas: [], links: [], https: [], dimmer: [], signal: [] },
      posture: {
        httpsFirst: false,
        safeBrowsing: false,
        thirdPartyCookies: false,
        adPrivacy: false,
        clearOnExit: false,
        webrtc: false,
      },
      nativePrivacy: { webrtc: false, hyperlinkAuditing: false, adPrivacy: false },
    });
  });

  it('falls back to defaults for missing or malformed input', () => {
    for (const input of [undefined, null, 'nope', 42, [], {}]) {
      expect(normalizeSettings(input)).toEqual(createDefaultSettings());
    }
  });

  it('keeps valid stored values and ignores wrong types', () => {
    const normalized = normalizeSettings({
      modules: {
        canvas: { enabled: false },
        links: { enabled: 'no' },
        https: { enabled: true },
        dimmer: { enabled: true, level: 50 },
        signal: { enabled: true, gpc: false, trimReferrer: true },
      },
      allowlist: {
        canvas: ['Example.com', 'bad/host', 7],
        links: [],
        https: ['127.0.0.1'],
        dimmer: [],
        signal: ['news.example.com'],
      },
      posture: {
        httpsFirst: true,
        safeBrowsing: false,
        thirdPartyCookies: 'yes',
        adPrivacy: true,
        clearOnExit: 1,
        unknown: true,
      },
    });

    expect(normalized.modules.canvas.enabled).toBe(false);
    expect(normalized.modules.links.enabled).toBe(true);
    expect(normalized.modules.dimmer).toEqual({ enabled: true, level: 50 });
    expect(normalized.modules.signal).toEqual({ enabled: true, gpc: false, trimReferrer: true });
    expect(normalized.allowlist.canvas).toEqual(['example.com']);
    expect(normalized.allowlist.https).toEqual(['127.0.0.1']);
    expect(normalized.allowlist.signal).toEqual(['news.example.com']);
    expect(normalized.posture).toEqual({
      httpsFirst: true,
      safeBrowsing: false,
      thirdPartyCookies: false,
      adPrivacy: true,
      clearOnExit: false,
      webrtc: false,
    });
    expect(normalized.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
  });

  it('clamps the dimmer level into the supported range', () => {
    expect(clampDimmerLevel(1)).toBe(MIN_DIMMER_LEVEL);
    expect(clampDimmerLevel(-100)).toBe(MIN_DIMMER_LEVEL);
    expect(clampDimmerLevel(101)).toBe(MAX_DIMMER_LEVEL);
    expect(clampDimmerLevel(33.6)).toBe(34);
    expect(clampDimmerLevel(Number.NaN)).toBe(DEFAULT_DIMMER_LEVEL);
    expect(clampDimmerLevel(Number.POSITIVE_INFINITY)).toBe(DEFAULT_DIMMER_LEVEL);
    expect(normalizeSettings({ modules: { dimmer: { level: 500 } } }).modules.dimmer.level).toBe(
      MAX_DIMMER_LEVEL,
    );
    expect(normalizeSettings({ modules: { dimmer: { level: -20 } } }).modules.dimmer.level).toBe(
      MIN_DIMMER_LEVEL,
    );
    expect(normalizeSettings({ modules: { dimmer: { level: 'high' } } }).modules.dimmer.level).toBe(
      DEFAULT_DIMMER_LEVEL,
    );
  });

  it('fills missing fields inside partial structures', () => {
    const normalized = normalizeSettings({
      modules: { signal: { gpc: false } },
      allowlist: { links: 'not-an-array' },
    });
    expect(normalized.modules.signal).toEqual({ enabled: true, gpc: false, trimReferrer: true });
    expect(normalized.allowlist.links).toEqual([]);
    expect(normalized.modules.dimmer).toEqual({ enabled: false, level: DEFAULT_DIMMER_LEVEL });
  });

  it('defaults the toolbar badge to off and preserves an explicit choice', () => {
    expect(createDefaultSettings().badge).toEqual({ enabled: false });
    expect(normalizeSettings({}).badge).toEqual({ enabled: false });
    expect(normalizeSettings({ badge: { enabled: true } }).badge).toEqual({ enabled: true });
    expect(normalizeSettings({ badge: { enabled: 'yes' } }).badge).toEqual({ enabled: false });
    expect(normalizeSettings({ badge: 'on' }).badge).toEqual({ enabled: false });
  });

  it('normalizes v1 settings without a badge field to the off default', () => {
    const v1 = createDefaultSettings() as unknown as Record<string, unknown>;
    delete v1.badge;
    delete v1.nativePrivacy;
    const modules = v1.modules as Record<string, Record<string, unknown>>;
    delete modules.links!.customParams;
    const normalized = normalizeSettings(v1);
    expect(normalized.badge).toEqual({ enabled: false });
    expect(normalized.nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
    expect(normalized.modules.links).toEqual({ enabled: true, customParams: [] });
    expect(normalized.modules.canvas.enabled).toBe(true);
  });

  it('normalizes native privacy toggles safely', () => {
    expect(createDefaultSettings().nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
    expect(normalizeSettings({}).nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
    expect(
      normalizeSettings({
        nativePrivacy: { webrtc: true, hyperlinkAuditing: 'yes', adPrivacy: true, extra: true },
      }).nativePrivacy,
    ).toEqual({ webrtc: true, hyperlinkAuditing: false, adPrivacy: true });
    expect(normalizeSettings({ nativePrivacy: 'on' }).nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
    expect(normalizeSettings({ nativePrivacy: null }).nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
  });

  it('normalizes custom tracking parameters: trim, lowercase, validate, dedupe and cap', () => {
    const normalized = normalizeSettings({
      modules: {
        links: {
          enabled: false,
          customParams: ['  Ref_Code ', 'ref_code', 'bad param', 7, 'a.b-c_d', 'x'.repeat(49), ''],
        },
      },
    });
    expect(normalized.modules.links).toEqual({
      enabled: false,
      customParams: ['ref_code', 'a.b-c_d'],
    });

    expect(normalizeCustomParam('  Foo-Bar_2.0  ')).toBe('foo-bar_2.0');
    expect(normalizeCustomParam('')).toBeNull();
    expect(normalizeCustomParam('two words')).toBeNull();
    expect(normalizeCustomParam('x'.repeat(49))).toBeNull();
    expect(normalizeCustomParam(42)).toBeNull();
    expect(normalizeCustomParams('not-an-array')).toEqual([]);

    const many = Array.from({ length: 150 }, (_, index) => `param_${index}`);
    const capped = normalizeCustomParams(many);
    expect(capped).toHaveLength(MAX_CUSTOM_PARAMS);
    expect(new Set(capped).size).toBe(MAX_CUSTOM_PARAMS);
  });

  it('does not mutate the input and returns fresh nested objects', () => {
    const input = createDefaultSettings();
    const snapshot = JSON.parse(JSON.stringify(input));
    const normalized = normalizeSettings(input);
    setModuleEnabled(normalized, 'links', false);
    normalized.allowlist.canvas.push('example.com');
    expect(input).toEqual(snapshot);
  });
});
