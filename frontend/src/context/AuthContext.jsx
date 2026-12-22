import { affectsScopes, createPanelReader } from '../services/requestScopes.js';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { authService } from '../services/authService';
import { customerService } from '../services/customerService';
import { submitProductApplication } from '../services/applicationService.js';
import { getAccessToken, getManagerToken, getSessionVersion, publishDbChange, FINEDGE_TAB_ID, invalidateApiReadCache } from '../services/api';

const AuthContext = createContext();

const STAFF_ROLES = [
  'BANK_MANAGER',
  'KYC_OFFICER',
  'ACCOUNT_OPS',
  'AUDIT_COMPLIANCE',
  'CUSTOMER_SUPPORT',
  'ADMIN',
  'OPERATIONS',
  'MANAGER',
  'STAFF'
];

export const AuthProvider = ({ children }) => {
  // Customer Session
  const [user, setUser] = useState(() => {
    if (typeof localStorage === 'undefined') return null;
    if (!getAccessToken()) return null;
    const saved = localStorage.getItem('finedge_demo_user');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });

  // Manager / Staff Session
  const [managerUser, setManagerUser] = useState(() => {
    if (typeof localStorage === 'undefined') return null;
    if (!getManagerToken()) return null;
    const saved = localStorage.getItem('finedge_manager_user');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });

  // Financial Data State
  const [cards, setCards] = useState([]);
  const [applications, setApplications] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  const userRef = useRef(user);
  userRef.current = user;

  // Sync Customer Financial Data
  const refreshCustomerData = useCallback(async () => {
    if (!userRef.current || !getAccessToken()) return;
    const version = getSessionVersion();
    const customerId = userRef.current.customerId;
    try {
      const profData = await customerService.getProfile();

      if (version !== getSessionVersion() || customerId !== userRef.current?.customerId) return;
      if (profData) {
        setProfile(profData);
        setUser(prev => {
          if (!prev) return prev;
          const nextName = profData.fullName || prev.name || 'FinEdge Customer';
          const nextEmail = profData.email || prev.email;
          const nextMobile = profData.mobileNumber || prev.mobile;
          const nextCustId = profData.customerId || prev.customerId;
          const nextKyc = profData.kycStatus || prev.kycStatus || 'APPROVED';
          if (
            prev.name === nextName &&
            prev.email === nextEmail &&
            prev.mobile === nextMobile &&
            prev.customerId === nextCustId &&
            prev.kycStatus === nextKyc
          ) {
            return prev;
          }
          return {
            ...prev,
            name: nextName,
            email: nextEmail,
            mobile: nextMobile,
            customerId: nextCustId,
            kycStatus: nextKyc
          };
        });
      }
    } catch (e) {
      // Quiet fallback
    }
  }, []);

  const activeCustomerId = user?.customerId || null;

  useEffect(() => {
    if (typeof localStorage === 'undefined') return;
    if (user) {
      localStorage.setItem('finedge_demo_user', JSON.stringify(user));
      if (user.customerId) {
        localStorage.setItem('finedge_session_customer_id', user.customerId);
      }
    } else {
      localStorage.removeItem('finedge_demo_user');
      localStorage.removeItem('finedge_session_customer_id');
    }
  }, [user]);

  useEffect(() => {
    if (activeCustomerId) {
      refreshCustomerData();
    } else {
      setCards([]);
      setProfile(null);
    }
  }, [activeCustomerId, refreshCustomerData]);

  useEffect(() => {
    if (managerUser) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('finedge_manager_user', JSON.stringify(managerUser));
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('finedge_manager_user');
      }
    }
  }, [managerUser]);

  // Customer Login with Two-Factor / MFA support
  const login = async (identifier, password, role = 'CUSTOMER') => {
    if (!password) {
      throw new Error('Password is required.');
    }
    setLoading(true);
    try {
      const res = await authService.login({ identifier, password, role });


      if (res.mfaRequired) {
        return { mfaRequired: true, mfaReferenceId: res.mfaReferenceId };
      }

      const custObj = res.customer || res.user || {};
      const recordRole = custObj.role || res.role;
      if (recordRole && recordRole !== 'CUSTOMER') {
        throw {
          status: 401,
          code: 'INVALID_CREDENTIALS',
          title: 'Authentication Failed',
          detail: 'No account found for these credentials on this sign-in. Check the details, or use the other sign-in if you have the other account type.'
        };
      }

      const initialUser = {
        name: custObj.fullName || custObj.name || 'FinEdge Customer',
        email: custObj.email || identifier,
        mobile: custObj.mobileNumber || custObj.mobile || identifier,
        customerId: custObj.id || custObj.customerId || res.customerId,
        kycStatus: custObj.status || custObj.kycStatus || 'APPROVED',
        lastLogin: new Date().toISOString()
      };
      setUser(initialUser);
      return { success: true, user: initialUser };
    } finally {
      setLoading(false);
    }
  };

  // Complete MFA
  const verifyMfa = async (mfaReferenceId, otp) => {
    setLoading(true);
    try {
      const res = await authService.verifyMfa({ mfaReferenceId, otp });
      const custObj = res.customer || res.user || {};
      const recordRole = custObj.role || res.role;
      if (recordRole && recordRole !== 'CUSTOMER') {
        throw {
          status: 401,
          code: 'INVALID_CREDENTIALS',
          title: 'Authentication Failed',
          detail: 'No account found for these credentials on this sign-in. Check the details, or use the other sign-in if you have the other account type.'
        };
      }

      const initialUser = {
        name: custObj.fullName || custObj.name || 'FinEdge Customer',
        email: custObj.email || 'customer@finedge.bank',
        mobile: custObj.mobileNumber || custObj.mobile || '',
        customerId: custObj.id || custObj.customerId || res.customerId,
        kycStatus: custObj.status || custObj.kycStatus || 'APPROVED',
        lastLogin: new Date().toISOString()
      };
      setUser(initialUser);
      return { success: true, user: initialUser };
    } finally {
      setLoading(false);
    }
  };

  // Customer Registration
  const register = async (regData) => {
    setLoading(true);
    try {
      return await authService.register(regData);
    } finally {
      setLoading(false);
    }
  };

  // Verify Registration OTP
  const verifyOtp = async (otpData) => {
    setLoading(true);
    try {
      return await authService.verifyOtp(otpData);
    } finally {
      setLoading(false);
    }
  };

  const logout = useCallback(() => {
    authService.logout();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('finedge_demo_user');
      localStorage.removeItem('finedge_session_id');
      localStorage.removeItem('finedge_session_customer_id');
      localStorage.removeItem('finedge_access_token');
      localStorage.removeItem('finedge_user');
    }
    setUser(null);
    setProfile(null);
    setCards([]);
    setApplications([]);
  }, []);

  // Manager Login
  const managerLogin = async (identifier, password, role) => {
    setLoading(true);
    try {
      const res = await authService.managerLogin({ identifier, password, role });
      const recordRole = res.role || res?.customer?.role || res.user?.role;
      const isStaff = (recordRole && STAFF_ROLES.includes(recordRole)) || res.type === 'STAFF';
      if (!isStaff || recordRole === 'CUSTOMER' || !res?.customer?.id) {
        throw {
          status: 401,
          code: 'INVALID_CREDENTIALS',
          title: 'Authentication Failed',
          detail: 'No account found for these credentials on this sign-in. Check the details, or use the other sign-in if you have the other account type.'
        };
      }

      const resolvedRole = role || recordRole;
      const roleMeta = {
        ADMIN: { title: 'System Administrator', department: 'Platform Administration' },
        BANK_MANAGER: { title: 'Branch Manager', department: 'Branch Management' },
        MANAGER: { title: 'Branch Manager', department: 'Branch Management' },
        KYC_OFFICER: { title: 'KYC Verification Officer', department: 'KYC & Compliance' },
        ACCOUNT_OPS: { title: 'Account & Card Operations', department: 'Account Operations' },
        AUDIT_COMPLIANCE: { title: 'Audit & Compliance Officer', department: 'Audit & Risk' },
        AUDITOR: { title: 'Audit & Compliance Officer', department: 'Audit & Risk' },
        CUSTOMER_SUPPORT: { title: 'Customer Support Specialist', department: 'Customer Care' },
        OPERATIONS: { title: 'Operations Specialist', department: 'Operations' },
      }[resolvedRole] || { title: 'Operations Specialist', department: 'Operations' };
      const mgr = {
        staffId: res.id || res.customer?.id || res.customerId,
        name: res.fullName || res.name || res.customer?.fullName || 'Staff Member',
        email: res.email || res.customer?.email || identifier,
        role: resolvedRole,
        backendRole: recordRole,
        roleTitle: res.roleTitle || roleMeta.title,
        department: res.department || roleMeta.department,
        permissions: res.permissions || [],
        lastLogin: new Date().toISOString()
      };
      setManagerUser(mgr);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('finedge_manager_user', JSON.stringify(mgr));
      }
      return { success: true, managerUser: mgr };
    } finally {
      setLoading(false);
    }
  };

  const managerLogout = useCallback(() => {
    authService.managerLogout();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('finedge_manager_user');
    }
    setManagerUser(null);
  }, []);

  const submitApplication = (data, accounts) => submitProductApplication(data, { user, profile, accounts });

  return (
    <AuthContext.Provider value={{
      user,
      managerUser,
      profile,
      cards,
      applications,
      loading,
      login,
      verifyMfa,
      register,
      verifyOtp,
      logout,
      managerLogin,
      managerLogout,
      submitApplication,
      refreshCustomerData,
      isAuthenticated: Boolean(user),
      isManagerAuthenticated: Boolean(managerUser || getManagerToken())
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      user: null,
      managerUser: null,
      isManagerAuthenticated: false,
      isAuthenticated: false,
      cards: [],
      applications: [],
      loading: false,
      login: async () => {},
      logout: () => {},
      managerLogin: async () => {},
      managerLogout: () => {},
      refreshCustomerData: async () => {}
    };
  }
  return context;
};

