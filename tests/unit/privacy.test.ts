import { beforeEach, describe, expect, it, vi } from 'vitest';

type Level =
  | 'not_controllable'
  | 'controlled_by_other_extensions'
  | 'controllable_by_this_extension'
  | 'controlled_by_this_extension';

const mocks = vi.hoisted(() => {
  const state = { granted: true };
  const browserMock: {
    permissions: { contains: (details: { permissions?: string[] }) => Promise<boolean> };
    privacy?: unknown;
  } = {
    permissions: {
      contains: async (details) => {
        if (details.permissions?.includes('privacy')) return state.granted;
        return false;
      },
    },
    privacy: undefined,
  };
  return { state, browserMock };
});

vi.mock('wxt/browser', () => ({ browser: mocks.browserMock }));

import { inspectPrivacyControls, reconcilePrivacy } from '../../src/background/privacy';

function createSetting<T>(initialValue: T, initialLevel: Level) {
  let value = initialValue;
  let level = initialLevel;
  return {
    get: vi.fn(async (_details: Record<string, never>) => ({
      value,
      levelOfControl: level,
    })),
    set: vi.fn(async (details: { value: T }) => {
      value = details.value;
      level = 'controlled_by_this_extension';
    }),
    clear: vi.fn(async (_details: Record<string, never>) => {
      level = 'controllable_by_this_extension';
    }),
    snapshot: () => ({ value, level }),
    setState: (nextValue: T, nextLevel: Level) => {
      value = nextValue;
      level = nextLevel;
    },
  };
}

function installApi() {
  const webRtc = createSetting<string>('default', 'controllable_by_this_extension');
  const hyperlink = createSetting<boolean>(true, 'controllable_by_this_extension');
  const topics = createSetting<boolean>(true, 'controllable_by_this_extension');
  const fledge = createSetting<boolean>(true, 'controllable_by_this_extension');
  const adMeasurement = createSetting<boolean>(true, 'controllable_by_this_extension');

  mocks.browserMock.privacy = {
    network: { webRTCIPHandlingPolicy: webRtc },
    websites: {
      hyperlinkAuditingEnabled: hyperlink,
      topicsEnabled: topics,
      fledgeEnabled: fledge,
      adMeasurementEnabled: adMeasurement,
    },
  };
  return { webRtc, hyperlink, topics, fledge, adMeasurement };
}

const allOn = { webrtc: true, hyperlinkAuditing: true, adPrivacy: true };
const allOff = { webrtc: false, hyperlinkAuditing: false, adPrivacy: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.granted = true;
  mocks.browserMock.privacy = undefined;
});

