import { BASE_URL } from './apiBase.js';
import { changedScopes, readScope } from './requestScopes.js';
import { recordActionNotification } from './notificationActivity.js';
import { getMode, setServerMode, registerReachabilityProbe } from '../lib/serverMode.js';
import { getDebugTrace, traceRequest, traceResponse, traceFailure } from '../lib/trace.js';
import { ALL_PRODUCTS } from '../data/products.js';
import { FACTORY_SITE_CONTENT, FACTORY_SETTINGS } from '../data/factoryContent.js';
export { FACTORY_SITE_CONTENT, FACTORY_SETTINGS } from '../data/factoryContent.js';

// FinBank / FinEdge REST API Client
// Implements RFC 9457 problem details, OAuth 2.0 / JWT bearer authorization,
// Idempotency-Key headers, and Correlation-IDs.

export { BASE_URL };

// Register reachability probe so useServerMode detects server reachability on mount
registerReachabilityProbe(async () => {
  if (getMode() !== 'unknown') return getMode();
  try {
    if (typeof fetch !== 'undefined') {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 600) : null;
      try {
        const res = await fetch(`${BASE_URL}/actuator/health`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: controller?.signal
        });
        if (timeoutId) clearTimeout(timeoutId);
        if (res && res.ok && getMode() === 'unknown') {
          setServerMode('server');
          return 'server';
        }
      } catch {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
  } catch {}
  if (getMode() === 'unknown') {
    setServerMode('demo');
  }
  return getMode();
});

export const randomNumeric = (length = 6) => {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    let str = '';
    for (let i = 0; i < length; i++) {
      str += (bytes[i] % 10).toString();
    }
    return str;
  }
  let str = '';
  for (let i = 0; i < length; i++) {
    str += Math.floor(Math.random() * 10).toString();
  }
  return str;
};

export const randomId = (prefix = '', length = 8) => {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').slice(0, length);
    return prefix ? `${prefix}-${hex}` : hex;
  }
  return prefix ? `${prefix}-${Math.random().toString(36).substring(2, 2 + length)}` : Math.random().toString(36).substring(2, 2 + length);
};

export const maskPan = (pan) => {
  if (!pan || typeof pan !== 'string') return '—';
  const s = String(pan).toUpperCase();
  if (s.includes('••')) return s;
  if (s.length < 7) return s;
  return `${s.slice(0, 3)}••${s.slice(5)}`;
};

export const sanitizeCustomer = (cust) => {
  if (!cust) return null;
  const copy = { ...cust };
  delete copy.password;
  if (copy.pan) {
    copy.panMasked = maskPan(copy.pan);
    delete copy.pan;
  }
  return copy;
};

export const sanitizeStaff = (staff) => {
  if (!staff) return null;
  const copy = { ...staff };
  delete copy.password;
  return copy;
};

export const generateUUID = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

// Token Storage Keys
const TOKEN_KEY = 'finedge_access_token';
const REFRESH_TOKEN_KEY = 'finedge_refresh_token';
const MANAGER_TOKEN_KEY = 'finedge_manager_token';

export const FINEDGE_TAB_ID = typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;

const GET_CACHE_TTL_MS = 8000;
const DEFAULT_TIMEOUT_MS = 15000;
const getInflight = new Map();
const getCache = new Map();
const lastTokens = new Map();
let sessionVersion = 0;
let lastRotation = null;

export function getSessionVersion() {
  return sessionVersion;
}

function resetCustomerSession() {
  sessionVersion++;
  lastRotation = null;
  invalidateApiReadCache();
}

export function invalidateApiReadCache(scopes) {
  if (Array.isArray(scopes)) {
    for (const reads of [getCache, getInflight]) {
      for (const key of reads.keys()) {
        const scope = readScope(key.slice(2)); // Strip the C: or M: session prefix.
        if (!scope || scopes.includes(scope)) reads.delete(key);
      }
    }
    return;
  }
  getInflight.clear();
  getCache.clear();
  lastTokens.clear();
}

export const getAccessToken = () => (typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null);
export const setTokens = (accessToken, refreshToken) => {
  resetCustomerSession();
  if (typeof localStorage === 'undefined') return;
  if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  else localStorage.removeItem(REFRESH_TOKEN_KEY);
};
export const clearTokens = () => {
  resetCustomerSession();
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem('finedge_session_customer_id');
  localStorage.removeItem('finedge_demo_user');
  localStorage.removeItem('finedge_session_id');
};

export const getManagerToken = () => (typeof localStorage !== 'undefined' ? localStorage.getItem(MANAGER_TOKEN_KEY) : null);
export const setManagerToken = (token) => {
  invalidateApiReadCache();
  if (typeof localStorage === 'undefined') return;
  if (token) localStorage.setItem(MANAGER_TOKEN_KEY, token);
};
export const clearManagerToken = () => {
  invalidateApiReadCache();
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(MANAGER_TOKEN_KEY);
};