const dbTickListeners = new Set();
let globalDbTick = 0;
let sharedBroadcastChannel = null;


function ensureBroadcastChannel() {
  if (sharedBroadcastChannel || typeof BroadcastChannel === 'undefined') return sharedBroadcastChannel;
  try {
    sharedBroadcastChannel = new BroadcastChannel('finedge_events');
  } catch {}
  return sharedBroadcastChannel;
}

function dispatchLocalDbTick(detail) {
  globalDbTick += 1;
  dbTickListeners.forEach((fn) => {
    try { fn(globalDbTick, detail); } catch {}
  });
}

export const bumpDb = ({ sameTabOnly = false } = {}) => {
  invalidateApiReadCache();
  dispatchLocalDbTick();
  if (!sameTabOnly && typeof window !== 'undefined') {
    publishDbChange({ type: 'DB_BUMP', at: Date.now(), tabId: FINEDGE_TAB_ID });
  }
};

let globalListenerRefCount = 0;
let cleanupGlobalWindowListeners = null;

function attachGlobalListeners() {
  globalListenerRefCount += 1;
  if (cleanupGlobalWindowListeners || typeof window === 'undefined') return;

  const onLocalBump = event => dispatchLocalDbTick(event.detail);
  const onStorage = (e) => {
    if (e.key === 'finedge_last_event_ts') {
      let detail;
      try { detail = JSON.parse(e.newValue); } catch {}
      invalidateApiReadCache(detail?.scopes);
      dispatchLocalDbTick(detail);
    }
  };

  window.addEventListener('finedge:db-bump', onLocalBump);
  window.addEventListener('storage', onStorage);

  const ch = ensureBroadcastChannel();
  const onChannelMsg = (e) => {
    if (e?.data?.type !== 'DB_BUMP' || e.data.tabId === FINEDGE_TAB_ID) return;
    invalidateApiReadCache(e.data.scopes);
    dispatchLocalDbTick(e.data);
  };
  if (ch) ch.addEventListener('message', onChannelMsg);

  cleanupGlobalWindowListeners = () => {
    window.removeEventListener('finedge:db-bump', onLocalBump);
    window.removeEventListener('storage', onStorage);
    if (ch) ch.removeEventListener('message', onChannelMsg);
    cleanupGlobalWindowListeners = null;
  };
}

