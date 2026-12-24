/**
 * MAIN-world helpers that keep page-script patches indistinguishable from the
 * browser's own functions.
 *
 * Every patch is a Proxy around the original native function, so `name`,
 * `length`, the missing `prototype` and constructor behaviour all match the
 * native method. `Function.prototype.toString` is masked so patched functions
 * still print `function name() { [native code] }`. Nothing is written to
 * `window`, so pages cannot detect the extension through globals.
 *
 * Each MAIN-world entry bundles its own copy of this module; the toString
 * masks chain safely because each one defers to the previous for functions it
 * does not own.
 */

// Captured at document_start, before any page script can tamper with them.
const reflectApply = Reflect.apply;
const nativeToString = Function.prototype.toString;
const weakGet = WeakMap.prototype.get;
const weakSet = WeakMap.prototype.set;
const weakHas = WeakMap.prototype.has;
const defineProperty = Object.defineProperty;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;

/** Fake source text for each function this bundle patched. */
const disguised = new WeakMap<object, string>();

/**
 * Private probe used to recognise an Observer Guard patch without leaving a
 * marker on `window`. A page can only trigger it by passing this exact string
 * as both `this` and the first argument.
 */
const PROBE = 'og-probe:3f9c1e7a5b2d48c6a0e4f1b9d7c35a82';

function disguise(fn: object, source: string): void {
  reflectApply(weakSet, disguised, [fn, source]);
}

let toStringMasked = false;

function maskToString(): void {
  if (toStringMasked) return;
  toStringMasked = true;
  const current = Function.prototype.toString;
  const masked = new Proxy(current, {
    apply(target, thisArg, args) {
      if ((typeof thisArg === 'function' || (typeof thisArg === 'object' && thisArg !== null)) &&
        reflectApply(weakHas, disguised, [thisArg])) {
        return reflectApply(weakGet, disguised, [thisArg]) as string;
      }
      return reflectApply(target, thisArg, args);
    },
  });
  disguise(masked, 'function toString() { [native code] }');
  const descriptor = getOwnPropertyDescriptor(Function.prototype, 'toString');
  defineProperty(Function.prototype, 'toString', {
    value: masked,
    writable: descriptor?.writable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    configurable: descriptor?.configurable ?? true,
  });
}

type AnyFn = (...args: never[]) => unknown;

/**
 * Wraps a native function. `handler` receives the original function, the
 * receiver and the arguments, and returns the result the page should see.
 */
export function nativeProxy<F extends AnyFn>(
  original: F,
  handler: (original: F, thisArg: unknown, args: Parameters<F>) => ReturnType<F>,
): F {
  maskToString();
  const source = reflectApply(nativeToString, original, []) as string;
  const proxy = new Proxy(original, {
    apply(target, thisArg, args) {
      if (thisArg === PROBE && args[0] === PROBE) return PROBE;
      return handler(target, thisArg, args as Parameters<F>);
    },
  });
  disguise(proxy, source);
  return proxy;
}

/** True when `fn` is a proxy installed by an Observer Guard page script. */
export function isGuarded(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  try {
    return reflectApply(fn as AnyFn, PROBE, [PROBE] as never[]) === PROBE;
  } catch {
    return false;
  }
}

/** Replaces `target[key]` with a native-looking proxy, keeping the descriptor flags. */
export function patchMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  handler: T[K] extends AnyFn ? (original: T[K], thisArg: unknown, args: Parameters<T[K]>) => ReturnType<T[K]> : never,
): boolean {
  const descriptor = getOwnPropertyDescriptor(target, key);
  const original = descriptor?.value as unknown;
  if (typeof original !== 'function') return false;
  const proxy = nativeProxy(original as AnyFn, handler as never);
  try {
    defineProperty(target, key, {
      value: proxy,
      writable: descriptor?.writable ?? true,
      enumerable: descriptor?.enumerable ?? false,
      configurable: descriptor?.configurable ?? true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Defines a read-only accessor whose getter looks like a native WebIDL getter
 * (`function get name() { [native code] }`).
 */
export function defineNativeGetter(target: object, key: string, value: () => unknown): boolean {
  maskToString();
  const holder = {
    get [key]() {
      return value();
    },
  };
  const getter = getOwnPropertyDescriptor(holder, key)?.get;
  if (!getter) return false;
  const proxy = new Proxy(getter, {
    apply(target, thisArg, args) {
      if (thisArg === PROBE && args[0] === PROBE) return PROBE;
      return reflectApply(target, thisArg, args);
    },
  });
  disguise(proxy, `function get ${key}() { [native code] }`);
  try {
    defineProperty(target, key, { get: proxy, set: undefined, enumerable: true, configurable: true });
    return true;
  } catch {
    return false;
  }
}

/** Reads an accessor getter, for idempotency checks. */
export function getterOf(target: object, key: string): unknown {
  return getOwnPropertyDescriptor(target, key)?.get;
}

export { reflectApply };
