import type { Settings } from '../../core/settings-model';
import { applyDomainExclusions, type DnrRule } from '../dnr';
import { TRACKING_PARAMS, normalizeCustomParams } from './params';

export const LINKS_RULE_ID = 1001;
export const LINKS_PING_RULE_ID = 1002;
export const LINKS_REDIRECT_PRIORITY = 10;
export const LINKS_PING_PRIORITY = 10;

/**
 * Rule 1001: one DNR redirect removes every known (and custom) tracking key in
 * a single pass via queryTransform.removeParams, for top-level and sub-frame
 * https navigations.
 *
 * The rule intentionally runs for every https navigation instead of using a
 * regexFilter over all parameter names: Chrome caps compiled regexFilter
 * memory at 2 KB (which rejected the full alternation), and a transform that
 * removes nothing is treated as a no-op rather than a redirect loop.
 *
 * https only: upgradeScheme owns http -> https, and competing redirect and
 * upgrade rules on the same http request would depend on action ordering.
 * removeParams is case-sensitive, matching the lowercase parameter names.
 *
 * Rule 1002: block `ping` (hyperlink auditing) requests outright while Clean
 * Links is enabled, with the same per-module allowlist exclusions.
 */
export function buildLinksRules(settings: Settings): DnrRule[] {
  if (!settings.modules.links.enabled) return [];

  const customParams = normalizeCustomParams(settings.modules.links.customParams);
  const removeParams = [...new Set<string>([...TRACKING_PARAMS, ...customParams])].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );

  const redirectCondition: DnrRule['condition'] = {
    urlFilter: '|https://',
    resourceTypes: ['main_frame', 'sub_frame'],
  };
  applyDomainExclusions(redirectCondition, settings.allowlist.links);

  const pingCondition: DnrRule['condition'] = {
    resourceTypes: ['ping'],
  };
  applyDomainExclusions(pingCondition, settings.allowlist.links);

  return [
    {
      id: LINKS_RULE_ID,
      priority: LINKS_REDIRECT_PRIORITY,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: { removeParams },
          },
        },
      },
      condition: redirectCondition,
    },
    {
      id: LINKS_PING_RULE_ID,
      priority: LINKS_PING_PRIORITY,
      action: { type: 'block' },
      condition: pingCondition,
    },
  ];
}