describe('reconcilePrivacy', () => {
  it('applies decoded settings when the privacy permission is granted', async () => {
    mocks.state.granted = true;
    const api = installApi();

    const report = await reconcilePrivacy(allOn);

    expect(report.granted).toBe(true);
    expect(report.results).toHaveLength(5);
    expect(report.results.map((result) => result.outcome)).toEqual([
      'applied',
      'applied',
      'applied',
      'applied',
      'applied',
    ]);
    expect(api.webRtc.set).toHaveBeenCalledWith({ value: 'disable_non_proxied_udp' });
    expect(api.hyperlink.set).toHaveBeenCalledWith({ value: false });
    expect(api.topics.set).toHaveBeenCalledWith({ value: false });
    expect(api.fledge.set).toHaveBeenCalledWith({ value: false });
    expect(api.adMeasurement.set).toHaveBeenCalledWith({ value: false });
    expect(api.webRtc.snapshot()).toEqual({
      value: 'disable_non_proxied_udp',
      level: 'controlled_by_this_extension',
    });
    expect(api.hyperlink.snapshot().value).toBe(false);
  });

  it('does not throw or set anything when the permission is not granted', async () => {
    mocks.state.granted = false;
    const api = installApi();

    const report = await reconcilePrivacy(allOn);

    expect(report.granted).toBe(false);
    expect(report.results.map((result) => result.outcome)).toEqual([
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      expect(setting.set).not.toHaveBeenCalled();
      expect(setting.clear).not.toHaveBeenCalled();
    }
  });

  it('clears previously controlled settings when the permission is revoked', async () => {
    mocks.state.granted = true;
    const api = installApi();
    await reconcilePrivacy(allOn);
    expect(api.webRtc.set).toHaveBeenCalledTimes(1);

    mocks.state.granted = false;
    const report = await reconcilePrivacy(allOn);

    expect(report.granted).toBe(false);
    expect(report.results.map((result) => result.outcome)).toEqual([
      'cleared',
      'cleared',
      'cleared',
      'cleared',
      'cleared',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      expect(setting.set).toHaveBeenCalledTimes(1);
      expect(setting.clear).toHaveBeenCalledTimes(1);
    }
  });

  it('releases overrides when all toggles are off, without touching untouched settings', async () => {
    mocks.state.granted = true;
    const api = installApi();

    const untouched = await reconcilePrivacy(allOff);
    expect(untouched.results.map((result) => result.outcome)).toEqual([
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      expect(setting.set).not.toHaveBeenCalled();
      expect(setting.clear).not.toHaveBeenCalled();
    }

    await reconcilePrivacy(allOn);
    const released = await reconcilePrivacy(allOff);
    expect(released.results.map((result) => result.outcome)).toEqual([
      'cleared',
      'cleared',
      'cleared',
      'cleared',
      'cleared',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      expect(setting.clear).toHaveBeenCalledTimes(1);
    }
    expect(api.hyperlink.snapshot().level).toBe('controllable_by_this_extension');
  });

  it('skips redundant writes when this extension already controls the wanted value', async () => {
    mocks.state.granted = true;
    const api = installApi();
    api.webRtc.setState('disable_non_proxied_udp', 'controlled_by_this_extension');
    api.hyperlink.setState(false, 'controlled_by_this_extension');
    api.topics.setState(false, 'controlled_by_this_extension');
    api.fledge.setState(false, 'controlled_by_this_extension');
    api.adMeasurement.setState(false, 'controlled_by_this_extension');

    const report = await reconcilePrivacy(allOn);

    expect(report.results.map((result) => result.outcome)).toEqual([
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
      'unchanged',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      expect(setting.set).not.toHaveBeenCalled();
      expect(setting.clear).not.toHaveBeenCalled();
    }
  });

  it('reports blocked settings when policy or another extension controls them', async () => {
    mocks.state.granted = true;
    const api = installApi();
    api.webRtc.setState('default', 'not_controllable');
    api.hyperlink.setState(true, 'controlled_by_other_extensions');
    api.topics.setState(true, 'not_controllable');
    api.fledge.setState(true, 'controlled_by_other_extensions');

    const report = await reconcilePrivacy(allOn);

    expect(report.results.map((result) => result.outcome)).toEqual([
      'blocked',
      'blocked',
      'blocked',
      'blocked',
      'applied',
    ]);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge]) {
      expect(setting.set).not.toHaveBeenCalled();
      expect(setting.clear).not.toHaveBeenCalled();
    }
    expect(api.webRtc.snapshot()).toEqual({ value: 'default', level: 'not_controllable' });
    expect(api.adMeasurement.set).toHaveBeenCalledWith({ value: false });
  });

  it('reports missing sub-APIs as unavailable instead of throwing', async () => {
    mocks.state.granted = true;

    mocks.browserMock.privacy = undefined;
    const noApi = await reconcilePrivacy(allOn);
    expect(noApi.results.map((result) => result.outcome)).toEqual([
      'unavailable',
      'unavailable',
      'unavailable',
      'unavailable',
      'unavailable',
    ]);

    mocks.browserMock.privacy = {};
    const empty = await reconcilePrivacy(allOn);
    expect(empty.results.every((result) => result.outcome === 'unavailable')).toBe(true);

    const api = installApi();
    mocks.browserMock.privacy = {
      network: { webRTCIPHandlingPolicy: api.webRtc },
    };
    const partial = await reconcilePrivacy(allOn);
    expect(partial.results.map((result) => result.outcome)).toEqual([
      'applied',
      'unavailable',
      'unavailable',
      'unavailable',
      'unavailable',
    ]);
  });

  it('captures get/set/clear failures per setting without rejecting', async () => {
    mocks.state.granted = true;
    const api = installApi();
    api.webRtc.get.mockRejectedValueOnce(new Error('get denied'));
    api.hyperlink.set.mockRejectedValueOnce(new Error('set denied'));

    const first = await reconcilePrivacy(allOn);
    expect(first.results.map((result) => result.outcome)).toEqual([
      'blocked',
      'error',
      'applied',
      'applied',
      'applied',
    ]);
    expect(first.results[0]!.error).toBe('get denied');
    expect(first.results[1]!.error).toBe('set denied');

    await reconcilePrivacy(allOn);
    for (const setting of [api.webRtc, api.hyperlink, api.topics, api.fledge, api.adMeasurement]) {
      setting.clear.mockRejectedValueOnce(new Error('clear denied'));
    }
    const second = await reconcilePrivacy(allOff);
    expect(second.results.map((result) => result.outcome)).toEqual([
      'error',
      'error',
      'error',
      'error',
      'error',
    ]);
    expect(second.results.every((result) => result.error === 'clear denied')).toBe(true);
  });
});

describe('inspectPrivacyControls', () => {
  it('reports availability, control level and ownership per setting', async () => {
    const api = installApi();
    api.webRtc.setState('disable_non_proxied_udp', 'controlled_by_this_extension');
    api.hyperlink.setState(true, 'controllable_by_this_extension');
    api.topics.setState(true, 'not_controllable');
    api.fledge.setState(true, 'controlled_by_other_extensions');

    const statuses = await inspectPrivacyControls();
    expect(statuses).toHaveLength(5);
    expect(statuses[0]).toEqual({
      group: 'webrtc',
      setting: 'webRTCIPHandlingPolicy',
      available: true,
      level: 'controlled_by_this_extension',
      controllable: true,
      controlled: true,
    });
    expect(statuses[1]).toEqual({
      group: 'hyperlinkAuditing',
      setting: 'hyperlinkAuditingEnabled',
      available: true,
      level: 'controllable_by_this_extension',
      controllable: true,
      controlled: false,
    });
    expect(statuses[2]).toMatchObject({
      group: 'adPrivacy',
      setting: 'topicsEnabled',
      available: true,
      level: 'not_controllable',
      controllable: false,
      controlled: false,
    });
    expect(statuses[3]).toMatchObject({
      setting: 'fledgeEnabled',
      level: 'controlled_by_other_extensions',
      controllable: false,
      controlled: false,
    });
    expect(statuses[4]).toMatchObject({ setting: 'adMeasurementEnabled', available: true });

    api.adMeasurement.get.mockRejectedValueOnce(new Error('nope'));
    const afterFailure = await inspectPrivacyControls();
    expect(afterFailure[4]).toMatchObject({ available: false, level: 'unknown' });
  });

  it('reports all settings unavailable when the privacy API is missing', async () => {
    mocks.browserMock.privacy = undefined;
    const statuses = await inspectPrivacyControls();
    expect(statuses.every((status) => !status.available && status.level === 'unknown')).toBe(true);
  });
});
