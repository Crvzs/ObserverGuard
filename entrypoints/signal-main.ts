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
    const NavigatorCtor = Navigator;
    const isNavigator = (thisArg: unknown): boolean => thisArg instanceof NavigatorCtor;
    if (isGuarded(getterOf(NavigatorCtor.prototype, 'globalPrivacyControl'))) return;
    if (defineNativeGetter(NavigatorCtor.prototype, 'globalPrivacyControl', () => true, isNavigator)) return;
  }
  if (typeof navigator !== 'undefined') {
    const nav = navigator;
    if (isGuarded(getterOf(nav, 'globalPrivacyControl'))) return;
    defineNativeGetter(nav, 'globalPrivacyControl', () => true, (thisArg) => thisArg === nav);
  }
});
