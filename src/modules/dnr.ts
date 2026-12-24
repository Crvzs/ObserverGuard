import { toDnrDomains } from '../core/allowlist';

export type HeaderOperation = 'set' | 'remove' | 'append';

export interface DnrRule {
  id: number;
  priority: number;
  action: {
    type: 'block' | 'redirect' | 'allow' | 'upgradeScheme' | 'modifyHeaders' | 'allowAllRequests';
    redirect?: {
      transform?: {
        scheme?: 'http' | 'https';
        queryTransform?: {
          removeParams?: string[];
        };
      };
    };
    requestHeaders?: { header: string; operation: HeaderOperation; value?: string }[];
    responseHeaders?: { header: string; operation: HeaderOperation; value?: string }[];
  };
  condition: {
    regexFilter?: string;
    urlFilter?: string;
    isUrlFilterCaseSensitive?: boolean;
    resourceTypes?: string[];
    excludedInitiatorDomains?: string[];
    excludedRequestDomains?: string[];
    domainType?: 'firstParty' | 'thirdParty';
  };
}

/** Hosts allowlisted for a module are excluded both as initiator and destination. */
export function applyDomainExclusions(
  condition: DnrRule['condition'],
  allowlistedHosts: readonly string[],
): void {
  const domains = toDnrDomains(allowlistedHosts);
  if (domains.length === 0) return;
  condition.excludedInitiatorDomains = domains;
  condition.excludedRequestDomains = domains;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