// Static config/catalogue helpers (to be replaced with server endpoints)
export const getProducts = (options = {}) => {
  let list = [...ALL_PRODUCTS];
  if (options.category) {
    list = list.filter(p => p.category === options.category);
  }
  if (!options.includeInactive) {
    list = list.filter(p => p.status !== 'INACTIVE' && p.status !== 'DEACTIVATED');
  }
  return list;
};

export const getProduct = (slug, options = {}) => {
  if (!slug) return null;
  const list = getProducts({ ...options, includeInactive: true });
  return list.find(p => p.slug === slug) || null;
};

const SITE_CONTENT_STORAGE_KEY = 'finedge_admin_site_content';
const SETTINGS_STORAGE_KEY = 'finedge_admin_settings';

function readStoredJson(storageKey, fallbackObj) {
  if (typeof localStorage === 'undefined') return fallbackObj;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallbackObj;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? { ...fallbackObj, ...parsed } : fallbackObj;
  } catch {
    return fallbackObj;
  }
}

export const getContent = (key = null) => {
  const merged = readStoredJson(SITE_CONTENT_STORAGE_KEY, FACTORY_SITE_CONTENT);
  if (!key) return merged;
  return merged[key] ?? null;
};

export const getSettings = () => readStoredJson(SETTINGS_STORAGE_KEY, FACTORY_SETTINGS);

export const getSetting = (key) => {
  if (!key) return null;
  const settings = getSettings();
  return settings[key] ?? null;
};

export const apiRequest = async (endpoint, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  let bodyParsed = null;
  if (getDebugTrace() && options.body) {
    try {
      bodyParsed = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    } catch {}
  }

  const cacheScope = options.isManager ? 'M' : 'C';
  const token = options.isManager ? getManagerToken() : getAccessToken();
  // Storage can also change in another tab. Never reuse a previous login's data.
  if (lastTokens.get(cacheScope) !== token) {
    if (lastTokens.has(cacheScope)) invalidateApiReadCache();
    lastTokens.set(cacheScope, token);
  }
  const version = sessionVersion;
  const write = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const readKey = method === 'GET' && !options.skipCache && !options.signal && !options.headers
    ? cacheScope + ':' + endpoint : null;
  if (readKey) {
    const cached = getCache.get(readKey);
    if (cached && Date.now() - cached.at < GET_CACHE_TTL_MS) {
      return cached.data;
    }
    if (getInflight.has(readKey)) {
      return getInflight.get(readKey);
    }
  }

  traceRequest(method, endpoint, bodyParsed);

  const executeFetch = async () => {
    const url = `${BASE_URL}${endpoint}`;
    const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: callerSignal, ...fetchOptions } = options;
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Correlation-Id': generateUUID(),
      'X-Device-Id': 'finedge-web-client-v2',
      ...options.headers
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    // Idempotency-Key on state mutations
    if (write && !headers['Idempotency-Key']) {
      headers['Idempotency-Key'] = generateUUID();
    }

    const useTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 && typeof AbortController !== 'undefined';
    const timeoutController = useTimeout ? new AbortController() : null;
    let timedOut = false;
    let timeoutId = null;
    const onCallerAbort = () => timeoutController?.abort();

    if (timeoutController) {
      if (callerSignal?.aborted) {
        timeoutController.abort();
      } else if (callerSignal) {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
      timeoutId = setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
      }, timeoutMs);
    }

    const fetchSignal = timeoutController ? timeoutController.signal : callerSignal;

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        ...(fetchSignal ? { signal: fetchSignal } : {}),
        headers
      });

      if (getMode() === 'unknown') {
        setServerMode('server');
      }

      if (
        response.status === 401
        && !options._retry
        && token && !options.isManager
        && !endpoint.includes('/auth/login')
        && !endpoint.includes('/auth/refresh')
      ) {
        const refreshed = await tryRefreshToken(token, version);
        if (refreshed && version === sessionVersion && refreshed === getAccessToken()) {
          const retry = { ...options, _retry: true };
          if (write) retry.headers = { ...options.headers, 'Idempotency-Key': headers['Idempotency-Key'] };
          return apiRequest(endpoint, retry);
        }
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const invalidResponse = () => ({
        status: 502,
        code: 'INVALID_API_RESPONSE',
        detail: write
          ? 'The server did not confirm this action. Check its status before trying again.'
          : 'The server returned an invalid response. Please try again.'
      });
      // A proxy or SPA fallback page must never count as a successful transaction.
      if (response.ok && contentType.includes('text/html')) throw invalidResponse();
      let data = null;
      if (response.status === 204 || response.status === 205 || method === 'HEAD') {
        data = null;
      } else if (contentType.includes('application/json') || contentType.includes('+json')) {
        try {
          data = await response.json();
        } catch {
          if (response.ok) throw invalidResponse();
          data = null;
        }
      } else {
        const txt = await response.text();
        if (response.ok && /^\s*<(?:!doctype\s+html|html\b)/i.test(txt)) throw invalidResponse();
        try {
          data = txt && (txt.trim().startsWith('{') || txt.trim().startsWith('[')) ? JSON.parse(txt) : txt;
        } catch {
          data = txt;
        }
      }

      if (!response.ok) {
        const errCode = data?.error?.code || data?.code || 'API_ERROR';
        const errDetails = data?.error?.details || data?.details || data?.errors || [];
        const firstFieldMsg = Array.isArray(errDetails) && errDetails.length > 0
          ? (errDetails[0]?.message || errDetails[0]?.detail)
          : null;
        const rawMsg = data?.error?.message || data?.message || (data?.detail && data.detail !== 'The request could not be completed.' ? data.detail : null);
        const errDetail = firstFieldMsg || rawMsg || data?.detail || data?.title || response.statusText || `HTTP ${response.status}`;
        const reqId = data?.error?.requestId || headers['X-Correlation-Id'];
        const errObj = {
          status: response.status,
          code: errCode,
          title: data?.title || 'Request Failed',
          detail: errDetail,
          message: errDetail,
          details: errDetails,
          errors: errDetails,
          requestId: reqId,
          error: {
            code: errCode,
            message: errDetail,
            details: errDetails,
            requestId: reqId
          }
        };
        traceFailure(endpoint, errObj);
        throw errObj;
      }

      traceResponse(endpoint, response.status, data);
      const scopes = write ? changedScopes(endpoint) : [];
      if (scopes?.length !== 0) {
        if (typeof window !== 'undefined' && write && !options.isManager && scopes?.includes('notifications')) {
          recordActionNotification({ endpoint, method, body: options.body, response: data });
        }
        invalidateApiReadCache(scopes);
        if (typeof window !== 'undefined') {
          const detail = { type: 'DB_BUMP', method, scopes, at: Date.now(), tabId: FINEDGE_TAB_ID };
          window.dispatchEvent(new CustomEvent('finedge:db-bump', { detail }));
          publishDbChange(detail);
        }
      }
      return data;
    } catch (err) {
      if (timedOut) {
        traceFailure(endpoint, 'Request timeout');
        throw {
          status: 504,
          code: 'REQUEST_TIMEOUT',
          title: 'Request Timed Out',
          detail: 'The server is taking too long to respond. Please try again.',
          message: 'The server is taking too long to respond. Please try again.'
        };
      }
      if (err?.name === 'AbortError') throw err;
      if (err.status) {
        if (getMode() === 'unknown') {
          setServerMode('server');
        }
        throw err;
      }

      traceFailure(endpoint, err?.message || 'Network connection failed');
      throw {
        status: 503,
        code: 'NETWORK_ERROR',
        title: 'Network Error',
        detail: 'Network connection failed. The server could not be reached.',
        message: 'Network connection failed. The server could not be reached.'
      };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (callerSignal && timeoutController) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  };

  if (readKey) {
    const p = executeFetch().then(data => {
      // An earlier response must never repopulate a cache invalidated by a write.
      if (getInflight.get(readKey) === p) {
        const now = Date.now();
        for (const [key, entry] of getCache) {
          if (now - entry.at >= GET_CACHE_TTL_MS) getCache.delete(key);
        }
        if (getCache.size >= 100) getCache.delete(getCache.keys().next().value);
        getCache.set(readKey, { data, at: now });
      }
      return data;
    }).finally(() => {
      if (getInflight.get(readKey) === p) getInflight.delete(readKey);
    });
    getInflight.set(readKey, p);
    return p;
  }
  return executeFetch();
};

