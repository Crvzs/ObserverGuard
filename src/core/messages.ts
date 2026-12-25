export const MSG = {
  sync: 'og:sync',
  pageStart: 'og:page:start',
  urlChanged: 'og:page:url',
  canvasStats: 'og:canvas:stats',
  linksStats: 'og:links:stats',
} as const;

export interface LinksDelta {
  linksCleaned: number;
  pingsRemoved: number;
  urlCleaned: number;
  ampUnwrapped: number;
  redirectsUnwrapped: number;
  /** Names of removed query parameters (lowercased, repeats allowed). */
  params: string[];
}

export interface CanvasDelta {
  count: number;
}

export interface SyncResponse {
  ok: boolean;
  hasAccess: boolean;
  error?: string;
}

export type OgMessage =
  | { type: typeof MSG.sync }
  | { type: typeof MSG.pageStart; url: string }
  | { type: typeof MSG.urlChanged; url: string }
  | { type: typeof MSG.canvasStats; delta: CanvasDelta }
  | { type: typeof MSG.linksStats; delta: LinksDelta };

export function emptyLinksDelta(): LinksDelta {
  return {
    linksCleaned: 0,
    pingsRemoved: 0,
    urlCleaned: 0,
    ampUnwrapped: 0,
    redirectsUnwrapped: 0,
    params: [],
  };
}
