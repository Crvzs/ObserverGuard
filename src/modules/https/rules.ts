import type { Settings } from '../../core/settings-model';
import { applyDomainExclusions, type DnrRule } from '../dnr';

export const HTTPS_UPGRADE_RULE_ID = 2001;
/** Allow rules occupy HTTPS_ALLOW_RULE_IDS_START .. + HTTPS_LOCAL_PATTERNS.length. */
export const HTTPS_ALLOW_RULE_IDS_START = 2010;

/** Priority of the allow rules that keep local/private hosts on plain http. */
export const HTTPS_LOCAL_ALLOW_PRIORITY = 20;
export const HTTPS_UPGRADE_PRIORITY = 10;

export interface LocalHostPattern {
  label: string;
  regex: string;
}

/**
 * Hosts that cannot get a public certificate or are local by definition:
 * localhost, loopback, RFC1918 private ranges, link-local, IPv6 loopback/ULA/
 * link-local, mDNS and common private suffixes, and single-label hostnames.
 *
 * Chrome caps the compiled size of a single regexFilter at 2 KB of memory,
 * which the combined alternation exceeded even though the source string is
 * short. Each family is therefore its own small allow rule; each regex has
 * been verified against Chromium's rule compiler.
 */
export const LOCAL_HOST_PATTERNS: readonly LocalHostPattern[] = [
  { label: 'localhost', regex: '^http://localhost(?::\\d+)?(?:[/?#]|$)' },
  { label: 'ipv4-loopback', regex: '^http://127(?:\\.\\d{1,3}){3}(?::\\d+)?(?:[/?#]|$)' },
  { label: 'ipv4-private-10', regex: '^http://10(?:\\.\\d{1,3}){3}(?::\\d+)?(?:[/?#]|$)' },
  { label: 'ipv4-private-192', regex: '^http://192\\.168(?:\\.\\d{1,3}){2}(?::\\d+)?(?:[/?#]|$)' },
  {
    label: 'ipv4-private-172',
    regex: '^http://172\\.(?:1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2}(?::\\d+)?(?:[/?#]|$)',
  },
  {
    label: 'ipv4-cgnat',
    regex: '^http://100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])(?:\\.\\d{1,3}){2}(?::\\d+)?(?:[/?#]|$)',
  },
  { label: 'ipv4-link-local', regex: '^http://169\\.254(?:\\.\\d{1,3}){2}(?::\\d+)?(?:[/?#]|$)' },
  { label: 'ipv4-unspecified', regex: '^http://0\\.0\\.0\\.0(?::\\d+)?(?:[/?#]|$)' },
  { label: 'ipv6-loopback', regex: '^http://\\[::1\\](?::\\d+)?(?:[/?#]|$)' },
  {
    label: 'ipv6-private',
    regex: '^http://\\[(?:f[cd][0-9a-f]{2}|fe80):[0-9a-f:]+\\](?::\\d+)?(?:[/?#]|$)',
  },
  {
    label: 'private-suffix',
    regex: '^http://[^/?#]*\\.(?:local|localhost|internal|lan|home\\.arpa)\\.?(?::[0-9]+)?(?:[/?#]|$)',
  },
  { label: 'single-label', regex: '^http://[a-z0-9-]+(?::[0-9]+)?(?:[/?#]|$)' },
];

export const HTTPS_ALLOW_RULE_IDS: readonly number[] = LOCAL_HOST_PATTERNS.map(
  (_, index) => HTTPS_ALLOW_RULE_IDS_START + index,
);

export function buildHttpsRules(settings: Settings): DnrRule[] {
  if (!settings.modules.https.enabled) return [];

  const upgradeCondition: DnrRule['condition'] = {
    urlFilter: '|http://',
    resourceTypes: ['main_frame'],
  };
  applyDomainExclusions(upgradeCondition, settings.allowlist.https);

  const localAllowRules: DnrRule[] = LOCAL_HOST_PATTERNS.map((pattern, index) => ({
    id: HTTPS_ALLOW_RULE_IDS_START + index,
    priority: HTTPS_LOCAL_ALLOW_PRIORITY,
    action: { type: 'allow' },
    condition: {
      regexFilter: pattern.regex,
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame'],
    },
  }));

  return [
    ...localAllowRules,
    {
      id: HTTPS_UPGRADE_RULE_ID,
      priority: HTTPS_UPGRADE_PRIORITY,
      action: { type: 'upgradeScheme' },
      condition: upgradeCondition,
    },
  ];
}
