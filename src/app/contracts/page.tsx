'use client';

import JSZip from 'jszip';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import SearchableSelect from '@/components/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { toggleSortState, type SortState } from '@/lib/table-sort';
import { DateInput } from '@/components/ui/DateInput';
import { MoneyInput } from '@/components/ui/CurrencyInput';
import { cachedFetchJson, clearClientCache, peekClientCache } from '@/lib/client-cache';
import { formatVNDate } from '@/lib/date-format';
import {
  FileSignature,
  Plus,
  Download,
  Upload,
  Settings,
  CheckSquare,
  Square,
  FileText,
  CheckCircle2,
  Eye,
  Printer,
  FileCheck,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Filter,
  Trash2,
  ExternalLink,
  Pencil,
  FileSpreadsheet,
} from 'lucide-react';
import { numberToVietnameseCurrency } from '@/lib/vietnamese-format';
import { addMonths, addYears, format, parseISO } from 'date-fns';

const formatCurrency = (value: string | number) =>
  new Intl.NumberFormat('vi-VN').format(Number(value) || 0);

const formatCurrencyWords = (value: string | number) => {
  const num = Number(String(value || '0').replace(/\D/g, '')) || 0;
  if (num <= 0) return '';
  const raw = numberToVietnameseCurrency(num);
  return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : '';
};

const HDHTKD_VEHICLE_CATEGORIES = [
  { value: 'Xe Công ty', label: 'Xe Công ty' },
  { value: 'Xe thương quyền trả góp', label: 'Xe thương quyền trả góp' },
  { value: 'Xe thương quyền hợp tác', label: 'Xe thương quyền hợp tác' },
  { value: 'Xe Platform', label: 'Xe Platform' },
];

const DEFAULT_CONTRACTS_PAGE_URL = '/api/contracts?paginated=true&page=1&pageSize=50&sortBy=createdAt&sortDir=desc';