// Only one transport per change, even when both APIs are available.
export function publishDbChange(detail) {
  try {
    const channel = new BroadcastChannel('finedge_events');
    channel.postMessage(detail);
    channel.close();
    return;
  } catch {}
  try { localStorage.setItem('finedge_last_event_ts', JSON.stringify({ at: detail.at, scopes: detail.scopes })); } catch {}
}

let refreshInFlight = null;

async function tryRefreshToken(token, version) {
  if (version !== sessionVersion || typeof localStorage === 'undefined') return null;
  if (token !== getAccessToken()) {
    return lastRotation?.from === token ? lastRotation.to : null;
  }
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refreshToken) return null;
  if (refreshInFlight?.token === token && refreshInFlight.version === version) return refreshInFlight.promise;
  const isCurrent = () => version === sessionVersion && token === getAccessToken()
    && refreshToken === localStorage.getItem(REFRESH_TOKEN_KEY);
  const promise = (async () => {
    try {
      const res = await fetch(BASE_URL + '/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      if (res.ok) {
        const data = await res.json();
        if (!isCurrent() || !data.accessToken) return null;
        invalidateApiReadCache();
        localStorage.setItem(TOKEN_KEY, data.accessToken);
        if (data.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
        lastRotation = { from: token, to: data.accessToken };
        return data.accessToken;
      }
      if (isCurrent() && [400, 401, 403].includes(res.status)) clearTokens();
    } catch {
      // A temporary network failure does not invalidate the session.
    }
    return null;
  })().finally(() => {
    if (refreshInFlight?.promise === promise) refreshInFlight = null;
  });
  refreshInFlight = { token, version, promise };
  return promise;
}
