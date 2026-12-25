import { defineConfig } from 'wxt';

/**
 * OG_E2E_HOST_ACCESS=1 builds a test-only variant with host access declared as
 * a required permission, so end-to-end tests can exercise granted behaviour
 * without clicking a native permission prompt. Production builds only ever
 * declare optional host permissions.
 */
const e2eHostAccess = process.env.OG_E2E_HOST_ACCESS === '1';
const buildStamp = '2026.12 / v0.1.2';

export default defineConfig({
  outDir: process.env.OG_OUT_DIR || '.output',
  manifest: {
    name: 'Observer Guard',
    short_name: 'Observer',
    description:
      'Blocks canvas fingerprints, strips tracking links, sends GPC and trims referrers. Local only, no telemetry.',
    version: '0.1.2',
    permissions: ['storage', 'scripting', 'declarativeNetRequest', 'activeTab'],
    ...(e2eHostAccess
      ? { host_permissions: ['http://*/*', 'https://*/*'] }
      : { optional_host_permissions: ['http://*/*', 'https://*/*'] }),
    minimum_chrome_version: '120',
    homepage_url: 'https://crvzs.xyz',
    action: {
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
  },
  vite: () => ({
    define: {
      __BUILD_STAMP__: JSON.stringify(buildStamp),
    },
  }),
});
