import { describe, expect, it } from 'vitest';
import { applyDomainExclusions, escapeRegex, type DnrRule } from '../../src/modules/dnr';
import {
  HTTPS_ALLOW_RULE_IDS,
  HTTPS_LOCAL_ALLOW_PRIORITY,
  HTTPS_UPGRADE_PRIORITY,
  HTTPS_UPGRADE_RULE_ID,
  LOCAL_HOST_PATTERNS,
  buildHttpsRules,
} from '../../src/modules/https/rules';
import { TRACKING_PARAMS } from '../../src/modules/links/params';
import {
  LINKS_PING_PRIORITY,
  LINKS_PING_RULE_ID,
  LINKS_REDIRECT_PRIORITY,
  LINKS_RULE_ID,
  buildLinksRules,
} from '../../src/modules/links/rules';
import { buildDynamicRules } from '../../src/modules/rules';
import {
  SIGNAL_GPC_RULE_ID,
  SIGNAL_REFERRER_RULE_ID,
  SIGNAL_RESOURCE_TYPES,
  SIGNAL_RULE_PRIORITY,
  buildSignalRules,
} from '../../src/modules/signal/rules';
import { createDefaultSettings, type Settings } from '../../src/core/settings-model';

function settingsWith(mutate: (settings: Settings) => void): Settings {
  const settings = createDefaultSettings();
  mutate(settings);
  return settings;
}

describe('Links DNR rules', () => {
  it('emits an https-only redirect rule that removes every exact tracking key', () => {
    const rules = buildLinksRules(createDefaultSettings());
    expect(rules).toHaveLength(2);
    const rule = rules.find((candidate) => candidate.id === LINKS_RULE_ID)!;
    expect(rule).toBeDefined();
    expect(rule.id).toBe(LINKS_RULE_ID);
    expect(rule.priority).toBe(LINKS_REDIRECT_PRIORITY);
    expect(rule.action.type).toBe('redirect');
    expect(rule.action.redirect?.transform?.queryTransform?.removeParams).toBeDefined();
    const removeParams = rule.action.redirect!.transform!.queryTransform!.removeParams!;
    expect(new Set(removeParams)).toEqual(new Set(TRACKING_PARAMS));
    expect(removeParams).toHaveLength(TRACKING_PARAMS.length);
    // Chrome requires lowercase parameter names and prefers longer keys first.
    expect(removeParams.every((name) => name === name.toLowerCase())).toBe(true);
    expect(removeParams).toEqual([...removeParams].sort((a, b) => b.length - a.length || a.localeCompare(b)));
    expect(rule.condition.urlFilter).toBe('|https://');
    expect(rule.condition.resourceTypes).toEqual(['main_frame', 'sub_frame']);
    expect(rule.condition.isUrlFilterCaseSensitive).toBeUndefined();
    // Guard against regressing into the regexFilter that exceeded Chrome's 2 KB compiled cap.
    expect(rule.condition.regexFilter).toBeUndefined();
  });

  it('emits a ping-blocking rule with priority 10 while Links is enabled', () => {
    const rules = buildLinksRules(createDefaultSettings());
    const ping = rules.find((candidate) => candidate.id === LINKS_PING_RULE_ID)!;
    expect(ping).toBeDefined();
    expect(ping.priority).toBe(LINKS_PING_PRIORITY);
    expect(ping.action).toEqual({ type: 'block' });
    expect(ping.condition.resourceTypes).toEqual(['ping']);
    expect(ping.condition.urlFilter).toBeUndefined();
    expect(ping.condition.regexFilter).toBeUndefined();
    expect(rules.map((candidate) => candidate.id)).toEqual([LINKS_RULE_ID, LINKS_PING_RULE_ID]);
  });

  it('removes tracking parameters found in the expanded families', () => {
    const rule = buildLinksRules(createDefaultSettings()).find((r) => r.id === LINKS_RULE_ID)!;
    const removeParams = rule.action.redirect!.transform!.queryTransform!.removeParams!;
    for (const key of ['utm_source', 'utm_campaign', 'fbclid', 'gclid', 'msclkid', 'mc_cid', '_hsenc', '_ga', 'mtm_source', 'pk_campaign', 'hsa_acc', 'matomo_cid']) {
      expect(removeParams, key).toContain(key);
    }
    for (const key of ['id', 'q', 'page', 'ref', 'token']) {
      expect(removeParams, key).not.toContain(key);
    }
  });

  it('merges, normalizes, dedupes and sorts custom tracking parameters into removeParams', () => {
    const rule = buildLinksRules(
      settingsWith((s) => {
        s.modules.links.customParams = ['  Ref_Code ', 'ref_code', 'bad param', 'utm_source', 'z9', 'a_long_custom'];
      }),
    ).find((r) => r.id === LINKS_RULE_ID)!;
    const removeParams = rule.action.redirect!.transform!.queryTransform!.removeParams!;
    expect(removeParams).toContain('ref_code');
    expect(removeParams).toContain('z9');
    expect(removeParams).toContain('a_long_custom');
    expect(removeParams).not.toContain('bad param');
    expect(removeParams.filter((name) => name === 'ref_code')).toHaveLength(1);
    expect(removeParams.filter((name) => name === 'utm_source')).toHaveLength(1);
    expect(new Set(removeParams).size).toBe(removeParams.length);
    expect(new Set(removeParams)).toEqual(new Set([...TRACKING_PARAMS, 'ref_code', 'z9', 'a_long_custom']));
    expect(removeParams).toEqual([...removeParams].sort((a, b) => b.length - a.length || a.localeCompare(b)));
  });

  it('adds allowlist domains as initiator and request exclusions on both rules', () => {
    const rules = buildLinksRules(
      settingsWith((s) => {
        s.allowlist.links = ['example.com', '127.0.0.1'];
      }),
    );
    for (const rule of rules) {
      expect(rule.condition.excludedInitiatorDomains).toEqual(['example.com', '127.0.0.1']);
      expect(rule.condition.excludedRequestDomains).toEqual(['example.com', '127.0.0.1']);
    }
  });

  it('emits nothing when Links is disabled', () => {
    const rules = buildLinksRules(
      settingsWith((s) => {
        s.modules.links.enabled = false;
      }),
    );
    expect(rules).toEqual([]);
  });
});

