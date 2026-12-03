import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '../services/db.ts';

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
}

export const getDynamicAccounts = (): UserSession[] => {
  const accounts: UserSession[] = [];
  try {
    const emps = db.getEmployees();
    if (emps && emps.length > 0) {
      emps.forEach(emp => {
        // Only employees who can login should have a system portal account
        if (emp.canLogin === false) return;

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
          password: emp.password || 'pharmigo123',
          role: emp.role === 'Chief Pharmacist' || emp.role === 'Manager' ? 'admin' : 'cashier',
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
    agencies.forEach(ag => {
      const uname = (ag.username || ag.code.toLowerCase().replace('-', '')).toLowerCase();
      const existing = accounts.find(a => a.username.toLowerCase() === uname);
      if (!existing) {
        accounts.push({
          id: `usr_${ag.id}`,
          username: ag.username || ag.code.toLowerCase().replace('-', ''),
          fullName: ag.partnerName,
          password: ag.password || 'pharmigo123',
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

    // Ensure dedicated Partner A account (Dr. Asim Farooq - Partner Branch AG-1) has equal partner access
    const partnerAExists = accounts.some(a => a.username.toLowerCase() === 'partner1' || a.username.toLowerCase() === 'partner_a');
    if (!partnerAExists) {
      accounts.push({
        id: 'usr_partner1',
        username: 'partner1',
        fullName: 'Dr. Asim Farooq (Partner A)',
        password: 'admin',
        role: 'admin',
        portalType: 'partner',
        counterNo: 'Counter 1 (Main Cashier)',
        partnerType: 'Partner',
        agencyId: 'ag1',
        agencyName: 'Quetta Regional Distribution Hub AG-1',
        employeeRole: 'Branch Partner / Director'
      });
    }

    // Ensure dedicated Central Super Admin account has exclusive HQ rights
    const adminExists = accounts.some(a => a.username.toLowerCase() === 'admin');
    if (!adminExists) {
      accounts.unshift({
        id: 'usr_hq_admin',
        username: 'admin',
        fullName: 'Super Admin HQ (مرکزی ایڈمن)',
        password: 'admin',
        role: 'admin',
        portalType: 'admin',
        counterNo: 'HQ Master Desk',
        partnerType: 'Lead Partner',
        agencyId: 'central',
        agencyName: 'Central HQ Administration',
        employeeRole: 'Chief Administrator'
      });
    }

    if (accounts.length > 0) {
      return accounts;
    }
  } catch (e) {
    console.error('Error fetching dynamic accounts', e);
  }

  return [
    {
      id: 'e_superadmin',
      username: 'admin',
      fullName: 'Super Admin HQ (مرکزی ایڈمن)',
      role: 'admin',
      portalType: 'admin',
      counterNo: 'HQ Master Desk',
      partnerType: 'Lead Partner',
      agencyId: 'central',
      agencyName: 'Central HQ Administration'
    },
    {
      id: 'e1',
      username: 'partner1',
      fullName: 'Dr. Asim Farooq (Partner A)',
      role: 'admin',
      portalType: 'partner',
      counterNo: 'Counter 1 (Main Cashier)',
      partnerType: 'Partner',
      agencyId: 'ag1',
      agencyName: 'Quetta Regional Distribution Hub AG-1'
    },
    {
      id: 'e2',
      username: 'partner2',
      fullName: 'Farhan Tariq (Partner B)',
      role: 'admin',
      portalType: 'partner',
      counterNo: 'Counter 1 (Main Cashier)',
      partnerType: 'Partner',
      agencyId: 'ag2',
      agencyName: 'Karachi Commercial Pharma Agency AG-2'
    },
    {
      id: 'e3',
      username: 'bilal',
      fullName: 'Bilal Ahmad Khan (Quetta Cashier)',
      role: 'cashier',
      portalType: 'cashier',
      counterNo: 'Counter 1',
      partnerType: 'Staff Cashier',
      agencyId: 'ag1',
      agencyName: 'Quetta Regional Distribution Hub AG-1'
    },
    {
      id: 'e_khi_cashier',
      username: 'khi_cashier',
      fullName: 'Rashid Minhas (Karachi Cashier)',
      role: 'cashier',
      portalType: 'cashier',
      counterNo: 'Counter 1',
      partnerType: 'Staff Cashier',
      agencyId: 'ag2',
      agencyName: 'Karachi Commercial Pharma Agency AG-2'
    },
    {
      id: 'e4',
      username: 'junaid',
      fullName: 'Muhammad Junaid (Dispenser)',
      role: 'cashier',
      portalType: 'cashier',
      counterNo: 'Counter 2',
      partnerType: 'Staff Cashier',
      agencyId: 'ag2',
      agencyName: 'Karachi Commercial Pharma Agency AG-2'
    },
    {
      id: 'e5',
      username: 'tariq',
      fullName: 'Tariq Javed (Order Booker)',
      role: 'cashier',
      portalType: 'booker',
      counterNo: 'Agency Booker',
      partnerType: 'Sales Rep / Booker',
      agencyId: 'ag1',
      agencyName: 'Quetta Regional Distribution Hub AG-1'
    }
  ];
};

export const AVAILABLE_ACCOUNTS: UserSession[] = getDynamicAccounts();

interface AuthContextType {
  user: UserSession;
  isAuthenticated: boolean;
  login: (username: string, password: string, branchId?: string) => { success: boolean; error?: string };
  loginAs: (role: UserRole) => void;
  switchAccount: (account: UserSession) => void;
  switchCounter: (counterNo: string) => void;
  refreshAccounts: () => void;
  resetAdminPassword: (newPassword: string) => { success: boolean; username: string; message?: string };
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

const DEFAULT_ADMIN: UserSession = AVAILABLE_ACCOUNTS[0];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('pharmigo_auth') === 'true';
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
          return {
            ...DEFAULT_ADMIN,
            ...(fresh || {}),
            ...parsed,
            cnic: (fresh && fresh.cnic) || parsed.cnic,
            photo: (fresh && fresh.photo) || parsed.photo,
            counterNo: parsed.counterNo || (fresh && fresh.counterNo) || 'Counter 1',
            counterId: (fresh && fresh.counterId) || parsed.counterId,
            partnerType: parsed.partnerType || (fresh && fresh.partnerType) || 'Lead Partner'
          };
        }
      } catch (e) {
        console.error('Error parsing stored user session', e);
      }
    }
    return DEFAULT_ADMIN;
  });

  useEffect(() => {
    localStorage.setItem('pharmigo_user', JSON.stringify(user));
  }, [user]);

  useEffect(() => {
    localStorage.setItem('pharmigo_auth', String(isAuthenticated));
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

  const login = (u: string, _p: string, branchId?: string): { success: boolean; error?: string } => {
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

    const customAdminPwd = localStorage.getItem('pharmigo_admin_custom_pwd');
    const requiredPassword = (candidate.portalType === 'admin' && customAdminPwd) ? customAdminPwd : (candidate.password || 'pharmigo123');
    const isPasswordCorrect = cleanPass === requiredPassword ||
      (!customAdminPwd && candidate.portalType === 'admin' && (cleanPass === 'admin' || cleanPass === (candidate.password || 'admin')));

    if (!isPasswordCorrect) {
      return { success: false, error: 'Incorrect Password / غلط پاس ورڈ درج کیا گیا ہے' };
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

    setUser(candidate);
    setIsAuthenticated(true);
    return { success: true };
  };

  const loginAs = (role: UserRole) => {
    if (role === 'admin') {
      setUser(AVAILABLE_ACCOUNTS[0]);
    } else if (role === 'pharmacist') {
      setUser(AVAILABLE_ACCOUNTS[4]);
    } else {
      setUser(AVAILABLE_ACCOUNTS[2]);
    }
  };

  const switchAccount = (account: UserSession) => {
    setUser(account);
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
    if (cleanPwd.length < 4) {
      return { success: false, username: 'admin', message: 'Password must be at least 4 characters.' };
    }
    localStorage.setItem('pharmigo_admin_custom_pwd', cleanPwd);
    const emps = db.getEmployees();
    const adminEmp = emps.find(e => e.username?.toLowerCase() === 'admin' || e.role === 'Super Admin');
    if (adminEmp) {
      db.saveEmployee({ ...adminEmp, password: cleanPwd });
    }
    refreshAccounts();
    return { success: true, username: adminEmp?.username || 'admin' };
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      login,
      loginAs,
      switchAccount,
      switchCounter,
      refreshAccounts,
      resetAdminPassword,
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
