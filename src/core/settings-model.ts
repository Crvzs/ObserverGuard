import { normalizeHostList } from './allowlist';
import { normalizeCustomParams } from '../modules/links/params';

export const SETTINGS_KEY = 'observerGuard.settings';
export const SETTINGS_SCHEMA_VERSION = 1;

export const MODULE_IDS = ['canvas', 'links', 'https', 'dimmer', 'signal'] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

export const POSTURE_IDS = [
  'httpsFirst',
  'safeBrowsing',
  'thirdPartyCookies',
  'adPrivacy',
  'clearOnExit',
  'webrtc',
] as const;
export type PostureId = (typeof POSTURE_IDS)[number];

export const NATIVE_PRIVACY_IDS = ['webrtc', 'hyperlinkAuditing', 'adPrivacy'] as const;
export type NativePrivacyId = (typeof NATIVE_PRIVACY_IDS)[number];
export type NativePrivacySettings = Record<NativePrivacyId, boolean>;

export const MIN_DIMMER_LEVEL = 5;
export const MAX_DIMMER_LEVEL = 70;
export const DEFAULT_DIMMER_LEVEL = 35;

export interface Settings {
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  modules: {
    canvas: { enabled: boolean };
    links: { enabled: boolean; customParams: string[] };
    https: { enabled: boolean };
    dimmer: { enabled: boolean; level: number };
    signal: { enabled: boolean; gpc: boolean; trimReferrer: boolean };
  };
  /** Per-module list of hostnames where that module stays off. */
  allowlist: Record<ModuleId, string[]>;
  /** Manual checklist for Chrome's own privacy settings. Never read from Chrome. */
  posture: Record<PostureId, boolean>;
  /**
   * Optional native Chrome privacy controls, applied with the optional
   * `privacy` permission. Off by default; unaffected by the manual checklist.
   */
  nativePrivacy: NativePrivacySettings;
  /** Optional toolbar badge showing the active tab's Field Notes event count. */
  badge: { enabled: boolean };
}

export function createDefaultSettings(): Settings {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    modules: {
      canvas: { enabled: true },
      links: { enabled: true, customParams: [] },
      https: { enabled: true },
      dimmer: { enabled: false, level: DEFAULT_DIMMER_LEVEL },
      signal: { enabled: true, gpc: true, trimReferrer: true },
    },
    allowlist: {
      canvas: [],
      links: [],
      https: [],
      dimmer: [],
      signal: [],
    },
    posture: {
      httpsFirst: false,
      safeBrowsing: false,
      thirdPartyCookies: false,
      adPrivacy: false,
      clearOnExit: false,
      webrtc: false,
    },
    nativePrivacy: {
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    },
    badge: { enabled: false },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEnabled(value: unknown, fallback: boolean): boolean {
  if (!isRecord(value)) return fallback;
  return typeof value.enabled === 'boolean' ? value.enabled : fallback;
}

export function clampDimmerLevel(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DIMMER_LEVEL;
  return Math.min(MAX_DIMMER_LEVEL, Math.max(MIN_DIMMER_LEVEL, Math.round(value)));
}

/** Accepts any stored value and returns a complete, valid Settings object. */
export function normalizeSettings(input: unknown): Settings {
  const result = createDefaultSettings();
  if (!isRecord(input)) return result;

  const modules = isRecord(input.modules) ? input.modules : {};
  result.modules.canvas.enabled = readEnabled(modules.canvas, result.modules.canvas.enabled);
  result.modules.links.enabled = readEnabled(modules.links, result.modules.links.enabled);
  const links = isRecord(modules.links) ? modules.links : {};
  result.modules.links.customParams = normalizeCustomParams(links.customParams);
  result.modules.https.enabled = readEnabled(modules.https, result.modules.https.enabled);

  const dimmer = isRecord(modules.dimmer) ? modules.dimmer : {};
  result.modules.dimmer.enabled = readEnabled(dimmer, result.modules.dimmer.enabled);
  if (typeof dimmer.level === 'number') {
    result.modules.dimmer.level = clampDimmerLevel(dimmer.level);
  }

  const signal = isRecord(modules.signal) ? modules.signal : {};
  result.modules.signal.enabled = readEnabled(signal, result.modules.signal.enabled);
  if (typeof signal.gpc === 'boolean') result.modules.signal.gpc = signal.gpc;
  if (typeof signal.trimReferrer === 'boolean') result.modules.signal.trimReferrer = signal.trimReferrer;

  const allowlist = isRecord(input.allowlist) ? input.allowlist : {};
  for (const id of MODULE_IDS) {
    result.allowlist[id] = normalizeHostList(allowlist[id]);
  }

  const posture = isRecord(input.posture) ? input.posture : {};
  for (const id of POSTURE_IDS) {
    if (typeof posture[id] === 'boolean') result.posture[id] = posture[id] as boolean;
  }

  // Native privacy toggles came in v0.2.0; older or malformed values default off.
  const nativePrivacy = isRecord(input.nativePrivacy) ? input.nativePrivacy : {};
  for (const id of NATIVE_PRIVACY_IDS) {
    if (typeof nativePrivacy[id] === 'boolean') {
      result.nativePrivacy[id] = nativePrivacy[id] as boolean;
    }
  }

  // v1 settings written before the badge option existed normalize to off.
  const badge = isRecord(input.badge) ? input.badge : {};
  if (typeof badge.enabled === 'boolean') result.badge.enabled = badge.enabled;

  return result;
}

export function setModuleEnabled(settings: Settings, id: ModuleId, enabled: boolean): void {
  settings.modules[id].enabled = enabled;
}