describe('HTTPS DNR rules', () => {
  it('emits an upgrade rule plus a separate small local-host allow rule per family', () => {
    const rules = buildHttpsRules(createDefaultSettings());
    expect(rules).toHaveLength(LOCAL_HOST_PATTERNS.length + 1);

    const allowRules = rules.filter((rule) => rule.action.type === 'allow');
    expect(allowRules).toHaveLength(LOCAL_HOST_PATTERNS.length);
    expect(allowRules.map((rule) => rule.id)).toEqual([...HTTPS_ALLOW_RULE_IDS]);
    expect(new Set(allowRules.map((rule) => rule.id)).size).toBe(allowRules.length);
    for (const [index, rule] of allowRules.entries()) {
      const pattern = LOCAL_HOST_PATTERNS[index]!;
      expect(rule.priority).toBe(HTTPS_LOCAL_ALLOW_PRIORITY);
      expect(rule.condition.regexFilter).toBe(pattern.regex);
      expect(rule.condition.isUrlFilterCaseSensitive).toBe(false);
      expect(rule.condition.resourceTypes).toEqual(['main_frame']);
      // Keep each regex comfortably below the compiled-size cap that rejected the combined regex.
      expect(rule.condition.regexFilter!.length).toBeLessThan(160);
    }

    const upgrade = rules.find((rule) => rule.id === HTTPS_UPGRADE_RULE_ID)!;
    expect(upgrade).toBeDefined();
    expect(upgrade.action.type).toBe('upgradeScheme');
    expect(upgrade.priority).toBe(HTTPS_UPGRADE_PRIORITY);
    expect(upgrade.condition.urlFilter).toBe('|http://');
    expect(upgrade.condition.resourceTypes).toEqual(['main_frame']);
    expect(upgrade.condition.regexFilter).toBeUndefined();

    // Local exemptions must win over the upgrade action.
    expect(HTTPS_LOCAL_ALLOW_PRIORITY).toBeGreaterThan(HTTPS_UPGRADE_PRIORITY);
  });

  it('excludes allowlisted hosts and their subdomains from the upgrade rule only', () => {
    const rules = buildHttpsRules(
      settingsWith((s) => {
        s.allowlist.https = ['example.com'];
      }),
    );
    const upgrade = rules.find((rule) => rule.id === HTTPS_UPGRADE_RULE_ID)!;
    expect(upgrade.condition.excludedInitiatorDomains).toEqual(['example.com']);
    expect(upgrade.condition.excludedRequestDomains).toEqual(['example.com']);
    for (const rule of rules.filter((r) => r.action.type === 'allow')) {
      expect(rule.condition.excludedRequestDomains).toBeUndefined();
    }
  });

  it('emits nothing when HTTPS is disabled', () => {
    expect(
      buildHttpsRules(
        settingsWith((s) => {
          s.modules.https.enabled = false;
        }),
      ),
    ).toEqual([]);
  });

  const privateUrls = [
    'http://localhost/',
    'http://localhost:3000/path?x=1',
    'http://app.localhost/',
    'http://127.0.0.1:8080/',
    'http://127.4.5.6/a',
    'http://10.0.0.5/',
    'http://10.255.255.255:81/',
    'http://192.168.1.20/router',
    'http://172.16.0.1/',
    'http://172.31.255.255/x',
    'http://100.64.0.1/',
    'http://100.100.100.100:8080/',
    'http://100.127.255.254/',
    'http://169.254.169.254/latest/meta-data',
    'http://0.0.0.0/',
    'http://[::1]:8000/',
    'http://[fd00::1]/',
    'http://[fdab:cd00::1234]:8080/',
    'http://[fe80::1]/',
    'http://printer.local/',
    'http://foo.home.arpa/',
    'http://nas.internal/',
    'http://box.lan/',
    'http://intranet/',
    'http://nas:5000/',
    'HTTP://LOCALHOST/',
    'http://LOCALHOST/path',
  ];

  const publicUrls = [
    'http://example.com/',
    'http://www.example.com/',
    'http://localhost.evil.test/',
    'http://example.localhost.evil.test/',
    'http://10.example.com/',
    'http://192.168.1.1.example.com/',
    'http://172.15.0.1/',
    'http://172.32.0.1/',
    'http://100.63.255.255/',
    'http://100.128.0.1/',
    'http://11.0.0.1/',
    'http://8.8.8.8/',
    'http://[2001:db8::1]/',
    'http://foo.lan.example.com/',
    'http://example.com/?next=http://localhost/',
    'http://example.com/http://127.0.0.1',
    'https://localhost/',
  ];

  function matchesAnyLocalPattern(url: string): boolean {
    return LOCAL_HOST_PATTERNS.some((pattern) => new RegExp(pattern.regex, 'i').test(url));
  }

  it.each(privateUrls)('keeps private/local host on http: %s', (url) => {
    expect(matchesAnyLocalPattern(url)).toBe(true);
  });

  it.each(publicUrls)('does not exempt public host: %s', (url) => {
    expect(matchesAnyLocalPattern(url)).toBe(false);
  });
});