export default function ContractsPage() {
  const router = useRouter();
  const initialContractsPage = peekClientCache(DEFAULT_CONTRACTS_PAGE_URL);
  const [contracts, setContracts] = useState<any[]>(() => (Array.isArray(initialContractsPage?.items) ? initialContractsPage.items : []));
  const [totalContracts, setTotalContracts] = useState<number>(() => (typeof initialContractsPage?.total === 'number' ? initialContractsPage.total : 0));
  const [loadingContracts, setLoadingContracts] = useState<boolean>(() => !initialContractsPage);
  const [employees, setEmployees] = useState<any[]>(() => peekClientCache('/api/employees?compact=true') || []);
  const [contractTypes, setContractTypes] = useState<any[]>(() => {
    const cached = peekClientCache('/api/catalogs?type=CONTRACT_TYPE');
    return Array.isArray(cached) ? cached.filter((item: any) => item?.status === 'ACTIVE') : [];
  });

  const employeeOptions = useMemo(() => {
    const blockedStatuses = [
      'DEBT_CHECKING',
      'DEBT_CLEARED',
      'PENDING_DEBT',
      'RESIGNED',
      'TERMINATED',
      'NGHỈ VIỆC',
      'ĐANG XÁC NHẬN CÔNG NỢ',
    ];
    return employees
      .filter((emp) => !blockedStatuses.includes(String(emp?.status || '').trim().toUpperCase()))
      .map((emp) => ({
        value: emp.id,
        label: emp.fullName,
        subLabel: emp.employeeCode ? `(${emp.employeeCode})` : undefined,
        searchStr: `${emp.fullName} ${emp.employeeCode || ''}`,
      }));
  }, [employees]);
  const [showModal, setShowModal] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateRows, setTemplateRows] = useState<any[]>([]);
  const [allTemplateFiles, setAllTemplateFiles] = useState<any[]>([]);
  const [templateError, setTemplateError] = useState('');
  const [uploadingTypeId, setUploadingTypeId] = useState('');
  const [driveStatus, setDriveStatus] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Search, filter, sort & pagination state
  const [searchKeyword, setSearchKeyword] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [sort, setSort] = useState<SortState>({ key: 'createdAt', dir: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Checkbox selection state (giữ bản ghi đã chọn kể cả khi đổi trang)
  const [selectedContractIds, setSelectedContractIds] = useState<string[]>([]);
  const [selectedContractsMap, setSelectedContractsMap] = useState<Record<string, any>>({});

  // Export & Preview Template Modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportTargetContracts, setExportTargetContracts] = useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [previewLoadedKey, setPreviewLoadedKey] = useState<string>('');
  const [contractDetailData, setContractDetailData] = useState<{ contract?: any; formattedData?: any } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [activeTabInModal, setActiveTabInModal] = useState<'detail' | 'preview' | 'templates'>('detail');
  const [activePreviewIndex, setActivePreviewIndex] = useState<number>(0);
  const [exportingZip, setExportingZip] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'docx' | null>(null);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  const [formData, setFormData] = useState({
    employeeId: '',
    contractNumber: '',
    contractTypeId: '',
    startDate: new Date().toISOString().split('T')[0],
    durationUnit: 'MONTH',
    durationValue: '',
    endDate: '',
    baseSalary: '',
    responsibilitySalary: '',
    allowance: '',
    managementFee: '',
    vehicleCategory: '',
    vehicleType: '',
    licensePlate: '',
    chassisNumber: '',
    engineNumber: '',
    manufactureYear: '',
    vehicleNotes: '',
    notes: '',
  });

  const [editingVehicleContract, setEditingVehicleContract] = useState<any | null>(null);
  const [savingVehicleInfo, setSavingVehicleInfo] = useState(false);
  const [vehicleEditForm, setVehicleEditForm] = useState({
    vehicleCategory: '',
    managementFee: '',
    vehicleType: '',
    licensePlate: '',
    chassisNumber: '',
    engineNumber: '',
    manufactureYear: '',
    vehicleNotes: '',
  });

  const [isSystemAdminUser, setIsSystemAdminUser] = useState<boolean>(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN');
  });

  const [editingSalaryContract, setEditingSalaryContract] = useState<any | null>(null);
  const [savingSalaryInfo, setSavingSalaryInfo] = useState(false);
  const [salaryEditForm, setSalaryEditForm] = useState({
    baseSalary: '',
    responsibilitySalary: '',
    allowance: '',
  });

  const selectedContractTypeObj = useMemo(
    () => contractTypes.find((t: any) => t.id === formData.contractTypeId),
    [contractTypes, formData.contractTypeId]
  );
  const isHdhtkdSelected = Boolean(
    selectedContractTypeObj &&
      (selectedContractTypeObj.code === 'HDHTKD' ||
        String(selectedContractTypeObj.name || '').toLowerCase().includes('hợp tác kinh doanh'))
  );

  useEffect(() => {
    if (formData.durationUnit === 'INDEFINITE') {
      setFormData((current) => (current.endDate ? { ...current, endDate: '' } : current));
      return;
    }

    const duration = Number(formData.durationValue);
    if (!formData.startDate || !Number.isInteger(duration) || duration <= 0) {
      setFormData((current) => (current.endDate ? { ...current, endDate: '' } : current));
      return;
    }

    const startDate = parseISO(formData.startDate);
    const calculatedEndDate = formData.durationUnit === 'YEAR'
      ? addYears(startDate, duration)
      : addMonths(startDate, duration);
    const endDate = format(calculatedEndDate, 'yyyy-MM-dd');

    setFormData((current) => (current.endDate === endDate ? current : { ...current, endDate }));
  }, [formData.startDate, formData.durationUnit, formData.durationValue]);

  const fetchContracts = (forceRefresh = true, targetPage = currentPage) => {
    if (forceRefresh) {
      clearClientCache('/api/contracts');
      clearClientCache('/api/employees');
      clearClientCache('/api/dashboard');
    }
    const params = new URLSearchParams({
      paginated: 'true',
      page: String(targetPage),
      pageSize: String(pageSize),
      sortBy: sort.key,
      sortDir: sort.dir,
    });
    if (searchKeyword.trim()) params.set('search', searchKeyword.trim());
    if (filterStatus && filterStatus !== 'ALL') params.set('status', filterStatus);
    if (filterType && filterType !== 'ALL') params.set('typeId', filterType);
    const url = `/api/contracts?${params.toString()}`;

    const cached = !forceRefresh ? peekClientCache(url) : undefined;
    if (cached && Array.isArray(cached.items)) {
      setContracts(cached.items);
      setTotalContracts(typeof cached.total === 'number' ? cached.total : cached.items.length);
      setLoadingContracts(false);
    } else {
      setLoadingContracts(true);
    }

    cachedFetchJson(url, 30000, forceRefresh)
      .then((data) => {
        if (data && Array.isArray(data.items)) {
          setContracts(data.items);
          setTotalContracts(typeof data.total === 'number' ? data.total : data.items.length);
        } else if (Array.isArray(data)) {
          setContracts(data);
          setTotalContracts(data.length);
        } else {
          setContracts([]);
          setTotalContracts(0);
        }
      })
      .catch(() => {
        if (!cached) {
          setContracts([]);
          setTotalContracts(0);
        }
      })
      .finally(() => setLoadingContracts(false));
  };

  const ensureCompactEmployeesLoaded = () => {
    if (employees.length > 0) return;
    cachedFetchJson('/api/employees?compact=true', 60000)
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch(() => setEmployees([]));
  };

  const fetchTemplates = async () => {
    const res = await fetch('/api/contract-templates');
    const data = await res.json().catch(() => ({ types: [], allTemplates: [] }));
    if (!res.ok) {
      setTemplateError(data?.error || 'Không thể tải danh sách mẫu');
      return;
    }
    const rows = Array.isArray(data) ? data : data.types || [];
    setTemplateRows(rows);
    setAllTemplateFiles(data.allTemplates || []);
  };

  const fetchDriveStatus = async () => {
    const res = await fetch('/api/google-drive/status');
    const data = await res.json().catch(() => null);
    if (res.ok) setDriveStatus(data);
  };

  const openTemplateManager = () => {
    setTemplateError('');
    setShowTemplates(true);
    fetchTemplates();
    fetchDriveStatus();
  };

  const [showDisconnectDriveConfirm, setShowDisconnectDriveConfirm] = useState(false);
  const [terminateTarget, setTerminateTarget] = useState<{ contract: any; endDate: string } | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<any[] | null>(null);
  const [deletingContract, setDeletingContract] = useState(false);
  const [notification, setNotification] = useState<{ title: string; message: string; type?: 'error' | 'success' } | null>(null);

  const promptDisconnectDrive = () => {
    setShowDisconnectDriveConfirm(true);
  };

  const executeDisconnectDrive = async () => {
    setShowDisconnectDriveConfirm(false);
    const res = await fetch('/api/google-drive/status', { method: 'DELETE' });
    if (res.ok) await fetchDriveStatus();
    else setNotification({ title: 'Lỗi', message: 'Không thể ngắt kết nối Google Drive', type: 'error' });
  };

  const promptTerminateContract = (contract: any) => {
    setTerminateTarget({
      contract,
      endDate: new Date().toISOString().split('T')[0],
    });
  };

  const executeTerminateContract = async () => {
    if (!terminateTarget) return;
    const { contract, endDate } = terminateTarget;
    setTerminateTarget(null);

    const res = await fetch(`/api/contracts/${contract.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endDate }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setNotification({ title: 'Lỗi', message: data?.error || 'Không thể kết thúc hợp đồng', type: 'error' });
      return;
    }
    setNotification({ title: 'Thành công', message: `Đã kết thúc hợp đồng ${contract.contractNumber}`, type: 'success' });
    fetchContracts();
  };

  const promptDeleteContracts = (targets: any[]) => {
    if (!targets.length) return;
    setDeleteTargets(targets);
  };

  const executeDeleteContracts = async () => {
    if (!deleteTargets || !deleteTargets.length) return;
    setDeletingContract(true);
    const targets = [...deleteTargets];
    let deletedCount = 0;
    let lastError = '';

    try {
      for (const c of targets) {
        const res = await fetch(`/api/contracts/${c.id}`, { method: 'DELETE' });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          lastError = data?.error || `Không thể xóa hợp đồng ${c.contractNumber}`;
        } else {
          deletedCount++;
        }
      }

      setDeleteTargets(null);
      const deletedIds = new Set(targets.map((c) => c.id));
      setSelectedContractIds((prev) => prev.filter((id) => !deletedIds.has(id)));
      fetchContracts();

      if (deletedCount > 0 && !lastError) {
        setNotification({
          title: 'Đã xóa hợp đồng',
          message:
            targets.length === 1
              ? `Đã xóa hợp đồng số ${targets[0].contractNumber}`
              : `Đã xóa thành công ${deletedCount} hợp đồng`,
          type: 'success',
        });
      } else if (lastError) {
        setNotification({
          title: 'Thông báo',
          message: lastError,
          type: 'error',
        });
      }
    } finally {
      setDeletingContract(false);
    }
  };

  const handleTemplateUpload = async (contractTypeId: string, file?: File) => {
    if (!file) return;
    setUploadingTypeId(contractTypeId);
    setTemplateError('');
    const body = new FormData();
    body.append('contractTypeId', contractTypeId);
    body.append('file', file);
    const res = await fetch('/api/contract-templates', { method: 'POST', body });
    const data = await res.json().catch(() => null);
    if (!res.ok) setTemplateError(data?.error || 'Không thể tải mẫu hợp đồng');
    else await fetchTemplates();
    setUploadingTypeId('');
  };

  useEffect(() => {
    cachedFetchJson('/api/auth/me', 30000)
      .then((me) => {
        setIsSystemAdminUser(Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN'));
      })
      .catch(() => {});

    cachedFetchJson('/api/catalogs?type=CONTRACT_TYPE', 60000)
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setContractTypes(list.filter((item: any) => item?.status === 'ACTIVE'));
      })
      .catch(() => setContractTypes([]));
    fetchTemplates();

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const searchParam = urlParams.get('search');
      if (searchParam) {
        setSearchKeyword(searchParam);
      }
      const contractId = urlParams.get('contractId');
      const tabParam = urlParams.get('tab');
      if (contractId) {
        fetch(`/api/contracts?contractId=${encodeURIComponent(contractId)}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((found) => {
            if (found && found.id) {
              openExportModal([found], tabParam === 'detail' ? 'detail' : 'preview');
            }
          })
          .catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    fetchContracts(false, currentPage);
  }, [searchKeyword, filterStatus, filterType, sort.key, sort.dir, currentPage, pageSize]);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const handleContractTypeChange = async (typeId: string, customEmployeeId?: string, customStartDate?: string) => {
    setFormData((prev) => ({ ...prev, contractTypeId: typeId }));
    if (!typeId) return;
    try {
      const empId = customEmployeeId ?? formData.employeeId;
      const sDate = customStartDate ?? formData.startDate;
      const selectedEmp = employees.find((emp: any) => emp.id === empId);
      const qs = new URLSearchParams({ contractTypeId: typeId });
      if (empId) qs.set('employeeId', empId);
      if (selectedEmp?.companyId) qs.set('companyId', selectedEmp.companyId);
      if (sDate) qs.set('startDate', sDate);
      const res = await fetch(`/api/contracts/next-number?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.contractNumber) {
          setFormData((prev) => ({ ...prev, contractTypeId: typeId, contractNumber: data.contractNumber }));
        }
      }
    } catch (err) {
      console.error('Không thể lấy số hợp đồng gợi ý:', err);
    }
  };

  const openCreateContractModal = async () => {
    ensureCompactEmployeesLoaded();
    setFormError('');
    const defaultTypeId = contractTypes.length > 0 ? contractTypes[0].id : '';
    const initialStartDate = new Date().toISOString().split('T')[0];
    let defaultNumber = '';
    if (defaultTypeId) {
      try {
        const res = await fetch(`/api/contracts/next-number?contractTypeId=${defaultTypeId}&startDate=${initialStartDate}`);
        if (res.ok) {
          const data = await res.json();
          defaultNumber = data.contractNumber || '';
        }
      } catch {}
    }
    setFormData({
      employeeId: '',
      contractNumber: defaultNumber,
      contractTypeId: defaultTypeId,
      startDate: initialStartDate,
      durationUnit: 'MONTH',
      durationValue: '',
      endDate: '',
      baseSalary: '',
      responsibilitySalary: '',
      allowance: '',
      managementFee: '',
      vehicleCategory: '',
      vehicleType: '',
      licensePlate: '',
      chassisNumber: '',
      engineNumber: '',
      manufactureYear: '',
      vehicleNotes: '',
      notes: '',
    });
    setShowModal(true);
  };

  const openEditVehicleModal = (contract: any) => {
    setEditingVehicleContract(contract);
    setVehicleEditForm({
      vehicleCategory: contract.vehicleCategory || '',
      managementFee: contract.managementFee ? String(Math.round(contract.managementFee)) : '',
      vehicleType: contract.vehicleType || '',
      licensePlate: contract.licensePlate || '',
      chassisNumber: contract.chassisNumber || '',
      engineNumber: contract.engineNumber || '',
      manufactureYear: contract.manufactureYear || '',
      vehicleNotes: contract.vehicleNotes || '',
    });
  };

  const handleSaveVehicleInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicleContract) return;
    setSavingVehicleInfo(true);
    try {
      const res = await fetch(`/api/contracts/${editingVehicleContract.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vehicleEditForm),
      });
      const updated = await res.json().catch(() => null);
      if (!res.ok) throw new Error(updated?.error || 'Không thể lưu thông tin xe');

      setEditingVehicleContract(null);
      fetchContracts(true);
      setExportTargetContracts((prev) =>
        prev.map((item) => (item.id === editingVehicleContract.id ? { ...item, ...updated } : item))
      );
      if (showExportModal && exportTargetContracts[activePreviewIndex]?.id === editingVehicleContract.id) {
        fetchContractDetail(editingVehicleContract.id);
        setPreviewLoadedKey('');
        if (activeTabInModal === 'preview') {
          fetchPreviewHtml(editingVehicleContract.id, selectedTemplateId);
        }
      }
    } catch (err: any) {
      setNotification({
        title: 'Lỗi cập nhật thông tin xe',
        message: err?.message || 'Không thể cập nhật thông tin xe',
        type: 'error',
      });
    } finally {
      setSavingVehicleInfo(false);
    }
  };

  const openEditSalaryModal = (contract: any) => {
    if (!contract || !isSystemAdminUser) return;
    setEditingSalaryContract(contract);
    setSalaryEditForm({
      baseSalary: contract.baseSalary ? String(Math.round(contract.baseSalary)) : '0',
      responsibilitySalary: contract.responsibilitySalary
        ? String(Math.round(contract.responsibilitySalary))
        : '0',
      allowance: contract.allowance ? String(Math.round(contract.allowance)) : '0',
    });
  };

  const handleSaveSalaryInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSalaryContract) return;
    setSavingSalaryInfo(true);
    try {
      const res = await fetch(`/api/contracts/${editingSalaryContract.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(salaryEditForm),
      });
      const updated = await res.json().catch(() => null);
      if (!res.ok) throw new Error(updated?.error || 'Không thể cập nhật lương & phụ cấp');

      clearClientCache();
      setEditingSalaryContract(null);
      fetchContracts(true);
      setExportTargetContracts((prev) =>
        prev.map((item) => (item.id === editingSalaryContract.id ? { ...item, ...updated } : item))
      );
      if (showExportModal && exportTargetContracts[activePreviewIndex]?.id === editingSalaryContract.id) {
        fetchContractDetail(editingSalaryContract.id);
        setPreviewLoadedKey('');
        if (activeTabInModal === 'preview') {
          fetchPreviewHtml(editingSalaryContract.id, selectedTemplateId);
        }
      }
    } catch (err: any) {
      setNotification({
        title: 'Lỗi cập nhật lương & phụ cấp',
        message: err?.message || 'Không thể cập nhật lương & phụ cấp',
        type: 'error',
      });
    } finally {
      setSavingSalaryInfo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');

    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo hợp đồng');

      setShowModal(false);
      setFormData({
        employeeId: '',
        contractNumber: '',
        contractTypeId: '',
        startDate: new Date().toISOString().split('T')[0],
        durationUnit: 'MONTH',
        durationValue: '',
        endDate: '',
        baseSalary: '',
        responsibilitySalary: '',
        allowance: '',
        managementFee: '',
        vehicleCategory: '',
        vehicleType: '',
        licensePlate: '',
        chassisNumber: '',
        engineNumber: '',
        manufactureYear: '',
        vehicleNotes: '',
        notes: '',
      });
      fetchContracts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Không thể tạo hợp đồng');
    } finally {
      setSubmitting(false);
    }
  };

  // Server đã lọc, sắp xếp và phân trang sẵn đúng page hiện tại
  const totalPages = Math.max(1, Math.ceil(totalContracts / pageSize));
  const paginatedContracts = contracts;

  // Checkbox toggle handlers
  const toggleSelectAll = () => {
    const currentIds = paginatedContracts.map((c) => c.id);
    const allSelected = currentIds.length > 0 && currentIds.every((id) => selectedContractIds.includes(id));
    if (allSelected) {
      setSelectedContractIds(selectedContractIds.filter((id) => !currentIds.includes(id)));
      setSelectedContractsMap((prev) => {
        const next = { ...prev };
        for (const id of currentIds) delete next[id];
        return next;
      });
    } else {
      const merged = Array.from(new Set([...selectedContractIds, ...currentIds]));
      setSelectedContractIds(merged);
      setSelectedContractsMap((prev) => {
        const next = { ...prev };
        for (const c of paginatedContracts) next[c.id] = c;
        return next;
      });
    }
  };

  const toggleSelectContract = (id: string) => {
    if (selectedContractIds.includes(id)) {
      setSelectedContractIds(selectedContractIds.filter((item) => item !== id));
      setSelectedContractsMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else {
      setSelectedContractIds([...selectedContractIds, id]);
      const found = paginatedContracts.find((c) => c.id === id);
      if (found) {
        setSelectedContractsMap((prev) => ({ ...prev, [id]: found }));
      }
    }
  };

  const fetchContractDetail = (contractId: string) => {
    if (!contractId) return;
    setLoadingDetail(true);
    fetch(`/api/contracts/${contractId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setContractDetailData(data);
      })
      .catch(() => {
        setContractDetailData(null);
      })
      .finally(() => setLoadingDetail(false));
  };

  const fetchPreviewHtml = (contractId: string, templateId: string) => {
    if (!contractId) return;
    const effectiveTplId = templateId === 'AUTO' ? '' : templateId;
    setLoadingPreview(true);
    setPreviewLoadedKey(`${contractId}:${templateId}`);
    let url = `/api/contracts/${contractId}/preview-html`;
    if (effectiveTplId) url += `?templateId=${encodeURIComponent(effectiveTplId)}`;
    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setPreviewHtml(data.html || '');
        setPreviewData(data.data || null);
        if (data.pdfBase64) {
          const binary = window.atob(data.pdfBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          setPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return blobUrl;
          });
        } else {
          setPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
          });
        }
      })
      .catch(() => {
        setPreviewHtml('');
        setPreviewPdfUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return '';
        });
      })
      .finally(() => setLoadingPreview(false));
  };

  // Open Detail / Export & Preview Modal (Single contract or Selected Contracts)
  const openExportModal = async (
    targetContracts: any[],
    initialTab: 'detail' | 'preview' | 'templates' = 'preview'
  ) => {
    setExportTargetContracts(targetContracts);
    setActivePreviewIndex(0);
    setShowExportModal(true);
    setSelectedTemplateId('');
    setContractDetailData(null);
    setPreviewData(null);
    setPreviewHtml('');
    setPreviewLoadedKey('');
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setActiveTabInModal(initialTab);

    if (targetContracts.length > 0 && targetContracts[0]?.id) {
      fetchContractDetail(targetContracts[0].id);
    }

    try {
      const res = await fetch('/api/contract-templates');
      if (res.ok) {
        const data = await res.json();
        const allTemplates: any[] = data.templates || [];

        const targetTypeIds = targetContracts.map((c) => c.typeId || c.contractTypeId).filter(Boolean);
        const targetTypeNames = targetContracts
          .map((c) => String(c.contractTypeName || c.contractType || '').trim().toLowerCase())
          .filter(Boolean);
        const targetCompanyIds = targetContracts.map((c) => c.companyId).filter(Boolean);
        const targetBranchIds = targetContracts
          .map((c) => {
            const empFromList = employees.find((e) => e.id === c.employeeId || e.id === c.employee?.id);
            return c.employee?.branchId || empFromList?.branchId || '';
          })
          .filter(Boolean);
        const targetStaffGroups = targetContracts.map((c) => {
          const empFromList = employees.find((e) => e.id === c.employeeId || e.id === c.employee?.id);
          const rawGroup = String(c.employee?.staffGroup || empFromList?.staffGroup || '').trim().toUpperCase();
          if (rawGroup === 'OFFICE' || rawGroup === 'VĂN PHÒNG' || rawGroup === 'VAN PHONG') return 'OFFICE';
          if (rawGroup === 'DRIVER' || rawGroup === 'LÁI XE' || rawGroup === 'LAI XE') return 'DRIVER';
          const code = String(c.employee?.employeeCode || empFromList?.employeeCode || '').trim().toUpperCase();
          return /^[A-Z]+(A\d{3,}|9\d{3,}|TQ9\d{3,})$/.test(code) ? 'OFFICE' : 'DRIVER';
        });

        const matching = allTemplates
          .filter((t: any) => {
            if (
              t.contractTypeId === 'DECISION_RESIGNED' ||
              t.contractTypeId === 'DECISION_TERMINATED' ||
              t.contractTypeId === 'DEBT_CONFIRMATION'
            ) {
              return false;
            }
            const tplTypeName = String(t.contractType?.name || '').trim().toLowerCase();
            const matchesType =
              t.contractTypeId === 'ALL' ||
              t.isAllContractTypes ||
              (targetTypeIds.length === 0 && targetTypeNames.length === 0) ||
              targetTypeIds.includes(t.contractTypeId) ||
              (tplTypeName && targetTypeNames.includes(tplTypeName));
            const matchesCompany =
              targetCompanyIds.length === 0 ||
              t.isAllCompanies ||
              (t.companyIds && t.companyIds.some((cid: string) => targetCompanyIds.includes(cid)));
            const matchesBranch =
              targetBranchIds.length === 0 ||
              t.isAllBranches !== false ||
              (t.branchIds && t.branchIds.some((bid: string) => targetBranchIds.includes(bid)));
            const tplStaffGroup = t.staffGroup || 'ALL';
            const matchesStaffGroup =
              tplStaffGroup === 'ALL' ||
              targetStaffGroups.length === 0 ||
              targetStaffGroups.includes(tplStaffGroup);
            return matchesType && matchesCompany && matchesBranch && matchesStaffGroup;
          })
          .sort((a: any, b: any) => {
            const aTypeExact = a.contractTypeId && a.contractTypeId !== 'ALL' && targetTypeIds.includes(a.contractTypeId) ? 4 : 0;
            const bTypeExact = b.contractTypeId && b.contractTypeId !== 'ALL' && targetTypeIds.includes(b.contractTypeId) ? 4 : 0;
            const aBranchExact =
              a.isAllBranches === false && Array.isArray(a.branchIds) && a.branchIds.some((bid: string) => targetBranchIds.includes(bid))
                ? 2
                : 0;
            const bBranchExact =
              b.isAllBranches === false && Array.isArray(b.branchIds) && b.branchIds.some((bid: string) => targetBranchIds.includes(bid))
                ? 2
                : 0;
            const aStaffExact = a.staffGroup && a.staffGroup !== 'ALL' && targetStaffGroups.includes(a.staffGroup) ? 1 : 0;
            const bStaffExact = b.staffGroup && b.staffGroup !== 'ALL' && targetStaffGroups.includes(b.staffGroup) ? 1 : 0;
            return bTypeExact + bBranchExact + bStaffExact - (aTypeExact + aBranchExact + aStaffExact);
          });

        setTemplateRows(matching);
        const hasMultipleTypes = new Set(targetTypeIds).size > 1;
        const initialTemplateId = hasMultipleTypes
          ? 'AUTO'
          : matching.length > 0
          ? matching[0].id
          : 'AUTO';
        setSelectedTemplateId(initialTemplateId);

        if (targetContracts.length > 0 && initialTab === 'preview') {
          fetchPreviewHtml(targetContracts[0].id, initialTemplateId);
        }
      } else {
        setSelectedTemplateId('AUTO');
        if (targetContracts.length > 0 && initialTab === 'preview') {
          fetchPreviewHtml(targetContracts[0].id, 'AUTO');
        }
      }
    } catch {
      setTemplateRows([]);
      setSelectedTemplateId('AUTO');
      if (targetContracts.length > 0 && initialTab === 'preview') {
        fetchPreviewHtml(targetContracts[0].id, 'AUTO');
      }
    }
  };

  const handleSwitchModalTab = (nextTab: 'detail' | 'preview' | 'templates') => {
    setActiveTabInModal(nextTab);
    const currentContract = exportTargetContracts[activePreviewIndex];
    if (nextTab === 'preview' && currentContract?.id) {
      const targetKey = `${currentContract.id}:${selectedTemplateId}`;
      if (previewLoadedKey !== targetKey && !loadingPreview) {
        fetchPreviewHtml(currentContract.id, selectedTemplateId);
      }
    }
  };

  const handleSwitchPreviewContract = (index: number) => {
    setActivePreviewIndex(index);
    const target = exportTargetContracts[index];
    if (target) {
      fetchContractDetail(target.id);
      if (activeTabInModal === 'preview') {
        fetchPreviewHtml(target.id, selectedTemplateId);
      }
    }
  };

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (exportTargetContracts[activePreviewIndex] && activeTabInModal === 'preview') {
      fetchPreviewHtml(exportTargetContracts[activePreviewIndex].id, templateId);
    } else {
      setPreviewLoadedKey('');
    }
  };

  const executeContractsDownload = async (
    targetList: any[],
    exportFormat: 'pdf' | 'docx',
    tplId: string,
    closeModalAfter = false
  ) => {
    if (!targetList.length) return;
    setExportingZip(true);
    setExportingFormat(exportFormat);
    const ext = exportFormat === 'pdf' ? 'pdf' : 'docx';
    const effectiveTplId = tplId && tplId !== 'AUTO' ? tplId : '';
    const selectedTpl = effectiveTplId ? templateRows.find((t: any) => t.id === effectiveTplId) : null;
    const selectedTplName = String(selectedTpl?.name || '').trim();
    const tplQuery = effectiveTplId ? `templateId=${encodeURIComponent(effectiveTplId)}&` : '';

    try {
      if (targetList.length === 1) {
        const contract = targetList[0];
        const downloadUrl = `/api/contracts/${contract.id}/export-docx?${tplQuery}format=${ext}`;
        const response = await fetch(downloadUrl);
        if (!response.ok) {
          const errData = await response.json().catch(() => null);
          throw new Error(errData?.error || `Không thể tải tệp hợp đồng ${ext.toUpperCase()}`);
        }
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        const empCode = contract.employee?.employeeCode || 'NV';
        const empName = contract.employee?.fullName || 'NhanVien';
        const docLabel = selectedTplName || contract.contractTypeName || contract.contractType || 'HopDong';
        const fileName = `${empCode}_${empName}_${docLabel}.${ext}`.replace(/[/\\?%*:|"<>]/g, '_');

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
      } else {
        const zip = new JSZip();
        let addedCount = 0;
        const usedFileNames = new Set<string>();
        for (let i = 0; i < targetList.length; i++) {
          const contract = targetList[i];
          const downloadUrl = `/api/contracts/${contract.id}/export-docx?${tplQuery}format=${ext}`;
          const response = await fetch(downloadUrl);
          if (!response.ok) continue;

          const arrayBuffer = await response.arrayBuffer();
          const empCode = contract.employee?.employeeCode || 'NV';
          const empName = contract.employee?.fullName || 'NhanVien';
          const docLabel = selectedTplName || contract.contractTypeName || contract.contractType || 'HopDong';
          let baseName = `${empCode}_${empName}_${docLabel}`.replace(/[/\\?%*:|"<>]/g, '_');
          let fileName = `${baseName}.${ext}`;
          if (usedFileNames.has(fileName)) {
            baseName = `${baseName}_${String(contract.contractNumber || i + 1).replace(/[/\\?%*:|"<>]/g, '-')}`;
            fileName = `${baseName}.${ext}`;
          }
          usedFileNames.add(fileName);

          zip.file(fileName, arrayBuffer);
          addedCount++;
        }

        if (addedCount === 0) {
          throw new Error(`Không thể kết xuất tệp hợp đồng ${ext.toUpperCase()} cho các bản ghi đã chọn.`);
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const zipUrl = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.href = zipUrl;
        const dateStr = format(new Date(), 'yyyyMMdd');
        const zipPrefix = (selectedTplName || 'DanhSachHopDong').replace(/[/\\?%*:|"<>]/g, '_');
        link.download = `${zipPrefix}_${ext.toUpperCase()}_${dateStr}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(zipUrl);
      }
      if (closeModalAfter) setShowExportModal(false);
    } catch (err: any) {
      console.error(err);
      setNotification({
        title: 'Lỗi tải hợp đồng',
        message: err?.message || `Không thể tải tệp hợp đồng ${ext.toUpperCase()}. Vui lòng thử lại.`,
        type: 'error',
      });
    } finally {
      setExportingZip(false);
      setExportingFormat(null);
    }
  };

  const handleDoExport = async (exportFormat: 'pdf' | 'docx' = 'pdf') => {
    await executeContractsDownload(exportTargetContracts, exportFormat, selectedTemplateId, true);
  };

  const handleExportContractsExcel = async (onlySelected = false) => {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const res = await fetch('/api/contracts/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractIds: onlySelected ? selectedContractIds : undefined,
          filters: {
            search: searchKeyword.trim(),
            status: filterStatus,
            typeId: filterType,
            sortBy: sort.key,
            sortDir: sort.dir,
          },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'Không thể xuất danh sách hợp đồng ra Excel');
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const dateStr = new Date().toISOString().slice(0, 10).split('-').reverse().join('-');
      a.download = `Danh_Sach_Hop_Dong_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      setNotification({
        title: 'Lỗi xuất Excel',
        message: err?.message || 'Không thể tải tệp Excel danh sách hợp đồng. Vui lòng thử lại.',
        type: 'error',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const handlePrintDocument = () => {
    if (previewPdfUrl) {
      const iframeEl = document.getElementById('contract-preview-pdf-iframe') as HTMLIFrameElement | null;
      if (iframeEl?.contentWindow) {
        iframeEl.contentWindow.focus();
        iframeEl.contentWindow.print();
        return;
      }
      window.open(previewPdfUrl, '_blank');
      return;
    }
    if (!previewHtml) return;
    const printWin = window.open('', '_blank', 'width=900,height=1000');
    if (!printWin) return;
    printWin.document.write(`
      <html>
        <head>
          <title>In Hợp Đồng</title>
          <style>
            @page { size: A4; margin: 20mm; }
            body {
              font-family: "Times New Roman", Times, serif;
              color: #000;
              line-height: 1.6;
              font-size: 13pt;
            }
            p { margin-bottom: 0.6em; }
            h1, h2, h3 { font-weight: bold; text-align: center; margin-top: 1em; margin-bottom: 0.5em; }
            table { width: 100%; border-collapse: collapse; margin: 1em 0; }
            td, th { border: 1px solid #cbd5e1; padding: 6px 10px; }
          </style>
        </head>
        <body>${previewHtml}</body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2 font-heading">
            <FileSignature className="w-5 h-5 sm:w-6 sm:h-6 text-[#689f38] shrink-0" />
            <span>Hợp đồng Lao động & Phụ lục (DOCX Export Engine)</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={exportingExcel || totalContracts === 0}
            onClick={() => handleExportContractsExcel(false)}
            className="w-full sm:w-auto justify-center bg-emerald-50 hover:bg-emerald-100 disabled:bg-slate-100 disabled:text-slate-400 text-emerald-800 border border-emerald-300 disabled:border-slate-200 px-3.5 sm:px-4 py-2 rounded-lg font-bold text-xs sm:text-sm shadow-sm flex items-center gap-2 transition cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{exportingExcel ? 'Đang xuất Excel...' : 'Xuất Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => router.push('/contract-templates')}
            className="w-full sm:w-auto justify-center bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 sm:px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#689f38] shrink-0" /> <span>Khai báo mẫu hợp đồng (Multi-Company)</span>
          </button>
          <button
            onClick={openCreateContractModal}
            className="w-full sm:w-auto justify-center bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition cursor-pointer text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tạo Hợp đồng mới</span>
          </button>
        </div>
      </div>

      {/* Floating Batch Selection Bar */}
      {selectedContractIds.length > 0 && (
        <div className="bg-[#f1f8e9] border border-[#c5e1a5] rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2 text-[#2e4619] font-bold text-sm font-heading">
            <span className="bg-[#689f38] text-white rounded-full px-2.5 py-0.5 text-xs font-bold shadow-xs">
              {selectedContractIds.length}
            </span>
            <span>Hợp đồng đã chọn theo Checkbox</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingExcel}
              onClick={() => handleExportContractsExcel(true)}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold px-3.5 sm:px-4 py-2 rounded-lg shadow-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {exportingExcel
                ? 'Đang xuất Excel...'
                : `Xuất Excel (${selectedContractIds.length} HĐ)`}
            </button>
            <button
              type="button"
              disabled={exportingZip}
              onClick={() => {
                const targetContracts = selectedContractIds
                  .map((id) => selectedContractsMap[id] || contracts.find((c) => c.id === id))
                  .filter(Boolean);
                executeContractsDownload(targetContracts, 'docx', 'AUTO', false);
              }}
              className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-bold px-3.5 sm:px-4 py-2 rounded-lg shadow-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {exportingZip && exportingFormat === 'docx'
                ? 'Đang tạo DOCX...'
                : selectedContractIds.length > 1
                ? `Xuất Word (${selectedContractIds.length} HĐ .ZIP)`
                : 'Xuất Word (.DOCX)'}
            </button>
            <button
              type="button"
              onClick={() => {
                const targetContracts = selectedContractIds
                  .map((id) => selectedContractsMap[id] || contracts.find((c) => c.id === id))
                  .filter(Boolean);
                openExportModal(targetContracts, 'preview');
              }}
              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 text-xs font-bold px-3.5 sm:px-4 py-2 rounded-lg shadow-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <Eye className="w-4 h-4" /> Xem trước & Xuất (.DOCX / .PDF)
            </button>
            <button
              type="button"
              onClick={() => {
                const targetContracts = selectedContractIds
                  .map((id) => selectedContractsMap[id] || contracts.find((c) => c.id === id))
                  .filter(Boolean);
                promptDeleteContracts(targetContracts);
              }}
              className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold px-3 py-2 rounded-lg shadow-2xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" /> Xóa ({selectedContractIds.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedContractIds([]);
                setSelectedContractsMap({});
              }}
              className="text-slate-500 hover:text-slate-800 text-xs font-semibold px-2 py-1 cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 w-full">
          <SearchBar
            value={searchKeyword}
            onSearch={(val) => {
              setSearchKeyword(val);
              setCurrentPage(1);
            }}
            placeholder="Tìm theo số HĐ, họ tên, mã NV..."
            className="w-full sm:flex-1 max-w-lg"
          />

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <div className="w-full sm:w-48">
              <SearchableSelect
                size="sm"
                value={filterType}
                onChange={(val) => {
                  setFilterType(val || 'ALL');
                  setCurrentPage(1);
                }}
                placeholder="Tất cả loại HĐ"
                options={[
                  { value: 'ALL', label: 'Tất cả loại HĐ' },
                  ...contractTypes.map((t) => ({
                    value: t.id,
                    label: `${t.name} (${t.code})`,
                  })),
                ]}
              />
            </div>

            <div className="w-full sm:w-44">
              <SearchableSelect
                size="sm"
                value={filterStatus}
                onChange={(val) => {
                  setFilterStatus(val || 'ALL');
                  setCurrentPage(1);
                }}
                placeholder="Tất cả trạng thái"
                options={[
                  { value: 'ALL', label: 'Tất cả trạng thái' },
                  { value: 'ACTIVE', label: 'Còn hiệu lực' },
                  { value: 'EXPIRED', label: 'Đã hết hạn' },
                  { value: 'TERMINATED', label: 'Đã chấm dứt' },
                ]}
              />
            </div>

            {(searchKeyword || filterType !== 'ALL' || filterStatus !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchKeyword('');
                  setFilterType('ALL');
                  setFilterStatus('ALL');
                  setCurrentPage(1);
                }}
                className="col-span-2 sm:col-span-1 text-xs text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 transition cursor-pointer"
                title="Xóa bộ lọc"
              >
                <RotateCcw className="w-3 h-3" /> Đặt lại
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-slate-500 font-medium shrink-0">
          Tổng số: <strong className="text-slate-800 font-semibold">{totalContracts}</strong> hợp đồng
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={paginatedContracts.length > 0 && paginatedContracts.every((c) => selectedContractIds.includes(c.id))}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-[#689f38] focus:ring-[#8BC34A] w-4 h-4 cursor-pointer"
                    title="Chọn tất cả hợp đồng trên trang này"
                  />
                </th>
                <SortableTh label="Số hợp đồng" sortKey="contractNumber" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap min-w-[170px]" />
                <SortableTh label="Nhân viên ký" sortKey="employeeName" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap min-w-[170px]" />
                <SortableTh label="Loại hợp đồng" sortKey="contractType" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap min-w-[160px]" />
                <SortableTh label="Ngày bắt đầu" sortKey="startDate" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap" />
                <SortableTh label="Ngày hết hạn" sortKey="endDate" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap" />
                <SortableTh label="Lương & phụ cấp" sortKey="baseSalary" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap" />
                <SortableTh label="Trạng thái" sortKey="status" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap" />
                <SortableTh label="Ghi chú" sortKey="notes" sort={sort} onSort={handleSort} className="px-4 py-3.5 whitespace-nowrap max-w-[160px]" />
                <th className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] w-[275px] min-w-[275px]">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedContracts.length > 0 ? (
                paginatedContracts.map((c) => {
                  const isChecked = selectedContractIds.includes(c.id);
                  return (
                    <tr
                      key={c.id}
                      onDoubleClick={() => openExportModal([c], 'detail')}
                      title="Nhấn đúp để xem chi tiết hợp đồng & xuất DOCX / PDF"
                      className={`group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none ${isChecked ? 'bg-[#f1f8e9]/70' : ''}`}
                    >
                      <td className="px-4 py-3.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectContract(c.id)}
                          className="rounded border-slate-300 text-[#689f38] focus:ring-[#8BC34A] w-4 h-4 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[#33691e] tracking-tight whitespace-nowrap">{c.contractNumber}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{c.employee?.fullName}</div>
                        <div className="text-xs text-slate-400 font-mono mt-0.5">{c.employee?.employeeCode}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-semibold rounded-full bg-[#f1f8e9] text-[#33691e] border border-[#c5e1a5] px-2.5 py-1 inline-block shadow-2xs">
                            {c.contractTypeName || c.contractType}
                          </span>
                          {(c.vehicleCategory || c.licensePlate) && (
                            <span className="text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-md px-2 py-0.5 inline-flex items-center gap-1">
                              <span>{c.vehicleCategory || 'Xe HTKD'}</span>
                              {c.licensePlate && <span className="font-mono font-bold">• {c.licensePlate}</span>}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-slate-600">{formatVNDate(c.startDate)}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                        {c.endDate ? (
                          <span className="font-semibold text-slate-700 font-mono">{formatVNDate(c.endDate)}</span>
                        ) : (
                          <span className="text-slate-400 font-medium">Vô thời hạn</span>
                        )}
                      </td>
                      <td
                        className="px-4 py-3.5 text-xs whitespace-nowrap"
                        onClick={isSystemAdminUser ? (e) => e.stopPropagation() : undefined}
                      >
                        {isSystemAdminUser ? (
                          <button
                            type="button"
                            onClick={() => openEditSalaryModal(c)}
                            title="Bấm để sửa Lương cơ bản, Lương trách nhiệm & Phụ cấp"
                            className="text-left group/sal rounded-lg px-2 py-1 -mx-2 -my-1 hover:bg-[#f1f8e9] border border-transparent hover:border-[#c5e1a5] transition cursor-pointer"
                          >
                            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                              <span>Lương: {formatCurrency(c.baseSalary)} đ</span>
                              <Pencil className="w-3 h-3 text-[#689f38] opacity-0 group-hover/sal:opacity-100 transition" />
                            </div>
                            {Number(c.responsibilitySalary || 0) > 0 && (
                              <div className="text-[#2e5318] font-medium mt-0.5">
                                Lương TN: {formatCurrency(c.responsibilitySalary)} đ
                              </div>
                            )}
                            <div className="text-slate-500 mt-0.5">Phụ cấp: {formatCurrency(c.allowance)} đ</div>
                          </button>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">
                              Lương: {formatCurrency(c.baseSalary)} đ
                            </div>
                            {Number(c.responsibilitySalary || 0) > 0 && (
                              <div className="text-[#2e5318] font-medium mt-0.5">
                                Lương TN: {formatCurrency(c.responsibilitySalary)} đ
                              </div>
                            )}
                            <div className="text-slate-500 mt-0.5">Phụ cấp: {formatCurrency(c.allowance)} đ</div>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`${
                            c.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : c.status === 'EXPIRED'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          } text-xs px-2.5 py-1 rounded-md font-semibold inline-block`}
                        >
                          {c.status === 'ACTIVE'
                            ? 'Còn hiệu lực'
                            : c.status === 'EXPIRED'
                            ? 'Đã hết hạn'
                            : 'Đã chấm dứt'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 max-w-[160px] truncate" title={c.notes || ''}>
                        {c.notes || '-'}
                      </td>
                      <td className={`px-4 py-3.5 text-right whitespace-nowrap sticky right-0 z-10 transition shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] ${isChecked ? 'bg-[#edf7df]' : 'bg-white group-hover:bg-slate-50'}`}>
                        <div className="flex items-center justify-end gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={() => openExportModal([c], 'preview')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition shrink-0 w-[102px] justify-center cursor-pointer"
                            title="Xem chi tiết, Xem trước & Xuất DOCX / PDF"
                          >
                            <Eye className="w-3.5 h-3.5 text-blue-600" />
                            <span>Xem & Xuất</span>
                          </button>
                          {c.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => promptTerminateContract(c)}
                              className="inline-flex items-center text-xs font-semibold text-[#2e5318] bg-[#f1f8e9] border border-[#c5e1a5] hover:bg-[#dcedc8] px-2.5 py-1.5 rounded-lg transition shrink-0 w-[68px] justify-center cursor-pointer"
                              title="Kết thúc hợp đồng này"
                            >
                              Kết thúc
                            </button>
                          ) : (
                            <div className="w-[68px] text-center text-xs text-slate-400 font-medium select-none shrink-0">
                              —
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => promptDeleteContracts([c])}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 px-2.5 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                            title="Xóa hợp đồng này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : loadingContracts ? (
                <tr>
                  <td colSpan={10} className="text-center py-10 text-slate-500 animate-pulse font-medium">
                    Đang tải danh sách hợp đồng...
                  </td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={10} className="text-center py-10 text-slate-400">
                    Không tìm thấy hợp đồng nào phù hợp với bộ lọc tìm kiếm.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalContracts > 0 && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>Hiển thị</span>
              <div className="w-36">
                <SearchableSelect
                  size="sm"
                  value={String(pageSize)}
                  onChange={(val) => {
                    setPageSize(Number(val) || 50);
                    setCurrentPage(1);
                  }}
                  placeholder="50 dòng / trang"
                  options={[
                    { value: '50', label: '50 dòng / trang' },
                    { value: '100', label: '100 dòng / trang' },
                    { value: '150', label: '150 dòng / trang' },
                    { value: '200', label: '200 dòng / trang' },
                  ]}
                />
              </div>
              <span>
                (Từ {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, totalContracts)} / {totalContracts})
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Trước
              </button>
              <span className="px-3 py-1 font-semibold text-slate-800">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 cursor-pointer"
              >
                Sau <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL CHI TIẾT, XEM TRƯỚC VĂN BẢN & XUẤT DOCX / PDF */}
      {showExportModal && (() => {
        const activeContract = exportTargetContracts[activePreviewIndex] || {};
        const detailContract = contractDetailData?.contract || activeContract;
        const fmt = contractDetailData?.formattedData || previewData || {};
        const empObj = detailContract?.employee || activeContract?.employee || {};
        const empId = empObj?.id || detailContract?.employeeId || activeContract?.employeeId || '';
        const isHdhtkdDetail = Boolean(
          detailContract?.contractType === 'HDHTKD' ||
            detailContract?.contractType === 'BUSINESS_COOPERATION' ||
            String(detailContract?.contractTypeName || activeContract?.contractTypeName || fmt?.contractTypeName || '')
              .toLowerCase()
              .includes('hợp tác kinh doanh') ||
            detailContract?.vehicleCategory ||
            detailContract?.licensePlate
        );
        return (
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 max-h-[95vh] flex flex-col overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
            <div className="p-6 space-y-4 flex-1 flex flex-col overflow-hidden">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#689f38]" />
                  Chi tiết, Xem trước & Xuất Hợp đồng (DOCX / PDF)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {exportTargetContracts.length > 1 ? (
                    <>Đang chọn: <strong>{exportTargetContracts.length} hợp đồng</strong></>
                  ) : (
                    <>
                      Số HĐ: <strong className="font-mono text-slate-800">{activeContract?.contractNumber || '—'}</strong> — Nhân sự:{' '}
                      <strong className="text-slate-800">{empObj?.fullName || fmt?.hoTen || '—'}</strong>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Contract Switcher for Bulk Preview */}
            {exportTargetContracts.length > 1 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-semibold text-slate-700">
                  Đang xem hợp đồng ({activePreviewIndex + 1}/{exportTargetContracts.length}):
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:pb-0">
                  {exportTargetContracts.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSwitchPreviewContract(idx)}
                      className={`px-3 py-1 rounded-lg font-bold text-xs whitespace-nowrap transition flex items-center gap-1 cursor-pointer ${
                        activePreviewIndex === idx
                          ? 'bg-[#8BC34A] text-[#0F1F0E] shadow-xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{c.contractNumber}</span>
                      <span className="font-normal opacity-90">({c.employee?.fullName})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Modal Tabs */}
            <div className="flex flex-wrap border-b border-slate-200 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSwitchModalTab('detail')}
                className={`px-4 py-2 font-semibold text-xs rounded-t-lg transition flex items-center gap-1.5 cursor-pointer ${
                  activeTabInModal === 'detail'
                    ? 'bg-[#8BC34A] text-[#0F1F0E] font-bold shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <FileCheck className="w-3.5 h-3.5" />
                Thông tin Chi tiết Hợp đồng
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalTab('preview')}
                className={`px-4 py-2 font-semibold text-xs rounded-t-lg transition flex items-center gap-1.5 cursor-pointer ${
                  activeTabInModal === 'preview'
                    ? 'bg-[#8BC34A] text-[#0F1F0E] font-bold shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Xem trước Văn bản (A4 Live Preview)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalTab('templates')}
                className={`px-4 py-2 font-semibold text-xs rounded-t-lg transition flex items-center gap-1.5 cursor-pointer ${
                  activeTabInModal === 'templates'
                    ? 'bg-[#8BC34A] text-[#0F1F0E] font-bold shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                Chọn Mẫu file DOCX ({templateRows.length} mẫu)
              </button>
            </div>

            {/* Tab 0: Contract Details */}
            {activeTabInModal === 'detail' && (
              <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs sm:text-sm">
                {/* Summary Banner */}
                <div className="rounded-xl border border-[#c5e1a5] bg-[#f1f8e9]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-base text-[#2e4619]">
                        {detailContract?.contractNumber || '—'}
                      </span>
                      <span className="text-xs font-bold rounded-full bg-white text-[#33691e] border border-[#c5e1a5] px-2.5 py-0.5">
                        {activeContract?.contractTypeName || fmt?.contractTypeName || detailContract?.contractType || 'Hợp đồng'}
                      </span>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                          detailContract?.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : detailContract?.status === 'EXPIRED'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {detailContract?.status === 'ACTIVE'
                          ? 'Còn hiệu lực'
                          : detailContract?.status === 'EXPIRED'
                          ? 'Đã hết hạn'
                          : 'Đã chấm dứt'}
                      </span>
                      {loadingDetail && (
                        <span className="text-[11px] text-slate-500 animate-pulse">Đang tải chi tiết...</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600">
                      Nhân sự ký kết: <strong className="text-slate-900">{empObj?.fullName || fmt?.hoTen || '—'}</strong>{' '}
                      {empObj?.employeeCode ? (
                        <span className="font-mono text-[#33691e] font-bold">({empObj.employeeCode})</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {empId && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportModal(false);
                          router.push(`/employees/${empId}`);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold shadow-2xs transition cursor-pointer"
                      >
                        <span>Mở hồ sơ nhân viên</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#689f38]" />
                      </button>
                    )}
                    {detailContract?.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportModal(false);
                          promptTerminateContract(activeContract);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition cursor-pointer"
                      >
                        Kết thúc HĐ
                      </button>
                    )}
                  </div>
                </div>

                {/* Grid 2 Columns: Contract Info & Employee/Signer Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Block 1: Thông tin Hợp đồng & Thời hạn */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-2xs">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2">
                      1. Thông tin Hợp đồng & Thời hạn
                    </h3>
                    <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
                      <div className="text-slate-500">Số hợp đồng:</div>
                      <div className="font-mono font-bold text-slate-900">{detailContract?.contractNumber || '—'}</div>

                      <div className="text-slate-500">Loại hợp đồng:</div>
                      <div className="font-semibold text-slate-800">
                        {activeContract?.contractTypeName || fmt?.contractTypeName || detailContract?.contractType || '—'}
                      </div>

                      <div className="text-slate-500">Ngày ký hợp đồng:</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {formatVNDate(detailContract?.signDate || detailContract?.startDate, '—')}
                      </div>

                      <div className="text-slate-500">Ngày bắt đầu:</div>
                      <div className="font-mono font-semibold text-[#2e4619]">
                        {formatVNDate(detailContract?.startDate, '—')}
                      </div>

                      <div className="text-slate-500">Ngày hết hạn:</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {detailContract?.endDate ? formatVNDate(detailContract.endDate) : 'Không thời hạn'}
                      </div>

                      <div className="text-slate-500">Thời hạn hợp đồng:</div>
                      <div className="font-semibold text-slate-800">{fmt?.thoiHanHopDong || (detailContract?.endDate ? 'Có thời hạn' : 'Không thời hạn')}</div>

                      <div className="text-slate-500">Ghi chú hợp đồng:</div>
                      <div className="text-slate-700 break-words">{detailContract?.notes || '—'}</div>
                    </div>
                  </div>

                  {/* Block 2: Thông tin Nhân sự & Đơn vị ký kết */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-2xs">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2">
                      2. Nhân sự & Đơn vị ký kết
                    </h3>
                    <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
                      <div className="text-slate-500">Họ và tên / Mã NV:</div>
                      <div className="font-bold text-slate-900">
                        {empObj?.fullName || fmt?.hoTen || '—'}{' '}
                        {empObj?.employeeCode ? <span className="font-mono text-[#33691e]">({empObj.employeeCode})</span> : ''}
                      </div>

                      <div className="text-slate-500">Phòng ban / Chức vụ:</div>
                      <div className="font-semibold text-slate-800">
                        {[fmt?.departmentName, fmt?.positionName].filter(Boolean).join(' • ') || '—'}
                      </div>

                      <div className="text-slate-500">Số CCCD / Ngày cấp:</div>
                      <div className="font-mono text-slate-800">
                        {empObj?.cccdNumber || fmt?.soCccd || '—'}
                        {(empObj?.cccdDate || fmt?.ngayCapCccd) ? ` (${empObj?.cccdDate ? formatVNDate(empObj.cccdDate) : fmt?.ngayCapCccd})` : ''}
                      </div>

                      <div className="text-slate-500">Số điện thoại:</div>
                      <div className="font-mono text-slate-800">{empObj?.phone || fmt?.soDienThoai || '—'}</div>

                      <div className="text-slate-500">Đơn vị / Chi nhánh:</div>
                      <div className="font-semibold text-slate-800">
                        {detailContract?.company?.name || fmt?.companyName || '—'}
                        {(empObj?.branch?.name || fmt?.branchName) ? ` — CN ${empObj?.branch?.name || fmt?.branchName}` : ''}
                      </div>

                      <div className="text-slate-500">Đại diện ký kết:</div>
                      <div className="font-semibold text-slate-800">
                        {fmt?.signerName ? `${fmt.signerName}${fmt?.signerTitle ? ` (${fmt.signerTitle})` : ''}` : '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Block 3: Lương, Phụ cấp & Phí quản lý */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      3. Chế độ Lương, Phụ cấp & Phí quản lý
                    </h3>
                    {isSystemAdminUser && (
                      <button
                        type="button"
                        onClick={() => openEditSalaryModal(detailContract)}
                        className="px-2.5 py-1 rounded-lg border border-[#8BC34A] bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e5318] text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-2xs transition"
                      >
                        <Pencil className="w-3 h-3 text-[#33691e]" /> Sửa Lương & Phụ cấp
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-slate-500">Lương cơ bản:</div>
                      <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                        {formatCurrency(detailContract?.baseSalary || 0)} đ
                      </div>
                      {Number(detailContract?.baseSalary || 0) > 0 && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5">
                          {formatCurrencyWords(detailContract?.baseSalary)}
                        </div>
                      )}
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-slate-500">Lương trách nhiệm:</div>
                      <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                        {formatCurrency(detailContract?.responsibilitySalary || 0)} đ
                      </div>
                      {Number(detailContract?.responsibilitySalary || 0) > 0 && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5">
                          {formatCurrencyWords(detailContract?.responsibilitySalary)}
                        </div>
                      )}
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-slate-500">Phụ cấp:</div>
                      <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                        {formatCurrency(detailContract?.allowance || 0)} đ
                      </div>
                      {Number(detailContract?.allowance || 0) > 0 && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5">
                          {formatCurrencyWords(detailContract?.allowance)}
                        </div>
                      )}
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-slate-500">
                        {isHdhtkdDetail ? 'Phí quản lý (VNĐ/ngày):' : 'Tổng lương & phụ cấp:'}
                      </div>
                      <div className="font-mono font-bold text-sm text-[#2e4619] mt-0.5">
                        {isHdhtkdDetail
                          ? `${formatCurrency(detailContract?.managementFee || 0)} đ/ngày`
                          : `${formatCurrency(
                              Number(detailContract?.baseSalary || 0) +
                                Number(detailContract?.responsibilitySalary || 0) +
                                Number(detailContract?.allowance || 0)
                            )} đ`}
                      </div>
                      {isHdhtkdDetail && Number(detailContract?.managementFee || 0) > 0 && (
                        <div className="text-[11px] text-[#33691e] italic mt-0.5">
                          {formatCurrencyWords(detailContract?.managementFee)}/ngày
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Block 4: Thông tin Xe / Tài sản HTKD (nếu là HDHTKD) */}
                {isHdhtkdDetail && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-200/70 pb-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-sky-950">
                        4. Thông tin Phương tiện / Tài sản Hợp tác kinh doanh
                      </h3>
                      <button
                        type="button"
                        onClick={() => openEditVehicleModal(detailContract)}
                        className="px-2.5 py-1 rounded-lg border border-sky-300 bg-white hover:bg-sky-100 text-sky-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Settings className="w-3 h-3 text-sky-600" /> Sửa thông tin Xe / Phí QL
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 block">Hình thức / Loại xe:</span>
                        <strong className="text-slate-900">{detailContract?.vehicleCategory || 'Chưa cập nhật'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Dòng xe:</span>
                        <strong className="text-slate-900">{detailContract?.vehicleType || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Biển kiểm soát:</span>
                        <strong className="font-mono text-sky-900">{detailContract?.licensePlate || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Số khung:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailContract?.chassisNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Số máy:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailContract?.engineNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Năm sản xuất:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailContract?.manufactureYear || '—'}</span>
                      </div>
                      {detailContract?.vehicleNotes && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-slate-500">Ghi chú phương tiện: </span>
                          <span className="text-slate-800">{detailContract.vehicleNotes}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 1: Live A4 Preview */}
            {activeTabInModal === 'preview' && (
              <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                {loadingPreview ? (
                  <div className="p-12 text-center text-slate-500 animate-pulse font-medium">
                    Đang kết xuất bản xem trước mẫu hợp đồng theo chuẩn PDF (Khổ A4)...
                  </div>
                ) : previewPdfUrl ? (
                  <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-700 shadow-md">
                    <iframe
                      id="contract-preview-pdf-iframe"
                      src={`${previewPdfUrl}#toolbar=1&navpanes=0&view=FitH`}
                      className="w-full h-[70vh] border-0 bg-white"
                      title="Xem trước Hợp đồng (PDF)"
                    />
                  </div>
                ) : previewHtml ? (
                  <div className="bg-white p-8 border border-slate-300 shadow-md rounded-lg max-h-[65vh] overflow-y-auto">
                    <style dangerouslySetInnerHTML={{ __html: `
                      .docx-preview-content {
                        font-family: 'Times New Roman', Times, serif;
                        color: #1e293b;
                        line-height: 1.6;
                        font-size: 14px;
                      }
                      .docx-preview-content p {
                        margin-bottom: 0.6em;
                      }
                      .docx-preview-content h1, .docx-preview-content h2, .docx-preview-content h3 {
                        font-weight: bold;
                        text-align: center;
                        margin-top: 1em;
                        margin-bottom: 0.5em;
                      }
                      .docx-preview-content table {
                        width: 100%;
                        border-collapse: collapse;
                        margin: 1em 0;
                      }
                      .docx-preview-content td, .docx-preview-content th {
                        border: 1px solid #cbd5e1;
                        padding: 6px 10px;
                      }
                    ` }} />
                    <div className="docx-preview-content" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                  </div>
                ) : (
                  <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-lg">
                    Không thể tải nội dung xem trước mẫu hợp đồng.
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Choose Template */}
            {activeTabInModal === 'templates' && (
              <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Danh sách Mẫu Hợp Đồng khả dụng cho Loại hợp đồng này:
                </label>

                <div className="space-y-2">
                  {exportTargetContracts.length > 1 && (
                    <label
                      className={`flex items-start p-3 border rounded-xl cursor-pointer transition ${
                        selectedTemplateId === 'AUTO'
                          ? 'border-[#8BC34A] bg-[#f1f8e9]/60 shadow-sm'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="templateSelect"
                        value="AUTO"
                        checked={selectedTemplateId === 'AUTO'}
                        onChange={() => handleSelectTemplate('AUTO')}
                        className="mt-0.5 text-[#689f38] focus:ring-[#8BC34A]"
                      />
                      <div className="ml-3 space-y-0.5">
                        <div className="text-sm font-bold text-slate-800">
                          Tự động khớp mẫu chuẩn theo từng Loại Hợp đồng & Chi nhánh
                        </div>
                        <div className="text-xs text-slate-500">
                          Khuyên dùng khi xuất hàng loạt nhiều hợp đồng thuộc các loại hoặc chi nhánh khác nhau.
                        </div>
                      </div>
                    </label>
                  )}
                  {templateRows.length > 0 ? (
                    templateRows.map((tpl: any) => (
                      <label
                        key={tpl.id}
                        className={`flex items-start p-3 border rounded-xl cursor-pointer transition ${
                          selectedTemplateId === tpl.id
                            ? 'border-[#8BC34A] bg-[#f1f8e9]/60 shadow-sm'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="templateSelect"
                          value={tpl.id}
                          checked={selectedTemplateId === tpl.id}
                          onChange={() => handleSelectTemplate(tpl.id)}
                          className="mt-0.5 text-[#689f38] focus:ring-[#8BC34A]"
                        />
                        <div className="ml-3 space-y-0.5">
                          <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
                            <span>{tpl.name}</span>
                            {tpl.contractType && (
                              <span className="text-[10px] font-semibold bg-[#f1f8e9] text-[#33691e] px-2 py-0.5 rounded-full">
                                {tpl.contractType.name}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-slate-500">File DOCX: {tpl.fileName}</div>
                          {tpl.description && <div className="text-xs text-slate-400">{tpl.description}</div>}
                        </div>
                      </label>
                    ))
                  ) : (
                    <div className="p-4 bg-amber-50 text-amber-900 border border-amber-200 rounded-xl text-xs space-y-2">
                      <div className="font-bold flex items-center gap-1.5 text-amber-950 text-sm">
                        Chưa khai báo Mẫu hợp đồng riêng cho Loại hợp đồng này
                      </div>
                      <p>
                        Hệ thống sẽ sử dụng mẫu hợp đồng mặc định nếu tải xuống ngay, hoặc bạn có thể tải mẫu Word riêng tại mục Khai báo Mẫu hợp đồng.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportModal(false);
                          router.push('/contract-templates');
                        }}
                        className="inline-flex items-center gap-1 bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold px-3 py-1.5 rounded-lg transition mt-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Chuyển sang trang &quot;Khai báo Mẫu hợp đồng&quot;
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bottom Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!previewPdfUrl && !previewHtml) {
                      handleSwitchModalTab('preview');
                      return;
                    }
                    handlePrintDocument();
                  }}
                  className="px-3.5 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  {previewPdfUrl || previewHtml ? 'In văn bản' : 'Xem bản in A4'}
                </button>
                {isHdhtkdDetail && (
                  <button
                    type="button"
                    onClick={() => openEditVehicleModal(detailContract)}
                    className="px-3.5 py-2 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-sky-600" /> Cập nhật TT Xe / Phí QL
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => handleDoExport('docx')}
                  disabled={exportingZip}
                  className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {exportingZip && exportingFormat === 'docx'
                    ? 'Đang tạo file Word (.DOCX)...'
                    : exportTargetContracts.length > 1
                    ? `Tải xuống Word (${exportTargetContracts.length} HĐ .ZIP)`
                    : 'Tải xuống Word (.DOCX)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDoExport('pdf')}
                  disabled={exportingZip}
                  className="px-5 py-2.5 bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 disabled:cursor-not-allowed text-[#0F1F0E] rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {exportingZip && exportingFormat === 'pdf'
                    ? 'Đang chuyển đổi PDF...'
                    : exportTargetContracts.length > 1
                    ? `Tải xuống PDF (${exportTargetContracts.length} HĐ .ZIP)`
                    : 'Tải xuống (.PDF)'}
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* CREATE CONTRACT MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full shadow-xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
            <div className="p-6 space-y-4 overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-800">
              {isHdhtkdSelected ? 'Tạo Hợp đồng Hợp tác kinh doanh mới' : 'Tạo Hợp đồng Lao động mới'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              {formError && (
                <div className="rounded-lg border border-[#c5e1a5] bg-[#f1f8e9] px-3 py-2 text-sm text-[#33691e]">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Chọn Nhân viên *</label>
                <SearchableSelect
                  options={employeeOptions}
                  value={formData.employeeId}
                  onChange={(val) => {
                    setFormData((prev) => ({ ...prev, employeeId: val }));
                    if (formData.contractTypeId) {
                      handleContractTypeChange(formData.contractTypeId, val, formData.startDate);
                    }
                  }}
                  placeholder="-- Chọn Nhân viên --"
                  searchPlaceholder="Nhập tên hoặc mã NV để tìm nhanh..."
                  required
                />
                {formData.employeeId && (() => {
                  const selectedEmp = employees.find((emp) => emp.id === formData.employeeId);
                  return selectedEmp ? (
                    <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50/80 p-2.5 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sky-950">Phòng ban tham chiếu:</span> {selectedEmp.departmentName || 'Chưa phân bổ'}
                      </div>
                      <div>
                        <span className="font-semibold text-sky-950">Chức vụ tham chiếu:</span> {selectedEmp.positionName || 'Chưa phân bổ'}
                      </div>
                      <div className="w-full text-[11px] text-sky-700 italic border-t border-sky-200/60 pt-1 mt-0.5">
                        ✓ Thông tin này tự động tham chiếu từ Hồ sơ Nhân viên và sẽ điền trực tiếp vào mẫu hợp đồng DOCX.
                      </div>
                    </div>
                  ) : null;
                })()}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loại hợp đồng *</label>
                <SearchableSelect
                  value={formData.contractTypeId}
                  onChange={(val) => handleContractTypeChange(val)}
                  placeholder="-- Chọn loại hợp đồng --"
                  options={contractTypes.map((type) => ({
                    value: type.id,
                    label: `${type.name} (${type.code})`,
                  }))}
                />
                {contractTypes.length === 0 && <p className="mt-1 text-xs text-amber-700">Chưa có loại hợp đồng đang hoạt động. Hãy khai báo tại Quản lý Danh mục.</p>}
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Số Hợp đồng *</label>
                  {formData.contractTypeId && (
                    <button
                      type="button"
                      onClick={() => handleContractTypeChange(formData.contractTypeId)}
                      className="text-[11px] font-bold text-[#689f38] hover:text-[#558b2f] flex items-center gap-1 cursor-pointer"
                      title="Tự động lấy số thứ tự tiếp theo"
                    >
                      <RotateCcw className="w-3 h-3" /> Tạo số tự động
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  placeholder="VD: 0001/2026/HDLD/NTRG"
                  value={formData.contractNumber}
                  onChange={(e) => setFormData({ ...formData, contractNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 font-mono font-bold bg-white"
                />
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  Quy tắc: <strong>number/năm/mã hợp đồng/mã công ty</strong> (number 4 chữ số tăng dần theo loại hợp đồng & công ty, sang năm mới reset về 0001)
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu *</label>
                <DateInput
                  required
                  value={formData.startDate}
                  onChange={(e) => {
                    const nextStartDate = e.target.value;
                    const prevYear = String(formData.startDate || '').slice(0, 4);
                    const nextYear = String(nextStartDate || '').slice(0, 4);
                    setFormData((prev) => ({ ...prev, startDate: nextStartDate }));
                    if (formData.contractTypeId && nextYear.length === 4 && prevYear !== nextYear) {
                      handleContractTypeChange(formData.contractTypeId, formData.employeeId, nextStartDate);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Thời hạn theo</label>
                  <SearchableSelect
                    value={formData.durationUnit}
                    onChange={(val) => {
                      const nextUnit = val || 'MONTH';
                      setFormData({
                        ...formData,
                        durationUnit: nextUnit,
                        durationValue: nextUnit === 'INDEFINITE' ? '' : formData.durationValue,
                        endDate: nextUnit === 'INDEFINITE' ? '' : formData.endDate,
                      });
                    }}
                    placeholder="Chọn đơn vị..."
                    options={[
                      { value: 'MONTH', label: 'Tháng' },
                      { value: 'YEAR', label: 'Năm' },
                      { value: 'INDEFINITE', label: 'Không thời hạn' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Giá trị</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    onWheel={(e) => e.currentTarget.blur()}
                    required={formData.durationUnit !== 'INDEFINITE'}
                    disabled={formData.durationUnit === 'INDEFINITE'}
                    placeholder={formData.durationUnit === 'INDEFINITE' ? '—' : formData.durationUnit === 'YEAR' ? 'VD: 2' : 'VD: 12'}
                    value={formData.durationValue}
                    onChange={(e) => setFormData({ ...formData, durationValue: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc tự động</label>
                  <input
                    type="text"
                    readOnly
                    value={
                      formData.durationUnit === 'INDEFINITE'
                        ? 'Không thời hạn'
                        : formData.endDate
                        ? formatVNDate(formData.endDate, 'dd/mm/yyyy')
                        : 'dd/mm/yyyy'
                    }
                    className="w-full px-3 py-2 border border-[#c5e1a5] bg-[#f1f8e9] rounded-lg text-sm font-semibold text-[#33691e]"
                  />
                </div>
              </div>

              {isHdhtkdSelected && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Loại xe *</label>
                    <SearchableSelect
                      value={formData.vehicleCategory}
                      onChange={(val) =>
                        setFormData((prev) => ({
                          ...prev,
                          vehicleCategory: val || '',
                        }))
                      }
                      placeholder="-- Chọn loại xe --"
                      options={HDHTKD_VEHICLE_CATEGORIES}
                      required
                    />
                  </div>

                  {Boolean(formData.vehicleCategory && formData.vehicleCategory !== 'Xe Công ty') && (
                    <div className="rounded-xl border border-[#c5e1a5] bg-[#f1f8e9]/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c5e1a5]/70 pb-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#33691e]">
                          Thông tin Tài sản HTKD (Phương tiện) & Phí quản lý
                        </span>
                        <span className="text-[11px] font-semibold text-[#33691e] bg-white px-2.5 py-0.5 rounded-full border border-[#c5e1a5]">
                          {formData.vehicleCategory}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Dòng xe (Loại xe trên HĐ) *</label>
                          <input
                            type="text"
                            required
                            placeholder="VD: LIMO GREEN, VF 5..."
                            value={formData.vehicleType}
                            onChange={(e) => setFormData({ ...formData, vehicleType: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Biển kiểm soát *</label>
                          <input
                            type="text"
                            required
                            placeholder="VD: 68H-180.22"
                            value={formData.licensePlate}
                            onChange={(e) => setFormData({ ...formData, licensePlate: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Số khung *</label>
                          <input
                            type="text"
                            required
                            placeholder="VD: RLLVFPNT0TH823460"
                            value={formData.chassisNumber}
                            onChange={(e) => setFormData({ ...formData, chassisNumber: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-800"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Số máy *</label>
                          <input
                            type="text"
                            required
                            placeholder="VD: ENBALB266130549"
                            value={formData.engineNumber}
                            onChange={(e) => setFormData({ ...formData, engineNumber: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-800"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Năm sản xuất (Năm SX) *</label>
                          <input
                            type="text"
                            required
                            inputMode="numeric"
                            placeholder="VD: 2026"
                            value={formData.manufactureYear}
                            onChange={(e) => setFormData({ ...formData, manufactureYear: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Phí quản lý (VNĐ/ngày)</label>
                          <MoneyInput
                            placeholder="VD: 170.000"
                            value={formData.managementFee}
                            onValueChange={(rawDigits) => {
                              setFormData((prev) => ({ ...prev, managementFee: rawDigits }));
                            }}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                          />
                          {formData.managementFee && Number(formData.managementFee) > 0 && (
                            <p className="text-[11px] text-[#33691e] italic mt-1">
                              Bằng chữ: <strong>{formatCurrencyWords(formData.managementFee)}/ngày</strong>
                            </p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ghi chú xe (hiển thị cột Ghi chú trong bảng Tài sản HTKD)
                        </label>
                        <input
                          type="text"
                          placeholder="Ghi chú tình trạng xe / phụ kiện (nếu có)..."
                          value={formData.vehicleNotes}
                          onChange={(e) => setFormData({ ...formData, vehicleNotes: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lương cơ bản (VNĐ)</label>
                  <MoneyInput
                    value={formData.baseSalary}
                    onValueChange={(rawDigits) => {
                      setFormData((prev) => ({ ...prev, baseSalary: rawDigits }));
                    }}
                    placeholder="VD: 10.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lương trách nhiệm (VNĐ)</label>
                  <MoneyInput
                    value={formData.responsibilitySalary}
                    onValueChange={(rawDigits) => {
                      setFormData((prev) => ({ ...prev, responsibilitySalary: rawDigits }));
                    }}
                    placeholder="VD: 2.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phụ cấp (VNĐ)</label>
                  <MoneyInput
                    value={formData.allowance}
                    onValueChange={(rawDigits) => {
                      setFormData((prev) => ({ ...prev, allowance: rawDigits }));
                    }}
                    placeholder="VD: 1.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  placeholder="Loại hợp đồng, mức lương thỏa thuận..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                  rows={2}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-[#0F1F0E] rounded-lg text-sm font-bold shadow-sm cursor-pointer"
                >
                  {submitting ? 'Đang tạo...' : 'Tạo Hợp đồng'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CẬP NHẬT THÔNG TIN XE & PHÍ QUẢN LÝ (CHO HDHTKD ĐÃ TẠO) */}
      {editingVehicleContract && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A]" />
            <form onSubmit={handleSaveVehicleInfo} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Cập nhật Thông tin Xe & Phí quản lý (HDHTKD)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    Số HĐ: <strong>{editingVehicleContract.contractNumber}</strong> —{' '}
                    {editingVehicleContract.employee?.fullName || ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingVehicleContract(null)}
                  className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loại xe *</label>
                <SearchableSelect
                  value={vehicleEditForm.vehicleCategory}
                  onChange={(val) =>
                    setVehicleEditForm((prev) => ({
                      ...prev,
                      vehicleCategory: val || '',
                    }))
                  }
                  placeholder="-- Chọn loại xe --"
                  options={HDHTKD_VEHICLE_CATEGORIES}
                  required
                />
              </div>

              {!vehicleEditForm.vehicleCategory ? null : vehicleEditForm.vehicleCategory === 'Xe Công ty' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                  Hợp đồng chạy <strong>Xe Công ty</strong> — ẩn và không cần điền mục Thông tin Tài sản HTKD (Phương tiện) &amp; Phí quản lý.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Dòng xe (Loại xe trên HĐ) *</label>
                      <input
                        type="text"
                        required
                        placeholder="VD: LIMO GREEN, VF 5..."
                        value={vehicleEditForm.vehicleType}
                        onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, vehicleType: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Biển kiểm soát *</label>
                      <input
                        type="text"
                        required
                        placeholder="VD: 68H-180.22"
                        value={vehicleEditForm.licensePlate}
                        onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, licensePlate: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Số khung *</label>
                      <input
                        type="text"
                        required
                        placeholder="VD: RLLVFPNT0TH823460"
                        value={vehicleEditForm.chassisNumber}
                        onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, chassisNumber: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Số máy *</label>
                      <input
                        type="text"
                        required
                        placeholder="VD: ENBALB266130549"
                        value={vehicleEditForm.engineNumber}
                        onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, engineNumber: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Năm sản xuất (Năm SX) *</label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        placeholder="VD: 2026"
                        value={vehicleEditForm.manufactureYear}
                        onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, manufactureYear: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Phí quản lý (VNĐ/ngày)</label>
                      <MoneyInput
                        placeholder="VD: 170.000"
                        value={vehicleEditForm.managementFee}
                        onValueChange={(rawDigits) => {
                          setVehicleEditForm((prev) => ({ ...prev, managementFee: rawDigits }));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                      />
                      {vehicleEditForm.managementFee && Number(vehicleEditForm.managementFee) > 0 && (
                        <p className="text-[11px] text-[#33691e] italic mt-1">
                          Bằng chữ: <strong>{formatCurrencyWords(vehicleEditForm.managementFee)}/ngày</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú xe</label>
                    <input
                      type="text"
                      placeholder="Ghi chú tình trạng xe / phụ kiện (nếu có)..."
                      value={vehicleEditForm.vehicleNotes}
                      onChange={(e) => setVehicleEditForm({ ...vehicleEditForm, vehicleNotes: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingVehicleContract(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingVehicleInfo}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {savingVehicleInfo ? 'Đang lưu...' : 'Lưu thông tin xe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT SALARY & ALLOWANCE MODAL */}
      {isSystemAdminUser && editingSalaryContract && (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <Pencil size={16} className="text-[#558B2F]" />
                  Cập nhật Lương cơ bản, Lương trách nhiệm &amp; Phụ cấp
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Số HĐ: <strong className="font-mono text-slate-800">{editingSalaryContract.contractNumber}</strong> — Nhân sự:{' '}
                  <strong className="text-slate-800">{editingSalaryContract.employee?.fullName || ''}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSalaryContract(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveSalaryInfo} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Lương cơ bản (VNĐ) *</label>
                <MoneyInput
                  required
                  placeholder="VD: 6.050.000"
                  value={salaryEditForm.baseSalary}
                  onValueChange={(rawDigits) => {
                    setSalaryEditForm((prev) => ({ ...prev, baseSalary: rawDigits }));
                  }}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                />
                {salaryEditForm.baseSalary !== '' && Number(salaryEditForm.baseSalary) > 0 && (
                  <p className="text-[11px] text-[#33691e] italic mt-1">
                    Bằng chữ: <strong>{formatCurrencyWords(salaryEditForm.baseSalary)}</strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Lương trách nhiệm (VNĐ)</label>
                <MoneyInput
                  placeholder="VD: 2.000.000"
                  value={salaryEditForm.responsibilitySalary}
                  onValueChange={(rawDigits) => {
                    setSalaryEditForm((prev) => ({ ...prev, responsibilitySalary: rawDigits }));
                  }}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                />
                {salaryEditForm.responsibilitySalary !== '' && Number(salaryEditForm.responsibilitySalary) > 0 && (
                  <p className="text-[11px] text-[#33691e] italic mt-1">
                    Bằng chữ: <strong>{formatCurrencyWords(salaryEditForm.responsibilitySalary)}</strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phụ cấp (VNĐ)</label>
                <MoneyInput
                  placeholder="VD: 1.000.000"
                  value={salaryEditForm.allowance}
                  onValueChange={(rawDigits) => {
                    setSalaryEditForm((prev) => ({ ...prev, allowance: rawDigits }));
                  }}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                />
                {salaryEditForm.allowance !== '' && Number(salaryEditForm.allowance) > 0 && (
                  <p className="text-[11px] text-[#33691e] italic mt-1">
                    Bằng chữ: <strong>{formatCurrencyWords(salaryEditForm.allowance)}</strong>
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#8BC34A]/50 bg-[#F1F8E9] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Tổng lương &amp; phụ cấp:</span>
                <strong className="font-mono text-sm text-[#33691e]">
                  {formatCurrency(
                    Number(salaryEditForm.baseSalary || 0) +
                      Number(salaryEditForm.responsibilitySalary || 0) +
                      Number(salaryEditForm.allowance || 0)
                  )}{' '}
                  đ
                </strong>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSalaryContract(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingSalaryInfo}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {savingSalaryInfo ? 'Đang lưu...' : 'Lưu Lương & Phụ cấp'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TEMPLATE MANAGER MODAL */}
      {showTemplates && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div><h2 className="text-lg font-bold text-slate-800">Quản lý mẫu hợp đồng</h2><p className="text-xs text-slate-500 mt-1">Mỗi loại hợp đồng dùng mẫu DOCX mới nhất đã tải lên.</p></div>
              <button type="button" onClick={() => setShowTemplates(false)} className="text-slate-500 hover:text-slate-800 text-sm">Đóng</button>
            </div>
            <div className={`mt-4 rounded-lg border p-3 text-sm ${driveStatus?.connected ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
              {driveStatus?.connected ? (
                <div className="flex items-center justify-between gap-3"><span>Đã kết nối Google Drive: <strong>{driveStatus.googleEmail || 'Tài khoản Google'}</strong></span><button type="button" onClick={promptDisconnectDrive} className="rounded border border-emerald-300 px-3 py-1 text-xs font-semibold hover:bg-emerald-100">Ngắt kết nối</button></div>
              ) : driveStatus?.configured ? (
                <div className="flex items-center justify-between gap-3"><span>Chưa kết nối tài khoản Google Drive cho công ty này.</span><button type="button" onClick={() => { window.location.href = '/api/google-drive/connect'; }} className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#689f38]">Kết nối Google Drive</button></div>
              ) : (
                <span>Chưa cấu hình OAuth Client ID/Secret trên máy chủ.</span>
              )}
            </div>
            {templateError && <div className="mt-4 rounded-lg border border-[#c5e1a5] bg-[#f1f8e9] px-3 py-2 text-sm text-[#33691e]">{templateError}</div>}
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3 text-left">Loại hợp đồng</th><th className="px-4 py-3 text-left">Mẫu hiện tại</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {templateRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3"><div className="font-semibold text-slate-800">{row.name}</div><div className="text-xs font-mono text-slate-400">{row.code}</div></td>
                      <td className="px-4 py-3">{row.template ? <><div className="font-medium text-slate-700">{row.template.fileName}</div><div className="text-xs text-slate-400">{Math.ceil(row.template.fileSize / 1024)} KB</div></> : <span className="text-amber-700 text-xs">Chưa có mẫu</span>}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {row.template && <a href={`/api/contract-templates/${row.template.id}/download`} className="mr-2 inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Download className="w-3.5 h-3.5" /> Tải mẫu</a>}
                        <label className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold text-white ${driveStatus?.connected ? 'cursor-pointer bg-red-600 hover:bg-[#689f38]' : 'cursor-not-allowed bg-slate-400'}`}>
                          <Upload className="w-3.5 h-3.5" /> {uploadingTypeId === row.id ? 'Đang tải...' : row.template ? 'Thay mẫu' : 'Tải mẫu lên'}
                          <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={Boolean(uploadingTypeId) || !driveStatus?.connected} onChange={(e) => { const file = e.target.files?.[0]; handleTemplateUpload(row.id, file); e.currentTarget.value = ''; }} className="hidden" />
                        </label>
                      </td>
                    </tr>
                  ))}
                  {!templateRows.length && <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400">Chưa có loại hợp đồng đang hoạt động.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">Mẫu Word có thể dùng <code>{'{baseSalary}'}</code> (2.000.000), <code>{'{baseSalaryText}'}</code> (hai triệu đồng), <code>{'{startDate}'}</code> (ngày dd tháng MM năm yyyy) hoặc <code>{'{startDateShort}'}</code> (dd/MM/yyyy). Chỉ chấp nhận tệp .docx, tối đa 10 MB.</div>
          </div>
        </div>
      )}
      {/* DISCONNECT DRIVE CONFIRM MODAL */}
      {showDisconnectDriveConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <Settings className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">Xác nhận ngắt kết nối Google Drive</h3>
              <p className="text-sm text-slate-600 mt-2">
                Ngắt kết nối tài khoản Google Drive của công ty này? Các mẫu hợp đồng đã lưu trữ vẫn giữ nguyên.
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDisconnectDriveConfirm(false)}
                className="w-1/2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold py-2.5 rounded-xl text-sm transition"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeDisconnectDrive}
                className="w-1/2 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 rounded-xl text-sm transition shadow-sm"
              >
                Ngắt kết nối
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TERMINATE CONTRACT MODAL */}
      {terminateTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800">Kết thúc hợp đồng</h3>
              <button
                type="button"
                onClick={() => setTerminateTarget(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-sm text-slate-600">
              Kết thúc hợp đồng số <span className="font-mono font-bold text-slate-800">{terminateTarget.contract.contractNumber}</span> của nhân viên <span className="font-semibold text-slate-800">{terminateTarget.contract.employee?.fullName}</span>.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc hợp đồng *</label>
              <DateInput
                value={terminateTarget.endDate}
                onChange={(e) => setTerminateTarget({ ...terminateTarget, endDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTerminateTarget(null)}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-sm transition"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeTerminateContract}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm transition shadow-sm"
              >
                Xác nhận kết thúc
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONTRACT CONFIRM MODAL */}
      {deleteTargets && deleteTargets.length > 0 && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-600" />
                Xác nhận xóa hợp đồng
              </h3>
              <button
                type="button"
                disabled={deletingContract}
                onClick={() => setDeleteTargets(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {deleteTargets.length === 1 ? (
              <p className="text-sm text-slate-600 leading-relaxed">
                Bạn có chắc chắn muốn xóa vĩnh viễn hợp đồng số{' '}
                <span className="font-mono font-bold text-slate-900">{deleteTargets[0].contractNumber}</span> của nhân viên{' '}
                <span className="font-semibold text-slate-900">{deleteTargets[0].employee?.fullName}</span>?
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-slate-600">
                  Bạn có chắc chắn muốn xóa vĩnh viễn <strong className="text-red-600">{deleteTargets.length} hợp đồng</strong> đã chọn?
                </p>
                <div className="max-h-36 overflow-y-auto bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs space-y-1">
                  {deleteTargets.map((item) => (
                    <div key={item.id} className="flex justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800">{item.contractNumber}</span>
                      <span className="text-slate-600 truncate">{item.employee?.fullName}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">
              Lưu ý: Thao tác này sẽ xóa hợp đồng khỏi hệ thống và tự động cập nhật lại trạng thái hợp đồng của nhân viên.
            </p>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingContract}
                onClick={() => setDeleteTargets(null)}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-sm transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingContract}
                onClick={executeDeleteContracts}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-400 text-white font-bold rounded-xl text-sm transition shadow-sm cursor-pointer"
              >
                {deletingContract ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTIFICATION MODAL */}
      {notification && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-sm w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                notification.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">{notification.title}</h3>
              <p className="text-sm text-slate-600 mt-1">{notification.message}</p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="w-full bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold py-2.5 rounded-xl text-sm transition"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
