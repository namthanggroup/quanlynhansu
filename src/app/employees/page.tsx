'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { toggleSortState, type SortState } from '@/lib/table-sort';
import DateInput from '@/components/ui/DateInput';
import CccdHistoryPopupModal, { CccdHistoryMatch } from '@/components/CccdHistoryPopupModal';
import { cachedFetchJson, clearClientCache, peekClientCache } from '@/lib/client-cache';
import { formatVNDate } from '@/lib/date-format';
import {
  STAFF_SUB_GROUP_OPTIONS,
  DEFAULT_WORK_AREA_SUGGESTIONS,
  deriveBaseStaffGroup,
  formatStaffSubGroupLabel,
  getDepartmentsForStaffSubGroup,
} from '@/lib/db-value-map';
import { Users, Plus, Search, Download, Upload, Eye, AlertCircle, FileSpreadsheet, ShieldAlert, FileText, Clock, History, MapPin, ChevronDown, Building2, UserPlus, CheckCircle2, X } from 'lucide-react';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const CCCD_ISSUED_BY_OPTIONS = [
  {
    value: 'Cục Cảnh Sát ĐKQL cư trú và DLQG về dân cư',
    label: 'Cục Cảnh Sát ĐKQL cư trú và DLQG về dân cư',
  },
  {
    value: 'Cục Cảnh Sát quản lý hành chính về trật tự xã hội',
    label: 'Cục Cảnh Sát quản lý hành chính về trật tự xã hội',
  },
  {
    value: 'Bộ Công An',
    label: 'Bộ Công An',
  },
];

function createEmptyOnboardingForm(branchId = '') {
  return {
    fullName: '',
    dob: '',
    gender: 'Nam',
    ethnicity: '',
    religion: '',
    nationality: '',
    phone: '',
    email: '',
    addressPermanent: '',
    addressCurrent: '',
    cccdNumber: '',
    cccdDate: '',
    cccdPlace: '',
    cccdExpiry: '',
    driverLicenseNumber: '',
    driverLicenseClass: '',
    driverLicenseDate: '',
    driverLicenseExpiry: '',
    educationLevel: '',
    trainingLevel: '',
    trainingPlace: '',
    graduationYear: '',
    graduationType: '',
    maritalStatus: '',
    branchId,
    staffGroup: 'DRIVER',
    staffSubGroup: 'LÁI XE TAXI ĐIỆN',
    departmentId: '',
    positionId: '',
    jobTitleId: '',
    workArea: '',
    joinDate: new Date().toISOString().split('T')[0],
  };
}

const DEFAULT_EMP_PAGE_URL = '/api/employees?paginated=true&page=1&pageSize=50&sortBy=employeeCode&sortDir=desc&search=';

