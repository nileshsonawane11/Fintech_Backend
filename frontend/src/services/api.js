import { getMode, setServerMode, registerReachabilityProbe } from '../lib/serverMode.js';
import { traceRequest, traceResponse, traceFailure } from '../lib/trace.js';
import { ALL_PRODUCTS } from '../data/products.js';
import { FACTORY_SITE_CONTENT, FACTORY_SETTINGS } from '../data/factoryContent.js';
export { FACTORY_SITE_CONTENT, FACTORY_SETTINGS } from '../data/factoryContent.js';

// FinBank / FinEdge REST API Client
// Implements RFC 9457 problem details, OAuth 2.0 / JWT bearer authorization,
// Idempotency-Key headers, and Correlation-IDs.

export const BASE_URL = import.meta.env?.VITE_API_URL || 'http://localhost:8080';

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

const getInflight = new Map();

export function invalidateApiReadCache() {
  getInflight.clear();
}

function inferDomainFromEndpoint(endpoint = '') {
  const path = String(endpoint).toLowerCase();
  if (path.includes('/notifications')) return 'notifications';
  if (path.includes('/support/tickets')) return 'support';
  if (path.includes('/kyc')) return 'kyc';
  if (path.includes('/beneficiaries')) return 'beneficiaries';
  if (path.includes('/transfers') || path.includes('/payments')) return 'transfers';
  if (path.includes('/accounts') || path.includes('/account-applications') || path.includes('/ledger')) return 'accounts';
  if (path.includes('/cards')) return 'cards';
  if (path.includes('/loans')) return 'loans';
  if (path.includes('/investments')) return 'investments';
  if (path.includes('/branches')) return 'branches';
  if (path.includes('/customers')) return 'customers';
  if (path.includes('/roles') || path.includes('/permissions')) return 'roles';
  if (path.includes('/users') || path.includes('/staff')) return 'users';
  return 'general';
}

export const getAccessToken = () => (typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null);
export const setTokens = (accessToken, refreshToken) => {
  invalidateApiReadCache();
  if (typeof localStorage === 'undefined') return;
  if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
};
export const clearTokens = () => {
  invalidateApiReadCache();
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
  if (options.body) {
    try {
      bodyParsed = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    } catch {}
  }

  const cacheScope = options.isManager ? 'M' : 'C';
  const token = options.isManager ? getManagerToken() : getAccessToken();
  const authKey = token ? `${token.length}:${token.slice(-12)}` : 'anon';
  const readKey = method === 'GET' && !options.skipDedup ? `${cacheScope}:${authKey}:${endpoint}` : null;

  if (readKey && getInflight.has(readKey)) {
    const sharedPromise = getInflight.get(readKey);
    if (!options.signal) return sharedPromise;
    return new Promise((resolve, reject) => {
      if (options.signal.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      options.signal.addEventListener('abort', onAbort, { once: true });
      sharedPromise.then(
        (res) => { options.signal.removeEventListener('abort', onAbort); resolve(res); },
        (err) => { options.signal.removeEventListener('abort', onAbort); reject(err); }
      );
    });
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    invalidateApiReadCache();
  }

  traceRequest(method, endpoint, bodyParsed);

  const executeFetch = async () => {
  const url = `${BASE_URL}${endpoint}`;
  const fetchOptions = readKey ? { ...options, signal: undefined } : options;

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
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = generateUUID();
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers
    });

    if (getMode() === 'unknown') {
      setServerMode('server');
    }

    if (
      response.status === 401
      && !options._retry
      && !options.isManager
      && !endpoint.includes('/auth/login')
      && !endpoint.includes('/auth/refresh')
    ) {
      const refreshed = await tryRefreshToken(token);
      if (refreshed) {
        return apiRequest(endpoint, { ...options, _retry: true });
      }
    }

    const contentType = response.headers.get('content-type') || '';
    let data = null;
    if (contentType.includes('application/json') || contentType.includes('+json')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    } else {
      const txt = await response.text();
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
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && typeof window !== 'undefined' && !endpoint.includes('/auth/')) {
      invalidateApiReadCache();
      const stamp = String(Date.now());
      const domain = inferDomainFromEndpoint(endpoint);
      window.dispatchEvent(new CustomEvent('finedge:db-bump', { detail: { method, endpoint, domain, at: Number(stamp), tabId: FINEDGE_TAB_ID } }));
      try {
        localStorage.setItem('finedge_last_event_ts', stamp);
      } catch {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('finedge_events');
          ch.postMessage({ type: 'DB_BUMP', method, endpoint, domain, at: Number(stamp), tabId: FINEDGE_TAB_ID });
          ch.close();
        }
      } catch {}
    }
    return data;
  } catch (err) {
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
  }
  };

  if (readKey) {
    const p = executeFetch().finally(() => {
      getInflight.delete(readKey);
    });
    getInflight.set(readKey, p);
    return p;
  }
  return executeFetch();
};

let refreshPromise = null;

const tryRefreshToken = async (failedAccessToken = null) => {
  if (typeof localStorage === 'undefined') return false;
  if (refreshPromise) return refreshPromise;
  const currentAccessToken = localStorage.getItem(TOKEN_KEY);
  if (failedAccessToken && currentAccessToken && currentAccessToken !== failedAccessToken) {
    return true;
  }
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refreshToken) return false;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      if (res.ok) {
        const data = await res.json();
        setTokens(data.accessToken, data.refreshToken);
        return true;
      }
    } catch (e) {
      console.error('Refresh token failed', e);
    }
    clearTokens();
    return false;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
};
