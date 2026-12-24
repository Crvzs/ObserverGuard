import type { Settings } from '../../core/settings-model';
import { applyDomainExclusions, type DnrRule } from '../dnr';
import { TRACKING_PARAMS } from './params';

export const LINKS_RULE_ID = 1001;
export const LINKS_REDIRECT_PRIORITY = 10;

/**
 * One DNR redirect removes every known tracking key in a single pass via
 * queryTransform.removeParams, for top-level and sub-frame https navigations.
 *
 * The rule intentionally runs for every https navigation instead of using a
 * regexFilter over all parameter names: Chrome caps compiled regexFilter
 * memory at 2 KB (which rejected the full alternation), and a transform that
 * removes nothing is treated as a no-op rather than a redirect loop.
 *
 * https only: upgradeScheme owns http -> https, and competing redirect and
 * upgrade rules on the same http request would depend on action ordering.
 * removeParams is case-sensitive, matching the lowercase parameter names.
 */
export function buildLinksRules(settings: Settings): DnrRule[] {
  if (!settings.modules.links.enabled) return [];

  const removeParams = [...TRACKING_PARAMS].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const condition: DnrRule['condition'] = {
    urlFilter: '|https://',
    resourceTypes: ['main_frame', 'sub_frame'],
  };
  applyDomainExclusions(condition, settings.allowlist.links);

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
      condition,
    },
  ];
}
