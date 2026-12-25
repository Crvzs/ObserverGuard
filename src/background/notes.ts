import { browser } from 'wxt/browser';
import type { LinksDelta } from '../core/messages';
import { hasSiteAccess } from '../core/permissions';
import { loadSettings } from '../core/settings';
import { applyTabBadge } from './badge';

export interface LinkNotes {
  linksCleaned: number;
  pingsRemoved: number;
  urlCleaned: number;
  ampUnwrapped: number;
  redirectsUnwrapped: number;
  params: Record<string, number>;
}

export interface TabNotes {
  tabId: number;
  docId: string;
  url: string;
  startedAt: number;
  updatedAt: number;
  canvasReads: number;
  links: LinkNotes;
}

export interface NotesSender {
  tabId: number;
  docId: string;
  url: string;
}

export const NOTES_KEY_PREFIX = 'og.notes.';
export const MAX_NOTE_PARAMS = 24;
const MAX_COUNT = 1_000_000;

export function notesKey(tabId: number): string {
  return `${NOTES_KEY_PREFIX}${tabId}`;
}

/** Single source of truth for the Field Notes event total (popup + badge). */
export function totalTabEvents(notes: Pick<TabNotes, 'canvasReads' | 'links'>): number {
  const links = notes.links;
  return (
    notes.canvasReads +
    links.linksCleaned +
    links.pingsRemoved +
    links.urlCleaned +
    links.ampUnwrapped +
    (links.redirectsUnwrapped ?? 0)
  );
}

async function syncBadge(notes: TabNotes): Promise<void> {
  let enabled = false;
  try {
    const settings = await loadSettings();
    if (settings.badge.enabled) enabled = await hasSiteAccess();
  } catch {
    enabled = false;
  }
  await applyTabBadge(notes.tabId, totalTabEvents(notes), enabled);
}

function emptyLinkNotes(): LinkNotes {
  return {
    linksCleaned: 0,
    pingsRemoved: 0,
    urlCleaned: 0,
    ampUnwrapped: 0,
    redirectsUnwrapped: 0,
    params: {},
  };
}

function freshNotes(sender: NotesSender): TabNotes {
  const now = Date.now();
  return {
    tabId: sender.tabId,
    docId: sender.docId,
    url: sender.url,
    startedAt: now,
    updatedAt: now,
    canvasReads: 0,
    links: emptyLinkNotes(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTabNotes(value: unknown): value is TabNotes {
  return isRecord(value) && typeof value.tabId === 'number' && isRecord(value.links);
}

async function readNotes(tabId: number): Promise<TabNotes | null> {
  const key = notesKey(tabId);
  const stored = await browser.storage.session.get(key);
  const value = stored[key];
  return isTabNotes(value) ? value : null;
}

async function writeNotes(notes: TabNotes): Promise<void> {
  await browser.storage.session.set({ [notesKey(notes.tabId)]: notes });
}

/** Reads the in-memory notes for a tab. Never writes to disk. */
export async function readTabNotes(tabId: number): Promise<TabNotes | null> {
  try {
    return await readNotes(tabId);
  } catch {
    return null;
  }
}

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function clampCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(MAX_COUNT, Math.floor(value));
}

/**
 * Returns the record for this document. A missing record is recreated (so a
 * lost pageStart cannot drop every count), but late messages from a previous
 * document are ignored instead of replacing the current document's notes.
 */
async function ensureNotes(sender: NotesSender): Promise<TabNotes | null> {
  const existing = await readNotes(sender.tabId);
  if (!existing) return freshNotes(sender);
  return existing.docId === sender.docId ? existing : null;
}

export function recordPageStart(sender: NotesSender): Promise<void> {
  return enqueue(async () => {
    const existing = await readNotes(sender.tabId);
    // The first pageStart for a document creates the record; later pageStart
    // reports from the same document (one per content script) must not clobber
    // the URL, since one of them may already have normalised the address bar.
    if (existing && existing.docId === sender.docId) return;
    const notes = freshNotes(sender);
    await writeNotes(notes);
    // A new document starts with a clean badge until events occur.
    await syncBadge(notes);
  });
}

export function recordUrlChanged(sender: NotesSender, url: string): Promise<void> {
  return enqueue(async () => {
    const existing = await readNotes(sender.tabId);
    const notes = existing ? (existing.docId === sender.docId ? existing : null) : freshNotes(sender);
    // Late reports from a previous document must never replace the current document's notes.
    if (!notes) return;
    if (notes.url !== url) notes.url = url;
    notes.updatedAt = Date.now();
    await writeNotes(notes);
    await syncBadge(notes);
  });
}

export function addCanvasReads(sender: NotesSender, count: number): Promise<void> {
  const safe = clampCount(count);
  if (safe === 0) return Promise.resolve();
  return enqueue(async () => {
    const notes = await ensureNotes(sender);
    if (!notes) return;
    notes.canvasReads = Math.min(MAX_COUNT, notes.canvasReads + safe);
    notes.updatedAt = Date.now();
    await writeNotes(notes);
    await syncBadge(notes);
  });
}

export function addLinksDelta(sender: NotesSender, delta: Partial<LinksDelta> | null | undefined): Promise<void> {
  if (!delta || typeof delta !== 'object') return Promise.resolve();
  const linksCleaned = clampCount(delta.linksCleaned);
  const pingsRemoved = clampCount(delta.pingsRemoved);
  const urlCleaned = clampCount(delta.urlCleaned);
  const ampUnwrapped = clampCount(delta.ampUnwrapped);
  const redirectsUnwrapped = clampCount(delta.redirectsUnwrapped);
  const params = Array.isArray(delta.params)
    ? delta.params
        .filter((name): name is string => typeof name === 'string' && name.length > 0)
        .slice(0, 200)
    : [];

  if (
    linksCleaned + pingsRemoved + urlCleaned + ampUnwrapped + redirectsUnwrapped + params.length ===
    0
  ) {
    return Promise.resolve();
  }

  return enqueue(async () => {
    const notes = await ensureNotes(sender);
    if (!notes) return;
    const links = notes.links;
    links.linksCleaned = Math.min(MAX_COUNT, links.linksCleaned + linksCleaned);
    links.pingsRemoved = Math.min(MAX_COUNT, links.pingsRemoved + pingsRemoved);
    links.urlCleaned = Math.min(MAX_COUNT, links.urlCleaned + urlCleaned);
    links.ampUnwrapped = Math.min(MAX_COUNT, links.ampUnwrapped + ampUnwrapped);
    links.redirectsUnwrapped = Math.min(
      MAX_COUNT,
      (links.redirectsUnwrapped ?? 0) + redirectsUnwrapped,
    );

    for (const rawName of params) {
      const name = rawName.slice(0, 48);
      if (name === '__proto__' || name === 'constructor' || name === 'prototype') continue;
      if (!Object.prototype.hasOwnProperty.call(links.params, name)) {
        if (Object.keys(links.params).length >= MAX_NOTE_PARAMS) continue;
        links.params[name] = 0;
      }
      links.params[name] = Math.min(MAX_COUNT, (links.params[name] ?? 0) + 1);
    }

    notes.updatedAt = Date.now();
    await writeNotes(notes);
    await syncBadge(notes);
  });
}

export function removeTabNotes(tabId: number): Promise<void> {
  return enqueue(async () => {
    await browser.storage.session.remove(notesKey(tabId));
    // Chrome drops a closed tab's badge itself; this explicit clear is a
    // best-effort guard against a reused tab id in the same session.
    await applyTabBadge(tabId, 0, false);
  });
}
