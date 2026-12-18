/**
 * Platform layer: one import for anything that differs between Android and
 * the web build. Web versions live next to the native ones as `*.web.ts(x)`,
 * and Metro picks the right file per platform.
 */
export * as SecureStore from './secureStore';
export * from './responsive';
export * from './capabilities';
export * from './links';