function detachGlobalListeners() {
  globalListenerRefCount = Math.max(0, globalListenerRefCount - 1);
  if (globalListenerRefCount === 0 && cleanupGlobalWindowListeners) {
    cleanupGlobalWindowListeners();
  }
}

function subscribeDbChanges(listener) {
  dbTickListeners.add(listener);
  attachGlobalListeners();
  return () => {
    dbTickListeners.delete(listener);
    detachGlobalListeners();
  };
}

export const useDbTick = (watched = false) => {
  const [tick, setTick] = useState(globalDbTick);
  useEffect(() => subscribeDbChanges((next, change) => {
    if (affectsScopes(change?.scopes, watched)) setTick(next);
  }), [watched]);
  return tick;
};

// Only retain panel results for the mounted screen and the active login.
export function usePanelReads(identity, watched, staff = false) {
  const token = staff ? getManagerToken() : getAccessToken();
  const panels = React.useMemo(() => createPanelReader(), [identity, token]);
  const [revision, update] = React.useReducer(n => n + 1, 0);
  const refresh = useCallback((scopes) => {
    panels(scopes);
    update();
  }, [panels]);
  useEffect(() => subscribeDbChanges((_, change) => {
    if (affectsScopes(change?.scopes, watched)) refresh(change?.scopes);
  }), [refresh, watched]);
  const read = React.useMemo(() => panels([]), [panels, revision]);
  return { read, refresh };
}
