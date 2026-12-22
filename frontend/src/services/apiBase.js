// Vite proxies the local dev server. Deployments can still specify a gateway URL.
export const BASE_URL = import.meta.env?.VITE_API_URL ||
  (import.meta.env?.DEV ? '' : 'http://localhost:8080');
