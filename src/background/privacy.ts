import { browser } from 'wxt/browser';
import { hasPrivacyAccess } from '../core/permissions';
import type { NativePrivacySettings } from '../core/settings-model';

export type PrivacyLevelOfControl =
  | 'not_controllable'
  | 'controlled_by_other_extensions'
  | 'controllable_by_this_extension'
  | 'controlled_by_this_extension';

export type PrivacyControlKey = 'webrtc' | 'hyperlinkAuditing' | 'adPrivacy';

export type PrivacyOutcome =
  | 'applied'
  | 'cleared'
  | 'unchanged'
  | 'unavailable'
  | 'blocked'
  | 'error';

export interface PrivacySettingResult {
  group: PrivacyControlKey;
  setting: string;
  outcome: PrivacyOutcome;
  error?: string;
}

export interface PrivacyReconcileReport {
  granted: boolean;
  results: PrivacySettingResult[];
}

export interface PrivacyControlStatus {
  group: PrivacyControlKey;
  setting: string;
  available: boolean;
  level: PrivacyLevelOfControl | 'unknown';
  controllable: boolean;
  controlled: boolean;
}

interface ChromeSettingGetResultLike<T> {
  value?: T;
  levelOfControl?: PrivacyLevelOfControl;
}

interface ChromeSettingReader {
  get(details: Record<string, never>): Promise<ChromeSettingGetResultLike<unknown>>;
}

interface ChromeSettingLike<T> extends ChromeSettingReader {
  get(details: Record<string, never>): Promise<ChromeSettingGetResultLike<T>>;
  set(details: { value: T }): Promise<void>;
  clear(details: Record<string, never>): Promise<void>;
}

interface PrivacyApi {
  network?: {
    webRTCIPHandlingPolicy?: ChromeSettingLike<string>;
  };
  websites?: {
    hyperlinkAuditingEnabled?: ChromeSettingLike<boolean>;
    topicsEnabled?: ChromeSettingLike<boolean>;
    fledgeEnabled?: ChromeSettingLike<boolean>;
    adMeasurementEnabled?: ChromeSettingLike<boolean>;
  };
}

const WEBRTC_POLICY = 'disable_non_proxied_udp';
const CONTROLLABLE_LEVELS = new Set<PrivacyLevelOfControl>([
  'controllable_by_this_extension',
  'controlled_by_this_extension',
]);
const CONTROLLED_LEVEL: PrivacyLevelOfControl = 'controlled_by_this_extension';

