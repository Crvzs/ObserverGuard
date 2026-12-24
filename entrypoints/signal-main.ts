import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { defineNativeGetter, getterOf, isGuarded } from '../src/page/native';

/**
 * Global Privacy Control exposes a read-only boolean on navigator. Chrome has
 * no flag for extensions to set it natively, so Signal defines the getter in
 * the page's main world. Workers are not patched (the Sec-GPC header still
 * covers their network requests).
 */
export default defineUnlistedScript(() => {
  if (typeof Navigator !== 'undefined') {
    if (isGuarded(getterOf(Navigator.prototype, 'globalPrivacyControl'))) return;
    if (defineNativeGetter(Navigator.prototype, 'globalPrivacyControl', () => true)) return;
  }
  if (typeof navigator !== 'undefined') {
    if (isGuarded(getterOf(navigator, 'globalPrivacyControl'))) return;
    defineNativeGetter(navigator, 'globalPrivacyControl', () => true);
  }
});
