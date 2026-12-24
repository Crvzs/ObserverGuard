import { buildExcludeMatchPatterns } from '../core/allowlist';
import type { ModuleId, Settings } from '../core/settings-model';

/** Unlisted scripts are emitted at the extension root by WXT. */
export const CONTENT_SCRIPT_FILES = {
  canvasMain: 'canvas-main.js',
  canvasIsolated: 'canvas-isolated.js',
  linksMain: 'links-main.js',
  linksIsolated: 'links-isolated.js',
  dimmer: 'dimmer.js',
  signalMain: 'signal-main.js',
} as const;

export const REGISTRATION_PREFIX = 'og-';
export const SITE_MATCHES = ['http://*/*', 'https://*/*'];

export interface RuntimeScript {
  id: string;
  js: string[];
  matches: string[];
  excludeMatches?: string[];
  runAt: 'document_start';
  allFrames: boolean;
  matchOriginAsFallback?: boolean;
  world: 'MAIN' | 'ISOLATED';
  persistAcrossSessions: true;
}

/**
 * Scripts are registered at runtime (not through manifest content_scripts) so
 * that each module only runs when enabled, permitted and not allowlisted for
 * the current site.
 */
export function buildRuntimeRegistrations(settings: Settings, hasSiteAccess: boolean): RuntimeScript[] {
  if (!hasSiteAccess) return [];

  const scripts: RuntimeScript[] = [];

  const add = (
    id: string,
    file: string,
    module: ModuleId,
    world: 'MAIN' | 'ISOLATED',
    allFrames: boolean,
  ) => {
    const excludeMatches = buildExcludeMatchPatterns(settings.allowlist[module] ?? []);
    scripts.push({
      id: `${REGISTRATION_PREFIX}${id}`,
      js: [file],
      matches: [...SITE_MATCHES],
      ...(excludeMatches.length > 0 ? { excludeMatches } : {}),
      runAt: 'document_start',
      allFrames,
      ...(allFrames ? { matchOriginAsFallback: true } : {}),
      world,
      persistAcrossSessions: true,
    });
  };

  if (settings.modules.canvas.enabled) {
    add('canvas-main', CONTENT_SCRIPT_FILES.canvasMain, 'canvas', 'MAIN', true);
    add('canvas-isolated', CONTENT_SCRIPT_FILES.canvasIsolated, 'canvas', 'ISOLATED', true);
  }

  if (settings.modules.links.enabled) {
    add('links-main', CONTENT_SCRIPT_FILES.linksMain, 'links', 'MAIN', true);
    add('links-isolated', CONTENT_SCRIPT_FILES.linksIsolated, 'links', 'ISOLATED', true);
  }

  if (settings.modules.dimmer.enabled) {
    add('dimmer', CONTENT_SCRIPT_FILES.dimmer, 'dimmer', 'ISOLATED', false);
  }

  if (settings.modules.signal.enabled && settings.modules.signal.gpc) {
    add('signal-main', CONTENT_SCRIPT_FILES.signalMain, 'signal', 'MAIN', true);
  }

  return scripts;
}
