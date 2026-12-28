import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '../services/db.ts';
import { verifyPassword, hashPassword, isHashedPassword } from '../utils/passwordHash.ts';
import { getStoredPassword, isPasswordNotSet } from '../utils/credentials.ts';
import { subscriptionService } from '../services/subscriptionService.ts';
import { setSessionToken, getSessionToken, clearSessionToken, apiUrl, getTenantDomain, needsCloudTokenUpgrade } from '../utils/apiConfig.ts';
import { isSameDomain } from '../utils/keyResolve.ts';

export type UserRole = 'admin' | 'pharmacist' | 'cashier';
export type PartnerType = 'Lead Partner' | 'Partner' | 'Staff Cashier' | 'Pharmacist' | 'Sales Rep / Booker';
export type PortalType = 'admin' | 'partner' | 'cashier' | 'booker';

export interface UserSession {
  id: string;
  username: string;
  fullName: string;
  password?: string;
  role: UserRole;
  portalType: PortalType;
  counterNo: string;
  counterId?: string;
  partnerType: PartnerType;
  agencyId?: string;
  agencyName?: string;
  cnic?: string;
  photo?: string;
  employeeRole?: string;
  salary?: number;
  phone?: string;
  email?: string;
  mustChangePassword?: boolean;
}

export const getDynamicAccounts = (): UserSession[] => {
  const accounts: UserSession[] = [];
  try {
    const emps = db.getEmployees();
    if (emps && emps.length > 0) {
      emps.forEach(emp => {
        // Only employees who can login should have a system portal account
        if (emp.canLogin === false || emp.isActive === false) return;

        let portalType: PortalType = 'cashier';
        if (emp.role === 'Order Booker / Salesman' || emp.partnerType === 'Sales Rep / Booker') {
          portalType = 'booker';
        } else if (emp.partnerType === 'Partner' || emp.role === 'Partner' || emp.role === 'Branch Partner' || emp.role === 'Branch Manager') {
          portalType = 'partner';
        } else if (emp.username === 'admin' || emp.role === 'Super Admin') {
          portalType = 'admin';
        } else {
          portalType = 'cashier';
        }

        accounts.push({
          id: emp.id,
          username: emp.username || emp.id,
          fullName: emp.name,
          password: getStoredPassword(emp),
          mustChangePassword: emp.mustChangePassword,
          role: (emp.username === 'admin' || emp.role === 'Super Admin' || emp.role === 'Chief Pharmacist' || emp.role === 'Manager') ? 'admin' : 'cashier',
          portalType,
          counterNo: emp.counterNo || 'Counter 1',
          counterId: emp.counterId,
          partnerType: emp.partnerType || (emp.role === 'Chief Pharmacist' ? 'Partner' : 'Staff Cashier'),
          // If no agencyId is assigned, employee belongs to Central HQ (not branch ag1)
          agencyId: emp.agencyId || 'central',
          agencyName: emp.agencyName || 'Central HQ Administration',
          cnic: emp.cnic,
          photo: emp.photo,
          employeeRole: emp.role,
          salary: emp.salary,
          phone: emp.phone
        });
      });
    }

    // Merge registered Partner Agencies so any partner can log into their dedicated Branch Portal with equal access
    const agencies = db.getAgencies();
    agencies.filter(ag => String(ag.status || 'active') !== 'suspended' && String(ag.status || 'active') !== 'inactive').forEach(ag => {
      const uname = (ag.username || ag.code.toLowerCase().replace('-', '')).toLowerCase();
      const existing = accounts.find(a => a.username.toLowerCase() === uname);
      if (!existing) {
        accounts.push({
          id: `usr_${ag.id}`,
          username: ag.username || ag.code.toLowerCase().replace('-', ''),
          fullName: ag.partnerName,
          password: getStoredPassword(ag),
          mustChangePassword: ag.mustChangePassword,
          role: 'admin',
          portalType: 'partner',
          counterNo: (ag.counters && ag.counters[0]) || `${ag.code} Desk`,
          partnerType: 'Partner',
          agencyId: ag.id,
          agencyName: ag.name,
          cnic: ag.partnerCnic,
          employeeRole: 'Branch Partner / Director',
          phone: ag.phone
        });
      }
    });

    // Round 7: NO hardcoded fallback accounts. If no employee/agency
    // accounts exist yet, the account list is empty and nobody can sign
    // in until the first admin is created through signup/backend setup.
    return accounts;
  } catch (e) {
    console.error('Error fetching dynamic accounts', e);
    return [];
  }
};