describe('Signal DNR rules', () => {
  it('sends Sec-GPC: 1 and removes third-party Referer at a priority above local allow rules', () => {
    const rules = buildSignalRules(createDefaultSettings());
    expect(rules).toHaveLength(2);
    expect(rules.map((rule) => rule.id)).toEqual([SIGNAL_GPC_RULE_ID, SIGNAL_REFERRER_RULE_ID]);
    for (const rule of rules) {
      expect(rule.priority).toBe(SIGNAL_RULE_PRIORITY);
      expect(rule.priority).toBeGreaterThan(HTTPS_LOCAL_ALLOW_PRIORITY);
      expect(rule.action.type).toBe('modifyHeaders');
      expect(rule.condition.resourceTypes).toEqual(SIGNAL_RESOURCE_TYPES);
    }

    const gpc = rules[0]!;
    expect(gpc.action.requestHeaders).toEqual([{ header: 'Sec-GPC', operation: 'set', value: '1' }]);
    expect(gpc.condition.domainType).toBeUndefined();

    const referrer = rules[1]!;
    expect(referrer.action.requestHeaders).toEqual([{ header: 'referer', operation: 'remove' }]);
    expect(referrer.condition.domainType).toBe('thirdParty');
  });

  it('omits the GPC rule when the GPC toggle is off, and the referrer rule when trim is off', () => {
    const noGpc = buildSignalRules(
      settingsWith((s) => {
        s.modules.signal.gpc = false;
      }),
    );
    expect(noGpc.map((rule) => rule.id)).toEqual([SIGNAL_REFERRER_RULE_ID]);

    const noReferrer = buildSignalRules(
      settingsWith((s) => {
        s.modules.signal.trimReferrer = false;
      }),
    );
    expect(noReferrer.map((rule) => rule.id)).toEqual([SIGNAL_GPC_RULE_ID]);

    const neither = buildSignalRules(
      settingsWith((s) => {
        s.modules.signal.gpc = false;
        s.modules.signal.trimReferrer = false;
      }),
    );
    expect(neither).toEqual([]);
  });

  it('emits nothing when Signal is disabled, even with both toggles on', () => {
    expect(
      buildSignalRules(
        settingsWith((s) => {
          s.modules.signal.enabled = false;
        }),
      ),
    ).toEqual([]);
  });

  it('excludes allowlisted hosts from both GPC and referrer rules', () => {
    const rules = buildSignalRules(
      settingsWith((s) => {
        s.allowlist.signal = ['example.com'];
      }),
    );
    for (const rule of rules) {
      expect(rule.condition.excludedInitiatorDomains).toEqual(['example.com']);
      expect(rule.condition.excludedRequestDomains).toEqual(['example.com']);
    }
  });
});

