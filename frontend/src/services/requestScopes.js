// A write can affect several read models. Unknown routes deliberately refresh everything.
function pathOf(endpoint) {
  return endpoint.split('?')[0].replace(/^\/(?:ops\/|public\/)?api\/v1\//, '').replace(/\/$/, '');
}

export function readScope(endpoint) {
  const [root, child, resource] = pathOf(endpoint).split('/');
  switch (root) {
    case 'customers': return child === 'me' && resource === 'support' ? 'support' : 'kyc';
    case 'account-applications': return 'accountApps';
    case 'accounts': return ['applications', 'apply-unregistered'].includes(child) ? 'accountApps' : 'accounts';
    case 'ledger':
    case 'transfers': return 'accounts';
    case 'payments': return child === 'orders' ? 'orders' : 'accounts';
    case 'cards': return child === 'applications' ? 'cardApps' : 'cards';
    case 'loans':
    case 'investments': return child === 'products' || resource === 'products' ? 'catalogue' : root;
    case 'branches':
    case 'account-products':
    case 'card-products': return 'catalogue';
    case 'admin':
    case 'support':
    case 'beneficiaries':
    case 'notifications':
    case 'kyc': return root;
    default: return null;
  }
}

export function changedScopes(endpoint) {
  const path = pathOf(endpoint);
  if (path.startsWith('auth/') || path.endsWith('/download-url') ||
      path.startsWith('investments/calculators/')) return [];
  if (path === 'accounts') return ['accountApps', 'accounts', 'notifications'];
  if (path === 'payments/verify') {
    return ['accounts', 'orders', 'investments', 'loans', 'cards', 'accountApps', 'notifications'];
  }
  const scope = readScope(endpoint);
  switch (scope) {
    case 'notifications':
    case 'admin':
    case 'catalogue':
    case 'orders': return [scope];
    case 'accountApps': return [scope, 'accounts', 'cardApps', 'cards', 'notifications'];
    case 'cardApps': return [scope, 'cards', 'accounts', 'notifications'];
    case 'cards': return path.endsWith('/pay') ? [scope, 'accounts', 'notifications'] : [scope, 'notifications'];
    case 'accounts': return [scope, 'orders', 'notifications'];
    case 'investments':
      if (/\/(auto-renewal|sip)(\/|$)/.test(path)) return [scope, 'notifications'];
      return [scope, 'accounts', 'notifications'];
    case 'loans':
      return path === 'loans/applications' || path.endsWith('/additional-info') || path.endsWith('/cancel')
        ? [scope, 'notifications'] : [scope, 'accounts', 'notifications'];
    case 'kyc': return [scope, 'accountApps', 'cardApps', 'loans', 'investments', 'notifications'];
    case 'beneficiaries':
    case 'support': return [scope, 'notifications'];
    default: return null;
  }
}

export function affectsScopes(scopes, watched) {
  if (!Array.isArray(scopes) || watched === true) return true;
  if (!watched) return scopes.some(scope => scope !== 'notifications');
  return watched.split(' ').some(scope => scopes.includes(scope));
}

// A mounted view can keep its unaffected panels when one data source changes.
// Each named slot represents one fixed query, e.g. "loans:applications".
export function createPanelReader() {
  const panels = new Map();
  return function refresh(scopes) {
    for (const key of panels.keys()) {
      if (!Array.isArray(scopes) || scopes.includes(key.split(':')[0])) panels.delete(key);
    }
    return (key, load) => {
      if (!panels.has(key)) {
        const request = Promise.resolve(load());
        panels.set(key, request);
        request.catch(() => {
          if (panels.get(key) === request) panels.delete(key);
        });
      }
      return panels.get(key);
    };
  };
}