export const AVAILABLE_ACCOUNTS: UserSession[] = getDynamicAccounts();

interface AuthContextType {
  user: UserSession;
  isAuthenticated: boolean;
  login: (username: string, password: string, branchId?: string) => { success: boolean; error?: string; code?: string; account?: { id: string; username: string; fullName: string } };
  loginWithPin: (username: string, pin: string, branchId?: string) => { success: boolean; error?: string; code?: string };
  setPasswordWithProof: (accountId: string, proofType: 'key' | 'cloud', proofValue: string, newPassword: string) => Promise<{ success: boolean; message?: string; recoveryKey?: string }>;
  setEmployeePin: (employeeId: string, pin: string) => { success: boolean; message?: string };
  loginAs: (role: UserRole) => void;
  switchAccount: (account: UserSession) => void;
  switchCounter: (counterNo: string) => void;
  refreshAccounts: () => void;
  resetAdminPassword: (newPassword: string) => { success: boolean; username: string; message?: string };
  establishCloudSession: (token?: string) => { success: boolean };
  changeOwnPassword: (newPassword: string) => { success: boolean; message?: string };
  logout: () => void;
  availableAccounts: UserSession[];
  isAdmin: boolean;
  isPartner: boolean;
  isPharmacist: boolean;
  isCashier: boolean;
  isBooker: boolean;
  selectedAgencyId: string | 'all';
  setSelectedAgencyId: (id: string | 'all') => void;
}

