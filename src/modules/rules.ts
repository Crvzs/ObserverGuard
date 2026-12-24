import type { Settings } from '../core/settings-model';
import type { DnrRule } from './dnr';
import { buildHttpsRules } from './https/rules';
import { buildLinksRules } from './links/rules';
import { buildSignalRules } from './signal/rules';

/** All network rules for the current settings. Host access is checked by the caller. */
export function buildDynamicRules(settings: Settings): DnrRule[] {
  return [...buildLinksRules(settings), ...buildHttpsRules(settings), ...buildSignalRules(settings)];
}
