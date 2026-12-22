// Console Tracing Utility for FinEdge Bank (Modules 50 & 51)
// Provides unified form submission, API traffic, and screen data fetching tracing.
// Gated by single DEBUG_TRACE flag.
// In demo mode, prefixes API traces with (demo-local) per Module 51 Part H.

import { getMode } from './serverMode.js';

export let DEBUG_TRACE = false;

export const setDebugTrace = (val) => {
  DEBUG_TRACE = Boolean(val);
};

export const getDebugTrace = () => DEBUG_TRACE;

function getApiPrefix(baseTag) {
  try {
    const mode = getMode ? getMode() : 'unknown';
    return mode === 'demo' ? `${baseTag} (demo-local)` : baseTag;
  } catch {
    return baseTag;
  }
}

/**
 * Checks whether an object key represents sensitive credentials that must be masked.
 */
function isCredentialKey(key) {
  const k = String(key).toLowerCase();
  return (
    k.includes('password') ||
    k.includes('otp') ||
    k.includes('pin') ||
    k.includes('secret') ||
    k.includes('cvv') ||
    k.includes('token')
  );
}

/** Use a constant redaction length for sensitive fields. */
function maskValue(val) {
  return val == null ? val : '••••';
}

/**
 * Recursively sanitizes payloads, masking all credential fields.
 */
export function sanitizePayload(payload) {
  if (payload === null || payload === undefined) return payload;
  if (typeof payload !== 'object') return payload;

  if (Array.isArray(payload)) {
    return payload.map(sanitizePayload);
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(payload)) {
    if (isCredentialKey(key)) {
      sanitized[key] = maskValue(value);
    } else if (value && typeof value === 'object') {
      sanitized[key] = sanitizePayload(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

// Record request shape and status without logging personal data,
// credentials, error bodies or traversing every row in large responses.
function describe(data) {
  if (Array.isArray(data)) return { count: data.length };
  if (!data || typeof data !== 'object') return {};
  const fields = Object.keys(data);
  const array = fields.find(k => Array.isArray(data[k]));
  return array ? { fields, count: data[array].length } : { fields };
}

function route(path) {
  return String(path).split('?')[0].split('/').map(part =>
    /[0-9]/.test(part) && part !== 'v1' ? ':id' : part
  ).join('/');
}

export function traceForm(formName, payload) {
  if (DEBUG_TRACE) console.info('[FORM]', formName, describe(payload));
}

export function traceRequest(method, path, bodyOrParams) {
  if (DEBUG_TRACE) console.info(getApiPrefix('[API request]'), method, route(path), describe(bodyOrParams));
}

export function traceResponse(path, status, data) {
  if (DEBUG_TRACE) console.info(getApiPrefix('[API response]'), route(path), status, describe(data));
}

export function traceFailure(path, error) {
  if (DEBUG_TRACE) console.info(getApiPrefix('[API failure]'), route(path), error?.status || 'unavailable');
}

export function traceData(screenName, details) {
  if (DEBUG_TRACE) console.info('[DATA]', screenName, describe(details));
}

/**
 * Wraps a screen's data read flow under a single [DATA] <ScreenName> group.
 */
export async function traceDataScope(screenName, fn) {
  if (!DEBUG_TRACE) return fn();
  if (typeof console !== 'undefined' && typeof console.groupCollapsed === 'function') {
    console.groupCollapsed(`[DATA] ${screenName}`);
    try {
      return await fn();
    } finally {
      console.groupEnd();
    }
  }
  return fn();
}
