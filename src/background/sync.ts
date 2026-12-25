import { browser } from 'wxt/browser';
import { hasSiteAccess } from '../core/permissions';
import { loadSettings } from '../core/settings';
import type { DnrRule } from '../modules/dnr';
import { buildDynamicRules } from '../modules/rules';
import { applyTabBadge } from './badge';
import { readTabNotes, totalTabEvents } from './notes';
import { reconcilePrivacy } from './privacy';
import {
  REGISTRATION_PREFIX,
  buildRuntimeRegistrations,
  type RuntimeScript,
} from './registrations';

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function rulesEqual(existing: readonly DnrRule[], desired: readonly DnrRule[]): boolean {
  const byId = (a: DnrRule, b: DnrRule) => a.id - b.id;
  return stableStringify([...existing].sort(byId)) === stableStringify([...desired].sort(byId));
}

function isRefererRule(rule: DnrRule): boolean {
  return (
    rule.action.type === 'modifyHeaders' &&
    (rule.action.requestHeaders ?? []).some((header) => header.header.toLowerCase() === 'referer')
  );
}

async function applyDynamicRules(desired: DnrRule[]): Promise<void> {
  const existing = (await browser.declarativeNetRequest.getDynamicRules()) as unknown as DnrRule[];
  if (rulesEqual(existing, desired)) return;

  const update = async (rules: DnrRule[]) => {
    const current = (await browser.declarativeNetRequest.getDynamicRules()) as unknown as DnrRule[];
    await browser.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: current.map((rule) => rule.id),
      addRules: rules as unknown as Parameters<
        typeof browser.declarativeNetRequest.updateDynamicRules
      >[0]['addRules'],
    });
  };

  try {
    await update(desired);
  } catch (error) {
    // Header modification support differs across Chromium builds. If the
    // optional Referer rule is rejected, keep every other rule working.
    const fallback = desired.filter((rule) => !isRefererRule(rule));
    if (fallback.length === desired.length) throw error;
    console.warn('[Observer Guard] Referer rule rejected; continuing without it.', error);
    await update(fallback);
  }
}

function registrationKey(script: {
  id: string;
  js?: string[];
  matches?: string[];
  excludeMatches?: string[];
  runAt?: string;
  allFrames?: boolean;
  matchOriginAsFallback?: boolean;
  world?: string;
  persistAcrossSessions?: boolean;
}): string {
  return stableStringify({
    id: script.id,
    js: [...(script.js ?? [])].sort(),
    matches: [...(script.matches ?? [])].sort(),
    excludeMatches: [...(script.excludeMatches ?? [])].sort(),
    runAt: script.runAt ?? 'document_idle',
    allFrames: script.allFrames ?? false,
    matchOriginAsFallback: script.matchOriginAsFallback ?? false,
    world: script.world ?? 'ISOLATED',
    persistAcrossSessions: script.persistAcrossSessions ?? true,
  });
}

async function applyRegistrations(desired: RuntimeScript[]): Promise<void> {
  const existingRaw = await browser.scripting.getRegisteredContentScripts();
  const ours = existingRaw.filter((script) => script.id.startsWith(REGISTRATION_PREFIX));

  const existingByKey = new Map(ours.map((script) => [script.id, registrationKey(script)]));
  const desiredByKey = new Map(desired.map((script) => [script.id, registrationKey(script)]));

  const toRemove: string[] = [];
  const toAdd: RuntimeScript[] = [];

  for (const [id, key] of existingByKey) {
    const wanted = desiredByKey.get(id);
    if (!wanted || wanted !== key) toRemove.push(id);
  }
  for (const script of desired) {
    if (existingByKey.get(script.id) !== desiredByKey.get(script.id)) toAdd.push(script);
  }

  if (toRemove.length > 0) {
    await browser.scripting.unregisterContentScripts({ ids: toRemove });
  }
  if (toAdd.length > 0) {
    await browser.scripting.registerContentScripts(
      toAdd as unknown as Parameters<typeof browser.scripting.registerContentScripts>[0],
    );
  }
}

/**
 * Keeps every open tab's badge in step with the badge setting and host access.
 * Disabled/revoked clears all badges; enabled re-applies stored session counts.
 * Uses only tab ids, so no `tabs` permission is needed.
 */
async function reconcileBadges(enabled: boolean, hasAccess: boolean): Promise<void> {
  let tabs: Array<{ id?: number }>;
  try {
    tabs = await browser.tabs.query({});
  } catch {
    return;
  }
  const active = enabled && hasAccess;
  for (const tab of tabs) {
    const tabId = tab.id;
    if (typeof tabId !== 'number' || tabId < 0) continue;
    if (!active) {
      await applyTabBadge(tabId, 0, false);
      continue;
    }
    const notes = await readTabNotes(tabId);
    await applyTabBadge(tabId, notes ? totalTabEvents(notes) : 0, true);
  }
}

/**
 * Reconcile all runtime state with stored settings and current host access.
 * DNR rules and content-script registrations are diffed, so frequent calls
 * are cheap and preserve unchanged registrations.
 */
export async function reconcileNow(): Promise<void> {
  const settings = await loadSettings();
  const hasAccess = await hasSiteAccess();
  const rules = hasAccess ? buildDynamicRules(settings) : [];
  const registrations = buildRuntimeRegistrations(settings, hasAccess);

  const errors: unknown[] = [];
  try {
    await applyDynamicRules(rules);
  } catch (error) {
    console.error('[Observer Guard] Failed to apply network rules.', error);
    errors.push(error);
  }
  try {
    await applyRegistrations(registrations);
  } catch (error) {
    console.error('[Observer Guard] Failed to register content scripts.', error);
    errors.push(error);
  }
  try {
    await reconcileBadges(settings.badge.enabled, hasAccess);
  } catch (error) {
    console.warn('[Observer Guard] Could not sync toolbar badges.', error);
  }
  // Native privacy controls are best-effort and never block DNR/script reconciliation.
  try {
    await reconcilePrivacy(settings.nativePrivacy);
  } catch (error) {
    console.warn('[Observer Guard] Could not reconcile native privacy controls.', error);
  }

  if (errors.length > 0) throw errors[0];
}

let queue: Promise<void> = Promise.resolve();

/** Serializes reconciles so concurrent events cannot interleave rule updates. */
export function scheduleReconcile(): Promise<void> {
  const run = queue.then(reconcileNow, reconcileNow);
  queue = run.catch(() => undefined);
  return run;
}

export function scheduleReconcileInBackground(): void {
  scheduleReconcile().catch(() => {
    // reconcileNow already logged the underlying error.
  });
}
