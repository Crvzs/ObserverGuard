import type { ModuleId, PostureId } from '../core/settings-model';

export interface ModuleMeta {
  id: ModuleId;
  number: string;
  label: string;
  title: string;
  blurb: string;
  /** One-line status shown in the popup row. */
  siteBlurb: string;
  replaces?: string;
}

export const MODULE_ORDER: ModuleMeta[] = [
  {
    id: 'canvas',
    number: '01',
    label: 'CANVAS',
    title: 'Canvas Guard',
    blurb:
      'Adds small, stable per-session noise to canvas readbacks so a drawing cannot be turned into a tracking ID. Pixels shown on screen are never changed.',
    siteBlurb: 'Noise on canvas readbacks',
    replaces: 'Canvas Blocker',
  },
  {
    id: 'links',
    number: '02',
    label: 'LINKS',
    title: 'Clean Links',
    blurb:
      'Strips known tracking and campaign parameters from page URLs and links you click, removes ping auditing and unwraps AMP viewers.',
    siteBlurb: 'Tracking params, ping and AMP cleaned',
    replaces: 'CleanURLs',
  },
  {
    id: 'https',
    number: '03',
    label: 'HTTPS',
    title: 'HTTPS Upgrade',
    blurb:
      "Upgrades top-level http:// navigations to HTTPS and skips local and private hosts. Chrome's built-in HTTPS-First still covers more than any extension can.",
    siteBlurb: 'Upgrades insecure pages',
    replaces: 'HTTPS Everywhere',
  },
  {
    id: 'dimmer',
    number: '04',
    label: 'DIMMER',
    title: 'Dimmer',
    blurb:
      'Dims bright pages with a click-through overlay. Off by default — it is a comfort tool, not a privacy claim.',
    siteBlurb: 'Gentler brightness at night',
    replaces: 'Dimmer',
  },
  {
    id: 'signal',
    number: '05',
    label: 'SIGNAL',
    title: 'Signal',
    blurb:
      'Sends Global Privacy Control (Sec-GPC: 1 and navigator.globalPrivacyControl) and removes the Referer header from third-party requests.',
    siteBlurb: 'GPC + referrer signals',
  },
];

export const MODULE_META: Record<ModuleId, ModuleMeta> = Object.fromEntries(
  MODULE_ORDER.map((meta) => [meta.id, meta]),
) as Record<ModuleId, ModuleMeta>;

export interface PostureMeta {
  id: PostureId;
  number: string;
  title: string;
  blurb: string;
  chromePath: string;
  chromeUrl: string;
  steps: string[];
}

export const POSTURE_ITEMS: PostureMeta[] = [
  {
    id: 'httpsFirst',
    number: '01',
    title: 'HTTPS-First',
    blurb: 'Open sites over HTTPS whenever Chrome can, instead of loading an insecure version first.',
    chromePath: 'chrome://settings/security',
    chromeUrl: 'chrome://settings/security',
    steps: ['Open the Security page.', 'Turn on "Always use secure connections".'],
  },
  {
    id: 'safeBrowsing',
    number: '02',
    title: 'Safe Browsing',
    blurb:
      'Warn before known phishing, malware and deceptive sites load. This is the strongest link-safety layer in Chrome.',
    chromePath: 'chrome://settings/security',
    chromeUrl: 'chrome://settings/security',
    steps: ['On the same Security page, open Safe Browsing.', 'Choose "Enhanced protection".'],
  },
  {
    id: 'thirdPartyCookies',
    number: '03',
    title: 'Third-party cookies',
    blurb: 'Stop cross-site cookies from following you between the sites you visit.',
    chromePath: 'chrome://settings/cookies',
    chromeUrl: 'chrome://settings/cookies',
    steps: [
      'Open the cookies page.',
      'Pick the option that blocks third-party cookies — the wording varies by Chrome version.',
    ],
  },
  {
    id: 'adPrivacy',
    number: '04',
    title: 'Ad privacy',
    blurb: 'Turn off Privacy Sandbox topics, site-suggested ads and ad measurement.',
    chromePath: 'chrome://settings/adPrivacy',
    chromeUrl: 'chrome://settings/adPrivacy',
    steps: [
      'Open the Ad privacy page.',
      'Turn off Ad topics, Site-suggested ads and Ad measurement.',
    ],
  },
  {
    id: 'clearOnExit',
    number: '05',
    title: 'Clear data on exit',
    blurb: 'Let long-lived cookies and site data expire when you close the browser.',
    chromePath: 'chrome://settings/privacy',
    chromeUrl: 'chrome://settings/privacy',
    steps: [
      'Under Privacy and security, open Delete browsing data.',
      'Enable Delete browsing data on exit and select cookies, site data and cache.',
    ],
  },
  {
    id: 'webrtc',
    number: '06',
    title: 'WebRTC IP leaks',
    blurb:
      'WebRTC can reveal your local or public IP address even when using a VPN. Native browser/VPN controls handle this more cleanly than JS spoofing.',
    chromePath: 'chrome://settings/privacy',
    chromeUrl: 'chrome://settings/privacy',
    steps: [
      'Enable your VPN client’s WebRTC leak protection or system-level kill switch.',
      'In Chrome/Edge privacy settings (or enterprise WebRTCIPHandlingPolicy), restrict WebRTC to non-proxied UDP off when you do not need peer-to-peer calls.',
    ],
  },
];