export default function EmployeesPage() {
  const router = useRouter();
  const { showToast, showAlert } = useConfirm();
  const initialPageData = peekClientCache(DEFAULT_EMP_PAGE_URL);
  const [employees, setEmployees] = useState<any[]>(() => (Array.isArray(initialPageData?.items) ? initialPageData.items : []));
  const [totalEmployees, setTotalEmployees] = useState<number>(() => (typeof initialPageData?.total === 'number' ? initialPageData.total : 0));
  const [loading, setLoading] = useState<boolean>(() => !initialPageData);
  const [departments, setDepartments] = useState<any[]>(() => peekClientCache('/api/catalogs?type=DEPARTMENT') || []);
  const [positions, setPositions] = useState<any[]>(() => peekClientCache('/api/catalogs?type=POSITION') || []);
  const [jobTitles, setJobTitles] = useState<any[]>(() => peekClientCache('/api/catalogs?type=JOB_TITLE') || []);
  const [branches, setBranches] = useState<any[]>(() => peekClientCache('/api/branches') || []);
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedStaffGroup, setSelectedStaffGroup] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [sort, setSort] = useState<SortState>({ key: 'employeeCode', dir: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [showModal, setShowModal] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState<'JOB' | 'PERSONAL' | 'DOCS' | 'EDUCATION'>('JOB');
  const [nextEmployeeCode, setNextEmployeeCode] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [formData, setFormData] = useState(() => createEmptyOnboardingForm(''));
  const [cccdCheckData, setCccdCheckData] = useState<{
    cccdNumber: string;
    hasActiveBlocking: boolean;
    matches: CccdHistoryMatch[];
  } | null>(null);
  const [showCccdPopup, setShowCccdPopup] = useState(false);
  const [acknowledgedCccd, setAcknowledgedCccd] = useState('');
  const [pendingSubmitAfterConfirm, setPendingSubmitAfterConfirm] = useState(false);
  const [exportMenuAnchor, setExportMenuAnchor] = useState<{
    empId: string;
    top: number;
    right: number;
  } | null>(null);
  const [postOnboardEmployee, setPostOnboardEmployee] = useState<any | null>(null);
  const [postOnboardAccountState, setPostOnboardAccountState] = useState<{
    loading: boolean;
    creating: boolean;
    exists: boolean;
    statusMessage: string;
  }>({
    loading: false,
    creating: false,
    exists: false,
    statusMessage: '',
  });
  const [isDirector, setIsDirector] = useState<boolean>(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(
      me?.user &&
        !me.user.isSystemAdmin &&
        (me.user.roleInCompany === 'DIRECTOR' || me.user.roleInCompany === 'SUPERVISORY_BOARD')
    );
  });

  const buildFilterQuery = (includePagination: boolean, targetPage = currentPage) => {
    const params = new URLSearchParams();
    if (includePagination) {
      params.set('paginated', 'true');
      params.set('page', String(targetPage));
      params.set('pageSize', String(pageSize));
      params.set('sortBy', sort.key);
      params.set('sortDir', sort.dir);
    }
    params.set('search', search);
    if (selectedBranch) params.set('branchId', selectedBranch);
    if (selectedStaffGroup) params.set('staffGroupFilter', selectedStaffGroup);
    if (selectedDept) params.set('departmentId', selectedDept);
    if (selectedStatus) params.set('status', selectedStatus);
    return `/api/employees?${params.toString()}`;
  };

  const fetchEmployees = async (forceRefresh = false, targetPage = currentPage) => {
    const url = buildFilterQuery(true, targetPage);

    const cached = !forceRefresh ? peekClientCache(url) : undefined;
    if (cached && Array.isArray(cached.items)) {
      setEmployees(cached.items);
      setTotalEmployees(typeof cached.total === 'number' ? cached.total : cached.items.length);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const data = await cachedFetchJson(url, 30000, forceRefresh);
      if (data?.error === 'Phiên đăng nhập đã hết hạn') {
        router.replace('/login');
        return;
      }
      if (data && Array.isArray(data.items)) {
        setEmployees(data.items);
        setTotalEmployees(typeof data.total === 'number' ? data.total : data.items.length);
      } else if (Array.isArray(data)) {
        setEmployees(data);
        setTotalEmployees(data.length);
      } else {
        setEmployees([]);
        setTotalEmployees(0);
      }
    } catch {
      if (!cached) {
        setEmployees([]);
        setTotalEmployees(0);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      cachedFetchJson('/api/catalogs?type=DEPARTMENT', 60000),
      cachedFetchJson('/api/catalogs?type=POSITION', 60000),
      cachedFetchJson('/api/catalogs?type=JOB_TITLE', 60000),
      cachedFetchJson('/api/branches', 60000),
      cachedFetchJson('/api/auth/me', 60000),
    ])
      .then(([departmentData, positionData, jobTitleData, branchData, meData]) => {
        setDepartments(Array.isArray(departmentData) ? departmentData : []);
        setPositions(Array.isArray(positionData) ? positionData : []);
        setJobTitles(Array.isArray(jobTitleData) ? jobTitleData : []);
        setBranches(Array.isArray(branchData) ? branchData : []);
        setIsDirector(
          Boolean(
            meData?.user &&
              !meData.user.isSystemAdmin &&
              (meData.user.roleInCompany === 'DIRECTOR' || meData.user.roleInCompany === 'SUPERVISORY_BOARD')
          )
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchEmployees(false, currentPage);
  }, [search, selectedBranch, selectedStaffGroup, selectedDept, selectedStatus, sort.key, sort.dir, currentPage, pageSize]);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const phongDieuHanhId = useMemo(
    () => departments.find((d) => String(d.name || '').trim().toLowerCase() === 'phòng điều hành')?.id || '',
    [departments]
  );

  const positionsForSelectedDept = useMemo(() => {
    const deptId = formData.departmentId;
    if (!deptId) return [];
    const dept = departments.find((d) => d.id === deptId);
    const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
    return positions.filter((pos) => {
      if (deptPosSet.has(pos.id)) return true;
      if (pos.parentId === deptId) return true;
      if (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(deptId)) return true;
      return false;
    });
  }, [formData.departmentId, departments, positions]);

  const jobTitlesForSelectedDept = useMemo(() => {
    const deptId = formData.departmentId;
    if (!deptId) return [];
    const dept = departments.find((d) => d.id === deptId);
    const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
    return jobTitles.filter((job) => {
      if (deptJobSet.has(job.id)) return true;
      if (job.parentId === deptId) return true;
      if (Array.isArray(job.departmentIds) && job.departmentIds.includes(deptId)) return true;
      return false;
    });
  }, [formData.departmentId, departments, jobTitles]);

  const workAreaSuggestions = useMemo(() => {
    const branchNames = branches.map((b) => String(b?.name || '').trim()).filter(Boolean);
    return Array.from(new Set([...DEFAULT_WORK_AREA_SUGGESTIONS, ...branchNames]));
  }, [branches]);

  // Server đã phân trang và sắp xếp sẵn đúng 50 dòng cho trang hiện tại
  const paginatedEmployees = employees;

  const departmentsForSelectedSubGroup = useMemo(
    () => getDepartmentsForStaffSubGroup(departments, formData.staffSubGroup),
    [departments, formData.staffSubGroup]
  );

  const resolveDeptCascade = (
    targetDeptId: string,
    currentPosId = '',
    currentJobId = ''
  ): { departmentId: string; positionId: string; jobTitleId: string } => {
    if (!targetDeptId) {
      return { departmentId: '', positionId: '', jobTitleId: '' };
    }
    const dept = departments.find((d) => d.id === targetDeptId);
    const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
    const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
    const allowedPositions = positions.filter(
      (pos) =>
        deptPosSet.has(pos.id) ||
        pos.parentId === targetDeptId ||
        (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(targetDeptId))
    );
    const allowedJobs = jobTitles.filter(
      (job) =>
        deptJobSet.has(job.id) ||
        job.parentId === targetDeptId ||
        (Array.isArray(job.departmentIds) && job.departmentIds.includes(targetDeptId))
    );
    const keepPos = Boolean(currentPosId) && allowedPositions.some((pos) => pos.id === currentPosId);
    const keepJob = Boolean(currentJobId) && allowedJobs.some((job) => job.id === currentJobId);
    return {
      departmentId: targetDeptId,
      positionId: keepPos ? currentPosId : allowedPositions.length === 1 ? allowedPositions[0].id : '',
      jobTitleId: keepJob ? currentJobId : allowedJobs.length === 1 ? allowedJobs[0].id : '',
    };
  };

  const openOnboardingModal = async () => {
    setFormError('');
    setActiveModalTab('JOB');
    setCccdCheckData(null);
    setShowCccdPopup(false);
    setAcknowledgedCccd('');
    setPendingSubmitAfterConfirm(false);
    const defaultBranchId = branches.length === 1 ? branches[0].id : selectedBranch || '';
    const freshForm = createEmptyOnboardingForm(defaultBranchId);
    const defaultAllowedDepts = getDepartmentsForStaffSubGroup(departments, freshForm.staffSubGroup);
    const autoDeptId = defaultAllowedDepts.length === 1 ? defaultAllowedDepts[0].id : '';
    const cascaded = resolveDeptCascade(autoDeptId);
    setFormData({
      ...freshForm,
      ...cascaded,
    });
    setNextEmployeeCode(defaultBranchId ? 'Đang tạo mã...' : 'Chọn chi nhánh để tạo mã');
    setShowModal(true);

    if (defaultBranchId) await fetchNextEmployeeCode(defaultBranchId, freshForm.staffGroup);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || isDirector || branches.length === 0) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('prefillCandidate') !== '1') return;

    const candName = (sp.get('fullName') || '').trim();
    const candPhone = (sp.get('phone') || '').trim();
    const candBranchId = (sp.get('branchId') || '').trim();
    const candWorkArea = (sp.get('workArea') || '').trim();

    window.history.replaceState({}, '', '/employees');

    const validBranch = branches.find((b) => b.id === candBranchId);
    const targetBranchId = validBranch
      ? validBranch.id
      : branches.length === 1
      ? branches[0].id
      : selectedBranch || '';

    const freshForm = createEmptyOnboardingForm(targetBranchId);
    const defaultAllowedDepts = getDepartmentsForStaffSubGroup(departments, freshForm.staffSubGroup);
    const autoDeptId = defaultAllowedDepts.length === 1 ? defaultAllowedDepts[0].id : '';
    const cascaded = resolveDeptCascade(autoDeptId);

    setFormError('');
    setActiveModalTab('JOB');
    setCccdCheckData(null);
    setShowCccdPopup(false);
    setAcknowledgedCccd('');
    setPendingSubmitAfterConfirm(false);
    setFormData({
      ...freshForm,
      ...cascaded,
      fullName: candName,
      phone: candPhone,
      workArea: candWorkArea || validBranch?.name || freshForm.workArea,
    });
    setNextEmployeeCode(targetBranchId ? 'Đang tạo mã...' : 'Chọn chi nhánh để tạo mã');
    setShowModal(true);
    if (targetBranchId) {
      fetchNextEmployeeCode(targetBranchId, freshForm.staffGroup);
    }
  }, [branches, departments, isDirector]);

  const prefillOnboardingFromMatch = (match?: CccdHistoryMatch | null) => {
    if (!match) return;
    setFormData((prev) => ({
      ...prev,
      fullName: prev.fullName.trim() || match.fullName || '',
      dob: prev.dob.trim() || match.dob || '',
      gender: match.gender || prev.gender || 'Nam',
      phone: prev.phone.trim() || match.phone || '',
      email: prev.email.trim() || match.email || '',
      ethnicity: prev.ethnicity.trim() || match.ethnicity || '',
      religion: prev.religion.trim() || match.religion || '',
      nationality: prev.nationality.trim() || match.nationality || '',
      maritalStatus: prev.maritalStatus || match.maritalStatus || '',
      addressPermanent: prev.addressPermanent.trim() || match.addressPermanent || '',
      addressCurrent: prev.addressCurrent.trim() || match.addressCurrent || '',
      cccdDate: prev.cccdDate.trim() || match.cccdDate || '',
      cccdPlace: prev.cccdPlace.trim() || match.cccdPlace || '',
      cccdExpiry: prev.cccdExpiry.trim() || match.cccdExpiry || '',
      driverLicenseNumber: prev.driverLicenseNumber.trim() || match.driverLicenseNumber || '',
      driverLicenseClass: prev.driverLicenseClass.trim() || match.driverLicenseClass || '',
      driverLicenseDate: prev.driverLicenseDate.trim() || match.driverLicenseDate || '',
      driverLicenseExpiry: prev.driverLicenseExpiry.trim() || match.driverLicenseExpiry || '',
      educationLevel: prev.educationLevel.trim() || match.educationLevel || '',
      trainingLevel: prev.trainingLevel.trim() || match.trainingLevel || '',
      trainingPlace: prev.trainingPlace.trim() || match.trainingPlace || '',
      graduationYear: prev.graduationYear || (match.graduationYear != null ? String(match.graduationYear) : ''),
      graduationType: prev.graduationType.trim() || match.graduationType || '',
    }));
  };

  useEffect(() => {
    if (!showModal) return;
    const trimmed = formData.cccdNumber.trim();
    if (trimmed.length < 9) {
      setCccdCheckData(null);
      return;
    }
    const ackKey = `${trimmed}:${formData.staffGroup}`;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/employees?checkCccd=${encodeURIComponent(trimmed)}&targetStaffGroup=${encodeURIComponent(
            formData.staffGroup
          )}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.matches) && data.matches.length > 0) {
          setCccdCheckData(data);
          if (acknowledgedCccd !== ackKey) {
            setShowCccdPopup(true);
          }
        } else {
          setCccdCheckData(null);
        }
      } catch {}
    }, 350);
    return () => clearTimeout(timer);
  }, [formData.cccdNumber, formData.staffGroup, showModal, acknowledgedCccd]);

  const fetchNextEmployeeCode = async (branchId: string, staffGroup: string = formData.staffGroup) => {
    if (!branchId) {
      setNextEmployeeCode('Chọn chi nhánh để tạo mã');
      return;
    }
    setNextEmployeeCode('Đang tạo mã...');
    try {
      const res = await fetch(
        `/api/employees?nextCode=true&branchId=${encodeURIComponent(branchId)}&staffGroup=${encodeURIComponent(staffGroup)}`
      );
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lấy mã nhân viên');
      setNextEmployeeCode(data.employeeCode);
    } catch (error) {
      setNextEmployeeCode('');
      setFormError(error instanceof Error ? error.message : 'Không thể lấy mã nhân viên');
    }
  };

  const checkPostOnboardContractAccount = async (empId: string) => {
    if (!empId) return;
    setPostOnboardAccountState({
      loading: true,
      creating: false,
      exists: false,
      statusMessage: '',
    });
    try {
      const res = await fetch(`/api/employees/${empId}/contract-account`, { cache: 'no-store' });
      if (res.ok) {
        const result = await res.json();
        setPostOnboardAccountState({
          loading: false,
          creating: false,
          exists: Boolean(result?.exists),
          statusMessage: result?.exists
            ? `Nhân viên ${result?.employeeCode || ''} đã có tài khoản bên hệ thống Đăng ký Hợp đồng.`
            : '',
        });
        return;
      }
    } catch {
      // ignore transient check failure
    }
    setPostOnboardAccountState((prev) => ({ ...prev, loading: false }));
  };

  const handleCreatePostOnboardContractAccount = async () => {
    if (!postOnboardEmployee?.id || postOnboardAccountState.creating || postOnboardAccountState.exists) return;
    const msnv = String(postOnboardEmployee.employeeCode || '').trim().toUpperCase();
    setPostOnboardAccountState((prev) => ({ ...prev, creating: true }));
    try {
      const res = await fetch(`/api/employees/${postOnboardEmployee.id}/contract-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const result = await res.json().catch(() => null);

      if (res.status === 201 || (res.ok && result?.success)) {
        const pwd = result?.defaultPassword || result?.account?.mat_khau_khoi_tao || '123123';
        const msg = `Đã tạo tài khoản Hợp đồng thành công (Tên đăng nhập: ${msnv} · Mật khẩu mặc định: ${pwd})`;
        setPostOnboardAccountState({
          loading: false,
          creating: false,
          exists: true,
          statusMessage: msg,
        });
        showToast({
          title: 'Tạo TK ĐK Hợp đồng thành công',
          message: msg,
          variant: 'success',
          durationMs: 7000,
        });
        return;
      }

      if (res.status === 409 || result?.alreadyExists) {
        const msg = `Nhân viên ${msnv} đã có tài khoản Hợp đồng trước đó`;
        setPostOnboardAccountState({
          loading: false,
          creating: false,
          exists: true,
          statusMessage: msg,
        });
        showToast({
          title: 'Đã có TK ĐK Hợp đồng',
          message: msg,
          variant: 'info',
          durationMs: 6000,
        });
        return;
      }

      setPostOnboardAccountState((prev) => ({ ...prev, creating: false }));
      await showAlert({
        title: 'Không thể tạo TK ĐK Hợp đồng',
        message: result?.error || result?.message || 'Không thể kết nối tới hệ thống Đăng ký hợp đồng.',
        variant: 'danger',
      });
    } catch (err: any) {
      setPostOnboardAccountState((prev) => ({ ...prev, creating: false }));
      await showAlert({
        title: 'Lỗi kết nối hệ thống Hợp đồng',
        message: err?.message || 'Không thể kết nối tới hệ thống Đăng ký hợp đồng.',
        variant: 'danger',
      });
    }
  };

  const executeOnboardingSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          employeeCode: nextEmployeeCode.trim().toUpperCase(),
        }),
      });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tiếp nhận nhân viên');

      setShowModal(false);
      setNextEmployeeCode('');
      setFormData(createEmptyOnboardingForm(''));
      setCccdCheckData(null);
      setShowCccdPopup(false);
      setAcknowledgedCccd('');
      setPendingSubmitAfterConfirm(false);
      if (data?.id) {
        setPostOnboardEmployee(data);
        checkPostOnboardContractAccount(data.id);
      }
      clearClientCache('/api/employees');
      clearClientCache('/api/dashboard');
      await fetchEmployees(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Không thể tiếp nhận nhân viên');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formData.branchId || !formData.joinDate) {
      setActiveModalTab('JOB');
      setFormError('Vui lòng chọn Chi nhánh công tác và Ngày nhập lên app.');
      return;
    }

    if (!formData.workArea.trim()) {
      setActiveModalTab('JOB');
      setFormError('Vui lòng nhập Khu vực công tác (bắt buộc khi thêm mới nhân viên).');
      return;
    }

    if (!nextEmployeeCode.trim()) {
      setActiveModalTab('JOB');
      setFormError('Vui lòng nhập Mã nhân viên.');
      return;
    }

    if (!formData.fullName.trim()) {
      setActiveModalTab('PERSONAL');
      setFormError('Vui lòng nhập Họ và tên nhân viên.');
      return;
    }

    const trimmedPhone = formData.phone.trim();
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 8) {
      setActiveModalTab('PERSONAL');
      setFormError('Vui lòng nhập Số điện thoại hợp lệ của nhân viên (bắt buộc khi tạo mới).');
      return;
    }

    if (!formData.cccdNumber.trim() || !formData.cccdDate.trim() || !formData.cccdPlace.trim()) {
      setActiveModalTab('DOCS');
      setFormError('Vui lòng nhập đầy đủ Số CCCD, Ngày cấp CCCD và Nơi cấp CCCD (bắt buộc với tất cả nhân viên).');
      return;
    }

    if (formData.staffGroup === 'DRIVER') {
      const missingCccd = !formData.cccdExpiry.trim();
      const missingGplx =
        !formData.driverLicenseNumber.trim() ||
        !formData.driverLicenseClass.trim() ||
        !formData.driverLicenseDate.trim() ||
        !formData.driverLicenseExpiry.trim();

      if (missingCccd || missingGplx) {
        setActiveModalTab('DOCS');
        setFormError(
          'Đối với Khối Lái xe (Tài xế), bắt buộc phải nhập thêm Ngày hết hạn CCCD và đầy đủ thông tin Mục V. Giấy phép Lái xe (GPLX).'
        );
        return;
      }
    }

    const trimmedCccd = formData.cccdNumber.trim();
    const ackKey = `${trimmedCccd}:${formData.staffGroup}`;
    let currentCheck = null as typeof cccdCheckData;
    try {
      const checkRes = await fetch(
        `/api/employees?checkCccd=${encodeURIComponent(trimmedCccd)}&targetStaffGroup=${encodeURIComponent(
          formData.staffGroup
        )}`
      );
      if (checkRes.ok) {
        const checkJson = await checkRes.json();
        if (Array.isArray(checkJson?.matches) && checkJson.matches.length > 0) {
          currentCheck = checkJson;
          setCccdCheckData(checkJson);
        }
      }
    } catch {
      currentCheck = cccdCheckData && cccdCheckData.cccdNumber === trimmedCccd ? cccdCheckData : null;
    }

    if (currentCheck && currentCheck.matches.length > 0) {
      if (currentCheck.hasActiveBlocking) {
        setShowCccdPopup(true);
        return;
      }
      if (acknowledgedCccd !== ackKey) {
        setPendingSubmitAfterConfirm(true);
        setShowCccdPopup(true);
        return;
      }
    }

    await executeOnboardingSubmit();
  };

  const handleExportExcel = async () => {
    if (totalEmployees === 0 || exportingExcel) return;
    setExportingExcel(true);
    try {
      const res = await fetch('/api/employees/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filters: {
            search,
            branchId: selectedBranch,
            staffGroupFilter: selectedStaffGroup,
            departmentId: selectedDept,
            status: selectedStatus,
          },
        }),
      });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Không thể xuất file Excel');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      a.href = url;
      a.download = `Danh_Sach_Nhan_Vien_${dd}-${mm}-${yyyy}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Lỗi khi xuất file Excel');
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-5 h-5 sm:w-6 sm:h-6 text-[#689f38] shrink-0" />
            <span>Quản lý Hồ sơ Nhân viên</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel || loading || totalEmployees === 0}
            className="w-full sm:w-auto bg-white hover:bg-[#f1f8e9] text-[#33691e] border border-[#8BC34A] font-semibold px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#558b2f]" />
            {exportingExcel ? 'Đang xuất Excel...' : `Xuất Excel (${totalEmployees})`}
          </button>
          {!isDirector && (
            <button
              onClick={openOnboardingModal}
              className="w-full sm:w-auto bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tiếp nhận Nhân viên mới
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <SearchBar
            value={search}
            onSearch={(val) => {
              setSearch(val);
              setCurrentPage(1);
            }}
            placeholder="Tìm theo Tên, Mã NV, CCCD, SĐT..."
            className="w-full lg:w-96 shrink-0"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex xl:flex-wrap items-center gap-2.5 flex-1 w-full">
            {branches.length > 1 && (
              <div className="w-full xl:w-52">
                <SearchableSelect
                  value={selectedBranch}
                  onChange={(val) => {
                    setSelectedBranch(val);
                    setCurrentPage(1);
                  }}
                  placeholder="-- Tất cả Chi nhánh --"
                  options={[
                    { value: '', label: '-- Tất cả Chi nhánh --' },
                    ...branches.map((b) => ({
                      value: b.id,
                      label: `Chi nhánh ${b.name} (${b.code})`,
                    })),
                  ]}
                />
              </div>
            )}

            <div className="w-full xl:w-56">
              <SearchableSelect
                value={selectedStaffGroup}
                onChange={(val) => {
                  setSelectedStaffGroup(val);
                  setCurrentPage(1);
                }}
                placeholder="-- Tất cả Khối nhân sự --"
                options={[
                  { value: '', label: '-- Tất cả Khối nhân sự --' },
                  { value: 'DRIVER', label: 'Tất cả Khối Lái xe' },
                  { value: 'OFFICE', label: 'Tất cả Khối Văn phòng' },
                  ...STAFF_SUB_GROUP_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  })),
                ]}
              />
            </div>

            <div className="w-full xl:w-52">
              <SearchableSelect
                value={selectedDept}
                onChange={(val) => {
                  setSelectedDept(val);
                  setCurrentPage(1);
                }}
                placeholder="-- Tất cả Phòng ban --"
                options={[
                  { value: '', label: '-- Tất cả Phòng ban --' },
                  ...departments.map((d) => ({
                    value: d.id,
                    label: d.name,
                  })),
                ]}
              />
            </div>

            <div className="w-full xl:w-56">
              <SearchableSelect
                value={selectedStatus}
                onChange={(val) => {
                  setSelectedStatus(val);
                  setCurrentPage(1);
                }}
                placeholder="-- Tất cả Trạng thái --"
                options={
                  isDirector
                    ? [
                        { value: '', label: '-- Tất cả Trạng thái --' },
                        { value: 'DEBT_CHECKING', label: 'Đang xác nhận công nợ' },
                        { value: 'DEBT_CLEARED', label: 'Hoàn thành xác nhận công nợ' },
                        { value: 'RESIGNED', label: 'Đã nghỉ việc' },
                        { value: 'TERMINATED', label: 'Đã sa thải' },
                      ]
                    : [
                        { value: '', label: '-- Tất cả Trạng thái --' },
                        { value: 'NO_CONTRACT', label: 'Chưa có hợp đồng' },
                        { value: 'PROBATION', label: 'Thử việc' },
                        { value: 'LABOR', label: 'Lao động' },
                        { value: 'BUSINESS_COOPERATION', label: 'Hợp tác kinh doanh' },
                        { value: 'DEBT_CHECKING', label: 'Đang xác nhận công nợ' },
                        { value: 'DEBT_CLEARED', label: 'Hoàn thành xác nhận công nợ' },
                        { value: 'RESIGNED', label: 'Đã nghỉ việc' },
                        { value: 'TERMINATED', label: 'Đã sa thải' },
                      ]
                }
              />
            </div>
          </div>
        </div>
      </div>

      {/* Employee List Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                <SortableTh label="Khối & Khu vực" sortKey="staffSubGroup" sort={sort} onSort={handleSort} />
                <SortableTh label="Phòng ban, Chức vụ & Vị trí" sortKey="departmentName" sort={sort} onSort={handleSort} />
                <SortableTh label="Liên hệ" sortKey="phone" sort={sort} onSort={handleSort} />
                <SortableTh label="Số CCCD" sortKey="cccdNumber" sort={sort} onSort={handleSort} />
                <SortableTh label="Cảnh báo GPLX" sortKey="driverLicenseExpiry" sort={sort} onSort={handleSort} />
                <SortableTh label="Trạng thái" sortKey="status" sort={sort} onSort={handleSort} />
                <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 xl:static bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] xl:shadow-none min-w-[115px]">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedEmployees.length > 0 ? (
                paginatedEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    onDoubleClick={() => router.push(`/employees/${emp.id}`)}
                    title="Nhấn đúp để mở hồ sơ chi tiết nhân viên"
                    className="hover:bg-[#F1F8E9]/60 transition-colors select-text group"
                  >
                    <td className="px-4 py-3 font-mono font-bold text-[#33691e] whitespace-nowrap">{emp.employeeCode}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap min-w-[170px]">
                      <div>{emp.fullName}</div>
                      <div className="text-xs text-slate-400 font-normal">
                        {isDirector
                          ? `Vào làm: ${formatVNDate(emp.firstContractDate || emp.joinDate)}`
                          : emp.firstContractDate
                          ? `Vào làm: ${formatVNDate(emp.firstContractDate)}`
                          : emp.status === 'NO_CONTRACT' || emp.status === 'CHƯA CÓ HỢP ĐỒNG'
                          ? `Nhập app: ${formatVNDate(emp.onboardingDate || emp.joinDate)} (Chưa có HĐ)`
                          : `Vào làm: ${formatVNDate(emp.joinDate)}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div>
                        {emp.staffGroup === 'OFFICE' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            {formatStaffSubGroupLabel(emp.staffSubGroup, emp.staffGroup)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                            {formatStaffSubGroupLabel(emp.staffSubGroup, emp.staffGroup)}
                          </span>
                        )}
                      </div>
                      {emp.branchName ? (
                        <div className="text-[11px] font-semibold text-[#2E7D32] mt-1 flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-[#2E7D32] shrink-0" />
                          <span>CN: {emp.branchName}</span>
                        </div>
                      ) : null}
                      {emp.workArea ? (
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>KV: {emp.workArea}</span>
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap min-w-[200px]">
                      <div className="font-medium text-slate-700">{emp.departmentName || 'Chưa phân phòng'}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span>{emp.positionName || '-'}</span>
                        {emp.jobTitleName ? (
                          <>
                            <span className="text-slate-300">•</span>
                            <span className="text-sky-700 font-semibold">{emp.jobTitleName}</span>
                          </>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      <div>{emp.phone || '-'}</div>
                      <div className="text-slate-400">{emp.email || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono whitespace-nowrap">{emp.cccdNumber || '-'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {emp.driverLicenseExpiry ? (
                        <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1 w-fit">
                          <ShieldAlert className="w-3 h-3 text-amber-600" /> Hạn: {formatVNDate(emp.driverLicenseExpiry)}
                        </span>
                      ) : emp.status === 'TERMINATED' ? (
                        <span className="bg-[#f1f8e9] text-[#33691e] text-xs px-2 py-0.5 rounded font-semibold">
                          Đã sa thải
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {emp.status === 'TERMINATED' ? (
                        <span className="bg-[#f1f8e9] text-[#33691e] text-xs px-2 py-0.5 rounded font-semibold">
                          Đã sa thải
                        </span>
                      ) : emp.status === 'RESIGNED' ? (
                        <span className="bg-slate-100 text-slate-600 text-xs px-2 py-0.5 rounded font-semibold">
                          Đã nghỉ việc
                        </span>
                      ) : emp.status === 'DEBT_CHECKING' ? (
                        <Link
                          href={`/employees/${emp.id}`}
                          className="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs px-2 py-0.5 rounded font-bold transition"
                        >
                          <Clock className="w-3 h-3 text-amber-600" /> Đang xác nhận công nợ
                        </Link>
                      ) : emp.status === 'DEBT_CLEARED' ? (
                        <Link
                          href={`/employees/${emp.id}`}
                          className="inline-flex items-center gap-1 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs px-2 py-0.5 rounded font-bold transition"
                        >
                          ✓ Hoàn thành xác nhận công nợ
                        </Link>
                      ) : isDirector || emp.status === 'WORKING' ? (
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs px-2.5 py-0.5 rounded font-semibold inline-flex items-center">
                          Đang làm việc
                        </span>
                      ) : (
                        <Link
                          href={`/employees/${emp.id}?tab=contracts`}
                          title="Bấm để xem chi tiết hợp đồng của nhân viên này"
                          className="inline-flex items-center gap-1 group hover:opacity-90 transition"
                        >
                          <span className={`text-xs px-2 py-0.5 rounded font-semibold flex items-center gap-1 cursor-pointer transition shadow-2xs ${
                            emp.currentContractTypeName || emp.status === 'LABOR'
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                              : emp.status === 'PROBATION'
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200'
                              : emp.status === 'BUSINESS_COOPERATION'
                              ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                          }`}>
                            <FileText className="w-3 h-3 opacity-70 group-hover:scale-110 transition" />
                            <span>
                              {emp.currentContractTypeName
                                ? emp.currentContractTypeName
                                : emp.status === 'NO_CONTRACT'
                                ? 'Chưa có hợp đồng'
                                : emp.status === 'PROBATION'
                                ? 'Thử việc'
                                : emp.status === 'LABOR'
                                ? 'Lao động'
                                : emp.status === 'BUSINESS_COOPERATION'
                                ? 'Hợp tác kinh doanh'
                                : emp.status}
                            </span>
                          </span>
                        </Link>
                      )}
                    </td>
                    <td
                      className="px-4 py-3 text-right whitespace-nowrap sticky right-0 xl:static bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] xl:shadow-none min-w-[115px] z-10"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {!isDirector &&
                          (emp.status === 'DEBT_CHECKING' ||
                            emp.status === 'ĐANG XÁC NHẬN CÔNG NỢ' ||
                            emp.status === 'DEBT_CLEARED') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (exportMenuAnchor?.empId === emp.id) {
                                  setExportMenuAnchor(null);
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                const openUpward = window.innerHeight - rect.bottom < 165;
                                setExportMenuAnchor({
                                  empId: emp.id,
                                  top: openUpward ? Math.max(12, rect.top - 134) : rect.bottom + 6,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                });
                              }}
                              className="inline-flex items-center gap-1 text-xs font-bold text-sky-800 hover:text-sky-950 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded shadow-2xs transition whitespace-nowrap cursor-pointer"
                              title="Chọn xuất Xác nhận Công nợ, Quyết định Nghỉ việc hoặc Sa thải"
                            >
                              <FileText className="w-3.5 h-3.5 text-sky-600" />
                              <span>Xuất hồ sơ</span>
                              <ChevronDown className="w-3 h-3 text-sky-600" />
                            </button>
                          )}
                        <Link
                          href={`/employees/${emp.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#689f38] hover:text-[#2e4619] bg-[#f1f8e9] px-2.5 py-1 rounded whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> Chi tiết
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              ) : loading ? (
                <tr>
                  <td colSpan={9} className="text-center py-10 text-slate-500 animate-pulse font-medium">
                    Đang tải danh sách nhân viên...
                  </td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-400">
                    Không tìm thấy nhân viên nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={totalEmployees}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Onboarding Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
            <div className="p-6 space-y-5 flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <div>
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#689f38]" />
                  Quy trình Tiếp nhận Nhân viên Mới (Onboarding)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Khai báo hồ sơ nhân sự theo từng nhóm thông tin chuẩn chỉnh.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Tab Navigation */}
            <div className="flex border-b border-slate-200 shrink-0 gap-1 overflow-x-auto">
              {[
                { id: 'JOB', label: '1. Thông tin Công tác' },
                { id: 'PERSONAL', label: '2. Cá nhân & Liên hệ' },
                { id: 'DOCS', label: '3. CCCD & Bằng lái' },
                { id: 'EDUCATION', label: '4. Trình độ & Học vấn' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveModalTab(tab.id as any)}
                  className={`px-4 py-2.5 text-xs font-bold rounded-t-lg transition flex items-center gap-1.5 whitespace-nowrap border-b-2 cursor-pointer ${
                    activeModalTab === tab.id
                      ? 'bg-[#f1f8e9] text-[#2E7D32] border-[#8BC34A]'
                      : 'text-slate-600 border-transparent hover:bg-slate-50'
                  }`}
                >
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleSubmit} autoComplete="off" className="flex-1 overflow-y-auto space-y-4 pr-1">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 font-medium flex items-start gap-3 shadow-xs">
                  <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1 leading-relaxed">{formError}</div>
                </div>
              )}

              {/* TAB 1: THÔNG TIN CÔNG TÁC & TỔ CHỨC */}
              {activeModalTab === 'JOB' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-4">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                      I. Phân bổ Tổ chức & Ngày tiếp nhận hồ sơ
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Chi nhánh công tác *</label>
                        <SearchableSelect
                          value={formData.branchId}
                          onChange={(branchId) => {
                            setFormData({ ...formData, branchId });
                            fetchNextEmployeeCode(branchId, formData.staffGroup);
                          }}
                          placeholder="-- Chọn Chi nhánh --"
                          options={branches.map((branch) => ({
                            value: branch.id,
                            label: `${branch.name} (${branch.code})`,
                          }))}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Khu vực công tác <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          list="onboarding-work-areas"
                          placeholder="Nhập tự do (VD: Rạch Giá, Phú Quốc...)"
                          value={formData.workArea}
                          onChange={(e) => setFormData({ ...formData, workArea: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A] focus:outline-none"
                        />
                        <datalist id="onboarding-work-areas">
                          {workAreaSuggestions.map((area) => (
                            <option key={area} value={area} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Khối nhân sự *</label>
                        <SearchableSelect
                          value={formData.staffSubGroup}
                          onChange={(subVal) => {
                            const nextSubGroup = subVal || 'LÁI XE TAXI ĐIỆN';
                            const nextBaseGroup = deriveBaseStaffGroup(nextSubGroup, 'DRIVER');
                            const allowedDepts = getDepartmentsForStaffSubGroup(departments, nextSubGroup);
                            const nextDeptId =
                              allowedDepts.length === 1
                                ? allowedDepts[0].id
                                : allowedDepts.some((d) => d.id === formData.departmentId)
                                ? formData.departmentId
                                : '';
                            const cascaded = resolveDeptCascade(
                              nextDeptId,
                              formData.positionId,
                              formData.jobTitleId
                            );
                            setFormData({
                              ...formData,
                              staffSubGroup: nextSubGroup,
                              staffGroup: nextBaseGroup,
                              ...cascaded,
                            });
                            if (formData.branchId && nextBaseGroup !== formData.staffGroup) {
                              fetchNextEmployeeCode(formData.branchId, nextBaseGroup);
                            }
                          }}
                          placeholder="-- Chọn Khối nhân sự --"
                          options={STAFF_SUB_GROUP_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: `${opt.label} (${opt.baseGroup === 'OFFICE' ? 'Mã A' : 'Mã B'})`,
                          }))}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            Mã nhân viên *
                          </label>
                          {formData.branchId && (
                            <button
                              type="button"
                              onClick={() => fetchNextEmployeeCode(formData.branchId, formData.staffGroup)}
                              className="text-[11px] font-bold text-[#689f38] hover:text-[#558b2f] cursor-pointer"
                              title="Lấy lại mã gợi ý tự động"
                            >
                              ↻ Tự động
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          required
                          placeholder="VD: VLB0599, VLA9043..."
                          value={nextEmployeeCode}
                          onChange={(e) => setNextEmployeeCode(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 border border-[#c5e1a5] bg-white rounded-lg text-sm font-mono font-bold text-[#33691e] focus:ring-2 focus:ring-[#8BC34A] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 border-t border-slate-200/60 pt-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Phòng ban phân công</label>
                        <SearchableSelect
                          value={formData.departmentId}
                          onChange={(val) => {
                            const dept = departments.find((d) => d.id === val);
                            const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
                            const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);

                            const allowedPositions = val
                              ? positions.filter(
                                  (pos) =>
                                    deptPosSet.has(pos.id) ||
                                    pos.parentId === val ||
                                    (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(val))
                                )
                              : [];
                            const allowedJobs = val
                              ? jobTitles.filter(
                                  (job) =>
                                    deptJobSet.has(job.id) ||
                                    job.parentId === val ||
                                    (Array.isArray(job.departmentIds) && job.departmentIds.includes(val))
                                )
                              : [];

                            const keepPos =
                              Boolean(val && formData.positionId) &&
                              allowedPositions.some((pos) => pos.id === formData.positionId);
                            const keepJob =
                              Boolean(val && formData.jobTitleId) &&
                              allowedJobs.some((job) => job.id === formData.jobTitleId);

                            setFormData({
                              ...formData,
                              departmentId: val,
                              positionId: keepPos
                                ? formData.positionId
                                : allowedPositions.length === 1
                                ? allowedPositions[0].id
                                : '',
                              jobTitleId: keepJob
                                ? formData.jobTitleId
                                : allowedJobs.length === 1
                                ? allowedJobs[0].id
                                : '',
                            });
                          }}
                          placeholder="-- Chọn Phòng ban --"
                          options={[
                            { value: '', label: '-- Chọn Phòng ban --' },
                            ...departmentsForSelectedSubGroup.map((d) => ({
                              value: d.id,
                              label: d.name,
                            })),
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Chức vụ</label>
                        <SearchableSelect
                          value={formData.positionId}
                          disabled={!formData.departmentId}
                          onChange={(val) => {
                            setFormData({
                              ...formData,
                              positionId: val,
                            });
                          }}
                          placeholder={formData.departmentId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --'}
                          options={[
                            {
                              value: '',
                              label: formData.departmentId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --',
                            },
                            ...positionsForSelectedDept.map((position) => ({
                              value: position.id,
                              label: position.name,
                            })),
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Vị trí công việc</label>
                        <SearchableSelect
                          value={formData.jobTitleId}
                          disabled={!formData.departmentId}
                          onChange={(val) => {
                            setFormData({
                              ...formData,
                              jobTitleId: val,
                            });
                          }}
                          placeholder={
                            !formData.departmentId
                              ? '-- Chọn Phòng ban trước --'
                              : jobTitlesForSelectedDept.length === 0
                              ? '-- Không có vị trí riêng --'
                              : '-- Chọn Vị trí công việc --'
                          }
                          options={[
                            {
                              value: '',
                              label: !formData.departmentId
                                ? '-- Chọn Phòng ban trước --'
                                : jobTitlesForSelectedDept.length === 0
                                ? '-- Không có vị trí riêng --'
                                : '-- Chọn Vị trí công việc --',
                            },
                            ...jobTitlesForSelectedDept.map((job) => ({
                              value: job.id,
                              label: job.name,
                            })),
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày nhập lên app *</label>
                        <DateInput
                          required
                          value={formData.joinDate}
                          onChange={(e) => setFormData({ ...formData, joinDate: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A]"
                        />
                        <p className="text-[11px] text-slate-500 mt-1 italic">
                          * Ngày vào làm lấy theo HĐ đầu tiên.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CÁ NHÂN & LIÊN HỆ */}
              {activeModalTab === 'PERSONAL' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-4">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                      II. Sơ yếu Lý lịch Cá nhân
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Họ và tên *</label>
                        <input
                          type="text"
                          required
                          placeholder="Nguyễn Văn A"
                          value={formData.fullName}
                          onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A] font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Giới tính</label>
                        <SearchableSelect
                          value={formData.gender}
                          onChange={(val) => setFormData({ ...formData, gender: val || 'Nam' })}
                          placeholder="-- Chọn Giới tính --"
                          options={[
                            { value: 'Nam', label: 'Nam' },
                            { value: 'Nữ', label: 'Nữ' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày sinh</label>
                        <DateInput
                          value={formData.dob}
                          onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Dân tộc</label>
                        <input
                          type="text"
                          placeholder="Kinh"
                          value={formData.ethnicity}
                          onChange={(e) => setFormData({ ...formData, ethnicity: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Tôn giáo</label>
                        <input
                          type="text"
                          placeholder="Không"
                          value={formData.religion}
                          onChange={(e) => setFormData({ ...formData, religion: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Quốc tịch</label>
                        <input
                          type="text"
                          placeholder="Việt Nam"
                          value={formData.nationality}
                          onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Tình trạng hôn nhân</label>
                        <SearchableSelect
                          value={formData.maritalStatus}
                          onChange={(val) => setFormData({ ...formData, maritalStatus: val })}
                          placeholder="-- Chọn --"
                          options={[
                            { value: '', label: '-- Chọn --' },
                            { value: 'Độc thân', label: 'Độc thân' },
                            { value: 'Đã kết hôn', label: 'Đã kết hôn' },
                            { value: 'Ly hôn', label: 'Ly hôn' },
                            { value: 'Góa', label: 'Góa' },
                          ]}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                      III. Thông tin Liên lạc & Địa chỉ
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Số điện thoại <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="0912345678"
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Email cá nhân / công vụ</label>
                        <input
                          type="email"
                          placeholder="nguyenvana@gmail.com"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ thường trú</label>
                        <textarea
                          rows={2}
                          placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                          value={formData.addressPermanent}
                          onChange={(e) => setFormData({ ...formData, addressPermanent: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ tạm trú hiện tại</label>
                        <textarea
                          rows={2}
                          placeholder="Địa chỉ nơi ở hiện nay..."
                          value={formData.addressCurrent}
                          onChange={(e) => setFormData({ ...formData, addressCurrent: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CCCD & GIẤY PHÉP LÁI XE */}
              {activeModalTab === 'DOCS' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                        IV. Căn cước công dân (CCCD / CMND) <span className="text-red-600">*</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                        Bắt buộc nhập với tất cả nhân viên
                      </span>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Số CCCD <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="001095123456"
                          value={formData.cccdNumber}
                          onChange={(e) => setFormData({ ...formData, cccdNumber: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ngày cấp CCCD <span className="text-red-600">*</span>
                        </label>
                        <DateInput
                          required
                          value={formData.cccdDate}
                          onChange={(e) => setFormData({ ...formData, cccdDate: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ngày hết hạn CCCD {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                        </label>
                        <DateInput
                          required={formData.staffGroup === 'DRIVER'}
                          value={formData.cccdExpiry}
                          onChange={(e) => setFormData({ ...formData, cccdExpiry: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nơi cấp CCCD <span className="text-red-600">*</span>
                        </label>
                        <SearchableSelect
                          value={formData.cccdPlace}
                          onChange={(val) => setFormData({ ...formData, cccdPlace: val })}
                          placeholder="-- Chọn nơi cấp CCCD --"
                          options={[
                            { value: '', label: '-- Chọn nơi cấp CCCD --' },
                            ...CCCD_ISSUED_BY_OPTIONS,
                          ]}
                        />
                      </div>
                    </div>

                    {cccdCheckData &&
                      cccdCheckData.cccdNumber === formData.cccdNumber.trim() &&
                      cccdCheckData.matches.length > 0 && (
                        <div
                          className={`mt-3 rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 ${
                            cccdCheckData.hasActiveBlocking
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 text-xs">
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold">
                                Phát hiện {cccdCheckData.matches.length} hồ sơ trùng CCCD ({cccdCheckData.cccdNumber}):{' '}
                              </span>
                              <span>
                                {cccdCheckData.matches
                                  .map(
                                    (m) =>
                                      `${m.fullName} [${m.employeeCode}] — ${m.resignationCategoryLabel}${
                                        m.resignationReason ? ` (Lý do: ${m.resignationReason})` : ''
                                      }`
                                  )
                                  .join('; ')}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowCccdPopup(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-800 shadow-2xs transition cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5 text-[#558b2f]" />
                            <span>Xem Lịch sử Công tác & Lý do</span>
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                        V. Giấy phép Lái xe (GPLX) {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                      </h3>
                      {formData.staffGroup === 'DRIVER' && (
                        <span className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                          Bắt buộc nhập đối với Lái xe
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Số GPLX {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          type="text"
                          required={formData.staffGroup === 'DRIVER'}
                          placeholder="B2-123456"
                          value={formData.driverLicenseNumber}
                          onChange={(e) => setFormData({ ...formData, driverLicenseNumber: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Hạng GPLX {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          type="text"
                          required={formData.staffGroup === 'DRIVER'}
                          placeholder="B2, C, D, A1"
                          value={formData.driverLicenseClass}
                          onChange={(e) => setFormData({ ...formData, driverLicenseClass: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ngày cấp GPLX {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                        </label>
                        <DateInput
                          required={formData.staffGroup === 'DRIVER'}
                          value={formData.driverLicenseDate}
                          onChange={(e) => setFormData({ ...formData, driverLicenseDate: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ngày hết hạn GPLX {formData.staffGroup === 'DRIVER' && <span className="text-red-600">*</span>}
                        </label>
                        <DateInput
                          required={formData.staffGroup === 'DRIVER'}
                          value={formData.driverLicenseExpiry}
                          onChange={(e) => setFormData({ ...formData, driverLicenseExpiry: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 font-medium text-amber-700"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: TRÌNH ĐỘ HỌC VẤN & ĐÀO TẠO */}
              {activeModalTab === 'EDUCATION' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider text-[#33691e]">
                      VI. Trình độ Chuyên môn & Bằng cấp
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Trình độ văn hóa</label>
                        <input
                          type="text"
                          placeholder="VD: 12/12, 9/12, 10/12..."
                          value={formData.educationLevel}
                          onChange={(e) => setFormData({ ...formData, educationLevel: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Trình độ đào tạo</label>
                        <SearchableSelect
                          value={formData.trainingLevel}
                          onChange={(val) => setFormData({ ...formData, trainingLevel: val })}
                          placeholder="-- Chọn --"
                          options={[
                            { value: '', label: '-- Chọn --' },
                            { value: 'Sơ cấp', label: 'Sơ cấp' },
                            { value: 'Trung cấp', label: 'Trung cấp' },
                            { value: 'Cao đẳng', label: 'Cao đẳng' },
                            { value: 'Đại học', label: 'Đại học' },
                            { value: 'Thạc sĩ', label: 'Thạc sĩ' },
                            { value: 'Tiến sĩ', label: 'Tiến sĩ' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nơi đào tạo / Trường</label>
                        <input
                          type="text"
                          placeholder="ĐH Bách Khoa, ĐH Kinh Tế..."
                          value={formData.trainingPlace}
                          onChange={(e) => setFormData({ ...formData, trainingPlace: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Năm tốt nghiệp</label>
                        <input
                          type="number"
                          min="1950"
                          max="2100"
                          placeholder="2022"
                          value={formData.graduationYear}
                          onChange={(e) => setFormData({ ...formData, graduationYear: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Xếp loại tốt nghiệp</label>
                        <SearchableSelect
                          value={formData.graduationType}
                          onChange={(val) => setFormData({ ...formData, graduationType: val })}
                          placeholder="-- Chọn --"
                          options={[
                            { value: '', label: '-- Chọn --' },
                            { value: 'EXCELLENT', label: 'Xuất sắc' },
                            { value: 'VERY_GOOD', label: 'Giỏi' },
                            { value: 'GOOD', label: 'Khá' },
                            { value: 'AVERAGE', label: 'Trung bình' },
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Footer / Buttons */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50 transition cursor-pointer"
                >
                  Hủy bỏ
                </button>

                <div className="flex items-center gap-2">
                  {activeModalTab !== 'JOB' && (
                    <button
                      type="button"
                      onClick={() => {
                        const tabs = ['JOB', 'PERSONAL', 'DOCS', 'EDUCATION'];
                        const idx = tabs.indexOf(activeModalTab);
                        if (idx > 0) setActiveModalTab(tabs[idx - 1] as any);
                      }}
                      className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-100 transition cursor-pointer"
                    >
                      ← Thẻ trước
                    </button>
                  )}

                  {activeModalTab !== 'EDUCATION' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const tabs = ['JOB', 'PERSONAL', 'DOCS', 'EDUCATION'];
                        const idx = tabs.indexOf(activeModalTab);
                        if (idx < tabs.length - 1) setActiveModalTab(tabs[idx + 1] as any);
                      }}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-sm font-semibold shadow-sm transition cursor-pointer"
                    >
                      Thẻ tiếp theo →
                    </button>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting || !nextEmployeeCode || nextEmployeeCode === 'Đang tạo mã...'}
                    className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-[#0F1F0E] rounded-lg text-sm font-bold shadow-sm transition cursor-pointer"
                  >
                    {submitting ? 'Đang tiếp nhận...' : '✓ Hoàn thành Tiếp nhận'}
                  </button>
                </div>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      <CccdHistoryPopupModal
        open={showCccdPopup && Boolean(cccdCheckData && cccdCheckData.matches.length > 0)}
        cccdNumber={cccdCheckData?.cccdNumber || formData.cccdNumber.trim()}
        matches={cccdCheckData?.matches || []}
        hasActiveBlocking={Boolean(cccdCheckData?.hasActiveBlocking)}
        onClose={() => {
          setShowCccdPopup(false);
          setPendingSubmitAfterConfirm(false);
          if (cccdCheckData?.cccdNumber && !cccdCheckData.hasActiveBlocking) {
            setAcknowledgedCccd(`${cccdCheckData.cccdNumber}:${formData.staffGroup}`);
          }
        }}
        onConfirmContinue={
          cccdCheckData && !cccdCheckData.hasActiveBlocking
            ? async () => {
                const confirmedNum = cccdCheckData.cccdNumber;
                setAcknowledgedCccd(`${confirmedNum}:${formData.staffGroup}`);
                prefillOnboardingFromMatch(cccdCheckData.matches[0]);
                setShowCccdPopup(false);
                if (pendingSubmitAfterConfirm) {
                  setPendingSubmitAfterConfirm(false);
                  await executeOnboardingSubmit();
                }
              }
            : undefined
        }
      />
      {exportMenuAnchor && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setExportMenuAnchor(null)}
          />
          <div
            style={{ top: exportMenuAnchor.top, right: exportMenuAnchor.right }}
            className="fixed z-50 w-56 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 text-xs overflow-hidden"
          >
            <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
              Chọn biểu mẫu xuất file
            </div>
            <Link
              href={`/employees/${exportMenuAnchor.empId}?exportDebt=1`}
              onClick={() => setExportMenuAnchor(null)}
              className="flex items-center gap-2 px-3 py-2 font-semibold text-sky-800 hover:bg-sky-50 transition"
            >
              <FileText className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>1. Xuất Xác nhận Công nợ</span>
            </Link>
            <Link
              href={`/employees/${exportMenuAnchor.empId}?exportDoc=RESIGNED`}
              onClick={() => setExportMenuAnchor(null)}
              className="flex items-center gap-2 px-3 py-2 font-semibold text-amber-900 hover:bg-amber-50 transition"
            >
              <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>2. Xuất Quyết định Nghỉ việc</span>
            </Link>
            <Link
              href={`/employees/${exportMenuAnchor.empId}?exportDoc=TERMINATED`}
              onClick={() => setExportMenuAnchor(null)}
              className="flex items-center gap-2 px-3 py-2 font-semibold text-rose-800 hover:bg-rose-50 transition"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>3. Xuất Quyết định Sa thải</span>
            </Link>
          </div>
        </>
      )}

      {postOnboardEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-gradient-to-r from-[#558B2F] via-[#8BC34A] to-[#2E7D32]" />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-[#2E7D32]" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Tiếp nhận nhân viên thành công</h3>
                    <p className="text-xs text-slate-500">Hồ sơ đã được lưu vào hệ thống Nhân sự</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPostOnboardEmployee(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Họ và tên:</span>
                  <span className="font-bold text-slate-900">{postOnboardEmployee.fullName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Mã nhân viên (MSNV):</span>
                  <span className="font-mono font-bold text-[#2E7D32] bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 rounded">
                    {postOnboardEmployee.employeeCode}
                  </span>
                </div>
                {postOnboardEmployee.phone && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Số điện thoại:</span>
                    <span className="font-semibold text-slate-700">{postOnboardEmployee.phone}</span>
                  </div>
                )}
              </div>

              {postOnboardAccountState.statusMessage && (
                <div className="rounded-xl bg-[#F1F8E9] border border-[#C5E1A5] p-3 text-xs font-semibold text-[#1B5E20] leading-relaxed">
                  {postOnboardAccountState.statusMessage}
                </div>
              )}

              <div className="space-y-2 pt-1">
                {postOnboardAccountState.exists ? (
                  <button
                    type="button"
                    disabled
                    className="w-full bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
                    Đã có TK ĐK Hợp đồng
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={postOnboardAccountState.loading || postOnboardAccountState.creating}
                    onClick={handleCreatePostOnboardContractAccount}
                    className="w-full bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-60 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {postOnboardAccountState.loading
                      ? 'Đang kiểm tra TK ĐK Hợp đồng...'
                      : postOnboardAccountState.creating
                      ? 'Đang tạo TK ĐK Hợp đồng...'
                      : 'Tạo TK ĐK Hợp đồng (tracuu.taxinamthang.vn)'}
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href={`/employees/${postOnboardEmployee.id}`}
                    onClick={() => setPostOnboardEmployee(null)}
                    className="bg-[#8BC34A] hover:bg-[#7CB342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Mở hồ sơ chi tiết
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPostOnboardEmployee(null)}
                    className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
