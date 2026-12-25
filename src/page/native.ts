/**
 * MAIN-world helpers for installing clean, low-footprint page-script hooks.
 *
 * Every patch is a plain non-constructable object-method function rather than a
 * `Proxy`. Concise object methods natively have no `.prototype`, preserve
 * `.name` and `.length`, reject `new fn()`, and match native
 * `Object.setPrototypeOf` / `Reflect.setPrototypeOf` cyclic-prototype
 * behaviour without triggering `Proxy` detectors. Caught exceptions have their
 * stacks trimmed at the wrapper boundary so `chrome-extension://` URLs never
 * leak into `Error.stack`. Nothing is written to `window`.
 *
 * `Function.prototype.toString` is deliberately left untouched (100% native):
 * globally hijacking `Function.prototype.toString` trips modern stealth and
 * headless detectors (`hasToStringProxy`) across every site—creating a much
 * louder fingerprint than it hides.
 */

// Captured at document_start, before any page script can tamper with them.
const reflectApply = Reflect.apply;
const defineProperty = Object.defineProperty;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const TypeErrorCtor = TypeError;
const captureStackTrace = typeof Error.captureStackTrace === 'function' ? Error.captureStackTrace : null;

/**
 * Private probe used to recognise an Observer Guard patch without leaving a
 * marker on `window`. A page can only trigger it by passing this exact string
 * as both `this` and the first argument.
 */
const PROBE = 'og-probe:3f9c1e7a5b2d48c6a0e4f1b9d7c35a82';

type AnyFn = (...args: never[]) => unknown;

/**
 * Strips our wrapper frame(s) from thrown Error/DOMException stacks so pages
 * calling patched APIs with invalid arguments never see `chrome-extension://`
 * frames.
 */
function sanitizeError(error: unknown, boundary: AnyFn | undefined): void {
  if (!captureStackTrace || !boundary || !error || typeof error !== 'object') return;
  try {
    captureStackTrace(error as Error, boundary);
  } catch {
    // Frozen or non-Error thrown values pass through untouched.
  }
}

/**
 * Wraps a native function with a plain, non-constructable method that preserves
 * `name`, `length`, missing `prototype`, and clean error stack traces.
 */
export function wrapNative<F extends AnyFn>(
  original: F,
  handler: (original: F, thisArg: unknown, args: Parameters<F>) => ReturnType<F>,
): F {
  const fnName = original.name;
  let wrapper: AnyFn | undefined;
  const holder = {
    [fnName](this: unknown, ...args: unknown[]): unknown {
      if (this === PROBE && args[0] === PROBE) return PROBE;
      try {
        return handler(original, this, args as Parameters<F>);
      } catch (error) {
        sanitizeError(error, wrapper);
        throw error;
      }
    },
  };
  wrapper = holder[fnName] as AnyFn;
  try {
    defineProperty(wrapper, 'length', {
      value: original.length,
      writable: false,
      enumerable: false,
      configurable: true,
    });
  } catch {
    // Keep default length if the runtime disallows redefining it.
  }
  return wrapper as F;
}

/** True when `fn` is a wrapper installed by an Observer Guard page script. */
export function isGuarded(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  try {
    return reflectApply(fn as AnyFn, PROBE, [PROBE] as never[]) === PROBE;
  } catch {
    return false;
  }
}

/** Replaces `target[key]` with a clean non-Proxy wrapper, keeping descriptor flags. */
export function patchMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  handler: T[K] extends AnyFn ? (original: T[K], thisArg: unknown, args: Parameters<T[K]>) => ReturnType<T[K]> : never,
): boolean {
  const descriptor = getOwnPropertyDescriptor(target, key);
  const original = descriptor?.value as unknown;
  if (typeof original !== 'function') return false;
  const wrapper = wrapNative(original as AnyFn, handler as never);
  try {
    defineProperty(target, key, {
      value: wrapper,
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
 * Defines a read-only accessor without using a Proxy.
 *
 * When `isValidReceiver` is supplied, calling the getter on an invalid receiver
 * (such as `Navigator.prototype` or `{}`) throws `TypeError: Illegal invocation`,
 * matching native WebIDL attribute getters.
 */
export function defineNativeGetter(
  target: object,
  key: string,
  value: () => unknown,
  isValidReceiver?: (thisArg: unknown) => boolean,
): boolean {
  let getter: AnyFn | undefined;
  const holder = {
    get [key](): unknown {
      if ((this as unknown) === PROBE && arguments[0] === PROBE) return PROBE;
      if (isValidReceiver && !isValidReceiver(this)) {
        const error = new TypeErrorCtor('Illegal invocation');
        sanitizeError(error, getter);
        throw error;
      }
      try {
        return value();
      } catch (error) {
        sanitizeError(error, getter);
        throw error;
      }
    },
  };
  getter = getOwnPropertyDescriptor(holder, key)?.get as AnyFn | undefined;
  if (!getter) return false;
  try {
    defineProperty(target, key, { get: getter, set: undefined, enumerable: true, configurable: true });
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
