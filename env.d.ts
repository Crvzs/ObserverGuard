declare const __BUILD_STAMP__: string;

declare module '*.css';

interface Navigator {
  /** Global Privacy Control, exposed by the Signal page script (non-standard). */
  readonly globalPrivacyControl?: boolean;
}
