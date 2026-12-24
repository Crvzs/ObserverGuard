import type { Settings } from '../../core/settings-model';
import { applyDomainExclusions, type DnrRule } from '../dnr';

export const SIGNAL_GPC_RULE_ID = 3001;
export const SIGNAL_REFERRER_RULE_ID = 3002;
/**
 * Higher than the local/private allow rule (priority 20) so GPC and referrer
 * trimming still apply to localhost and LAN pages. A modifyHeaders rule is
 * ignored when a matching allow rule has equal or higher priority.
 */
export const SIGNAL_RULE_PRIORITY = 100;

/** Resource types supported by modifyHeaders rules (websocket handshakes excluded). */
export const SIGNAL_RESOURCE_TYPES = [
  'main_frame',
  'sub_frame',
  'stylesheet',
  'script',
  'image',
  'font',
  'object',
  'xmlhttprequest',
  'ping',
  'csp_report',
  'media',
  'other',
];

export function buildSignalRules(settings: Settings): DnrRule[] {
  const signal = settings.modules.signal;
  if (!signal.enabled) return [];

  const rules: DnrRule[] = [];
  const signalAllowlist = settings.allowlist.signal;

  if (signal.gpc) {
    const condition: DnrRule['condition'] = { resourceTypes: [...SIGNAL_RESOURCE_TYPES] };
    applyDomainExclusions(condition, signalAllowlist);
    rules.push({
      id: SIGNAL_GPC_RULE_ID,
      priority: SIGNAL_RULE_PRIORITY,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'Sec-GPC', operation: 'set', value: '1' }],
      },
      condition,
    });
  }

  if (signal.trimReferrer) {
    const condition: DnrRule['condition'] = {
      resourceTypes: [...SIGNAL_RESOURCE_TYPES],
      domainType: 'thirdParty',
    };
    applyDomainExclusions(condition, signalAllowlist);
    rules.push({
      id: SIGNAL_REFERRER_RULE_ID,
      priority: SIGNAL_RULE_PRIORITY,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'referer', operation: 'remove' }],
      },
      condition,
    });
  }

  return rules;
}
