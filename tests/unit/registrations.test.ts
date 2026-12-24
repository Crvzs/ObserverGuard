import { describe, expect, it } from 'vitest';
import {
  CONTENT_SCRIPT_FILES,
  REGISTRATION_PREFIX,
  SITE_MATCHES,
  buildRuntimeRegistrations,
} from '../../src/background/registrations';
import { createDefaultSettings, type Settings } from '../../src/core/settings-model';

function settingsWith(mutate: (settings: Settings) => void): Settings {
  const settings = createDefaultSettings();
  mutate(settings);
  return settings;
}

describe('buildRuntimeRegistrations', () => {
  it('registers nothing without site access', () => {
    expect(buildRuntimeRegistrations(createDefaultSettings(), false)).toEqual([]);
  });

  it('registers scripts only for modules that are on, with Dimmer off by default', () => {
    const scripts = buildRuntimeRegistrations(createDefaultSettings(), true);
    expect(scripts.map((script) => script.id)).toEqual([
      'og-canvas-main',
      'og-canvas-isolated',
      'og-links-main',
      'og-links-isolated',
      'og-signal-main',
    ]);
    for (const script of scripts) {
      expect(script.id.startsWith(REGISTRATION_PREFIX)).toBe(true);
      expect(script.matches).toEqual([...SITE_MATCHES]);
      expect(script.runAt).toBe('document_start');
      expect(script.persistAcrossSessions).toBe(true);
      expect(script.js).toHaveLength(1);
      expect(script.excludeMatches).toBeUndefined();
    }

    const byId = new Map(scripts.map((script) => [script.id, script]));
    expect(byId.get('og-canvas-main')).toMatchObject({
      js: [CONTENT_SCRIPT_FILES.canvasMain],
      world: 'MAIN',
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(byId.get('og-canvas-isolated')).toMatchObject({
      js: [CONTENT_SCRIPT_FILES.canvasIsolated],
      world: 'ISOLATED',
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(byId.get('og-links-main')).toMatchObject({
      js: [CONTENT_SCRIPT_FILES.linksMain],
      world: 'MAIN',
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(byId.get('og-links-isolated')).toMatchObject({
      js: [CONTENT_SCRIPT_FILES.linksIsolated],
      world: 'ISOLATED',
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(byId.get('og-signal-main')).toMatchObject({
      js: [CONTENT_SCRIPT_FILES.signalMain],
      world: 'MAIN',
      allFrames: true,
      matchOriginAsFallback: true,
    });
  });

  it('emits the expected root script filenames', () => {
    expect(CONTENT_SCRIPT_FILES).toEqual({
      canvasMain: 'canvas-main.js',
      canvasIsolated: 'canvas-isolated.js',
      linksMain: 'links-main.js',
      linksIsolated: 'links-isolated.js',
      dimmer: 'dimmer.js',
      signalMain: 'signal-main.js',
    });
  });

  it('registers Dimmer top-frame only and only when enabled', () => {
    const scripts = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.dimmer.enabled = true;
      }),
      true,
    );
    const dimmer = scripts.find((script) => script.id === 'og-dimmer');
    expect(dimmer).toEqual({
      id: 'og-dimmer',
      js: [CONTENT_SCRIPT_FILES.dimmer],
      matches: [...SITE_MATCHES],
      runAt: 'document_start',
      allFrames: false,
      world: 'ISOLATED',
      persistAcrossSessions: true,
    });
  });

  it('registers signal-main only when Signal and its GPC toggle are on', () => {
    const noGpc = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.signal.gpc = false;
      }),
      true,
    );
    expect(noGpc.some((script) => script.id === 'og-signal-main')).toBe(false);
    // DNR header rules still run when the page getter is skipped.
    expect(noGpc.map((script) => script.id)).toContain('og-links-isolated');

    const signalOff = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.signal.enabled = false;
      }),
      true,
    );
    expect(signalOff.some((script) => script.id.startsWith('og-signal'))).toBe(false);
  });

  it('returns an empty list when every module is off', () => {
    const scripts = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.canvas.enabled = false;
        s.modules.links.enabled = false;
        s.modules.https.enabled = false;
        s.modules.dimmer.enabled = false;
        s.modules.signal.enabled = false;
      }),
      true,
    );
    expect(scripts).toEqual([]);
  });

  it('excludes allowlisted hosts per module with exact and subdomain patterns', () => {
    const scripts = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.dimmer.enabled = true;
        s.allowlist.canvas = ['example.com', '127.0.0.1'];
        s.allowlist.links = ['news.example.org'];
        s.allowlist.dimmer = ['docs.example.net'];
      }),
      true,
    );
    const byId = new Map(scripts.map((script) => [script.id, script]));

    for (const id of ['og-canvas-main', 'og-canvas-isolated']) {
      expect(byId.get(id)!.excludeMatches).toEqual([
        '*://example.com/*',
        '*://*.example.com/*',
        '*://127.0.0.1/*',
      ]);
    }
    for (const id of ['og-links-main', 'og-links-isolated']) {
      expect(byId.get(id)!.excludeMatches).toEqual([
        '*://news.example.org/*',
        '*://*.news.example.org/*',
      ]);
    }
    expect(byId.get('og-dimmer')!.excludeMatches).toEqual([
      '*://docs.example.net/*',
      '*://*.docs.example.net/*',
    ]);
    expect(byId.get('og-signal-main')!.excludeMatches).toBeUndefined();
  });

  it('never emits duplicate registration ids', () => {
    const scripts = buildRuntimeRegistrations(
      settingsWith((s) => {
        s.modules.dimmer.enabled = true;
      }),
      true,
    );
    const ids = scripts.map((script) => script.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
