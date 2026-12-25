/**
 * Query parameters stripped by Clean Links.
 *
 * Only unambiguous tracking / campaign parameters belong here. Functional
 * parameters (ids, search queries, pagination, auth tokens, affiliate refs
 * that sites rely on, etc.) are deliberately left alone.
 */

/** Lowercase prefixes removed by the page-level cleaner. */
export const TRACKING_PARAM_PREFIXES = ['utm_', 'mtm_', 'pk_', 'hsa_', 'matomo_', '_gac_'] as const;

/**
 * Exact lowercase keys removed by both the page cleaner and the DNR rule.
 * DNR's queryTransform.removeParams needs explicit keys, so common prefixed
 * parameters are expanded here.
 */
const EXACT_TRACKING_PARAMS = [
  // Ad click identifiers
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'gclsrc',
  'gad_source',
  'gad_campaignid',
  'srsltid',
  'msclkid',
  'twclid',
  'ttclid',
  'li_fat_id',
  'yclid',
  'ysclid',
  'igshid',
  'igsh',
  'mibextid',

  // Email / CRM campaign identifiers
  'mc_cid',
  'mc_eid',
  'mkt_tok',
  '_hsenc',
  '_hsmi',
  'hsctatracking',
  'vero_id',
  'vero_conv',
  'elqtrackid',
  'elqtrack',
  'elqaid',
  'elqat',
  'elqcampaignid',
  'trk_contact',
  'trk_msg',
  'trk_module',
  'trk_sid',
  'oly_anon_id',
  'oly_enc_id',
  'wickedid',
  'spmailingid',
  'spuserid',
  'spjobid',
  'spreportid',

  // Analytics / cross-domain linkers
  '_ga',
  '_gl',
  '_gac',
  '_openstat',
  'rb_clickid',
  's_cid',

  // Affiliate / partner click identifiers
  'irclickid',
  'irgwc',
  'awc',
  'cjevent',
  'cjdata',
  'clickref',
  'mkcid',
  'mkrid',
  'mkevt',
  'campid',

  // Expanded prefixed families for DNR (queryTransform.removeParams is exact)
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'utm_cid',
  'utm_reader',
  'utm_referrer',
  'utm_name',
  'utm_campaign_id',
  'utm_source_platform',
  'utm_creative_format',
  'utm_marketing_tactic',
  'mtm_campaign',
  'mtm_source',
  'mtm_medium',
  'mtm_content',
  'mtm_cid',
  'mtm_group',
  'mtm_placement',
  'mtm_keyword',
  'pk_campaign',
  'pk_kwd',
  'pk_source',
  'pk_medium',
  'pk_content',
  'pk_cid',
  'pk_vid',
  'hsa_cam',
  'hsa_grp',
  'hsa_mt',
  'hsa_src',
  'hsa_ad',
  'hsa_acc',
  'hsa_net',
  'hsa_kw',
  'hsa_tgt',
  'hsa_ver',
  'matomo_campaign',
  'matomo_source',
  'matomo_medium',
  'matomo_content',
  'matomo_cid',
  'matomo_group',
  'matomo_keyword',
  'matomo_placement',
] as const;

export const TRACKING_PARAMS: readonly string[] = [...new Set(EXACT_TRACKING_PARAMS)];

const EXACT_SET = new Set<string>(TRACKING_PARAMS);

export function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  if (EXACT_SET.has(lower)) return true;
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/** Custom tracking parameters users add in Clean Links. Kept deliberately conservative. */
export const MAX_CUSTOM_PARAMS = 100;
export const MAX_CUSTOM_PARAM_LENGTH = 48;
export const CUSTOM_PARAM_RE = /^[a-z0-9_.-]{1,48}$/;

/** Trims, lowercases and validates a single custom parameter name. */
export function normalizeCustomParam(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (!CUSTOM_PARAM_RE.test(value)) return null;
  return value;
}

/** Accepts any stored value and returns a clean, deduplicated custom parameter list. */
export function normalizeCustomParams(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    const value = normalizeCustomParam(raw);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
    if (result.length >= MAX_CUSTOM_PARAMS) break;
  }
  return result;
}