function getPrivacyApi(): PrivacyApi | null {
  try {
    const api = (browser as unknown as { privacy?: unknown }).privacy;
    return typeof api === 'object' && api !== null ? (api as PrivacyApi) : null;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function applySetting<T>(
  setting: ChromeSettingLike<T> | undefined,
  value: T | undefined,
): Promise<{ outcome: PrivacyOutcome; error?: string }> {
  if (!setting || typeof setting.get !== 'function') return { outcome: 'unavailable' };

  let current: ChromeSettingGetResultLike<T>;
  try {
    current = await setting.get({});
  } catch (error) {
    return { outcome: 'blocked', error: errorMessage(error) };
  }

  const level = current?.levelOfControl;
  if (!level || !CONTROLLABLE_LEVELS.has(level)) return { outcome: 'blocked' };

  // `value === undefined` means "release our override", not "set undefined".
  if (value === undefined) {
    if (level !== CONTROLLED_LEVEL) return { outcome: 'unchanged' };
    if (typeof setting.clear !== 'function') return { outcome: 'unavailable' };
    try {
      await setting.clear({});
      return { outcome: 'cleared' };
    } catch (error) {
      return { outcome: 'error', error: errorMessage(error) };
    }
  }

  if (typeof setting.set !== 'function') return { outcome: 'unavailable' };
  if (level === CONTROLLED_LEVEL && Object.is(current?.value, value)) {
    return { outcome: 'unchanged' };
  }
  try {
    await setting.set({ value });
    return { outcome: 'applied' };
  } catch (error) {
    return { outcome: 'error', error: errorMessage(error) };
  }
}

/**
 * Reconciles Chrome's native privacy settings with the stored toggles.
 *
 * - Only touches settings this extension is allowed to control (`levelOfControl`).
 * - When `privacy` is not granted every setting is released (cleared) instead
 *   of being set, so a revoked permission never leaves an orphaned override.
 * - Never throws: missing sub-APIs, policy locks and rejected calls are
 *   reported per setting in the returned report.
 */
export async function reconcilePrivacy(
  settings: Partial<NativePrivacySettings>,
  options: { granted?: boolean } = {},
): Promise<PrivacyReconcileReport> {
  let granted = options.granted;
  if (typeof granted !== 'boolean') {
    try {
      granted = await hasPrivacyAccess();
    } catch {
      granted = false;
    }
  }

  const api = getPrivacyApi();
  const network = api?.network;
  const websites = api?.websites;
  const results: PrivacySettingResult[] = [];

  const run = async <T>(
    group: PrivacyControlKey,
    setting: string,
    handle: ChromeSettingLike<T> | undefined,
    value: T | undefined,
  ): Promise<void> => {
    const result = await applySetting(handle, value);
    results.push({ group, setting, ...result });
  };

  await run(
    'webrtc',
    'webRTCIPHandlingPolicy',
    network?.webRTCIPHandlingPolicy,
    granted && settings.webrtc === true ? WEBRTC_POLICY : undefined,
  );
  await run(
    'hyperlinkAuditing',
    'hyperlinkAuditingEnabled',
    websites?.hyperlinkAuditingEnabled,
    granted && settings.hyperlinkAuditing === true ? false : undefined,
  );
  const adPrivacyOff = granted && settings.adPrivacy === true ? false : undefined;
  await run('adPrivacy', 'topicsEnabled', websites?.topicsEnabled, adPrivacyOff);
  await run('adPrivacy', 'fledgeEnabled', websites?.fledgeEnabled, adPrivacyOff);
  await run('adPrivacy', 'adMeasurementEnabled', websites?.adMeasurementEnabled, adPrivacyOff);

  return { granted: granted === true, results };
}

/** Read-only inspection of native privacy controls, used to report status in the Field Manual. */
export async function inspectPrivacyControls(): Promise<PrivacyControlStatus[]> {
  const api = getPrivacyApi();
  const handles: Array<[PrivacyControlKey, string, ChromeSettingReader | undefined]> = [
    ['webrtc', 'webRTCIPHandlingPolicy', api?.network?.webRTCIPHandlingPolicy],
    ['hyperlinkAuditing', 'hyperlinkAuditingEnabled', api?.websites?.hyperlinkAuditingEnabled],
    ['adPrivacy', 'topicsEnabled', api?.websites?.topicsEnabled],
    ['adPrivacy', 'fledgeEnabled', api?.websites?.fledgeEnabled],
    ['adPrivacy', 'adMeasurementEnabled', api?.websites?.adMeasurementEnabled],
  ];

  const statuses: PrivacyControlStatus[] = [];
  for (const [group, setting, handle] of handles) {
    if (!handle || typeof handle.get !== 'function') {
      statuses.push({
        group,
        setting,
        available: false,
        level: 'unknown',
        controllable: false,
        controlled: false,
      });
      continue;
    }
    try {
      const current = await handle.get({});
      const level = current?.levelOfControl ?? 'unknown';
      const controllable =
        level === 'controllable_by_this_extension' || level === 'controlled_by_this_extension';
      statuses.push({
        group,
        setting,
        available: true,
        level,
        controllable,
        controlled: level === 'controlled_by_this_extension',
      });
    } catch {
      statuses.push({
        group,
        setting,
        available: false,
        level: 'unknown',
        controllable: false,
        controlled: false,
      });
    }
  }
  return statuses;
}
