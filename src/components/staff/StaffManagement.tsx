import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { generateTempPassword } from '../../utils/passwordHash.ts';
import { Employee, AttendanceRecord, SaleInvoice, AgencyBranch, PartnerDeposit, SalaryPayment, BranchCounter, CashSubmission } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { sound } from '../../services/soundService.ts';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { ModalShell, ConfirmModal } from '../common/ModalShell.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { StaffIdCardModal } from '../print/StaffIdCardModal.tsx';
import { OfficialLetterheadModal } from '../print/OfficialLetterheadModal.tsx';
import { 
  UserCheck, Calendar, Phone, Check, X, Shield, 
  TrendingUp, Wallet, Banknote, CreditCard, ArrowRightLeft, 
  Eye, EyeOff, Edit3, Target, Award, Users, Receipt, Clock,
  UserPlus, Trash2, KeyRound, Monitor, Camera, Upload,
  Building2, Coins, MapPin, Sparkles, ChevronRight, ExternalLink, Printer, CheckCircle2, AlertCircle,
  BarChart3, FileText, CalendarDays
} from 'lucide-react';

export const StaffManagement: React.FC = () => {
  const { t } = useLanguage();
  const { user, refreshAccounts, setEmployeePin } = useAuth();
  const settings = db.getSettings();

  const currentMonthLabel = useMemo(() => new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }), []);
  const currentMonthIso = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const salaryMonthOptions = useMemo(() => {
    const opts: string[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      opts.push(d.toLocaleString('en-US', { month: 'long', year: 'numeric' }));
    }
    return opts;
  }, []);

  // Active Sub-Tab
  const [activeTab, setActiveTab] = useState<'partners' | 'staff' | 'matrix' | 'payroll' | 'attendance'>('staff');
  const [selectedAgencyFilter, setSelectedAgencyFilter] = useState<string>('all');
  const [inspectedPartner, setInspectedPartner] = useState<AgencyBranch | null>(null);
  const [partnerDossierTab, setPartnerDossierTab] = useState<'staff' | 'financials' | 'counters'>('staff');

  // Salary & Payroll Modal State
  const [salaryModal, setSalaryModal] = useState<{ open: boolean; emp: Employee | null }>({ open: false, emp: null });
  const [salaryMonth, setSalaryMonth] = useState<string>(currentMonthLabel);
  const [salaryBonus, setSalaryBonus] = useState<string>('0');
  const [salaryDeduction, setSalaryDeduction] = useState<string>('0');
  const [salaryMethod, setSalaryMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [salaryNotes, setSalaryNotes] = useState<string>('');
  const [activeSalaryVoucher, setActiveSalaryVoucher] = useState<SalaryPayment | null>(null);

  // Live Performance Stats
  const [stats, setStats] = useState(() => db.getCashierPerformanceStats());
  const [employees, setEmployees] = useState<Employee[]>(() => db.getEmployees());
  const [refreshKey, setRefreshKey] = useState(0);
  const [showAddCounterFor, setShowAddCounterFor] = useState<'new' | 'edit' | null>(null);

  const agencies = useMemo(() => db.getAgencies(), [refreshKey]);
  const allDeposits = useMemo(() => db.getPartnerDeposits(), [refreshKey]);
  const allSalaryPayments = useMemo(() => db.getSalaryPayments(), [refreshKey]);

  // Attendance state
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [attendance, setAttendance] = useState<Record<string, 'present' | 'absent' | 'leave' | 'late'>>(() => {
    const existing = db.getAttendance(new Date().toISOString().split('T')[0]);
    const map: Record<string, any> = {};
    existing.forEach(a => { map[a.employeeId] = a.status; });
    return map;
  });

  // Modal States
  const [settleModal, setSettleModal] = useState<{ open: boolean; stat: any | null }>({ open: false, stat: null });
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleReceiver, setSettleReceiver] = useState<string>(user?.fullName || 'Main HQ Admin');
  const [settleNotes, setSettleNotes] = useState<string>('');

  // Branch Counter Cash Collection Modal State (Tier 1: Counter -> Branch Vault)
  const [counterCollectModal, setCounterCollectModal] = useState<{
    open: boolean;
    counter: BranchCounter | null;
    agency: AgencyBranch | null;
    cashPending: number;
    cashierName: string;
  }>({ open: false, counter: null, agency: null, cashPending: 0, cashierName: '' });
  const [collectAmount, setCollectAmount] = useState<string>('');
  const [collectNotes, setCollectNotes] = useState<string>('');

  // Partner / Branch Settle to Main HQ Modal State (Tier 2: Branch Vault -> Main HQ)
  const [branchHQModal, setBranchHQModal] = useState<{
    open: boolean;
    agency: AgencyBranch | null;
    vaultCash: number;
  }>({ open: false, agency: null, vaultCash: 0 });
  const [hqDepositAmount, setHqDepositAmount] = useState<string>('');
  const [hqDepositMethod, setHqDepositMethod] = useState<'bank_transfer' | 'cash_deposit'>('bank_transfer');
  const [hqBankName, setHqBankName] = useState<string>('Meezan Bank Ltd');
  const [hqAccountNo, setHqAccountNo] = useState<string>('0102-0105849-01');
  const [hqSlipRef, setHqSlipRef] = useState<string>('');
  const [hqDepositNotes, setHqDepositNotes] = useState<string>('');

  // Branch Orders Modal
  const [branchOrdersModal, setBranchOrdersModal] = useState<{
    open: boolean;
    agency: AgencyBranch | null;
    sales: SaleInvoice[];
  }>({ open: false, agency: null, sales: [] });

  const [ordersModal, setOrdersModal] = useState<{ open: boolean; stat: any | null }>({ open: false, stat: null });
  const [targetModal, setTargetModal] = useState<{ open: boolean; stat: any | null; newTarget: string; newCommission: string }>({ 
    open: false, stat: null, newTarget: '', newCommission: '' 
  });
  const [activeReceiptInvoice, setActiveReceiptInvoice] = useState<SaleInvoice | null>(null);

  // Staff Directory Filters & Password Visibility
  const defaultStaffBranch = (user?.portalType === 'admin') ? 'central' : (user?.agencyId || 'central');
  const [staffDirectoryBranchFilter, setStaffDirectoryBranchFilter] = useState<string>(defaultStaffBranch);
  const [staffSearchQuery, setStaffSearchQuery] = useState<string>('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<string>('all');
  const [showPasswordMap, setShowPasswordMap] = useState<Record<string, boolean>>({});
  const [showStaffIdCardModal, setShowStaffIdCardModal] = useState(false);
  const [selectedStaffForIdCard, setSelectedStaffForIdCard] = useState<Employee | null>(null);
  const [showLetterheadModal, setShowLetterheadModal] = useState(false);

  const togglePasswordVisibility = (empId: string) => {
    setShowPasswordMap(prev => ({ ...prev, [empId]: !prev[empId] }));
  };

  // Edit Staff Modal State
  const [editStaffModal, setEditStaffModal] = useState<{ open: boolean; emp: Employee | null }>({ open: false, emp: null });
  const [editStaffForm, setEditStaffForm] = useState({
    name: '',
    phone: '',
    cnic: '',
    photo: '',
    username: '',
    password: '',
    role: 'Counter Sales',
    customRole: '',
    partnerType: 'Staff Cashier' as any,
    counterNo: 'Counter 1',
    agencyId: defaultStaffBranch,
    salary: '',
    salaryType: 'monthly' as 'monthly' | 'daily' | 'fixed',
    canLogin: true,
    address: '',
    monthlySalesTarget: '',
    commissionPercent: ''
  });

  // Attendance Branch Filter & History Views
  const [attendanceBranchFilter, setAttendanceBranchFilter] = useState<string>(defaultStaffBranch);
  const [attendanceViewMode, setAttendanceViewMode] = useState<'daily' | 'history'>('daily');
  const [attendanceMonth, setAttendanceMonth] = useState<string>(currentMonthIso);
  const [showPrintRegisterModal, setShowPrintRegisterModal] = useState<boolean>(false);

  // Add Staff Modal State
  const [addStaffModal, setAddStaffModal] = useState(false);
  const [newStaff, setNewStaff] = useState({
    name: '',
    phone: '',
    cnic: '',
    photo: '',
    username: '',
    password: '',
    role: 'Counter Sales',
    customRole: '',
    partnerType: 'Staff Cashier' as any,
    counterNo: db.getCounters()[0] || 'Counter 1',
    agencyId: defaultStaffBranch,
    salary: '',
    salaryType: 'monthly' as 'monthly' | 'daily' | 'fixed',
    canLogin: true,
    address: '',
    monthlySalesTarget: '',
    commissionPercent: ''
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setNewStaff(prev => ({ ...prev, photo: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEditPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setEditStaffForm(prev => ({ ...prev, photo: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const refreshStats = () => {
    setStats(db.getCashierPerformanceStats());
    setEmployees(db.getEmployees());
  };

  const handleOpenEditStaff = (emp: Employee) => {
    setEditStaffModal({ open: true, emp });
    setEditStaffForm({
      name: emp.name,
      phone: emp.phone,
      cnic: emp.cnic || '',
      photo: emp.photo || '',
      username: emp.username || '',
      password: '',
      role: emp.role,
      customRole: emp.role,
      partnerType: emp.partnerType || 'Staff Cashier',
      counterNo: emp.counterNo || 'Counter 1',
      agencyId: emp.agencyId || 'ag1',
      salary: (emp.salary || 0).toString(),
      salaryType: emp.salaryType || 'monthly',
      canLogin: emp.canLogin !== false,
      address: emp.address || '',
      monthlySalesTarget: (emp.monthlySalesTarget || 0).toString(),
      commissionPercent: (emp.commissionPercent || 0).toString()
    });
  };

  const handleUpdateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStaffModal.emp || !editStaffForm.name.trim()) return;

    const finalRole = editStaffForm.role === 'Custom' ? (editStaffForm.customRole.trim() || 'General Staff') : editStaffForm.role;
    const cleanUsername = editStaffForm.username.trim().toLowerCase();
    
    // Check if username already exists on another employee
    if (editStaffForm.canLogin && cleanUsername) {
      const existing = db.getEmployees().find(emp => emp.id !== editStaffModal.emp?.id && (emp.username || '').toLowerCase() === cleanUsername);
      if (existing) {
        showToast(`⚠️ Username "${cleanUsername}" is already in use by ${existing.name}!`);
        return;
      }
    }

    const isCentral = editStaffForm.agencyId === 'central';
    const targetAgency = agencies.find(a => a.id === editStaffForm.agencyId);
    const agencyName = isCentral ? 'Central HQ Administration' : (targetAgency ? targetAgency.name : 'Central HQ Administration');

    const updatedEmp: Employee = {
      ...editStaffModal.emp,
      name: editStaffForm.name.trim(),
      // Round 15 (D11): never invent a phone number — keep the stored
      // one when the field is blank.
      phone: editStaffForm.phone.trim() || editStaffModal.emp.phone || '',
      cnic: editStaffForm.cnic.trim() || undefined,
      photo: editStaffForm.photo.trim() || undefined,
      username: editStaffForm.canLogin ? (cleanUsername || undefined) : undefined,
      password: editStaffForm.canLogin ? (editStaffForm.password.trim() || undefined) : undefined,
      mustChangePassword: editStaffForm.canLogin && editStaffForm.password.trim() ? true : editStaffModal.emp.mustChangePassword,
      role: finalRole,
      partnerType: editStaffForm.partnerType,
      counterNo: editStaffForm.counterNo,
      salary: parseFloat(editStaffForm.salary) || 0,
      salaryType: editStaffForm.salaryType,
      canLogin: editStaffForm.canLogin,
      address: editStaffForm.address.trim() || undefined,
      monthlySalesTarget: parseFloat(editStaffForm.monthlySalesTarget) || 0,
      commissionPercent: parseFloat(editStaffForm.commissionPercent) || 0,
      agencyId: editStaffForm.agencyId || 'central',
      agencyName: agencyName
    };

    db.updateEmployee(updatedEmp);
    refreshAccounts();
    refreshStats();
    sound.playSuccessChime();
    showToast(`✅ Successfully updated ${updatedEmp.name}!`);
    setEditStaffModal({ open: false, emp: null });
  };

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaff.name.trim()) return;

    const finalRole = newStaff.role === 'Custom' ? (newStaff.customRole.trim() || 'General Staff') : newStaff.role;
    const cleanUsername = (newStaff.username.trim() || newStaff.name.toLowerCase().replace(/[^a-z0-9]/g, '')).toLowerCase();
    
    // Check if username already exists
    if (newStaff.canLogin) {
      const existing = db.getEmployees().find(emp => (emp.username || '').toLowerCase() === cleanUsername);
      if (existing) {
        showToast(`⚠️ Username "${cleanUsername}" is already taken! / یہ صارف نام پہلے سے موجود ہے`);
        return;
      }
    }

    const isCentral = newStaff.agencyId === 'central';
    const targetAgency = agencies.find(a => a.id === newStaff.agencyId);
    const agencyName = isCentral ? 'Central HQ Administration' : (targetAgency ? targetAgency.name : 'Central HQ Administration');

    const generatedStaffTemp = newStaff.canLogin && !newStaff.password.trim() ? generateTempPassword() : '';
    const createdEmp: Employee = {
      id: `emp_${Date.now()}`,
      name: newStaff.name.trim(),
      phone: newStaff.phone.trim(),
      cnic: newStaff.cnic.trim() || undefined,
      photo: newStaff.photo.trim() || undefined,
      username: newStaff.canLogin ? cleanUsername : undefined,
      password: newStaff.canLogin ? (newStaff.password.trim() || generatedStaffTemp) : undefined,
      mustChangePassword: newStaff.canLogin ? true : undefined,
      role: finalRole,
      partnerType: newStaff.partnerType,
      counterNo: newStaff.counterNo,
      shiftStatus: 'on_duty',
      salary: parseFloat(newStaff.salary) || 0,
      salaryType: newStaff.salaryType,
      canLogin: newStaff.canLogin,
      address: newStaff.address.trim() || undefined,
      monthlySalesTarget: parseFloat(newStaff.monthlySalesTarget) || 0,
      commissionPercent: parseFloat(newStaff.commissionPercent) || 0,
      cashHandoverSettled: 0,
      cashHandoverPending: 0,
      joinDate: new Date().toISOString().split('T')[0],
      isActive: true,
      agencyId: newStaff.agencyId || 'central',
      agencyName: agencyName
    };

    db.addEmployee(createdEmp);
    if (generatedStaffTemp) {
      alert(`One-time password for ${createdEmp.name}: ${generatedStaffTemp}\nStaff pehle login par apna password set karega.`);
    }
    refreshAccounts();
    refreshStats();
    sound.playSuccessChime();
    showToast(`✅ Staff Account created for ${createdEmp.name}${createdEmp.username ? ` (@${createdEmp.username})` : ''}!`);
    setAddStaffModal(false);
    setNewStaff({
      name: '',
      phone: '',
      cnic: '',
      photo: '',
      username: '',
      password: '',
      role: 'Counter Sales',
      customRole: '',
      partnerType: 'Staff Cashier',
      counterNo: db.getCounters()[0] || 'Counter 1',
      agencyId: defaultStaffBranch,
      salary: '',
      salaryType: 'monthly',
      canLogin: true,
      address: '',
      monthlySalesTarget: '',
      commissionPercent: ''
    });
  };

  // Round 15 (D3): in-app confirm/PIN modals replace window.confirm /
  // window.prompt (suppressed in some browsers -> buttons looked dead).
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<{ id: string; name: string } | null>(null);
  const [pinModal, setPinModal] = useState<{ emp: Employee; pin: string; confirmPin: string; error: string; showPin: boolean } | null>(null);

  const handleDeleteStaff = (empId: string, name: string) => {
    setDeleteStaffTarget({ id: empId, name });
  };

  const confirmDeleteStaff = () => {
    if (!deleteStaffTarget) return;
    db.deleteEmployee(deleteStaffTarget.id);
    refreshAccounts();
    refreshStats();
    sound.playSuccessChime();
    showToast(`Removed staff account: ${deleteStaffTarget.name}`);
    setDeleteStaffTarget(null);
  };

  const openPinModal = (emp: Employee) => {
    setPinModal({ emp, pin: '', confirmPin: '', error: '', showPin: false });
  };

  const submitPinModal = () => {
    if (!pinModal) return;
    const pin = pinModal.pin.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      setPinModal({ ...pinModal, error: 'PIN 4 se 6 digits ka hona chahiye (sirf numbers).' });
      return;
    }
    if (pin !== pinModal.confirmPin.trim()) {
      setPinModal({ ...pinModal, error: 'Dono PIN match nahi karte — dobara likhen.' });
      return;
    }
    const r = setEmployeePin(pinModal.emp.id, pin);
    if (r.success) {
      sound.playSuccessChime();
      showToast(`PIN set ho gaya — ${pinModal.emp.name} ab PIN-pad se login kar sakta hai.`);
      refreshAccounts();
      setPinModal(null);
    } else {
      setPinModal({ ...pinModal, error: r.message || 'PIN set nahi hua.' });
    }
  };

  // Filtered stats by selected agency
  const displayedStats = useMemo(() => {
    if (!selectedAgencyFilter || selectedAgencyFilter === 'all') return stats;
    return stats.filter(s => s.employee.agencyId === selectedAgencyFilter || (!s.employee.agencyId && selectedAgencyFilter === 'ag1'));
  }, [stats, selectedAgencyFilter]);

  // Filtered agencies by selected agency filter
  const displayedAgencies = useMemo(() => {
    if (!selectedAgencyFilter || selectedAgencyFilter === 'all') return agencies;
    return agencies.filter(a => a.id === selectedAgencyFilter);
  }, [agencies, selectedAgencyFilter]);

  // Aggregated Store Totals
  const totalStoreSales = displayedStats.reduce((sum, s) => sum + s.totalSalesRs, 0);
  const totalOrdersCount = displayedStats.reduce((sum, s) => sum + s.ordersCount, 0);
  const totalDrawerPending = displayedStats.reduce((sum, s) => sum + s.cashPending, 0);
  const totalDrawerSettled = displayedStats.reduce((sum, s) => sum + s.cashSettled, 0);

  const totalVaultCashAcrossBranches = useMemo(() => {
    return agencies.reduce((sum, a) => sum + db.getBranchDailyStats(a.id).managerVaultCash, 0);
  }, [agencies, refreshKey]);

  const totalRemittedHQAcrossBranches = useMemo(() => {
    return allDeposits.reduce((sum, d) => sum + d.amount, 0);
  }, [allDeposits]);

  const partnerAStat = displayedStats.find(s => s.employee.partnerType === 'Lead Partner') || displayedStats[0];
  const partnerBStat = displayedStats.find(s => s.employee.partnerType === 'Partner') || displayedStats[1];

  // Filtered Staff Directory
  const filteredDirectoryStaff = useMemo(() => {
    return employees.filter(emp => {
      // Branch filter
      if (staffDirectoryBranchFilter !== 'all') {
        const isCentral = staffDirectoryBranchFilter === 'central';
        const branchMatch = isCentral
          ? (emp.agencyId === 'central' || !emp.agencyId)
          : (emp.agencyId === staffDirectoryBranchFilter);
        if (!branchMatch) return false;
      }
      // Role filter
      if (staffRoleFilter !== 'all') {
        if (emp.role !== staffRoleFilter) return false;
      }
      // Search query
      if (staffSearchQuery.trim()) {
        const q = staffSearchQuery.toLowerCase();
        const matchName = emp.name.toLowerCase().includes(q);
        const matchUser = (emp.username || '').toLowerCase().includes(q);
        const matchPhone = (emp.phone || '').includes(q);
        const matchCnic = (emp.cnic || '').includes(q);
        const matchRole = (emp.role || '').toLowerCase().includes(q);
        if (!matchName && !matchUser && !matchPhone && !matchCnic && !matchRole) return false;
      }
      return true;
    });
  }, [employees, staffDirectoryBranchFilter, staffRoleFilter, staffSearchQuery]);

  // Daily Attendance Staff: ONLY the active portal's own staff (Central HQ for Admin, or agencyId for Partner)
  const dailyAttendanceStaff = useMemo(() => {
    if (user?.portalType === 'admin') {
      return employees.filter(emp => emp.agencyId === 'central' || !emp.agencyId);
    }
    return employees.filter(emp => emp.agencyId === user?.agencyId);
  }, [employees, user]);

  // Report Staff for Attendance History & Register: supports filtering by branch or all branches
  const reportAttendanceStaff = useMemo(() => {
    if (attendanceBranchFilter === 'all') return employees;
    const isCentral = attendanceBranchFilter === 'central';
    return employees.filter(emp => isCentral ? (emp.agencyId === 'central' || !emp.agencyId) : emp.agencyId === attendanceBranchFilter);
  }, [employees, attendanceBranchFilter]);

  const markAllAttendance = (status: 'present' | 'absent' | 'late' | 'leave') => {
    const updated = { ...attendance };
    dailyAttendanceStaff.forEach(emp => {
      updated[emp.id] = status;
    });
    setAttendance(updated);
    showToast(`Marked ${dailyAttendanceStaff.length} employees as ${status.toUpperCase()}!`);
  };

  // Attendance Handlers
  const handleStatusChange = (empId: string, status: 'present' | 'absent' | 'leave' | 'late') => {
    setAttendance(prev => ({ ...prev, [empId]: status }));
  };

  const handleSaveAttendance = () => {
    const markedStaff = dailyAttendanceStaff.filter(emp => !!attendance[emp.id]);
    if (markedStaff.length === 0) {
      showToast('⚠️ Please mark Present, Late, Leave, or Absent for at least one staff member before saving.');
      return;
    }
    const records: AttendanceRecord[] = markedStaff.map(emp => ({
      id: `att_${emp.id}_${selectedDate}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date: selectedDate,
      status: attendance[emp.id]
    }));

    db.saveAttendance(records);
    setRefreshKey(k => k + 1);
    sound.playSuccessChime();
    showToast(`Daily attendance saved for ${records.length} staff members! / روزانہ حاضری محفوظ کر لی گئی`);
  };

  // Monthly Attendance History & Statistics Map
  const monthlyAttendanceMap = useMemo(() => {
    const allAtt = db.getAttendance();
    const monthRecords = allAtt.filter(a => (a.date || '').startsWith(attendanceMonth));
    const map: Record<string, { present: number; absent: number; late: number; leave: number; total: number; percent: number }> = {};

    employees.forEach(emp => {
      const empRecords = monthRecords.filter(r => r.employeeId === emp.id);
      const present = empRecords.filter(r => r.status === 'present').length;
      const absent = empRecords.filter(r => r.status === 'absent').length;
      const late = empRecords.filter(r => r.status === 'late').length;
      const leave = empRecords.filter(r => r.status === 'leave').length;
      const total = empRecords.length;
      const percent = total > 0 ? Math.round(((present + (late * 0.5)) / total) * 100) : 0;
      map[emp.id] = { present, absent, late, leave, total, percent };
    });

    return map;
  }, [employees, attendanceMonth, refreshKey]);

  // Cash Handover Settle Handler
  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleModal.stat) return;

    const amt = parseFloat(settleAmount);
    if (!amt || amt <= 0) return;

    const res = db.settleCashHandover(
      settleModal.stat.employee.id,
      amt,
      settleReceiver,
      settleNotes
    );

    if (res.success) {
      sound.playSuccessChime();
      showToast(`Successfully settled ${formatMoney(res.settledAmount, settings.currencySymbol)} from ${settleModal.stat.employee.name} to ${settleReceiver}!`);
      refreshStats();
      setSettleModal({ open: false, stat: null });
      setSettleAmount('');
      setSettleNotes('');
    }
  };

  // Tier 1: Collect Drawer Cash from Counter Cashier into Branch Safe/Vault
  const handleCollectCounterCash = (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterCollectModal.counter || !counterCollectModal.agency) return;
    const amt = parseFloat(collectAmount);
    if (!amt || amt <= 0) return;

    const sub: CashSubmission = {
      id: `csub_${Date.now()}`,
      submissionNo: `CSUB-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      agencyId: counterCollectModal.agency.id,
      agencyName: counterCollectModal.agency.name,
      counterId: counterCollectModal.counter.id,
      counterName: counterCollectModal.counter.name,
      cashierId: counterCollectModal.counter.assignedStaffId || 'emp_cashier',
      cashierName: counterCollectModal.cashierName || counterCollectModal.counter.assignedStaffName || 'Counter Cashier',
      amount: amt,
      receivedBy: `${counterCollectModal.agency.partnerName} (${counterCollectModal.agency.name})`,
      timestamp: new Date().toISOString(),
      status: 'verified',
      notes: collectNotes.trim() || 'Counter shift cash handover collected into branch vault'
    };

    db.createCashSubmission(sub);
    sound.playSuccessChime();
    showToast(`✅ Collected ${formatMoney(amt, settings.currencySymbol)} from ${counterCollectModal.counter.name} into ${counterCollectModal.agency.name} vault!`);
    setCounterCollectModal({ open: false, counter: null, agency: null, cashPending: 0, cashierName: '' });
    setCollectAmount('');
    setCollectNotes('');
    setRefreshKey(prev => prev + 1);
    refreshStats();
  };

  // Tier 2: Settle / Deposit Branch Vault Cash from Partner directly to Main HQ
  const handleSettleBranchToHQ = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchHQModal.agency) return;
    const amt = parseFloat(hqDepositAmount);
    if (!amt || amt <= 0) return;

    const dep: PartnerDeposit = {
      id: `dep_${Date.now()}`,
      depositNo: `DEP-HQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      agencyId: branchHQModal.agency.id,
      agencyName: branchHQModal.agency.name,
      partnerName: branchHQModal.agency.partnerName,
      amount: amt,
      paymentMethod: hqDepositMethod,
      bankName: hqDepositMethod === 'bank_transfer' ? hqBankName : 'Branch Cash Safe Handover',
      accountNo: hqDepositMethod === 'bank_transfer' ? hqAccountNo : 'Cash Handover',
      transactionRef: hqSlipRef.trim() || `TRX-HQ-${Date.now().toString().slice(-4)}`,
      depositDate: new Date().toISOString(),
      status: 'verified',
      verifiedBy: 'Main HQ Super Admin',
      notes: hqDepositNotes.trim() || 'Branch safe cash remitted and settled to Main HQ'
    };

    db.savePartnerDeposit(dep);
    sound.playSuccessChime();
    showToast(`✅ Partner ${branchHQModal.agency.partnerName} (${branchHQModal.agency.name}) successfully settled ${formatMoney(amt, settings.currencySymbol)} to Main HQ!`);
    setBranchHQModal({ open: false, agency: null, vaultCash: 0 });
    setHqDepositAmount('');
    setHqSlipRef('');
    setHqDepositNotes('');
    setRefreshKey(prev => prev + 1);
    refreshStats();
  };

  // Target Update Handler
  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetModal.stat) return;

    const updatedEmp: Employee = {
      ...targetModal.stat.employee,
      monthlySalesTarget: parseFloat(targetModal.newTarget) || targetModal.stat.employee.monthlySalesTarget,
      commissionPercent: parseFloat(targetModal.newCommission) || targetModal.stat.employee.commissionPercent
    };

    db.updateEmployee(updatedEmp);
    sound.playSuccessChime();
    showToast(`Updated targets for ${updatedEmp.name}`);
    refreshStats();
    setTargetModal({ open: false, stat: null, newTarget: '', newCommission: '' });
  };

  // Salary Disburse Handler
  const handleDisburseSalary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!salaryModal.emp) return;
    const emp = salaryModal.emp;
    const base = emp.salary || 0;
    const bonus = parseFloat(salaryBonus) || 0;
    const deduction = parseFloat(salaryDeduction) || 0;
    const net = Math.max(0, base + bonus - deduction);

    const payment: SalaryPayment = {
      id: `sal_${Date.now()}`,
      voucherNo: `SAL-${new Date().toISOString().slice(2, 7).replace('-', '')}-${Math.floor(100 + Math.random() * 900)}`,
      employeeId: emp.id,
      employeeName: emp.name,
      employeeCnic: emp.cnic,
      employeeRole: emp.role || 'Staff',
      agencyId: emp.agencyId || 'ag1',
      agencyName: emp.agencyName || 'GSK Agency',
      month: salaryMonth,
      baseSalary: base,
      bonus,
      deductions: deduction,
      netPaid: net,
      paymentMethod: salaryMethod,
      paidAt: new Date().toISOString(),
      paidBy: user?.fullName || 'Main HQ Admin',
      notes: salaryNotes.trim()
    };

    db.paySalary(payment);
    sound.playSuccessChime();
    showToast(`✅ Salary voucher #${payment.voucherNo} issued for ${emp.name} (${formatMoney(net, settings)})! Automatically recorded in branch expenses.`);
    setSalaryModal({ open: false, emp: null });
    setActiveSalaryVoucher(payment);
    setSalaryBonus('0');
    setSalaryDeduction('0');
    setSalaryNotes('');
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Toast Banner */}
      {toastMessage && (
        <div className="fixed top-16 start-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-emerald-500 text-slate-950 font-black text-xs shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-4 duration-200">
          <Check className="w-4 h-4 stroke-[3]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header & Sub-Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
              <span>{t('nav_staff')}</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-black uppercase font-mono">
              Multi-Branch Enterprise ERP
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Partners network, branch staff audit, counter till cash handovers, and branch salary disbursement.
          </p>
        </div>

        {/* Actions & Animated Sub-Tabs Switcher */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setAddStaffModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 hover:scale-105 transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4 stroke-[2.5]" />
            <span>➕ Add Staff Account (نیا ملازم بنائیں)</span>
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full custom-scrollbar pb-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900/80 border border-slate-300/80 dark:border-slate-800 shadow-inner">
            <button
              onClick={() => setActiveTab('partners')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                activeTab === 'partners'
                  ? 'bg-white dark:bg-emerald-500 text-emerald-600 dark:text-slate-950 shadow-md scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Partners & Branches (پارٹنرز)</span>
            </button>
            <button
              onClick={() => setActiveTab('staff')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                activeTab === 'staff'
                  ? 'bg-white dark:bg-emerald-500 text-emerald-600 dark:text-slate-950 shadow-md scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Staff Directory (تمام ملازمین و اسناد)</span>
            </button>
            <button
              onClick={() => setActiveTab('matrix')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                activeTab === 'matrix'
                  ? 'bg-white dark:bg-emerald-500 text-emerald-600 dark:text-slate-950 shadow-md scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Shift Sales Matrix (کاؤنٹرز)</span>
            </button>
            <button
              onClick={() => setActiveTab('payroll')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                activeTab === 'payroll'
                  ? 'bg-white dark:bg-emerald-500 text-emerald-600 dark:text-slate-950 shadow-md scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Branch Salaries (تنخواہیں)</span>
            </button>
            <button
              onClick={() => setActiveTab('attendance')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                activeTab === 'attendance'
                  ? 'bg-white dark:bg-emerald-500 text-emerald-600 dark:text-slate-950 shadow-md scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Daily Attendance (حاضری)</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VIEW 0: BUSINESS PARTNERS & FRANCHISES (تمام پارٹنرز و برانچز)             */}
      {/* ========================================================================= */}
      {activeTab === 'partners' && (
        <div className="space-y-6">
          {/* Executive Partner Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Business Partners</span>
                <Building2 className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {agencies.length} Partners
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Quetta, Karachi, Lahore, Islamabad
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Capital Invested</span>
                <Coins className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-xl font-black font-mono text-amber-500">
                {formatMoney(agencies.reduce((sum, a) => sum + (a.initialInvestment || 0), 0), settings)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Total equity capital pooled
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Total Staff Enrolled</span>
                <Users className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-xl font-black font-mono text-indigo-500 dark:text-indigo-400">
                {employees.length} Employees
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Cashiers, Bookers, Cooks, Guards
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-emerald-500/30 bg-emerald-500/5 text-slate-900 dark:text-white shadow-sm">
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Remitted to HQ</span>
                <Banknote className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatMoney(allDeposits.reduce((sum, d) => sum + d.amount, 0), settings)}
              </div>
              <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 mt-1">
                Verified bank & cash deposits
              </div>
            </div>
          </div>

          {/* Partner Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {agencies.filter(ag => ag.id !== 'central' && ag.id !== 'ag1').map(ag => {
              const branchEmps = employees.filter(e => e.agencyId === ag.id);
              const branchDeposits = allDeposits.filter(d => d.agencyId === ag.id);
              const totalRemitted = branchDeposits.reduce((sum, d) => sum + d.amount, 0);

              return (
                <div
                  key={ag.id}
                  onClick={() => setInspectedPartner(ag)}
                  className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-3.5 shadow-md hover:border-emerald-500/60 transition-all cursor-pointer group hover:scale-[1.01] text-slate-900 dark:text-white"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono font-black text-xs">
                        {ag.code}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                        <MapPin className="w-2.5 h-2.5 text-emerald-500" />
                        <span>{ag.city}</span>
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold">
                      {ag.partnerRoleType === 'silent_investor' ? 'Silent Partner' : 'Operating Branch'}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-black text-base text-slate-900 dark:text-white group-hover:text-emerald-500 transition-colors">
                      {ag.partnerName}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{ag.name}</span>
                    </div>
                  </div>

                  {/* Partner Key Info */}
                  <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">Capital Invested:</span>
                      <span className="font-mono font-black text-amber-500">{formatMoney(ag.initialInvestment || 0, settings)}</span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">Profit Scheme:</span>
                      <span className="font-bold text-cyan-600 dark:text-cyan-400">
                        {ag.profitShareModel === 'equal' ? 'Equal 25%' : ag.profitShareModel === 'equity_percent' ? `${ag.equityPercent}% Equity` : `${ag.marginPercent}% Margin`}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">Branch Staff:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{branchEmps.length} Employees</span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">Remitted to HQ:</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(totalRemitted, settings)}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400 group-hover:underline">
                    <span>Inspect Partner & Staff Dossier</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 1: CENTRAL STAFF DIRECTORY & CREDENTIALS (تمام ملازمین و اسناد)      */}
      {/* ========================================================================= */}
      {activeTab === 'staff' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Header & Filter Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div>
              <h3 className="text-base lg:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-500" />
                <span>Central Staff Directory & Credentials (تمام ملازمین و عملہ)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Main HQ and franchise branch employees, counter assignments, credentials & passwords, and HR management.
              </p>
            </div>

            {/* Filter Controls Row */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Branch Selector Filter */}
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700">
                <Building2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <select
                  value={staffDirectoryBranchFilter}
                  onChange={e => setStaffDirectoryBranchFilter(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer pe-2"
                >
                  <option value="central" className="bg-white dark:bg-slate-900">🏛️ Main Branch / Central HQ (مرکزی برانچ)</option>
                  {agencies.filter(a => a.id !== 'central' && a.id !== 'ag1').map(a => (
                    <option key={a.id} value={a.id} className="bg-white dark:bg-slate-900">
                      🏢 {a.code}: {a.name} ({a.city})
                    </option>
                  ))}
                  <option value="all" className="bg-white dark:bg-slate-900">🌐 All Branches (تمام برانچز کا عملہ)</option>
                </select>
              </div>

              {/* Role Filter */}
              <select
                value={staffRoleFilter}
                onChange={e => setStaffRoleFilter(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-slate-900">All Roles (تمام شعبہ جات)</option>
                <option value="Chief Pharmacist" className="bg-white dark:bg-slate-900">💊 Chief Pharmacist</option>
                <option value="Counter Sales" className="bg-white dark:bg-slate-900">🛒 Counter Sales</option>
                <option value="Dispenser" className="bg-white dark:bg-slate-900">🧪 Dispenser</option>
                <option value="Manager" className="bg-white dark:bg-slate-900">👔 Manager</option>
                <option value="Order Booker / Salesman" className="bg-white dark:bg-slate-900">📋 Order Booker</option>
                <option value="Cook / Peon / Office Boy" className="bg-white dark:bg-slate-900">🍳 Kitchen / Peon</option>
                <option value="Security Guard" className="bg-white dark:bg-slate-900">🛡️ Security Guard</option>
              </select>

              {/* Search Bar */}
              <div className="relative min-w-[160px] sm:min-w-[240px]">
                <input
                  type="text"
                  placeholder="Search staff, @user, CNIC, phone..."
                  value={staffSearchQuery}
                  onChange={e => setStaffSearchQuery(e.target.value)}
                  className="w-full py-2 ps-3 pe-8 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
                {staffSearchQuery && (
                  <button
                    onClick={() => setStaffSearchQuery('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Print Staff ID & Attendance Cards */}
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffForIdCard(filteredDirectoryStaff[0] || employees[0] || null);
                  setShowStaffIdCardModal(true);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all hover:scale-105 cursor-pointer shadow-sm flex-shrink-0"
                title="Print PVC Staff ID Cards & Attendance Barcodes / شناختی و حاضری کارڈ"
              >
                <CreditCard className="w-4 h-4 text-emerald-500" />
                <span>🪪 ID Cards / کارڈ پرنٹ</span>
              </button>

              {/* Official Letterhead Generator */}
              <button
                type="button"
                onClick={() => setShowLetterheadModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all hover:scale-105 cursor-pointer shadow-sm flex-shrink-0"
                title="Design & Print Official Pharmacy Letterhead / آفیشل لیٹر پیڈ"
              >
                <Printer className="w-4 h-4 text-indigo-500" />
                <span>📜 Letterhead / لیٹر پیڈ</span>
              </button>

              {/* Add Staff Button */}
              <button
                onClick={() => setAddStaffModal(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 transition-all hover:scale-105 cursor-pointer flex-shrink-0"
              >
                <UserPlus className="w-4 h-4 stroke-[2.5]" />
                <span>+ Add Staff (نیا ملازم)</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Total Enrolled Staff</span>
                <Users className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {filteredDirectoryStaff.length} Employees
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Active in selected branch filter
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Main Branch / Central HQ Staff</span>
                <Building2 className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-xl font-black font-mono text-indigo-500 dark:text-indigo-400">
                {filteredDirectoryStaff.filter(e => e.agencyId === 'central' || e.agencyId === 'ag1' || !e.agencyId).length} Staff Members
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Central Warehouse & POS
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Franchise Branch Staff</span>
                <Building2 className="w-4 h-4 text-cyan-500" />
              </div>
              <div className="text-xl font-black font-mono text-cyan-600 dark:text-cyan-400">
                {filteredDirectoryStaff.filter(e => e.agencyId && e.agencyId !== 'central' && e.agencyId !== 'ag1').length} Staff Members
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Partner Branches
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Total Monthly Payroll</span>
                <Banknote className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-xl font-black font-mono text-amber-500">
                {formatMoney(filteredDirectoryStaff.reduce((sum, e) => sum + (e.salary || 0), 0), settings)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Monthly commitment
              </div>
            </div>
          </div>

          {/* Staff Table */}
          <div className="overflow-x-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3.5 text-start">Staff Profile (ملازم)</th>
                  <th className="p-3.5 text-start">Branch & Counter (برانچ و کاؤنٹر)</th>
                  <th className="p-3.5 text-start">Role / Designation (عہدہ)</th>
                  <th className="p-3.5 text-start">Credentials & Password (یوزر و کوڈ)</th>
                  <th className="p-3.5 text-start">Contact & CNIC (رابطہ)</th>
                  <th className="p-3.5 text-end">Salary & Target (تنخواہ و ہدف)</th>
                  <th className="p-3.5 text-center">Actions (کارروائی)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                {filteredDirectoryStaff.map(emp => {
                  const isMainHQ = emp.agencyId === 'central' || !emp.agencyId;
                  const isOwnBranchStaff = (user?.portalType === 'admin')
                    ? (emp.agencyId === 'central' || !emp.agencyId)
                    : (emp.agencyId === user?.agencyId);
                  const branchAgency = agencies.find(a => a.id === emp.agencyId);
                  const isCookOrPeon = emp.role.toLowerCase().includes('cook') || emp.role.toLowerCase().includes('peon') || emp.role.toLowerCase().includes('office');
                  const isGuard = emp.role.toLowerCase().includes('guard') || emp.role.toLowerCase().includes('security');
                  const isCashier = emp.role.toLowerCase().includes('sales') || emp.role.toLowerCase().includes('cashier');
                  const isBooker = emp.role.toLowerCase().includes('booker');
                  const isPharmacist = emp.role.toLowerCase().includes('pharmacist');
                  const roleEmoji = isCookOrPeon ? '🍳' : isGuard ? '🛡️' : isCashier ? '🛒' : isBooker ? '📋' : isPharmacist ? '💊' : '👔';

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      {/* Column 1: Profile */}
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center font-black text-sm flex-shrink-0 shadow-sm">
                            {emp.photo ? (
                              <img src={emp.photo} alt={emp.name} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-slate-700 dark:text-slate-300">{emp.name.charAt(0)}</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 dark:text-white text-sm truncate flex items-center gap-1.5">
                              <span>{emp.name}</span>
                              {emp.partnerType === 'Lead Partner' && (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[9px] font-black uppercase">
                                  Lead
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                              <span>📅 Joined: {emp.joinDate || '2023-01-15'}</span>
                              {emp.address && <span className="truncate max-w-[150px]">• {emp.address}</span>}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Branch & Counter */}
                      <td className="p-3.5">
                        {isMainHQ ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-black text-[11px] border border-emerald-500/30">
                            🏛️ Central HQ (مرکزی ایڈمن)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 font-black text-[11px] border border-cyan-500/30">
                            🏢 {emp.agencyName || branchAgency?.name || `Branch (${emp.agencyId})`}
                          </span>
                        )}
                        <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mt-1 flex items-center gap-1">
                          <Monitor className="w-3 h-3 text-slate-400" />
                          <span>{emp.counterNo || 'Counter 1'}</span>
                        </div>
                      </td>

                      {/* Column 3: Role / Designation */}
                      <td className="p-3.5">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs">
                          <span>{roleEmoji}</span>
                          <span>{emp.role}</span>
                        </span>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                          {emp.partnerType || 'Staff Cashier'}
                        </div>
                      </td>

                      {/* Column 4: Credentials & Password Toggle */}
                      <td className="p-3.5">
                        {emp.canLogin === false ? (
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] font-bold inline-block">
                            🚫 Ground Staff (No Login)
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-1">
                              <span>@</span>
                              <span>{emp.username || 'unassigned'}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                                Password: •••••••• (Encrypted / Reset via Edit)
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                                PIN: {emp.pinHash ? '•••• (set)' : 'set nahi'}
                              </span>
                              <button
                                type="button"
                                className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                                onClick={() => openPinModal(emp)}
                              >
                                PIN Set Karen
                              </button>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Column 5: Contact & CNIC */}
                      <td className="p-3.5">
                        <div className="font-mono text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{emp.phone}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          🪪 {emp.cnic || '—'}
                        </div>
                      </td>

                      {/* Column 6: Salary & Target */}
                      <td className="p-3.5 text-end font-mono">
                        <div className="font-black text-amber-600 dark:text-amber-400 text-xs">
                          {formatMoney(emp.salary, settings)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-sans">
                          Target: {formatMoney(emp.monthlySalesTarget || 0, settings)} ({emp.commissionPercent || 0}%)
                        </div>
                      </td>

                      {/* Column 7: Action Buttons */}
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Print Staff ID Card */}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStaffForIdCard(emp);
                              setShowStaffIdCardModal(true);
                            }}
                            className="p-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                            title="Print Staff ID & Attendance Card / شناختی کارڈ و حاضری کارڈ"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>

                          {/* Staff Controls: Only accessible for own branch staff */}
                          {isOwnBranchStaff ? (
                            <>
                              {/* Edit Staff Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenEditStaff(emp)}
                                className="p-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                title="Edit Staff, Password & Branch / ملازم میں ترمیم کریں"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete Staff Button */}
                              <button
                                type="button"
                                onClick={() => handleDeleteStaff(emp.id, emp.name)}
                                className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-600 dark:text-rose-400 border border-rose-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                title="Remove Staff Account / ملازم ڈیلیٹ کریں"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>

                              {/* Disburse Salary Button */}
                              <button
                                type="button"
                                onClick={() => {
                                  setSalaryModal({ open: true, emp });
                                  setSalaryMonth(new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }));
                                  setSalaryBonus('0');
                                  setSalaryDeduction('0');
                                  setSalaryNotes('');
                                }}
                                className="p-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                title="Disburse Salary / تنخواہ ادا کریں"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 font-bold text-[10px] border border-slate-200 dark:border-slate-700">
                              🔒 Branch Controlled
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredDirectoryStaff.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Users className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                        <span className="font-bold text-sm">No employees found matching your criteria.</span>
                        <span className="text-xs text-slate-500">Try adjusting your branch or search filter.</span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: BRANCH STAFF SALARIES & PAYROLL (تنخواہوں کا نظام)                */}
      {/* ========================================================================= */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          {/* Header Controls & Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-500" />
                <span>Branch Staff Salaries & Monthly Payroll / تنخواہوں کا نظام</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Disburse salaries for cashiers, dispensers, cooks, peons and guards. Paid salaries automatically record in branch expenses.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Filter Branch:</label>
              <select
                value={selectedAgencyFilter}
                onChange={e => setSelectedAgencyFilter(e.target.value)}
                className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500"
              >
                <option value="all">All Branches (تمام برانچز)</option>
                {agencies.map(ag => (
                  <option key={ag.id} value={ag.id}>{ag.code}: {ag.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Payroll Table */}
          <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold">
                <tr>
                  <th className="p-3.5 text-start">Staff Member</th>
                  <th className="p-3.5 text-start">Branch / Agency</th>
                  <th className="p-3.5 text-start">Designation / Role</th>
                  <th className="p-3.5 text-start">Counter</th>
                  <th className="p-3.5 text-end">Base Salary (PKR)</th>
                  <th className="p-3.5 text-center">Current Month Status</th>
                  <th className="p-3.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 font-medium">
                {(selectedAgencyFilter === 'all' 
                  ? employees 
                  : employees.filter(e => e.agencyId === selectedAgencyFilter || (!e.agencyId && selectedAgencyFilter === 'ag1'))
                ).map(emp => {
                  const curMonthLabel = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });
                  const payment = allSalaryPayments.find(p => p.employeeId === emp.id && p.month === curMonthLabel);
                  const isPaid = !!payment;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="p-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-black text-sm flex-shrink-0">
                            {emp.photo ? (
                              <img src={emp.photo} alt={emp.name} className="w-full h-full object-cover" />
                            ) : (
                              <span>👤</span>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{emp.name}</div>
                            <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">
                              {emp.cnic ? `🪪 ${emp.cnic}` : emp.phone}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold font-mono text-[11px]">
                          {emp.agencyName || 'GSK Agency Quetta'}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-700 dark:text-slate-300 font-bold">
                        {emp.role}
                      </td>
                      <td className="p-3.5 font-mono text-slate-500 dark:text-slate-400">
                        {emp.counterNo || 'General'}
                      </td>
                      <td className="p-3.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                        {formatMoney(emp.salary || 0, settings)}
                      </td>
                      <td className="p-3.5 text-center">
                        {isPaid ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">
                            ✅ Paid ({formatMoney(payment.netPaid, settings)})
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black">
                            ⏳ Due / واجب الادا
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        {user?.portalType === 'admin' && (emp.agencyId && emp.agencyId !== 'central') ? (
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-[10px] border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1">
                            <span>🏢</span>
                            <span>Disbursed at Branch / برانچ پارٹنر</span>
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setSalaryModal({ open: true, emp });
                              setSalaryMonth(currentMonthLabel);
                              setSalaryBonus('0');
                              setSalaryDeduction('0');
                              setSalaryNotes('');
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 hover:scale-105 transition-all cursor-pointer"
                          >
                            Disburse Salary / ادا کریں
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 1: Cashier & Partner Sales Matrix */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          {/* Header Controls & Branch Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-500" />
                <span>Counter Sales & Shift Matrix / کاؤنٹر کیش اور شفٹ میٹرکس</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live cashier shift totals, drawer pending cash, and administrative settlements by branch.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Filter Branch:</label>
              <select
                value={selectedAgencyFilter}
                onChange={e => setSelectedAgencyFilter(e.target.value)}
                className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500"
              >
                <option value="all">All Branches (تمام برانچز)</option>
                {agencies.map(ag => (
                  <option key={ag.id} value={ag.id}>{ag.code}: {ag.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Executive Summary Metrics High-Contrast Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* Metric 1: Total Store Sales */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Network Sales</span>
                <span className="text-xs">💰</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatMoney(totalStoreSales, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                {totalOrdersCount} orders processed
              </div>
            </div>

            {/* Metric 2: Branch Vault Holdings (Safe) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-cyan-500/30 bg-cyan-500/5 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-cyan-600 dark:text-cyan-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Branch Vaults</span>
                <span className="text-xs">💼</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-cyan-600 dark:text-cyan-400">
                {formatMoney(totalVaultCashAcrossBranches, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-cyan-700/80 dark:text-cyan-300/80 mt-1">
                Ready for Main HQ
              </div>
            </div>

            {/* Metric 3: Remitted to Main HQ */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-emerald-500/30 bg-emerald-500/5 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Settled to HQ</span>
                <span className="text-xs">✅</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatMoney(totalRemittedHQAcrossBranches, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 mt-1">
                Verified Main HQ bank & cash
              </div>
            </div>

            {/* Metric 4: Cash in Drawers (Pending) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-amber-500/30 bg-amber-500/5 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Drawer Pending</span>
                <span className="text-xs">⚠️</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                {formatMoney(totalDrawerPending, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80 mt-1">
                Pending counter collection
              </div>
            </div>

            {/* Metric 5: Active Branches */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Branches</span>
                <span className="text-xs">🏢</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-indigo-600 dark:text-indigo-400">
                {agencies.length} Branches
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Partners network
              </div>
            </div>

            {/* Metric 6: Total Staff */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Active Staff</span>
                <span className="text-xs">👥</span>
              </div>
              <div className="text-base lg:text-lg font-black font-mono text-slate-900 dark:text-white">
                {employees.length} Staff
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                Multi-branch roster
              </div>
            </div>
          </div>

          {/* Per-Staff & Per-Counter Shift Breakdown (Central HQ & All Branches, Settled Only #59) */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h4 className="font-black text-sm text-slate-900 dark:text-white">
                  Per-Staff &amp; Counter Shift Sales Breakdown (Net Settled Bills Only)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Excludes unpaid pending token bills and returned/cancelled invoices.
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {displayedStats.length} Staff • {totalOrdersCount} Settled Orders
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                    <th className="pb-2.5 text-start font-bold">Staff Member</th>
                    <th className="pb-2.5 text-start font-bold">Role &amp; Assigned Counter</th>
                    <th className="pb-2.5 text-center font-bold">Settled Bills</th>
                    <th className="pb-2.5 text-end font-bold">Cash Collected</th>
                    <th className="pb-2.5 text-end font-bold">Digital / Card</th>
                    <th className="pb-2.5 text-end font-bold">Total Net Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {displayedStats.map(st => (
                    <tr key={st.employee.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 font-bold text-slate-900 dark:text-white">{st.employee.name}</td>
                      <td className="py-2.5 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                        {st.employee.role} • {st.employee.counterNo || 'Counter 1'}
                      </td>
                      <td className="py-2.5 text-center font-mono font-bold text-slate-900 dark:text-white">{st.ordersCount}</td>
                      <td className="py-2.5 text-end font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        {formatMoney(st.cashCollected, settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 text-end font-mono text-cyan-600 dark:text-cyan-400 font-bold">
                        {formatMoney(st.digitalCollected, settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 text-end font-mono font-black text-slate-900 dark:text-white">
                        {formatMoney(st.totalSalesRs, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Partner & Branch Shift Matrix Cards (Primary Hierarchical Unit) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {displayedAgencies.map(agency => {
              const branchEmps = employees.filter(e => e.agencyId === agency.id || (!e.agencyId && agency.id === 'ag1'));
              const branchSales = db.getSales(agency.id);
              const branchDaily = db.getBranchDailyStats(agency.id);

              let branchCounters = db.getBranchCounters(agency.id);
              if (branchCounters.length === 0) {
                const counterNames = agency.counters && agency.counters.length > 0
                  ? agency.counters
                  : Array.from(new Set(branchEmps.map(e => e.counterNo || 'Counter 1')));
                branchCounters = counterNames.map((cName, idx) => ({
                  id: `cnt_${agency.id}_${idx + 1}`,
                  name: cName,
                  code: `C-${idx + 1}`,
                  agencyId: agency.id,
                  agencyName: agency.name,
                  assignedStaffName: branchEmps.find(e => e.counterNo === cName)?.name || agency.partnerName,
                  openingCash: 0,
                  totalCollected: 0,
                  totalSubmitted: 0,
                  closingCash: 0,
                  status: 'active'
                }));
              }

              const countersWithStats = branchCounters.map(c => {
                const cStat = db.getCounterSalesStats(c.name, agency.id);
                const assignedStaff = branchEmps.find(e => e.counterNo === c.name || e.id === c.assignedStaffId) || branchEmps[0];
                const netTill = Math.max(0, Number(c.openingCash ?? 0) + cStat.cashCollected - (c.totalSubmitted || 0));
                return {
                  counter: c,
                  stat: cStat,
                  assignedStaff,
                  netTill
                };
              });

              const totalBranchPendingTill = countersWithStats.reduce((sum, item) => sum + item.netTill, 0);
              const branchVaultCash = branchDaily.managerVaultCash;
              const totalBranchSales = branchDaily.todaySalesTotal || branchSales.reduce((s, x) => s + x.totalAmount, 0);

              const isLeadPartner = agency.code === 'AG-QTA' || agency.id === 'ag1';

              return (
                <div
                  key={agency.id}
                  className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm hover:border-emerald-500/50 transition-all text-slate-900 dark:text-white"
                >
                  {/* Card Header: Partner, Branch & City */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-black shadow-md border ${
                        isLeadPartner
                          ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                          : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                      }`}>
                        {isLeadPartner ? '👑' : '🏢'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black text-slate-900 dark:text-white">
                            {agency.partnerName}
                          </h3>
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                            isLeadPartner
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                              : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30'
                          }`}>
                            {isLeadPartner ? 'Lead Partner / Head Admin' : 'Operating Partner Branch'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {agency.code}
                          </span>
                          <span>•</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {agency.name}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <MapPin className="w-3 h-3 text-emerald-500" />
                            <span>{agency.city}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-end">
                      <span className="px-2.5 py-1 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 font-mono font-black text-xs">
                        {agency.profitShareModel === 'equal' ? 'Equal 25%' : agency.profitShareModel === 'equity_percent' ? `${agency.equityPercent}% Equity` : `${agency.marginPercent}% Margin`}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {countersWithStats.length} Branch Counters
                      </div>
                    </div>
                  </div>

                  {/* Branch Financial Barometer Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
                    <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Today's Sales</div>
                      <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm mt-0.5">
                        {formatMoney(totalBranchSales, settings.currencySymbol)}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">{branchSales.length} Invoices</div>
                    </div>

                    <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                      <div className="text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase flex items-center justify-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        <span>Drawers Pending</span>
                      </div>
                      <div className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm mt-0.5">
                        {formatMoney(totalBranchPendingTill, settings.currencySymbol)}
                      </div>
                      <div className="text-[9px] text-amber-700/80 dark:text-amber-300/80 mt-0.5">Across {countersWithStats.length} tills</div>
                    </div>

                    <div className="p-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
                      <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold uppercase flex items-center justify-center gap-1">
                        <Wallet className="w-2.5 h-2.5" />
                        <span>Branch Vault Cash</span>
                      </div>
                      <div className="font-mono font-black text-cyan-600 dark:text-cyan-400 text-sm mt-0.5">
                        {formatMoney(branchVaultCash, settings.currencySymbol)}
                      </div>
                      <div className="text-[9px] text-cyan-700/80 dark:text-cyan-300/80 mt-0.5">Ready for Main HQ</div>
                    </div>

                    <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase flex items-center justify-center gap-1">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                        <span>Settled to Main HQ</span>
                      </div>
                      <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm mt-0.5">
                        {formatMoney(branchDaily.totalRemittedToHQ, settings.currencySymbol)}
                      </div>
                      <div className="text-[9px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">Deposited verified</div>
                    </div>
                  </div>

                  {/* Branch Counters Drawer Audit Breakdown */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Monitor className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Branch Counters Drawer Cash (کاؤنٹرز کا کیش دراز)</span>
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Tier 1: Collect cash from counters to branch vault
                      </span>
                    </div>

                    <div className="space-y-2">
                      {countersWithStats.map(({ counter, stat, assignedStaff, netTill }) => (
                        <div
                          key={counter.id}
                          className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-emerald-500/40 transition-all"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center text-sm font-black flex-shrink-0">
                              🖥️
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-black text-xs text-slate-900 dark:text-white">
                                  {counter.name}
                                </span>
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono">
                                  {counter.code}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <span>Cashier: <strong className="text-slate-800 dark:text-slate-200">{assignedStaff?.name || counter.assignedStaffName || 'Staff'}</strong></span>
                                {assignedStaff?.cnic && (
                                  <>
                                    <span>•</span>
                                    <span className="font-mono text-cyan-600 dark:text-cyan-400">🪪 {assignedStaff.cnic}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 justify-between sm:justify-end">
                            <div className="text-end">
                              <div className="text-[10px] text-slate-400">Pending in Drawer</div>
                              <div className="font-mono font-black text-sm text-amber-600 dark:text-amber-400">
                                {formatMoney(netTill, settings.currencySymbol)}
                              </div>
                            </div>

                            {user?.portalType === 'admin' && (agency.id && agency.id !== 'central') ? (
                              <span className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold text-[11px] flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 select-none">
                                <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                                <span>🏢 Handled by Branch Partner / برانچ پارٹنر</span>
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  setCounterCollectModal({
                                    open: true,
                                    counter,
                                    agency,
                                    cashPending: netTill,
                                    cashierName: assignedStaff?.name || counter.assignedStaffName || ''
                                  });
                                  setCollectAmount(netTill.toString());
                                }}
                                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-400 hover:from-amber-400 hover:to-orange-300 text-slate-950 font-black text-xs shadow-sm hover:scale-105 transition-all cursor-pointer flex items-center gap-1"
                              >
                                <ArrowRightLeft className="w-3 h-3 stroke-[2.5]" />
                                <span>Collect Cash / وصول کریں</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Branch Action Buttons (Tier 2: Settle Vault Cash directly to Main HQ) */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => {
                        setBranchHQModal({
                          open: true,
                          agency,
                          vaultCash: branchVaultCash
                        });
                        setHqDepositAmount(branchVaultCash.toString());
                      }}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 hover:scale-[1.01] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Banknote className="w-4 h-4 stroke-[2.5]" />
                      <span>Settle & Deposit to Main HQ (ہیڈ آفس میں جمع کروائیں)</span>
                    </button>

                    <button
                      onClick={() => {
                        setBranchOrdersModal({
                          open: true,
                          agency,
                          sales: branchSales
                        });
                      }}
                      className="py-2.5 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Receipt className="w-4 h-4" />
                      <span>Branch Orders ({branchSales.length})</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 4: Daily Attendance & Monthly Register with Absenteeism Breakdown */}
      {activeTab === 'attendance' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Header Controls & View Switcher */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base lg:text-lg font-black text-slate-900 dark:text-white">
                  Staff Attendance & Absenteeism Register (حاضری و غیر حاضری ریکارڈ)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Mark daily attendance, track absent & present days ("کتنے دن آیا کتنے دن نہیں آیا"), and print official registers.
              </p>
            </div>

            {/* Sub-Tab View Switcher (Daily vs Monthly History) */}
            <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setAttendanceViewMode('daily')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  attendanceViewMode === 'daily'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Daily Marker (روزانہ حاضری)</span>
              </button>
              <button
                type="button"
                onClick={() => setAttendanceViewMode('history')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  attendanceViewMode === 'history'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Monthly Register & History (حاضری خلاصہ و پرنٹ)</span>
              </button>
            </div>

            {/* Branch Selector & Actions Filter Row */}
            <div className="flex flex-wrap items-center gap-3">
              {attendanceViewMode === 'daily' ? (
                <>
                  {/* Fixed Branch Scope Badge for Daily Attendance Marker */}
                  <div className="flex items-center gap-2 bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 px-3.5 py-2 rounded-2xl border border-emerald-500/30 text-xs font-black">
                    <Building2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    <span>
                      {user?.portalType === 'admin'
                        ? '🏛️ Central HQ Staff Only (مرکزی ایڈمن اسٹاف)'
                        : `🏢 ${(agencies.find(a => a.id === user?.agencyId)?.name || 'Own Branch')} Staff Only`}
                    </span>
                    <span className="text-[10px] opacity-80 font-normal">
                      [صرف اپنے اسٹاف کی روزانہ حاضری]
                    </span>
                  </div>

                  {/* Date Picker */}
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                    className="py-2 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold font-mono focus:outline-none focus:border-emerald-500"
                  />

                  {/* Save Attendance Button */}
                  <button
                    onClick={handleSaveAttendance}
                    className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all hover:scale-105 cursor-pointer"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Save Attendance (محفوظ کریں)</span>
                  </button>
                </>
              ) : (
                <>
                  {/* Branch Selector Filter for Monthly History & Register Reports */}
                  <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700">
                    <Building2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    <select
                      value={attendanceBranchFilter}
                      onChange={e => setAttendanceBranchFilter(e.target.value)}
                      className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer pe-2"
                    >
                      <option value="central" className="bg-white dark:bg-slate-900">🏛️ Main Branch / Central HQ (مرکزی برانچ)</option>
                      {agencies.filter(a => a.id !== 'central' && a.id !== 'ag1').map(a => (
                        <option key={a.id} value={a.id} className="bg-white dark:bg-slate-900">
                          🏢 {a.code}: {a.name} ({a.city})
                        </option>
                      ))}
                      <option value="all" className="bg-white dark:bg-slate-900">🌐 All Branches (تمام برانچز)</option>
                    </select>
                  </div>

                  {/* Month Picker */}
                  <label className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <CalendarDays className="w-4 h-4 text-emerald-500 shrink-0" />
                    <input
                      type="month"
                      value={attendanceMonth}
                      onChange={e => setAttendanceMonth(e.target.value)}
                      onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch {} }}
                      className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer font-mono"
                    />
                  </label>

                  {/* Print Attendance Register Button */}
                  <button
                    onClick={() => setShowPrintRegisterModal(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white font-black text-xs shadow-lg shadow-cyan-500/20 transition-all hover:scale-105 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Register Sheet (A4 پرنٹ شیٹ)</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* VIEW MODE 1: DAILY ATTENDANCE MARKER (Restricted strictly to Own Branch / Central HQ Staff) */}
          {attendanceViewMode === 'daily' && (
            <div className="space-y-4">
              {/* Quick Actions & Live Summary Counters */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Quick Actions:</span>
                  <button
                    type="button"
                    onClick={() => markAllAttendance('present')}
                    className="px-3 py-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold transition-all cursor-pointer"
                  >
                    ✅ Mark All Present (سب حاضر)
                  </button>
                  <button
                    type="button"
                    onClick={() => markAllAttendance('absent')}
                    className="px-3 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-bold transition-all cursor-pointer"
                  >
                    ❌ Mark All Absent (سب غیر حاضر)
                  </button>
                </div>

                {/* Counts (#76 Unmarked by default until explicitly marked) */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="px-2 py-0.5 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300 font-bold border border-slate-500/20">
                    Unmarked: {dailyAttendanceStaff.filter(e => !attendance[e.id]).length}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                    Present: {dailyAttendanceStaff.filter(e => attendance[e.id] === 'present').length}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold border border-amber-500/20">
                    Late: {dailyAttendanceStaff.filter(e => attendance[e.id] === 'late').length}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-bold border border-cyan-500/20">
                    Leave: {dailyAttendanceStaff.filter(e => attendance[e.id] === 'leave').length}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20">
                    Absent: {dailyAttendanceStaff.filter(e => attendance[e.id] === 'absent').length}
                  </span>
                </div>
              </div>

              {/* Cards Grid: Daily attendance for own branch staff */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {dailyAttendanceStaff.map(emp => {
                  const currentStatus = attendance[emp.id] || '';
                  const isMainHQ = emp.agencyId === 'central' || !emp.agencyId;
                  const branchAgency = agencies.find(a => a.id === emp.agencyId);

                  return (
                    <div
                      key={emp.id}
                      className="bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200 dark:border-slate-800 space-y-3 text-slate-900 dark:text-white shadow-sm hover:border-emerald-500/40 transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-black text-sm text-slate-900 dark:text-white truncate">{emp.name}</h4>
                          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 mt-0.5">
                            <span>{emp.counterNo || 'Counter 1'}</span>
                            <span>•</span>
                            <span className="truncate">{emp.role}</span>
                          </div>
                          <div className="mt-1">
                            {isMainHQ ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold">
                                🏛️ Central HQ (مرکزی ایڈمن)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 text-[10px] font-bold truncate inline-block max-w-[170px]">
                                🏢 {emp.agencyName || branchAgency?.name || `Branch (${emp.agencyId})`}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-1">{emp.phone}</div>
                        </div>
                        <div className="text-end flex-shrink-0">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">Salary</div>
                          <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                            {formatMoney(emp.salary, settings.currencySymbol)}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="grid grid-cols-4 gap-1">
                          {[
                            { id: 'present', label: 'Present', color: 'bg-emerald-500 text-slate-950 font-black shadow-sm' },
                            { id: 'late', label: 'Late', color: 'bg-amber-500 text-slate-950 font-black shadow-sm' },
                            { id: 'leave', label: 'Leave', color: 'bg-cyan-500 text-slate-950 font-black shadow-sm' },
                            { id: 'absent', label: 'Absent', color: 'bg-rose-500 text-white font-black shadow-sm' }
                          ].map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleStatusChange(emp.id, opt.id as any)}
                              className={`py-1.5 rounded-xl text-[10px] font-bold border transition-all cursor-pointer ${
                                currentStatus === opt.id
                                  ? opt.color
                                  : 'bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {dailyAttendanceStaff.length === 0 && (
                  <div className="col-span-full p-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                    No staff found for Central HQ / own branch.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VIEW MODE 2: MONTHLY ATTENDANCE REGISTER & ABSENTEEISM BREAKDOWN (Consolidated Branch Reports & Registers) */}
          {attendanceViewMode === 'history' && (
            <div className="space-y-6">
              {/* Notice Banner */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-300 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-base">ℹ️</span>
                  <span>
                    <strong>Read-Only Attendance Register & Absenteeism Analytics (حاضری و غیر حاضری کی جامع رپورٹ):</strong> تمام برانچز کی ماہانہ حاضری رپورٹ دیکھی اور پرنٹ کی جا سکتی ہے۔ روزانہ حاضری لگانے کا اختیار صرف متعلقہ برانچ کے پاس ہے۔
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 font-black text-[10px] flex-shrink-0 uppercase">
                  Audited Report
                </span>
              </div>

              {/* Monthly KPI Overview Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {/* Total Branch Staff */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Total Staff in Scope</span>
                  </div>
                  <div className="mt-1 text-2xl font-black font-mono text-slate-900 dark:text-white">
                    {reportAttendanceStaff.length}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {attendanceBranchFilter === 'central' ? 'Central HQ Employees' : attendanceBranchFilter === 'all' ? 'Across All Branches' : 'Selected Branch Staff'}
                  </div>
                </div>

                {/* Total Present Days */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Total Present Days (حاضر دن)</span>
                  </div>
                  <div className="mt-1 text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                    {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.present || 0), 0)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Month:{' '}{attendanceMonth}
                  </div>
                </div>

                {/* Total Absent Days */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                    <span>Total Absent Days (غیر حاضر دن)</span>
                  </div>
                  <div className="mt-1 text-2xl font-black font-mono text-rose-600 dark:text-rose-400">
                    {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.absent || 0), 0)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Unexcused absences logged
                  </div>
                </div>

                {/* Overall Attendance Rate */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Average Attendance %</span>
                  </div>
                  <div className="mt-1 text-2xl font-black font-mono text-cyan-600 dark:text-cyan-400">
                    {reportAttendanceStaff.length > 0
                      ? Math.round(reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.percent || 0), 0) / reportAttendanceStaff.length)
                      : 0}%
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Present & Late weighted ratio
                  </div>
                </div>
              </div>

              {/* Monthly Attendance Table */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-500" />
                      <span>Employee Monthly Attendance Register — {attendanceMonth}</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Breakdown showing present days ("کتنے دن آیا"), absent days ("کتنے دن نہیں آیا"), leaves, and punctuality rate.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowPrintRegisterModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Print Printable Sheet</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-100 dark:border-slate-800">
                        <th className="p-3.5 text-start">Staff Member (ملازم)</th>
                        <th className="p-3.5 text-start">Branch / Station (برانچ)</th>
                        <th className="p-3.5 text-center">Present (حاضر دن)</th>
                        <th className="p-3.5 text-center">Absent (غیر حاضر)</th>
                        <th className="p-3.5 text-center">Late (لیٹ)</th>
                        <th className="p-3.5 text-center">Leave (رخصت)</th>
                        <th className="p-3.5 text-center">Logged Days (کل دن)</th>
                        <th className="p-3.5 text-center">Attendance % (حاضری شرح)</th>
                        <th className="p-3.5 text-center">Verdict (کیفیت)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                      {reportAttendanceStaff.map(emp => {
                        const st = monthlyAttendanceMap[emp.id] || { present: 0, absent: 0, late: 0, leave: 0, total: 0, percent: 0 };
                        const isMainHQ = emp.agencyId === 'central' || !emp.agencyId;
                        const branchAgency = agencies.find(a => a.id === emp.agencyId);

                        return (
                          <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                            {/* Staff Member */}
                            <td className="p-3.5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-black text-xs text-slate-700 dark:text-slate-300 flex-shrink-0">
                                  {emp.name.charAt(0)}
                                </div>
                                <div>
                                  <div className="font-black text-slate-900 dark:text-white text-xs">{emp.name}</div>
                                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400">{emp.role} • {emp.phone}</div>
                                </div>
                              </div>
                            </td>

                            {/* Branch / Station */}
                            <td className="p-3.5">
                              {isMainHQ ? (
                                <span className="inline-block px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold text-[10px]">
                                  🏛️ Central HQ
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 font-bold text-[10px] truncate max-w-[140px]">
                                  🏢 {emp.agencyName || branchAgency?.name || `Branch (${emp.agencyId})`}
                                </span>
                              )}
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5">{emp.counterNo || 'Counter 1'}</div>
                            </td>

                            {/* Present Days (کتنے دن آیا) */}
                            <td className="p-3.5 text-center">
                              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-black font-mono text-xs border border-emerald-500/30">
                                {st.present} Days
                              </span>
                            </td>

                            {/* Absent Days (کتنے دن نہیں آیا) */}
                            <td className="p-3.5 text-center">
                              <span className={`inline-flex items-center justify-center px-2.5 py-1 rounded-xl font-black font-mono text-xs border ${
                                st.absent > 0
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-transparent'
                              }`}>
                                {st.absent} Days
                              </span>
                            </td>

                            {/* Late Days */}
                            <td className="p-3.5 text-center">
                              <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-lg font-mono text-xs ${
                                st.late > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold' : 'text-slate-400'
                              }`}>
                                {st.late}
                              </span>
                            </td>

                            {/* Leave Days */}
                            <td className="p-3.5 text-center">
                              <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-lg font-mono text-xs ${
                                st.leave > 0 ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 font-bold' : 'text-slate-400'
                              }`}>
                                {st.leave}
                              </span>
                            </td>

                            {/* Total Logged */}
                            <td className="p-3.5 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                              {st.total} Days
                            </td>

                            {/* Attendance % with Bar */}
                            <td className="p-3.5 text-center">
                              <div className="w-24 mx-auto space-y-1">
                                <div className="flex justify-between text-[10px] font-mono font-bold">
                                  <span className={st.percent >= 85 ? 'text-emerald-500' : st.percent >= 70 ? 'text-amber-500' : 'text-rose-500'}>
                                    {st.percent}%
                                  </span>
                                </div>
                                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      st.percent >= 85 ? 'bg-emerald-500' : st.percent >= 70 ? 'bg-amber-500' : 'bg-rose-500'
                                    }`}
                                    style={{ width: `${Math.min(100, st.percent)}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Verdict */}
                            <td className="p-3.5 text-center">
                              {st.percent >= 85 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                                  ✅ Regular
                                </span>
                              ) : st.percent >= 70 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-[10px]">
                                  ⚠️ Moderate
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-[10px]">
                                  ❌ Irregular
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      {reportAttendanceStaff.length === 0 && (
                        <tr>
                          <td colSpan={9} className="p-8 text-center text-slate-400">
                            No employee attendance records found for this branch and month.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1A: Branch Counter Cash Collection (Tier 1: Counter Till -> Branch Vault) */}
      {counterCollectModal.open && counterCollectModal.counter && counterCollectModal.agency && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-amber-500" />
                  <span>Collect Counter Cash (برانچ میں وصولی)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  کاؤنٹر دراز سے کیش برانچ والٹ میں جمع کریں
                </p>
              </div>
              <button
                onClick={() => setCounterCollectModal({ open: false, counter: null, agency: null, cashPending: 0, cashierName: '' })}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCollectCounterCash} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Branch & Counter:</div>
                  <strong className="text-slate-900 dark:text-white font-bold">{counterCollectModal.agency.name}</strong>
                  <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {counterCollectModal.counter.name} ({counterCollectModal.cashierName})
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-slate-500 dark:text-slate-400">Pending in Till:</div>
                  <div className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm">
                    {formatMoney(counterCollectModal.cashPending, settings.currencySymbol)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Collection Amount ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max={counterCollectModal.cashPending > 0 ? counterCollectModal.cashPending : undefined}
                  value={collectAmount}
                  onChange={e => setCollectAmount(e.target.value)}
                  placeholder={counterCollectModal.cashPending.toString()}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-black text-base focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Handover Notes / تفصیل
                </label>
                <input
                  type="text"
                  value={collectNotes}
                  onChange={e => setCollectNotes(e.target.value)}
                  placeholder="e.g. Mid-day drawer cash collected into branch safe"
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCounterCollectModal({ open: false, counter: null, agency: null, cashPending: 0, cashierName: '' })}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel / منسوخ
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-400 text-slate-950 text-xs font-black shadow-lg shadow-amber-500/20 hover:scale-[1.02] cursor-pointer"
                >
                  Collect Cash / وصول کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 1B: Partner / Branch Settle to Main HQ (Tier 2: Branch Vault -> Main HQ) */}
      {branchHQModal.open && branchHQModal.agency && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Banknote className="w-5 h-5 text-emerald-500" />
                  <span>Settle & Deposit to Main HQ (ہیڈ آفس میں جمع کروائیں)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  برانچ والٹ سے رقم مین ہیڈ کوارٹر کو بینک یا کیش کے ذریعے ٹرانسفر کریں
                </p>
              </div>
              <button
                onClick={() => setBranchHQModal({ open: false, agency: null, vaultCash: 0 })}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSettleBranchToHQ} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Partner & Branch:</div>
                  <strong className="text-slate-900 dark:text-white font-bold">{branchHQModal.agency.partnerName}</strong>
                  <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {branchHQModal.agency.code} • {branchHQModal.agency.name} ({branchHQModal.agency.city})
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-slate-500 dark:text-slate-400">Available Vault Cash:</div>
                  <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                    {formatMoney(branchHQModal.vaultCash, settings.currencySymbol)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Deposit Amount ({settings.currencySymbol})
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={hqDepositAmount}
                    onChange={e => setHqDepositAmount(e.target.value)}
                    placeholder={branchHQModal.vaultCash.toString()}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-black text-base focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Remittance Method
                  </label>
                  <select
                    value={hqDepositMethod}
                    onChange={e => setHqDepositMethod(e.target.value as any)}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none focus:border-emerald-500"
                  >
                    <option value="bank_transfer">🏦 Bank Transfer to Main HQ</option>
                    <option value="cash_deposit">💵 Direct Cash Handover</option>
                  </select>
                </div>
              </div>

              {hqDepositMethod === 'bank_transfer' && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">HQ Bank Name</label>
                      <input
                        type="text"
                        value={hqBankName}
                        onChange={e => setHqBankName(e.target.value)}
                        placeholder="Meezan Bank Ltd"
                        className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">HQ Account No</label>
                      <input
                        type="text"
                        value={hqAccountNo}
                        onChange={e => setHqAccountNo(e.target.value)}
                        placeholder="0102-0105849-01"
                        className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Bank Slip / Transaction Reference</label>
                    <input
                      type="text"
                      value={hqSlipRef}
                      onChange={e => setHqSlipRef(e.target.value)}
                      placeholder="e.g. SLIP-78601 or TRX-8930"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-cyan-600 dark:text-cyan-400 font-bold"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Settlement Notes / تفصیل
                </label>
                <input
                  type="text"
                  value={hqDepositNotes}
                  onChange={e => setHqDepositNotes(e.target.value)}
                  placeholder="e.g. Weekly branch safe cash settlement verified and transferred to HQ"
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBranchHQModal({ open: false, agency: null, vaultCash: 0 })}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel / منسوخ
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 hover:scale-[1.02] cursor-pointer"
                >
                  Confirm Settle to HQ / رقم جمع کروائیں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 1C: Branch Orders List */}
      {branchOrdersModal.open && branchOrdersModal.agency && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-slate-900 dark:text-white">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-500" />
                  <span>Sales Invoices: {branchOrdersModal.agency.name}</span>
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{branchOrdersModal.agency.code}</span>
                  <span>•</span>
                  <span>Total {branchOrdersModal.sales.length} Invoices</span>
                  <span>•</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white">
                    {formatMoney(branchOrdersModal.sales.reduce((sum, s) => sum + s.totalAmount, 0), settings.currencySymbol)}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setBranchOrdersModal({ open: false, agency: null, sales: [] })}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
              {branchOrdersModal.sales.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  No sales invoices recorded for this branch yet.
                </div>
              ) : (
                branchOrdersModal.sales.map((sale: SaleInvoice) => (
                  <div
                    key={sale.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs text-slate-900 dark:text-white">
                          #{sale.invoiceNo}
                        </span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                          {sale.paymentMode}
                        </span>
                        {sale.counterNo && (
                          <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                            {sale.counterNo}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {sale.customerName} • {new Date(sale.soldAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-end">
                        <div className="font-mono font-black text-xs text-emerald-600 dark:text-emerald-400">
                          {formatMoney(sale.totalAmount, settings.currencySymbol)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {sale.items.length} items
                        </div>
                      </div>

                      <button
                        onClick={() => setActiveReceiptInvoice(sale)}
                        title="View Thermal Receipt"
                        className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 transition-colors cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: View Cashier Orders Breakdown */}
      {ordersModal.open && ordersModal.stat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-500" />
                  <span>Orders Processed by {ordersModal.stat.employee.name}</span>
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{ordersModal.stat.employee.counterNo}</span>
                  <span>•</span>
                  <span>Total {ordersModal.stat.ordersCount} Invoices</span>
                  <span>•</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white">
                    {formatMoney(ordersModal.stat.totalSalesRs, settings.currencySymbol)}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setOrdersModal({ open: false, stat: null })}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Invoices List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
              {ordersModal.stat.sales.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  No orders recorded for this staff member yet.
                </div>
              ) : (
                ordersModal.stat.sales.map((sale: SaleInvoice) => (
                  <div
                    key={sale.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs text-slate-900 dark:text-white">
                          #{sale.invoiceNo}
                        </span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                          {sale.paymentMode}
                        </span>
                        {sale.counterNo && (
                          <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                            {sale.counterNo}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {sale.customerName} • {new Date(sale.soldAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-end">
                        <div className="font-mono font-black text-xs text-emerald-600 dark:text-emerald-400">
                          {formatMoney(sale.totalAmount, settings.currencySymbol)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {sale.items.length} items
                        </div>
                      </div>

                      <button
                        onClick={() => setActiveReceiptInvoice(sale)}
                        title="View Thermal Receipt"
                        className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Target & Commission */}
      {targetModal.open && targetModal.stat && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-500" />
                <span>Adjust Target & Commission</span>
              </h3>
              <button
                onClick={() => setTargetModal({ open: false, stat: null, newTarget: '', newCommission: '' })}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTarget} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Monthly Target ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  required
                  value={targetModal.newTarget}
                  onChange={e => setTargetModal(prev => ({ ...prev, newTarget: e.target.value }))}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sales Commission Percentage (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={targetModal.newCommission}
                  onChange={e => setTargetModal(prev => ({ ...prev, newCommission: e.target.value }))}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTargetModal({ open: false, stat: null, newTarget: '', newCommission: '' })}
                  className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black"
                >
                  Save Target
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Add New Staff / Create Account */}
      {addStaffModal && (
        <ModalShell open onClose={() => setAddStaffModal(false)} maxWidthClass="max-w-lg">
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 pt-5 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm lg:text-base font-black text-slate-900 dark:text-white">
                    Add New Staff / ملازم کا اکاؤنٹ بنائیں
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Create credentials and assign a counter drawer for sales auditing.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAddStaffModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="text-xs">
              <div className="px-6 py-4 space-y-4">
              {/* Photo & Preview Card */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="relative group">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 border-2 border-emerald-500/40 flex items-center justify-center shadow-inner">
                    {newStaff.photo ? (
                      <img src={newStaff.photo} alt="Staff Preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">👤</span>
                    )}
                  </div>
                  <label className="absolute -bottom-1 -right-1 p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-md transition-transform hover:scale-110">
                    <Camera className="w-3.5 h-3.5" />
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handlePhotoUpload}
                      className="hidden" 
                    />
                  </label>
                </div>
                <div className="flex-1 space-y-1 text-center sm:text-start">
                  <div className="font-black text-slate-900 dark:text-white text-sm">Employee Photo (تصویر)</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload employee portrait or webcam snap. Displays on POS terminal, digital badges, and payroll slips.
                  </p>
                  {newStaff.photo && (
                    <button
                      type="button"
                      onClick={() => setNewStaff(prev => ({ ...prev, photo: '' }))}
                      className="text-[10px] text-rose-500 hover:underline inline-block font-semibold"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Full Name / ملازم کا پورا نام <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newStaff.name}
                    onChange={e => {
                      const name = e.target.value;
                      setNewStaff(prev => ({
                        ...prev,
                        name,
                        username: prev.username ? prev.username : name.toLowerCase().replace(/[^a-z0-9]/g, '')
                      }));
                    }}
                    placeholder="e.g. Ghulam Rasool / Bilal Ahmed"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Phone Number */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone / WhatsApp (موبائل نمبر)
                  </label>
                  <input
                    type="text"
                    value={newStaff.phone}
                    onChange={e => setNewStaff(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="0300-1234567"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Branch / Agency Assignment */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Branch / Agency (برانچ کا انتخاب) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newStaff.agencyId}
                    onChange={e => setNewStaff(prev => ({ ...prev, agencyId: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="central">🏛️ Main Branch / Central HQ (مرکزی برانچ)</option>
                    {agencies.filter(a => a.id !== 'central' && a.id !== 'ag1').map(a => (
                      <option key={a.id} value={a.id}>
                        🏢 {a.code}: {a.name} ({a.city})
                      </option>
                    ))}
                  </select>
                </div>

                {/* CNIC */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>National CNIC (شناختی کارڈ)</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">13-Digits</span>
                  </label>
                  <input
                    type="text"
                    value={newStaff.cnic}
                    onChange={e => setNewStaff(prev => ({ ...prev, cnic: e.target.value }))}
                    placeholder="54400-1234567-1"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-cyan-600 dark:text-cyan-300 font-mono font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Assigned Counter */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>Assigned Counter / کاؤنٹر</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">Active Till</span>
                  </label>
                  <select
                    value={newStaff.counterNo}
                    onChange={e => { if (e.target.value === '__add_new_counter__') { setShowAddCounterFor('new'); return; } setNewStaff(prev => ({ ...prev, counterNo: e.target.value })); }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="None / General Floor">None / General Floor (جنرل ڈیوٹی)</option>
                    {db.getCounters().map(cntr => (
                      <option key={cntr} value={cntr}>
                        🖥️ {cntr}
                      </option>
                    ))}
                    <option value="__add_new_counter__">+ Naya Counter Add Karein</option>                  </select>
                  {showAddCounterFor === 'new' && (
                    <InlineAddForm fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 5 (Night Desk)', required: true }]}
                      onCancel={() => setShowAddCounterFor(null)}
                      onSave={v => { const name = v.name.trim(); db.addCounter(name); setNewStaff(prev => ({ ...prev, counterNo: name })); setRefreshKey(prev => prev + 1); setShowAddCounterFor(null); }} />
                  )}
                </div>

                {/* Job Role */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Designation / عہدہ
                  </label>
                  <select
                    value={newStaff.role}
                    onChange={e => {
                      const val = e.target.value;
                      const disableLogin = val.includes('Cook') || val.includes('Guard') || val.includes('Peon') || val.includes('Rider');
                      setNewStaff(prev => ({
                        ...prev,
                        role: val,
                        canLogin: disableLogin ? false : true
                      }));
                    }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="Counter Sales">🛒 Counter Sales / کیشئر</option>
                    <option value="Order Booker / Salesman">📋 Order Booker / Salesman (آرڈر بکر / وزٹر)</option>
                    <option value="Dispenser">💊 Dispenser / ڈسپنسر</option>
                    <option value="Manager">🏢 Manager / مینیجر</option>
                    <option value="Chief Pharmacist">🎓 Chief Pharmacist / فارماسسٹ</option>
                    <option value="Cook / Mess Incharge">🍳 Cook / Mess Incharge (باورچی)</option>
                    <option value="Security Guard">🛡️ Security Guard (سیکیورٹی گارڈ)</option>
                    <option value="Office Boy / Peon">🧹 Office Boy / Peon (آفس بوائے)</option>
                    <option value="Delivery Rider">🛵 Delivery Rider (ڈلیوری بوائے)</option>
                    <option value="Custom">✍️ Custom Role (دیگر من پسند عہدہ)</option>
                  </select>
                </div>

                {newStaff.role === 'Custom' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Custom Designation Title
                    </label>
                    <input
                      type="text"
                      required
                      value={newStaff.customRole}
                      onChange={e => setNewStaff(prev => ({ ...prev, customRole: e.target.value }))}
                      placeholder="e.g. Electrician / Helper"
                      className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Salary Frequency / ادائیگی کا طریقہ
                    </label>
                    <select
                      value={newStaff.salaryType}
                      onChange={e => setNewStaff(prev => ({ ...prev, salaryType: e.target.value as any }))}
                      className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                    >
                      <option value="monthly">Monthly Salary (ماہانہ تنخواہ)</option>
                      <option value="daily">Daily Wage / دیہاڑی</option>
                      <option value="fixed">Fixed Contract / فکسڈ معاہدہ</option>
                    </select>
                  </div>
                )}

                {/* Base Salary */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Agreed Salary ({settings.currencySymbol}) / تنخواہ
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 35000"
                    value={newStaff.salary}
                    onChange={e => setNewStaff(prev => ({ ...prev, salary: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 font-mono font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Residential Address */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Address / رہائشی پتہ
                  </label>
                  <input
                    type="text"
                    value={newStaff.address}
                    onChange={e => setNewStaff(prev => ({ ...prev, address: e.target.value }))}
                    placeholder="e.g. Quetta Cantt"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Monthly Sales Target */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Target ({settings.currencySymbol}) / سیل ٹارگٹ
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 300000"
                    value={newStaff.monthlySalesTarget}
                    onChange={e => setNewStaff(prev => ({ ...prev, monthlySalesTarget: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Commission % */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Commission (%) / سیل کمیشن فیصد
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="e.g. 1.5"
                    value={newStaff.commissionPercent}
                    onChange={e => setNewStaff(prev => ({ ...prev, commissionPercent: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Login System Permission Box */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newStaff.canLogin}
                      onChange={e => setNewStaff(prev => ({ ...prev, canLogin: e.target.checked }))}
                      className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-400 accent-emerald-500 cursor-pointer"
                    />
                    <span className="font-bold text-slate-800 dark:text-white text-xs">
                      Enable System Login / سافٹ ویئر لاگ ان اکاؤنٹ
                    </span>
                  </label>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    newStaff.canLogin ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                  }`}>
                    {newStaff.canLogin ? 'Login Active' : 'Support Staff (No Login)'}
                  </span>
                </div>

                {newStaff.canLogin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Login User ID / لاگ ان آئی ڈی <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 start-0 ps-3 flex items-center text-slate-400 text-xs font-mono">@</span>
                        <input
                          type="text"
                          required={newStaff.canLogin}
                          value={newStaff.username}
                          onChange={e => setNewStaff(prev => ({ ...prev, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                          placeholder="kashif"
                          className="w-full py-2.5 ps-7 pe-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Password / پاس ورڈ <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 start-0 ps-3 flex items-center text-slate-400 text-xs">🔒</span>
                        <input
                          type="password"
                          required={newStaff.canLogin}
                          minLength={8}
                          autoComplete="new-password"
                          value={newStaff.password}
                          onChange={e => setNewStaff(prev => ({ ...prev, password: e.target.value }))}
                          placeholder="Min 8 characters"
                          className="w-full py-2.5 ps-8 pe-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1 border-t border-slate-200 dark:border-slate-700">
                    ℹ️ Physical support staff (Cook, Peon, Guard, Cleaners) will not have software login credentials, but are recorded for payroll, attendance, and identity tracking.
                  </p>
                )}
              </div>

              </div>
              <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2.5 px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setAddStaffModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel / منسوخ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
                >
                  Create Staff Account / اکاؤنٹ بنائیں
                </button>
              </div>
            </form>
        </ModalShell>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4B: EDIT STAFF & UPDATE CREDENTIALS                                 */}
      {/* ========================================================================= */}
      {editStaffModal.open && editStaffModal.emp && (
        <ModalShell open onClose={() => setEditStaffModal({ open: false, emp: null })} maxWidthClass="max-w-lg">
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 pt-5 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm lg:text-base font-black text-slate-900 dark:text-white">
                    Edit Staff & Credentials / ملازم کی تفصیلات تبدیل کریں
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Update profile, branch reassignment, counter till, role, and login password.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditStaffModal({ open: false, emp: null })}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateStaff} className="text-xs">
              <div className="px-6 py-4 space-y-4">
              {/* Photo & Preview Card */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="relative group">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 border-2 border-indigo-500/40 flex items-center justify-center shadow-inner">
                    {editStaffForm.photo ? (
                      <img src={editStaffForm.photo} alt="Staff Preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">👤</span>
                    )}
                  </div>
                  <label className="absolute -bottom-1 -right-1 p-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shadow-md transition-transform hover:scale-110">
                    <Camera className="w-3.5 h-3.5" />
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleEditPhotoUpload}
                      className="hidden" 
                    />
                  </label>
                </div>
                <div className="flex-1 space-y-1 text-center sm:text-start">
                  <div className="font-black text-slate-900 dark:text-white text-sm">Employee Photo (تصویر)</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Update employee profile picture or snap.
                  </p>
                  {editStaffForm.photo && (
                    <button
                      type="button"
                      onClick={() => setEditStaffForm(prev => ({ ...prev, photo: '' }))}
                      className="text-[10px] text-rose-500 hover:underline inline-block font-semibold"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Full Name / پورا نام <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editStaffForm.name}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Phone Number */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone / WhatsApp (موبائل نمبر)
                  </label>
                  <input
                    type="text"
                    value={editStaffForm.phone}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Branch Reassignment */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Branch / Agency (برانچ کا انتخاب) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={editStaffForm.agencyId}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, agencyId: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="central">🏛️ Main Branch / Central HQ (مرکزی برانچ)</option>
                    {agencies.filter(a => a.id !== 'central' && a.id !== 'ag1').map(a => (
                      <option key={a.id} value={a.id}>
                        🏢 {a.code}: {a.name} ({a.city})
                      </option>
                    ))}
                  </select>
                </div>

                {/* CNIC */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>National CNIC (شناختی کارڈ)</span>
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono">13-Digits</span>
                  </label>
                  <input
                    type="text"
                    value={editStaffForm.cnic}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, cnic: e.target.value }))}
                    placeholder="54400-1234567-1"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-cyan-600 dark:text-cyan-300 font-mono font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Assigned Counter */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Counter / کاؤنٹر
                  </label>
                  <select
                    value={editStaffForm.counterNo}
                    onChange={e => { if (e.target.value === '__add_new_counter__') { setShowAddCounterFor('edit'); return; } setEditStaffForm(prev => ({ ...prev, counterNo: e.target.value })); }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="None / General Floor">None / General Floor (جنرل ڈیوٹی)</option>
                    {db.getCounters().map(cntr => (
                      <option key={cntr} value={cntr}>
                        🖥️ {cntr}
                      </option>
                    ))}
                    <option value="__add_new_counter__">+ Naya Counter Add Karein</option>                  </select>
                  {showAddCounterFor === 'edit' && (
                    <InlineAddForm fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 5 (Night Desk)', required: true }]}
                      onCancel={() => setShowAddCounterFor(null)}
                      onSave={v => { const name = v.name.trim(); db.addCounter(name); setEditStaffForm(prev => ({ ...prev, counterNo: name })); setRefreshKey(prev => prev + 1); setShowAddCounterFor(null); }} />
                  )}
                </div>

                {/* Designation / Role */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Designation / عہدہ
                  </label>
                  <select
                    value={editStaffForm.role}
                    onChange={e => {
                      const val = e.target.value;
                      const disableLogin = val.includes('Cook') || val.includes('Guard') || val.includes('Peon') || val.includes('Rider');
                      setEditStaffForm(prev => ({
                        ...prev,
                        role: val,
                        canLogin: disableLogin ? false : prev.canLogin
                      }));
                    }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="Chief Pharmacist">💊 Chief Pharmacist / چیف فارماسسٹ</option>
                    <option value="Dispenser">🧪 Qualified Dispenser / ڈسپنسر</option>
                    <option value="Counter Sales">🛒 Counter Sales & Billing / کیشیئر</option>
                    <option value="Manager">👔 Branch / Floor Manager / منیجر</option>
                    <option value="Order Booker / Salesman">📋 Order Booker / سیلز مین</option>
                    <option value="Accountant">📊 Accountant / کیشیر اکاؤنٹنٹ</option>
                    <option value="Cook / Peon / Office Boy">🍳 Cook / Peon / Office Boy / معاون عملہ</option>
                    <option value="Security Guard">🛡️ Security Guard / چوکیدار</option>
                    <option value="Delivery Rider">🛵 Delivery Rider / رائیڈر</option>
                    <option value="Custom">✨ Other Custom Role / دیگر</option>
                  </select>
                </div>

                {editStaffForm.role === 'Custom' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Specify Custom Designation / مخصوص عہدہ
                    </label>
                    <input
                      type="text"
                      value={editStaffForm.customRole}
                      onChange={e => setEditStaffForm(prev => ({ ...prev, customRole: e.target.value }))}
                      className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                )}

                {/* Salary */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Agreed Salary / طے شدہ تنخواہ ({settings.currencySymbol || 'Rs'})
                  </label>
                  <input
                    type="number"
                    value={editStaffForm.salary}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, salary: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 font-mono font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Salary Frequency */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Disbursement Frequency / تنخواہ کا طریقہ
                  </label>
                  <select
                    value={editStaffForm.salaryType}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, salaryType: e.target.value as any }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="monthly">Monthly Fixed Salary (ماہانہ تنخواہ)</option>
                    <option value="daily">Daily Wage / دیہاڑی</option>
                    <option value="fixed">Contract / فکسڈ کنٹریکٹ</option>
                  </select>
                </div>

                {/* Address */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Home / Resident Address (رہائشی پتہ)
                  </label>
                  <input
                    type="text"
                    value={editStaffForm.address}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, address: e.target.value }))}
                    placeholder="House #, Street, City"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Sales Target */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Target / ماہانہ ہدف ({settings.currencySymbol || 'Rs'})
                  </label>
                  <input
                    type="number"
                    value={editStaffForm.monthlySalesTarget}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, monthlySalesTarget: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Commission % */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Sales Commission (کمیشن %)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={editStaffForm.commissionPercent}
                    onChange={e => setEditStaffForm(prev => ({ ...prev, commissionPercent: e.target.value }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Login Credentials Box */}
              <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-indigo-500" />
                    <span className="font-black text-slate-900 dark:text-white text-xs">
                      Software Access & Login Credentials (لاگ ان اسناد)
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editStaffForm.canLogin}
                      onChange={e => setEditStaffForm(prev => ({ ...prev, canLogin: e.target.checked }))}
                      className="rounded text-indigo-500 focus:ring-indigo-500"
                    />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Enable POS Access</span>
                  </label>
                </div>

                {editStaffForm.canLogin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Login User ID / لاگ ان آئی ڈی <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 start-0 ps-3 flex items-center text-slate-400 text-xs font-mono">@</span>
                        <input
                          type="text"
                          required={editStaffForm.canLogin}
                          value={editStaffForm.username}
                          onChange={e => setEditStaffForm(prev => ({ ...prev, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                          className="w-full py-2.5 ps-7 pe-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Password / پاس ورڈ (کوڈ) <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 start-0 ps-3 flex items-center text-slate-400 text-xs">🔒</span>
                        <input
                          type="text"
                          required={editStaffForm.canLogin}
                          value={editStaffForm.password}
                          onChange={e => setEditStaffForm(prev => ({ ...prev, password: e.target.value }))}
                          className="w-full py-2.5 ps-8 pe-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1 border-t border-slate-200 dark:border-slate-700">
                    ℹ️ Physical support staff (Cook, Peon, Guard) do not have login credentials.
                  </p>
                )}
              </div>

              </div>
              <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2.5 px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setEditStaffModal({ open: false, emp: null })}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel / منسوخ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-teal-500 hover:from-indigo-400 hover:to-teal-400 text-white font-black text-xs shadow-lg shadow-indigo-500/25 transition-all cursor-pointer"
                >
                  Save Changes / تبدیلیاں محفوظ کریں
                </button>
              </div>
            </form>
        </ModalShell>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: INSPECTED PARTNER & STAFF DOSSIER                                */}
      {/* ========================================================================= */}
      {inspectedPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center font-black text-xl shadow-lg shadow-emerald-500/20">
                  {inspectedPartner.name.charAt(0) || '🏢'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      {inspectedPartner.partnerName || inspectedPartner.name}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                      {inspectedPartner.code}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {inspectedPartner.name} • 📍 {inspectedPartner.city || 'Quetta'} • 📞 {inspectedPartner.phone}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setInspectedPartner(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Subheader Branch Financial Metrics */}
            {(() => {
              const branchStats = db.getBranchDailyStats(inspectedPartner.id);
              const branchEmps = employees.filter(e => e.agencyId === inspectedPartner.id || (!e.agencyId && inspectedPartner.id === 'ag1'));
              const branchRemittances = allDeposits.filter(d => d.agencyId === inspectedPartner.id);
              const totalRemitted = branchRemittances.reduce((s, d) => s + d.amount, 0);

              return (
                <div className="p-5 flex-1 overflow-y-auto space-y-5">
                  {/* Financial & Vault Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Today's Sales</div>
                      <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                        {formatMoney(branchStats.todaySalesTotal, settings)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Total branch billing</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Counters Collected</div>
                      <div className="text-base font-black font-mono text-cyan-600 dark:text-cyan-400 mt-1">
                        {formatMoney(branchStats.todaySubmittedCash, settings)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Received from cashiers</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Remitted to HQ</div>
                      <div className="text-base font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                        {formatMoney(totalRemitted, settings)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Total bank/cash to admin</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                      <div className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400">Manager Vault Cash</div>
                      <div className="text-base font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                        {formatMoney(branchStats.managerVaultCash, settings)}
                      </div>
                      <div className="text-[10px] text-amber-700/70 dark:text-amber-300/70 mt-0.5">Holding in branch safe</div>
                    </div>
                  </div>

                  {/* Partner Official Banking & Contract Details Card */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Partnership Model</span>
                      <span className="font-bold text-slate-900 dark:text-white capitalize">
                        {(inspectedPartner.partnerRoleType || 'operating_branch').replace('_', ' ')} (
                        {inspectedPartner.profitShareModel === 'equal'
                          ? 'Equal 25%'
                          : inspectedPartner.profitShareModel === 'equity_percent'
                          ? `${inspectedPartner.equityPercent}% Equity`
                          : `${inspectedPartner.marginPercent}% Margin`}
                        )
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Invested Capital</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(inspectedPartner.initialInvestment || 0, settings)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Bank Account Details</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200 font-bold">
                        {inspectedPartner.bankName || 'Meezan Bank'} - {inspectedPartner.accountNo || '0102-0105849-01'}
                      </span>
                      <div className="text-[10px] text-slate-400">{inspectedPartner.accountTitle}</div>
                    </div>
                  </div>

                  {/* Internal Sub Tabs Switcher */}
                  <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4">
                    <button
                      onClick={() => setPartnerDossierTab('staff')}
                      className={`pb-2 text-xs font-black transition-colors relative cursor-pointer ${
                        partnerDossierTab === 'staff'
                          ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Branch Staff & Employees ({branchEmps.length})
                    </button>
                    <button
                      onClick={() => setPartnerDossierTab('financials')}
                      className={`pb-2 text-xs font-black transition-colors relative cursor-pointer ${
                        partnerDossierTab === 'financials'
                          ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      HQ Remittance Slips ({branchRemittances.length})
                    </button>
                  </div>

                  {/* SUBTAB 1: STAFF LIST */}
                  {partnerDossierTab === 'staff' && (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold">
                          <tr>
                            <th className="p-3 text-start">Staff Profile</th>
                            <th className="p-3 text-start">Role / Counter</th>
                            <th className="p-3 text-start">Login Credentials</th>
                            <th className="p-3 text-start">CNIC / Contact</th>
                            <th className="p-3 text-end">Salary</th>
                            <th className="p-3 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                          {branchEmps.map(emp => (
                            <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                              <td className="p-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-black flex-shrink-0">
                                    {emp.photo ? (
                                      <img src={emp.photo} alt={emp.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <span>👤</span>
                                    )}
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-900 dark:text-white block">{emp.name}</span>
                                    <span className="text-[10px] text-slate-400 font-mono">📅 Joined: {emp.joinDate || '2023-01-15'}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="font-bold text-slate-800 dark:text-slate-200">{emp.role}</div>
                                <div className="text-[10px] text-slate-400">{emp.counterNo || 'General Support'}</div>
                              </td>
                              <td className="p-3">
                                {emp.canLogin === false ? (
                                  <span className="text-[10px] text-slate-400 font-medium">🚫 No Login Access</span>
                                ) : (
                                  <div>
                                    <div className="font-mono text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                                      @{emp.username || 'unassigned'}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                        ••••••••
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="p-3 font-mono">
                                <div className="text-slate-700 dark:text-slate-300">{emp.cnic || 'N/A'}</div>
                                <div className="text-[10px] text-slate-400">{emp.phone}</div>
                              </td>
                              <td className="p-3 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                {formatMoney(emp.salary || 0, settings)}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {/* Print ID Card Button is always viewable */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedStaffForIdCard(emp);
                                      setShowStaffIdCardModal(true);
                                    }}
                                    className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 cursor-pointer shadow-sm hover:scale-105 transition-all"
                                    title="Print ID Card / شناختی کارڈ"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                  </button>

                                  {((user?.portalType === 'admin') ? (emp.agencyId === 'central' || !emp.agencyId) : (emp.agencyId === user?.agencyId)) ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditStaff(emp)}
                                        className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 cursor-pointer shadow-sm hover:scale-105 transition-all"
                                        title="Edit Staff / ملازم تبدیل کریں"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteStaff(emp.id, emp.name)}
                                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-600 dark:text-rose-400 border border-rose-500/30 cursor-pointer shadow-sm hover:scale-105 transition-all"
                                        title="Delete Staff / برطرف کریں"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSalaryModal({ open: true, emp });
                                          setSalaryMonth(new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }));
                                          setSalaryBonus('0');
                                          setSalaryDeduction('0');
                                          setSalaryNotes('');
                                        }}
                                        className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer shadow-sm hover:scale-105 transition-all"
                                        title="Disburse Salary / تنخواہ ادا کریں"
                                      >
                                        <Banknote className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 font-bold text-[10px] border border-slate-200 dark:border-slate-700">
                                      🔒 Branch Controlled
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                          {branchEmps.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-6 text-center text-slate-400">
                                No staff assigned to this branch yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* SUBTAB 2: REMITTANCE SLIPS */}
                  {partnerDossierTab === 'financials' && (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold">
                          <tr>
                            <th className="p-3 text-start">Voucher / Ref</th>
                            <th className="p-3 text-start">Deposit Date</th>
                            <th className="p-3 text-start">Method / Bank</th>
                            <th className="p-3 text-end">Amount Remitted</th>
                            <th className="p-3 text-center">Verification Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                          {branchRemittances.map(dep => (
                            <tr key={dep.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                              <td className="p-3 font-mono font-bold text-slate-900 dark:text-white">
                                {dep.depositNo}
                                {dep.transactionRef && (
                                  <div className="text-[10px] text-slate-400 font-normal">Ref: {dep.transactionRef}</div>
                                )}
                              </td>
                              <td className="p-3 text-slate-600 dark:text-slate-400">
                                {dep.depositDate.split('T')[0]}
                              </td>
                              <td className="p-3">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  dep.paymentMethod === 'bank_transfer'
                                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {dep.paymentMethod === 'bank_transfer' ? `🏦 ${dep.bankName || 'Bank'}` : '💵 Cash Handover'}
                                </span>
                              </td>
                              <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400">
                                {formatMoney(dep.amount, settings)}
                              </td>
                              <td className="p-3 text-center">
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{dep.status.toUpperCase()} ({dep.verifiedBy?.split(' ')[0]})</span>
                                </span>
                              </td>
                            </tr>
                          ))}
                          {branchRemittances.length === 0 && (
                            <tr>
                              <td colSpan={5} className="p-6 text-center text-slate-400">
                                No remittance records found for this branch.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50 dark:bg-slate-950">
              <button
                onClick={() => setInspectedPartner(null)}
                className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-xs text-slate-800 dark:text-white transition-colors cursor-pointer"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: DISBURSE SALARY (تنخواہ واؤچر جاری کریں)                           */}
      {/* ========================================================================= */}
      {salaryModal.open && salaryModal.emp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Disburse Salary / تنخواہ ادائیگی
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {salaryModal.emp.name} ({salaryModal.emp.role}) • {salaryModal.emp.agencyName || 'GSK Agency'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSalaryModal({ open: false, emp: null })}
                className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleDisburseSalary} className="p-5 space-y-4">
              {/* Employee Summary Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-sm">
                    {salaryModal.emp.photo ? (
                      <img src={salaryModal.emp.photo} alt="" className="w-full h-full object-cover rounded-xl" />
                    ) : (
                      <span>👤</span>
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-xs">{salaryModal.emp.name}</div>
                    <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">🪪 {salaryModal.emp.cnic || 'No CNIC'}</div>
                  </div>
                </div>
                <div className="text-end">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Base Salary</span>
                  <span className="text-sm font-black font-mono text-emerald-600 dark:text-emerald-400">
                    {formatMoney(salaryModal.emp.salary || 0, settings)}
                  </span>
                </div>
              </div>

              {/* Month Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Salary Month / تنخواہ کا مہینہ
                </label>
                <select
                  value={salaryMonth}
                  onChange={e => setSalaryMonth(e.target.value)}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                >
                  {salaryMonthOptions.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* Bonus and Deductions */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Bonus / الاؤنس ({settings.currencySymbol || 'Rs'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={salaryBonus}
                    onChange={e => setSalaryBonus(e.target.value)}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Deductions / کٹوتی ({settings.currencySymbol || 'Rs'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={salaryDeduction}
                    onChange={e => setSalaryDeduction(e.target.value)}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-rose-500"
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Method / ادائیگی کا ذریعہ
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSalaryMethod('cash')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      salaryMethod === 'cash'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                    <span>Cash Drawer (نقدی)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSalaryMethod('bank_transfer')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      salaryMethod === 'bank_transfer'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Bank Transfer (بینک)</span>
                  </button>
                </div>
              </div>

              {/* Net Payable Highlight */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                <span className="text-xs font-black text-emerald-900 dark:text-emerald-300">
                  Total Net Disbursed / کل قابل ادائیگی:
                </span>
                <span className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {formatMoney(Math.max(0, (salaryModal.emp.salary || 0) + (parseFloat(salaryBonus) || 0) - (parseFloat(salaryDeduction) || 0)), settings)}
                </span>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Notes / ضروری تفصیل
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cleared full salary on 1st of month"
                  value={salaryNotes}
                  onChange={e => setSalaryNotes(e.target.value)}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                ⚡ <strong>Auto-Ledger:</strong> This transaction will automatically create an expense entry under <code>Staff Payroll</code> for <strong>{salaryModal.emp.agencyName || 'GSK Agency'}</strong>, updating partner net profit shares.
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSalaryModal({ open: false, emp: null })}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
                >
                  Confirm & Disburse / تصدیق کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: PRINTABLE SALARY VOUCHER / PAYSLIP                              */}
      {/* ========================================================================= */}
      {activeSalaryVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden print:m-0 print:border-none print:shadow-none">
            {/* Action Bar */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950 print:hidden">
              <span className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Salary Payment Voucher Issued</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Slip</span>
                </button>
                <button
                  onClick={() => setActiveSalaryVoucher(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Payslip Body */}
            <div className="p-6 space-y-5 text-slate-900 dark:text-white text-xs">
              {/* Slip Header */}
              <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-4">
                <h2 className="text-base font-black uppercase tracking-wider">{activeSalaryVoucher.agencyName}</h2>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">STAFF SALARY DISBURSEMENT VOUCHER</div>
                <div className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  Voucher #{activeSalaryVoucher.voucherNo} • {new Date(activeSalaryVoucher.paidAt).toLocaleDateString()}
                </div>
              </div>

              {/* Employee Data */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Employee Name:</span>
                  <span className="font-black text-sm">{activeSalaryVoucher.employeeName}</span>
                </div>
                <div className="text-end">
                  <span className="text-slate-400 block text-[10px]">CNIC:</span>
                  <span className="font-mono font-bold">{activeSalaryVoucher.employeeCnic || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Designation:</span>
                  <span className="font-bold">{activeSalaryVoucher.employeeRole}</span>
                </div>
                <div className="text-end">
                  <span className="text-slate-400 block text-[10px]">Salary Month:</span>
                  <span className="font-bold text-cyan-600 dark:text-cyan-400">{activeSalaryVoucher.month}</span>
                </div>
              </div>

              {/* Breakdown Table */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Base Salary:</span>
                  <span className="font-mono font-bold">{formatMoney(activeSalaryVoucher.baseSalary, settings)}</span>
                </div>
                {(activeSalaryVoucher.bonus || 0) > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Performance Bonus / Allowance:</span>
                    <span className="font-mono font-bold">+{formatMoney(activeSalaryVoucher.bonus || 0, settings)}</span>
                  </div>
                )}
                {(activeSalaryVoucher.deductions || 0) > 0 && (
                  <div className="flex justify-between text-rose-600 dark:text-rose-400">
                    <span>Deductions / Advances:</span>
                    <span className="font-mono font-bold">-{formatMoney(activeSalaryVoucher.deductions || 0, settings)}</span>
                  </div>
                )}
                <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-black text-sm text-emerald-600 dark:text-emerald-400">
                  <span>Net Disbursed Amount:</span>
                  <span className="font-mono">{formatMoney(activeSalaryVoucher.netPaid, settings)}</span>
                </div>
              </div>

              {/* Payment Details */}
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Method: <strong>{activeSalaryVoucher.paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash Drawer'}</strong></span>
                <span>Authorized By: <strong>{activeSalaryVoucher.paidBy}</strong></span>
              </div>

              {/* Signatures */}
              <div className="pt-8 grid grid-cols-2 gap-6 text-center text-[10px] text-slate-400">
                <div className="border-t border-slate-300 dark:border-slate-700 pt-1">
                  Employee Signature / انگوٹھا
                </div>
                <div className="border-t border-slate-300 dark:border-slate-700 pt-1">
                  Manager / Partner Stamp
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RECEIPT PREVIEW MODAL */}
      {activeReceiptInvoice && (
        <AgencyCashMemoModal
          invoice={activeReceiptInvoice}
          settings={settings}
          onClose={() => setActiveReceiptInvoice(null)}
        />
      )}

      {/* Staff ID & Attendance PVC Card Designer & Printer Modal */}
      <StaffIdCardModal
        employee={selectedStaffForIdCard}
        agency={agencies.find(a => a.id === selectedStaffForIdCard?.agencyId) || agencies.find(a => a.id === staffDirectoryBranchFilter) || agencies[0]}
        allEmployees={employees}
        isOpen={showStaffIdCardModal}
        onClose={() => {
          setShowStaffIdCardModal(false);
          setSelectedStaffForIdCard(null);
        }}
      />

      {/* Official Pharmacy Letterhead Designer & Print Modal */}
      <OfficialLetterheadModal
        agency={agencies.find(a => a.id === staffDirectoryBranchFilter) || agencies[0]}
        isOpen={showLetterheadModal}
        onClose={() => setShowLetterheadModal(false)}
      />

      {/* PRINTABLE A4 ATTENDANCE REGISTER MODAL */}
      {showPrintRegisterModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 my-8 text-slate-900 dark:text-white">
            {/* Modal Controls Bar */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Monthly Staff Attendance Register (A4 Printable Format)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 transition-all hover:scale-105 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Sheet (پرنٹ کریں)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintRegisterModal(false)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Document Paper (White A4 Style) */}
            <div id="attendance-sheet-print" className="bg-white text-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-300 font-sans shadow-sm">
              {/* Document Official Header */}
              <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-slate-950">
                  {attendanceBranchFilter === 'central'
                    ? 'PHARMIGO CENTRAL DISTRIBUTION & LOGISTICS'
                    : (agencies.find(a => a.id === attendanceBranchFilter)?.name.toUpperCase() || 'PHARMIGO PHARMACEUTICAL ENTERPRISE NETWORK')}
                </h1>
                <p className="text-xs text-slate-600 uppercase tracking-widest mt-0.5 font-bold">
                  {attendanceBranchFilter === 'central'
                    ? 'CENTRAL HQ ADMINISTRATION & FRANCHISE CONTROLLER • BALOCHISTAN & SINDH'
                    : `REGIONAL PHARMACEUTICAL DEPOT • ${agencies.find(a => a.id === attendanceBranchFilter)?.city.toUpperCase() || 'PAKISTAN'}`}
                </p>
                <div className="mt-2.5 py-1 px-4 bg-slate-900 text-white font-black text-xs sm:text-sm tracking-wide rounded-md inline-block uppercase">
                  MONTHLY STAFF ATTENDANCE REGISTER / اسٹاف حاضری رجسٹر
                </div>
              </div>

              {/* Meta Info Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border border-slate-300 p-3 rounded-lg bg-slate-50 mb-4 font-mono">
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-sans">Branch / Agency:</span>
                  <strong className="text-slate-900 font-bold">
                    {attendanceBranchFilter === 'central'
                      ? 'Central HQ Administration'
                      : (agencies.find(a => a.id === attendanceBranchFilter)?.name || 'All Consolidated Branches')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-sans">Month / Year:</span>
                  <strong className="text-slate-900 font-bold">{attendanceMonth}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-sans">Total Staff Count:</span>
                  <strong className="text-slate-900 font-bold">{reportAttendanceStaff.length} Employees</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-sans">Printed Date:</span>
                  <strong className="text-slate-900 font-bold">{new Date().toLocaleDateString('en-GB')}</strong>
                </div>
              </div>

              {/* Attendance Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-start text-[11px] border border-slate-300 border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                      <th className="border border-slate-300 p-2 text-center w-10">S#</th>
                      <th className="border border-slate-300 p-2 text-start">Employee Name & Role</th>
                      <th className="border border-slate-300 p-2 text-start">CNIC / Mobile</th>
                      <th className="border border-slate-300 p-2 text-center">Present (حاضر)</th>
                      <th className="border border-slate-300 p-2 text-center">Absent (غیر حاضر)</th>
                      <th className="border border-slate-300 p-2 text-center">Late (لیٹ)</th>
                      <th className="border border-slate-300 p-2 text-center">Leave (رخصت)</th>
                      <th className="border border-slate-300 p-2 text-center">Total Days</th>
                      <th className="border border-slate-300 p-2 text-center">Att %</th>
                      <th className="border border-slate-300 p-2 text-center w-28">Employee Signature</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reportAttendanceStaff.map((emp, idx) => {
                      const st = monthlyAttendanceMap[emp.id] || { present: 0, absent: 0, late: 0, leave: 0, total: 0, percent: 0 };
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50">
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold">{idx + 1}</td>
                          <td className="border border-slate-300 p-2">
                            <div className="font-bold text-slate-950">{emp.name}</div>
                            <div className="text-[10px] text-slate-500">{emp.role} ({emp.counterNo || 'Counter 1'})</div>
                          </td>
                          <td className="border border-slate-300 p-2 font-mono text-[10px]">
                            <div>{emp.cnic || '54400-0000000-0'}</div>
                            <div className="text-slate-500">{emp.phone}</div>
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold text-emerald-700 bg-emerald-50/50">
                            {st.present}
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold text-rose-700 bg-rose-50/50">
                            {st.absent}
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold text-amber-700">
                            {st.late}
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold text-cyan-700">
                            {st.leave}
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                            {st.total}
                          </td>
                          <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                            {st.percent}%
                          </td>
                          <td className="border border-slate-300 p-2 text-center">
                            <div className="h-6 border-b border-dashed border-slate-300"></div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold border-t-2 border-slate-900 text-slate-900">
                      <td colSpan={3} className="border border-slate-300 p-2 text-end uppercase">Cumulative Totals:</td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold text-emerald-800">
                        {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.present || 0), 0)}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold text-rose-800">
                        {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.absent || 0), 0)}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold text-amber-800">
                        {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.late || 0), 0)}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold text-cyan-800">
                        {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.leave || 0), 0)}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                        {reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.total || 0), 0)}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                        {reportAttendanceStaff.length > 0
                          ? Math.round(reportAttendanceStaff.reduce((sum, emp) => sum + (monthlyAttendanceMap[emp.id]?.percent || 0), 0) / reportAttendanceStaff.length)
                          : 0}%
                      </td>
                      <td className="border border-slate-300 p-2 text-center text-[10px] text-slate-400">AUDIT VERIFIED</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Signatures & Approvals Section */}
              <div className="pt-10 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-bold">
                    Prepared By (HR / Accountant)
                  </div>
                  <div className="text-[10px] text-slate-400">Sign & Date</div>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-bold">
                    Verified By (Branch In-charge)
                  </div>
                  <div className="text-[10px] text-slate-400">Branch Stamp & Sign</div>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-bold">
                    Approved By (Super Admin HQ)
                  </div>
                  <div className="text-[10px] text-slate-400">Official Seal & Signature</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Round 15 (D3): staff delete confirmation (in-app, not window.confirm) */}
      <ConfirmModal
        open={!!deleteStaffTarget}
        title="Staff Remove Karen?"
        message={deleteStaffTarget ? <>Kya aap waqai <strong>{deleteStaffTarget.name}</strong> ko remove karna chahte hain? Is staff ka account, payroll slips aur attendance record delete ho jayega. Ye action wapas nahi hoga.</> : ''}
        confirmLabel="Remove Staff"
        cancelLabel="Cancel"
        onConfirm={confirmDeleteStaff}
        onCancel={() => setDeleteStaffTarget(null)}
      />

      {/* Round 15 (D3): PIN set modal — masked fields, hash persisted via setEmployeePin */}
      <ModalShell
        open={!!pinModal}
        onClose={() => setPinModal(null)}
        title={pinModal ? `PIN Set Karen — ${pinModal.emp.name}` : 'PIN Set Karen'}
        subtitle="Cashier PIN-pad login ke liye 4-6 digit PIN"
        maxWidthClass="max-w-sm"
        zIndexClass="z-[110]"
      >
        {pinModal && (
          <div className="px-5 sm:px-6 py-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Naya PIN (4-6 digits)</label>
              <div className="relative">
                <input
                  type={pinModal.showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={pinModal.pin}
                  onChange={e => setPinModal({ ...pinModal, pin: e.target.value.replace(/\D/g, ''), error: '' })}
                  placeholder="••••"
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm tracking-[0.3em] focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setPinModal({ ...pinModal, showPin: !pinModal.showPin })}
                  className="absolute inset-y-0 end-2 my-auto p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={pinModal.showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {pinModal.showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">PIN Dobara Likhen (Confirm)</label>
              <input
                type={pinModal.showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pinModal.confirmPin}
                onChange={e => setPinModal({ ...pinModal, confirmPin: e.target.value.replace(/\D/g, ''), error: '' })}
                placeholder="••••"
                className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm tracking-[0.3em] focus:ring-1 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            {pinModal.error && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[11px] font-bold">{pinModal.error}</div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPinModal(null)} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={submitPinModal} className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer shadow-sm shadow-emerald-500/20">PIN Save Karen</button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