describe('buildDynamicRules', () => {
  it('combines enabled network modules with unique ids and no Dimmer rules', () => {
    const settings = createDefaultSettings();
    settings.modules.dimmer.enabled = true;
    const rules = buildDynamicRules(settings);
    const ids = rules.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(rules.map((rule) => rule.action.type)).toEqual([
      'redirect',
      'block',
      ...Array.from({ length: LOCAL_HOST_PATTERNS.length }, () => 'allow'),
      'upgradeScheme',
      'modifyHeaders',
      'modifyHeaders',
    ]);
    expect(rules.some((rule) => rule.id === LINKS_RULE_ID)).toBe(true);
    expect(rules.some((rule) => rule.id === LINKS_PING_RULE_ID)).toBe(true);
    expect(rules.some((rule) => rule.id === HTTPS_UPGRADE_RULE_ID)).toBe(true);
    expect(rules.some((rule) => rule.id === SIGNAL_GPC_RULE_ID)).toBe(true);
  });

  it('returns no rules when every network module is off', () => {
    const settings = settingsWith((s) => {
      s.modules.links.enabled = false;
      s.modules.https.enabled = false;
      s.modules.signal.enabled = false;
    });
    expect(buildDynamicRules(settings)).toEqual([]);
  });

  it('applies per-module allowlists only to that module', () => {
    const settings = settingsWith((s) => {
      s.allowlist.links = ['links-ok.test'];
      s.allowlist.https = ['https-ok.test'];
      s.allowlist.signal = ['signal-ok.test'];
    });
    const rules = buildDynamicRules(settings);
    const byId = new Map(rules.map((rule) => [rule.id, rule]));
    expect(byId.get(LINKS_RULE_ID)!.condition.excludedRequestDomains).toEqual(['links-ok.test']);
    expect(byId.get(LINKS_PING_RULE_ID)!.condition.excludedRequestDomains).toEqual(['links-ok.test']);
    expect(byId.get(HTTPS_UPGRADE_RULE_ID)!.condition.excludedRequestDomains).toEqual(['https-ok.test']);
    expect(byId.get(SIGNAL_GPC_RULE_ID)!.condition.excludedRequestDomains).toEqual(['signal-ok.test']);
    expect(byId.get(SIGNAL_REFERRER_RULE_ID)!.condition.excludedRequestDomains).toEqual(['signal-ok.test']);
    for (const rule of rules.filter((r) => r.action.type === 'allow')) {
      expect(rule.condition.excludedRequestDomains).toBeUndefined();
    }
  });
});

describe('DNR helpers', () => {
  it('applyDomainExclusions leaves conditions untouched for empty allowlists', () => {
    const condition: DnrRule['condition'] = { resourceTypes: ['main_frame'] };
    applyDomainExclusions(condition, []);
    expect(condition).toEqual({ resourceTypes: ['main_frame'] });
  });

  it('applyDomainExclusions sets both domain lists', () => {
    const condition: DnrRule['condition'] = {};
    applyDomainExclusions(condition, ['example.com', '[::1]']);
    expect(condition.excludedInitiatorDomains).toEqual(['example.com', '[::1]']);
    expect(condition.excludedRequestDomains).toEqual(['example.com', '[::1]']);
  });

  it('escapeRegex escapes regular expression metacharacters', () => {
    expect(escapeRegex('a.b+c?d(e)[f]{g}^$|\\')).toBe('a\\.b\\+c\\?d\\(e\\)\\[f\\]\\{g\\}\\^\\$\\|\\\\');
    expect(new RegExp(escapeRegex('a.b')).test('a.b')).toBe(true);
    expect(new RegExp(escapeRegex('a.b')).test('axb')).toBe(false);
  });
});
