import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { authService } from '../services/authService';
import { customerService } from '../services/customerService';
import { accountService } from '../services/accountService';
import { cardService } from '../services/cardService';
import { loanService } from '../services/loanService';
import { investmentService } from '../services/investmentService';
import { getAccessToken, getManagerToken, setTokens, FINEDGE_TAB_ID, invalidateApiReadCache } from '../services/api';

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
    const saved = localStorage.getItem('finedge_demo_user');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });

  // Manager / Staff Session
  const [managerUser, setManagerUser] = useState(() => {
    if (typeof localStorage === 'undefined') return null;
    const saved = localStorage.getItem('finedge_manager_user');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });

  // Financial Data State
  const [accounts, setAccounts] = useState([]);
  const [cards, setCards] = useState([]);
  const [applications, setApplications] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  const userRef = useRef(user);
  userRef.current = user;

  // Sync Customer Financial Data
  const refreshCustomerData = useCallback(async () => {
    if (!userRef.current && !getAccessToken()) return;
    try {
      const [profData, accsData, cardsData] = await Promise.all([
        customerService.getProfile().catch(() => null),
        accountService.getAccounts().catch(() => ({ data: [] })),
        cardService.getCards().catch(() => ({ data: [] }))
      ]);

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

      const accList = accsData?.data || accsData || [];
      setAccounts(Array.isArray(accList) ? accList : []);
      const cardList = cardsData?.data || cardsData || [];
      setCards(Array.isArray(cardList) ? cardList : []);

      // Module 50: No local mock applications
      setApplications([]);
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
      setAccounts([]);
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
      console.log(custObj)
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

  const logout = () => {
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
    setAccounts([]);
    setCards([]);
    setApplications([]);
  };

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
      console.log(res);
      return { success: true, managerUser: mgr };
    } finally {
      setLoading(false);
    }
  };

  const managerLogout = () => {
    authService.managerLogout();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('finedge_manager_user');
    }
    setManagerUser(null);
  };

  // Submit Application (Account, Card, Loan, or Investment)
  // Module 50 B3: Unconnected flows are bypassed with visible note.
  const submitApplication = async (applicationData) => {
    const category = (applicationData.category || applicationData.productType || '').toLowerCase();
    if (category === 'investment' || category === 'investments') {
      const res = await investmentService.submitApplication({
        productCode: applicationData.productCode || 'FD_CLASSIC_001',
        amount: Number(applicationData.amount ?? applicationData.depositAmount ?? 5000),
        tenureMonths: Number(applicationData.tenureMonths || 12),
        fundingAccountId: applicationData.accountId || applicationData.sourceAccountId || accounts[0]?.accountId || null,
        consentAccepted: true,
        disclosureVersion: 'v1.0',
        ...applicationData
      });
      refreshCustomerData();
      return res;
    } else if (category === 'loan' || category === 'loans') {
      const res = await loanService.applyForLoan({
        ...applicationData,
        requestedAmount: Number(applicationData.requestedAmount ?? applicationData.amount ?? 100000),
        disbursementAccountId: applicationData.disbursementAccountId || accounts[0]?.accountId || null
      });
      refreshCustomerData();
      return res;
    } else if (category === 'account' || category === 'accounts' || applicationData.productType?.toLowerCase().includes('account')) {
      const accountPayload = {
        productCode: applicationData.productCode || (applicationData.title?.includes('Current') || applicationData.productName?.includes('Current') ? 'CURRENT_STANDARD' : 'SAVINGS_REGULAR'),
        productName: applicationData.productName || applicationData.title,
        applicantName: applicationData.applicantName || applicationData.fullName,
        initialFundingAmount: Number(applicationData.initialFundingAmount || applicationData.initialDeposit || 0),
        nominee: applicationData.nominee || {
          fullName: 'Nominee Name',
          relationship: 'SPOUSE',
          dateOfBirth: '1998-01-01',
          mobileNumber: user?.mobileNumber || user?.phone || applicationData.mobileNumber || '9876543210'
        },
        ...applicationData
      };
      const res = user
        ? await accountService.applyForAccount(accountPayload)
        : await accountService.applyUnregistered(accountPayload);
      refreshCustomerData();
      return res;
    } else {
      const res = await cardService.applyForCard({
        cardType: applicationData.cardType || 'CREDIT',
        cardName: applicationData.cardName || applicationData.productName || applicationData.title || 'FinEdge Edge Cashback Card',
        productSlug: applicationData.productSlug || 'edge-cashback-credit',
        linkedAccountId: applicationData.linkedAccountId || accounts[0]?.accountId || null,
        requestedLimit: applicationData.requestedLimit,
        ...applicationData
      });
      refreshCustomerData();
      return res;
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      managerUser,
      profile,
      accounts,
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
      accounts: [],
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
let lastFocusCheckAt = 0;

function ensureBroadcastChannel() {
  if (sharedBroadcastChannel || typeof BroadcastChannel === 'undefined') return sharedBroadcastChannel;
  try {
    sharedBroadcastChannel = new BroadcastChannel('finedge_events');
  } catch {}
  return sharedBroadcastChannel;
}

function dispatchLocalDbTick() {
  globalDbTick += 1;
  dbTickListeners.forEach((fn) => {
    try { fn(globalDbTick); } catch {}
  });
}

export const bumpDb = ({ sameTabOnly = false } = {}) => {
  invalidateApiReadCache();
  dispatchLocalDbTick();
  if (!sameTabOnly && typeof window !== 'undefined') {
    const stamp = String(Date.now());
    try { localStorage.setItem('finedge_last_event_ts', stamp); } catch {}
    const ch = ensureBroadcastChannel();
    if (ch) {
      try { ch.postMessage({ type: 'DB_BUMP', at: Number(stamp), tabId: FINEDGE_TAB_ID }); } catch {}
    }
  }
};

let globalListenerRefCount = 0;
let cleanupGlobalWindowListeners = null;

function attachGlobalListeners() {
  globalListenerRefCount += 1;
  if (cleanupGlobalWindowListeners || typeof window === 'undefined') return;

  const onLocalBump = () => {
    invalidateApiReadCache();
    dispatchLocalDbTick();
  };
  const onStorage = (e) => {
    if (e.key === 'finedge_last_event_ts') {
      invalidateApiReadCache();
      dispatchLocalDbTick();
    }
  };
  const onVisibility = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
      const now = Date.now();
      if (now - lastFocusCheckAt > 5000) {
        lastFocusCheckAt = now;
        invalidateApiReadCache();
        dispatchLocalDbTick();
      }
    }
  };

  window.addEventListener('finedge:db-bump', onLocalBump);
  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibility);

  const ch = ensureBroadcastChannel();
  const onChannelMsg = (e) => {
    if (e?.data?.tabId === FINEDGE_TAB_ID) return;
    invalidateApiReadCache();
    dispatchLocalDbTick();
  };
  if (ch) ch.addEventListener('message', onChannelMsg);

  cleanupGlobalWindowListeners = () => {
    window.removeEventListener('finedge:db-bump', onLocalBump);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibility);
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

export const useDbTick = (options = 0) => {
  const pollMs = typeof options === 'number' ? options : (options?.pollMs || 0);
  const [tick, setTick] = useState(globalDbTick);

  useEffect(() => {
    const onListener = (next) => setTick(next);
    dbTickListeners.add(onListener);
    attachGlobalListeners();

    const timer = pollMs > 0
      ? setInterval(() => {
          if (typeof document === 'undefined' || !document.hidden) {
            bumpDb({ sameTabOnly: true });
          }
        }, pollMs)
      : null;

    return () => {
      dbTickListeners.delete(onListener);
      detachGlobalListeners();
      if (timer) clearInterval(timer);
    };
  }, [pollMs]);

  return tick;
};
