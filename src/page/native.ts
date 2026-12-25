/**
 * MAIN-world helpers that keep page-script patches indistinguishable from the
 * browser's own functions.
 *
 * Every patch is a plain non-constructable object-method function rather than a
 * `Proxy`. Concise object methods natively have no `.prototype`, preserve
 * `.name`, reject `new fn()`, and match native `Object.setPrototypeOf` /
 * `Reflect.setPrototypeOf` cyclic-prototype behaviour without triggering
 * `Proxy` recursion/prototype detectors. `Function.prototype.toString` is
 * masked with a plain method backed by a WeakMap so patched functions still
 * print `function name() { [native code] }`. Caught exceptions have their
 * stacks trimmed at the wrapper boundary so `chrome-extension://` URLs never
 * leak into `Error.stack`. Nothing is written to `window`.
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
const TypeErrorCtor = TypeError;
const captureStackTrace = typeof Error.captureStackTrace === 'function' ? Error.captureStackTrace : null;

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

let toStringMasked = false;

function maskToString(): void {
  if (toStringMasked) return;
  toStringMasked = true;
  const current = Function.prototype.toString;
  let masked: AnyFn | undefined;
  const holder = {
    toString(this: unknown): string {
      if (
        (typeof this === 'function' || (typeof this === 'object' && this !== null)) &&
        reflectApply(weakHas, disguised, [this])
      ) {
        return reflectApply(weakGet, disguised, [this]) as string;
      }
      try {
        return reflectApply(current, this, []) as string;
      } catch (error) {
        sanitizeError(error, masked);
        throw error;
      }
    },
  };
  masked = holder.toString as AnyFn;
  disguise(masked, 'function toString() { [native code] }');
  const descriptor = getOwnPropertyDescriptor(Function.prototype, 'toString');
  defineProperty(Function.prototype, 'toString', {
    value: masked,
    writable: descriptor?.writable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    configurable: descriptor?.configurable ?? true,
  });
}

/**
 * Wraps a native function with a plain, non-constructable method that preserves
 * `name`, `length`, missing `prototype`, and native `Function.prototype.toString`.
 */
export function wrapNative<F extends AnyFn>(
  original: F,
  handler: (original: F, thisArg: unknown, args: Parameters<F>) => ReturnType<F>,
): F {
  maskToString();
  const source = reflectApply(nativeToString, original, []) as string;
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
  disguise(wrapper, source);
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

/** Replaces `target[key]` with a native-looking wrapper, keeping the descriptor flags. */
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
 * Defines a read-only accessor whose getter looks like a native WebIDL getter
 * (`function get name() { [native code] }`) without using a Proxy.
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
  maskToString();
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
  disguise(getter, `function get ${key}() { [native code] }`);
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