const PLACEHOLDER_SESSION: UserSession = {
  id: '', username: '', fullName: '', role: 'cashier', portalType: 'cashier',
  counterNo: 'Counter 1', partnerType: 'Staff Cashier'
};
const DEFAULT_ADMIN: UserSession = AVAILABLE_ACCOUNTS[0] || PLACEHOLDER_SESSION;

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('pharmigo_auth') === 'true' && !!getSessionToken();
  });

  const [availableAccounts, setAvailableAccounts] = useState<UserSession[]>(() => getDynamicAccounts());

  const refreshAccounts = () => {
    setAvailableAccounts(getDynamicAccounts());
  };

  const [user, setUser] = useState<UserSession>(() => {
    const saved = localStorage.getItem('pharmigo_user');
    const dynamicList = getDynamicAccounts();
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.username) {
          const fresh = dynamicList.find(a => a.username.toLowerCase() === parsed.username.toLowerCase() || a.id === parsed.id);
          if (!fresh) return PLACEHOLDER_SESSION;
          return { ...fresh, password: undefined, counterNo: parsed.counterNo || fresh.counterNo || 'Counter 1' };
        }
      } catch (e) {
        console.error('Error parsing stored user session', e);
      }
    }
    return DEFAULT_ADMIN;
  });

  useEffect(() => {
    // Round 7: the persisted session never contains a password.
    const { password: _pw, ...safeUser } = user as UserSession & { password?: string };
    localStorage.setItem('pharmigo_user', JSON.stringify(safeUser));
  }, [user]);

  useEffect(() => {
    localStorage.setItem('pharmigo_auth', String(isAuthenticated));
    if (!isAuthenticated) clearSessionToken();
  }, [isAuthenticated]);

  const [selectedAgencyId, setSelectedAgencyId] = useState<string | 'all'>('central');

  useEffect(() => {
    if (user.portalType === 'partner' && user.agencyId) {
      setSelectedAgencyId(user.agencyId);
    } else if (user.portalType === 'admin') {
      setSelectedAgencyId('central');
    } else if (user.agencyId) {
      setSelectedAgencyId(user.agencyId);
    }
  }, [user]);

  const login = (u: string, _p: string, branchId?: string): { success: boolean; error?: string; code?: string; account?: { id: string; username: string; fullName: string } } => {
    const cleanUser = u.trim().toLowerCase();
    const cleanPass = _p.trim();

    if (!cleanUser) {
      return { success: false, error: 'Please enter User ID or Email / برائے مہربانی صارف نام یا ای میل درج کریں' };
    }
    if (!cleanPass) {
      return { success: false, error: 'Please enter Password / برائے مہربانی پاس ورڈ درج کریں' };
    }

    const currentAccounts = getDynamicAccounts();
    setAvailableAccounts(currentAccounts);

    const storeSettings = db.getSettings();
    const storeEmail = (storeSettings?.email || '').toLowerCase().trim();

    // Match against dynamic accounts by exact username, employee ID, or email
    const found = currentAccounts.find(a => 
      a.username.toLowerCase() === cleanUser || 
      a.id.toLowerCase() === cleanUser ||
      (a.email && a.email.toLowerCase() === cleanUser) ||
      (a.portalType === 'admin' && (cleanUser === storeEmail || cleanUser === 'admin@pharmigo.com' || cleanUser === 'admin@gmail.com')) ||
      (a.phone && a.phone.replace(/[\s-]/g, '') === cleanUser.replace(/[\s-]/g, ''))
    );

    const candidate = found;

    if (!candidate) {
      return { success: false, error: 'Invalid User ID or Email / یہ صارف نام یا ای میل سسٹم میں موجود نہیں ہے' };
    }

    // Round 12: password-not-set is NOT a dead-end. The login screen
    // opens the Set Password flow (Recovery/License key or cloud
    // session proof) when it sees this code. This state happens when
    // a cloud snapshot arrived without a credential hash.
    if (!candidate.password) {
      return {
        success: false,
        code: 'PASSWORD_NOT_SET',
        account: { id: candidate.id, username: candidate.username, fullName: candidate.fullName },
        error: 'Is account ka password is device par set nahi hai. Neeche tasdeeq karke naya password lagayen. / Password is not set on this device. Verify below to set a new password.'
      };
    }
    const pwLock = readPinLock(`pw_${cleanUser}`);
    if (pwLock.lockedUntil > Date.now()) return { success: false, error: 'Password login band hai. Kuch dair baad dobara koshish karen.' };
    const isPasswordCorrect = verifyPassword(cleanPass, candidate.password);

    if (!isPasswordCorrect) {
      const next = { count: pwLock.count + 1, lockedUntil: 0 };
      if (next.count >= 5) { next.lockedUntil = Date.now() + PIN_LOCK_MS; next.count = 0; }
      localStorage.setItem(pinLockKey(`pw_${cleanUser}`), JSON.stringify(next));
      return { success: false, error: 'Incorrect Password / غلط پاس ورڈ درج کیا گیا ہے' };
    }
    localStorage.removeItem(pinLockKey(`pw_${cleanUser}`));

    // Upgrade legacy plaintext storage to hashed form on successful login.
    if (!isHashedPassword(candidate.password)) {
      const emps = db.getEmployees();
      const emp = emps.find(e => e.id === candidate.id);
      if (emp) db.saveEmployee({ ...emp, password: hashPassword(cleanPass) });
      const ags = db.getAgencies();
      const ag = ags.find(a => `usr_${a.id}` === candidate.id);
      if (ag) db.saveAgency({ ...ag, password: hashPassword(cleanPass) });
    }

    // Branch Boundary Validation
    if (branchId) {
      if (branchId === 'hq') {
        // Central HQ Login — allow admin users AND any staff registered under central/hq
        const candidateAgency = (candidate.agencyId || 'central').toLowerCase().trim();
        const isHQEmployee = candidateAgency === 'central' || candidateAgency === 'hq' || candidateAgency === 'main' || !candidate.agencyId;
        if (candidate.portalType !== 'admin' && cleanUser !== 'admin' && !isHQEmployee) {
          return { 
            success: false, 
            error: 'Staff & Branch Cashiers must sign in through their respective Franchise Branch Portal / عملہ برائے مہربانی اپنی متعلقہ برانچ پورٹل سے لاگ ان کرے' 
          };
        }
        setSelectedAgencyId('central');
      } else {
        // Specific Franchise Branch Login
        // Verify if candidate belongs to this branch or is a Super Admin
        const candidateAgency = candidate.agencyId || 'ag1';
        if (candidate.portalType !== 'admin' && cleanUser !== 'admin' && candidateAgency !== branchId) {
          const registeredBranchName = candidate.agencyName || candidateAgency;
          return {
            success: false,
            error: `Access Denied: Account (${candidate.fullName}) is registered under "${registeredBranchName}". Please select your assigned branch portal to sign in / یہ اکاؤنٹ کسی دوسری برانچ کا ہے`
          };
        }
        setSelectedAgencyId(branchId);
      }
    }

    if (!getSessionToken()) {
      setSessionToken(`local_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`);
    }
    setUser({ ...candidate, password: undefined });
    setIsAuthenticated(true);
    upgradeCloudSession(cleanUser, cleanPass);
    return { success: true };
  };

  // Test Agent A live defect (2026-12-21): a locally-established session
  // (Set Password flow or local-hash login on a fresh device) only ever
  // holds a `local_…` placeholder token, which the backend rejects —
  // cloud sync died silently and the new device showed an empty catalog
  // while the tenant's data sat on the server. After a successful local
  // login, trade the just-verified credentials for a backend JWT and
  // pull the cloud snapshot. Fire-and-forget: offline devices keep the
  // local session exactly as before.
  const upgradeCloudSession = (username: string, password: string) => {
    if (!needsCloudTokenUpgrade(getSessionToken(), getTenantDomain())) return;
    fetch(apiUrl('/api/saas/verify-tenant-login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: getTenantDomain(), username, password, productCode: 'PHM' }),
    })
      .then(r => r.json().catch(() => null))
      .then(d => {
        const tok = d?.token || d?.sessionToken || d?.jwt || d?.accessToken;
        if (d?.authenticated && typeof tok === 'string' && tok) {
          setSessionToken(tok);
          void db.initDatabaseSync();
        }
      })
      .catch(() => { /* offline: local session stands */ });
  };

  // Round 7: cloud-verified login establishes a session from the backend
  // token ONLY. The cloud password is never saved locally.
  const establishCloudSession = (token?: string): { success: boolean } => {
    if (token) setSessionToken(token);
    const tok = getSessionToken();
    if (!tok || tok.startsWith('local_')) return { success: false };
    const accounts = getDynamicAccounts();
    const admin = accounts.find(a => a.portalType === 'admin') || accounts[0];
    setUser(admin ? { ...admin, password: undefined } : { ...PLACEHOLDER_SESSION, id: 'cloud_admin', username: 'admin', fullName: 'Super Admin HQ', role: 'admin', portalType: 'admin', partnerType: 'Lead Partner', agencyId: 'central', agencyName: 'Central HQ Administration' });
    setSelectedAgencyId('central');
    setIsAuthenticated(true);
    // Pull the cloud snapshot now that a backend JWT exists — the
    // construction-time pull ran pre-login without a token (401), so
    // without this the device keeps showing local seed/empty data
    // until the next full reload.
    void db.initDatabaseSync();
    return { success: true };
  };

  const changeOwnPassword = (newPassword: string): { success: boolean; message?: string } => {
    const clean = newPassword.trim();
    if (clean.length < 8) return { success: false, message: 'Password kam az kam 8 characters ka ho.' };
    const emps = db.getEmployees();
    const emp = emps.find(e => e.id === user.id);
    if (emp) {
      db.saveEmployee({ ...emp, password: hashPassword(clean), mustChangePassword: false });
    } else {
      const ags = db.getAgencies();
      const ag = ags.find(a => `usr_${a.id}` === user.id);
      if (ag) db.saveAgency({ ...ag, password: hashPassword(clean), mustChangePassword: false });
    }
    setUser(prev => ({ ...prev, mustChangePassword: false }));
    refreshAccounts();
    return { success: true };
  };

  // Round 7 Phase 3: cashier PIN-pad login. PIN is stored only as a hash
  // (Employee.pinHash, set by admin). 3 wrong PINs lock PIN login for
  // that staff member for 5 minutes.
  const PIN_LOCK_MS = 5 * 60 * 1000;
  const pinLockKey = (uname: string) => `pharmigo_pin_lock_${uname.toLowerCase()}`;
  const readPinLock = (uname: string): { count: number; lockedUntil: number } => {
    try {
      const raw = localStorage.getItem(pinLockKey(uname));
      if (raw) return JSON.parse(raw);
    } catch {}
    return { count: 0, lockedUntil: 0 };
  };

  const setEmployeePin = (employeeId: string, pin: string): { success: boolean; message?: string } => {
    const clean = pin.trim();
    if (!/^\d{6}$/.test(clean) || ['000000','111111','123456','654321'].includes(clean)) return { success: false, message: 'PIN 6 digits ka ho aur aam PIN (123456 waghera) na ho.' };
    const emps = db.getEmployees();
    const emp = emps.find(e => e.id === employeeId);
    if (!emp) return { success: false, message: 'Staff nahi mila.' };
    db.saveEmployee({ ...emp, pinHash: hashPassword(clean) });
    localStorage.removeItem(pinLockKey(emp.username || emp.id));
    refreshAccounts();
    return { success: true };
  };

  const loginWithPin = (u: string, pin: string, branchId?: string): { success: boolean; error?: string; code?: string } => {
    const cleanUser = u.trim().toLowerCase();
    const cleanPin = pin.trim();
    if (!cleanUser || !cleanPin) return { success: false, error: 'Staff chunen aur PIN likhen.' };

    const lock = readPinLock(cleanUser);
    if (lock.lockedUntil > Date.now()) {
      const mins = Math.ceil((lock.lockedUntil - Date.now()) / 60000);
      return { success: false, error: `PIN login band hai. ${mins} minute baad dobara koshish karen.` };
    }

    const emps = db.getEmployees();
    const emp = emps.find(e => (e.username || '').toLowerCase() === cleanUser || e.id.toLowerCase() === cleanUser);
    if (!emp || emp.canLogin === false || emp.isActive === false) {
      return { success: false, error: 'Ye staff login nahi kar sakta. Admin se rabta karen.' };
    }
    if (!emp.pinHash) {
      return { success: false, code: 'PIN_NOT_SET', error: 'Is staff ka PIN set nahi hai. Pehle password se login karen, phir Staff page se PIN lagayen. / PIN is not set. Log in with password first, then set the PIN from the Staff page.' };
    }
    if (!verifyPassword(cleanPin, emp.pinHash)) {
      const next = { count: lock.count + 1, lockedUntil: 0 };
      if (next.count >= 3) {
        next.lockedUntil = Date.now() + PIN_LOCK_MS;
        next.count = 0;
        localStorage.setItem(pinLockKey(cleanUser), JSON.stringify(next));
        return { success: false, error: '3 ghalat PIN. PIN login 5 minute ke liye band kar diya gaya hai.' };
      }
      localStorage.setItem(pinLockKey(cleanUser), JSON.stringify(next));
      return { success: false, error: `Ghalat PIN. ${3 - next.count} koshish baqi hai.` };
    }

    const accounts = getDynamicAccounts();
    const candidate = accounts.find(a => a.id === emp.id);
    if (!candidate) return { success: false, error: 'Account nahi mila.' };

    if (branchId === 'hq') {
      const candidateAgency = (candidate.agencyId || 'central').toLowerCase();
      if (candidate.portalType !== 'admin' && candidateAgency !== 'central' && candidateAgency !== 'hq' && candidateAgency !== 'main') {
        return { success: false, error: 'Branch staff apni branch portal se login kare.' };
      }
      setSelectedAgencyId('central');
    } else if (branchId) {
      const candidateAgency = candidate.agencyId || 'central';
      if (candidate.portalType !== 'admin' && candidateAgency !== branchId) {
        return { success: false, error: 'Ye staff is branch ka nahi hai. Apni branch chunen.' };
      }
      setSelectedAgencyId(branchId);
    } else {
      setSelectedAgencyId(candidate.agencyId || 'central');
    }

    localStorage.removeItem(pinLockKey(cleanUser));
    if (!getSessionToken()) {
      setSessionToken(`local_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`);
    }
    setUser({ ...candidate, password: undefined });
    setIsAuthenticated(true);
    return { success: true };
  };

  const loginAs = (role: UserRole) => {
    if (!isAuthenticated || user.portalType !== 'admin') return;
    const list = getDynamicAccounts();
    const pick = role === 'admin'
      ? list.find(a => a.portalType === 'admin')
      : list.find(a => a.portalType === 'cashier');
    if (pick) setUser({ ...pick, password: undefined });
  };

  const switchAccount = (account: UserSession) => {
    if (!isAuthenticated || user.portalType !== 'admin') return;
    const fresh = getDynamicAccounts().find(a => a.id === account.id);
    if (!fresh) return;
    account = fresh;
    setUser({ ...account, password: undefined });
    if (account.portalType === 'partner' && account.agencyId) {
      setSelectedAgencyId(account.agencyId);
    } else if (account.portalType === 'admin') {
      setSelectedAgencyId('central');
    } else if (account.agencyId) {
      setSelectedAgencyId(account.agencyId);
    }
    setIsAuthenticated(true);
  };

  const switchCounter = (counterNo: string) => {
    setUser(prev => ({ ...prev, counterNo }));
  };

  const logout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem('pharmigo_auth');
  };

  const resetAdminPassword = (newPassword: string): { success: boolean; username: string; message?: string } => {
    const cleanPwd = newPassword.trim();
    if (cleanPwd.length < 8) {
      return { success: false, username: 'admin', message: 'Password must be at least 8 characters.' };
    }
    localStorage.removeItem('pharmigo_admin_custom_pwd');
    const emps = db.getEmployees();
    const adminEmp = emps.find(e => e.username?.toLowerCase() === 'admin' || e.role === 'Super Admin');
    if (adminEmp) {
      db.saveEmployee({ ...adminEmp, password: hashPassword(cleanPwd), mustChangePassword: false });
    }
    refreshAccounts();
    return { success: true, username: adminEmp?.username || 'admin' };
  };

  // Round 12: Set Password flow for accounts whose credential hash is
  // missing on this device (cloud snapshot without passwordHash).
  // Proof options: (a) Recovery Key or License Key — verified through
  // the same backend/local path as Forgot Password; (b) an existing
  // tenant cloud session token (issued at signup/cloud login; local
  // placeholder tokens do not count). On success the new hash is
  // stored in passwordHash so it syncs to other devices.
  const setPasswordWithProof = async (
    accountId: string,
    proofType: 'key' | 'cloud',
    proofValue: string,
    newPassword: string
  ): Promise<{ success: boolean; message?: string; recoveryKey?: string }> => {
    const cleanNew = newPassword.trim();
    if (cleanNew.length < 8) {
      return { success: false, message: 'Naya password kam az kam 8 characters ka ho. / New password must be at least 8 characters.' };
    }
    let rotatedRecoveryKey: string | undefined;
    const accounts = getDynamicAccounts();
    const account = accounts.find(a => a.id === accountId);
    if (!account) return { success: false, message: 'Account nahi mila. / Account not found.' };
    if (!isPasswordNotSet({ passwordHash: account.password })) {
      return { success: false, message: 'Is account ka password pehle se set hai. Aam login karen. / Password already set; use normal login.' };
    }

    if (proofType === 'cloud') {
      const token = getSessionToken();
      if (!token || token.startsWith('local_')) {
        return { success: false, message: 'Cloud session mojood nahi. Recovery Key ya License Key se tasdeeq karen. / No cloud session; verify with your Recovery or License Key.' };
      }
    } else {
      const key = proofValue.trim();
      if (!key) return { success: false, message: 'Recovery Key ya License Key likhen. / Enter your Recovery or License Key.' };
      const res = await subscriptionService.verifyRecoveryKey(key);
      if (!res.verified) {
        return { success: false, message: res.message || 'Key durust nahi hai. / Key could not be verified.' };
      }
      if (res.domain && !isSameDomain(res.domain, getTenantDomain())) {
        // Key sahi hai lekin doosri shop ki hai — is shop ka password
        // is se set nahi hoga; sahi domain batao, confuse mat karo.
        return {
          success: false,
          message: `Ye key ${res.shopName || res.domain} (${res.domain}) ki hai — is shop ki nahi. Apni shop ke domain par ja kar wahan password set karein.`,
        };
      }
      if (res.recoveryToken) {
        const cloudRes = await subscriptionService.updatePasswordWithRecovery(res.recoveryToken, cleanNew, res.domain);
        if (!cloudRes.ok) {
          return { success: false, message: cloudRes.message || 'Cloud par password update nahi hua. Dobara koshish karen.' };
        }
        // Rotated one-time key: caller shows the gated screen pre-login.
        rotatedRecoveryKey = cloudRes.recoveryKey;
      }
    }

    const hashed = hashPassword(cleanNew);
    const emps = db.getEmployees();
    const emp = emps.find(e => e.id === account.id);
    if (emp) {
      db.saveEmployee({ ...emp, passwordHash: hashed, mustChangePassword: false });
    } else {
      const ags = db.getAgencies();
      const ag = ags.find(a => `usr_${a.id}` === account.id);
      if (!ag) return { success: false, message: 'Account record nahi mila. / Account record not found.' };
      db.saveAgency({ ...ag, passwordHash: hashed, mustChangePassword: false });
    }
    refreshAccounts();
    return { success: true, message: 'Password set ho gaya. Ab login karen. / Password set. You can log in now.', recoveryKey: rotatedRecoveryKey };
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      login,
      loginWithPin,
      setEmployeePin,
      loginAs,
      switchAccount,
      switchCounter,
      refreshAccounts,
      resetAdminPassword,
      setPasswordWithProof,
      establishCloudSession,
      changeOwnPassword,
      logout,
      availableAccounts,
      isAdmin: user.portalType === 'admin',
      isPartner: user.portalType === 'partner',
      isPharmacist: user.role === 'pharmacist' || user.role === 'admin',
      isCashier: user.portalType === 'cashier',
      isBooker: user.portalType === 'booker',
      selectedAgencyId,
      setSelectedAgencyId
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
