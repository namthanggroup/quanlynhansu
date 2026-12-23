'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { addMonths, addYears, format, parseISO } from 'date-fns';
import { formatVNDate, formatVNDateTime } from '@/lib/date-format';
import { numberToVietnameseCurrency } from '@/lib/vietnamese-format';
import { clearClientCache, peekClientCache } from '@/lib/client-cache';
import {
  STAFF_SUB_GROUP_OPTIONS,
  DEFAULT_WORK_AREA_SUGGESTIONS,
  deriveBaseStaffGroup,
  formatStaffSubGroupLabel,
  getDepartmentsForStaffSubGroup,
} from '@/lib/db-value-map';
import { ArrowLeft, User, FileText, HardDrive, Shirt, ShieldCheck, Clock, AlertTriangle, Pencil, ArrowRightLeft, Paperclip, Plus, Download, Trash2, Eye, ExternalLink, ChevronRight, TrendingUp, History, RotateCcw, Printer, X, Lock, Building2, UserPlus, CheckCircle2 } from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import DateInput from '@/components/ui/DateInput';
import CccdHistoryPopupModal, { CccdHistoryMatch } from '@/components/CccdHistoryPopupModal';
import { MoneyInput } from '@/components/ui/CurrencyInput';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const formatCurrency = (value: string | number) =>
  new Intl.NumberFormat('vi-VN').format(Number(value) || 0);

const HDHTKD_VEHICLE_CATEGORIES = [
  { value: 'Xe Công ty', label: 'Xe Công ty' },
  { value: 'Xe thương quyền trả góp', label: 'Xe thương quyền trả góp' },
  { value: 'Xe thương quyền hợp tác', label: 'Xe thương quyền hợp tác' },
  { value: 'Xe Platform', label: 'Xe Platform' },
];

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


const formatTrainingLevel = (val?: string) => {
  if (!val) return 'Chưa cập nhật';
  const map: Record<string, string> = {
    VOCATIONAL: 'Sơ cấp',
    SO_CAP: 'Sơ cấp',
    INTERMEDIATE: 'Trung cấp',
    TRUNG_CAP: 'Trung cấp',
    COLLEGE: 'Cao đẳng',
    CAO_DANG: 'Cao đẳng',
    BACHELOR: 'Đại học',
    UNIVERSITY: 'Đại học',
    DAI_HOC: 'Đại học',
    MASTER: 'Thạc sĩ',
    DOCTOR: 'Tiến sĩ',
  };
  return map[val.toUpperCase()] || val;
};

const formatGraduationType = (val?: string) => {
  if (!val) return 'Chưa cập nhật';
  const map: Record<string, string> = {
    EXCELLENT: 'Xuất sắc',
    XUAT_SAC: 'Xuất sắc',
    VERY_GOOD: 'Giỏi',
    GIOI: 'Giỏi',
    GOOD: 'Khá',
    KHA: 'Khá',
    ABOVE_AVERAGE: 'Trung bình khá',
    AVERAGE: 'Trung bình',
    TRUNG_BINH: 'Trung bình',
  };
  return map[val.toUpperCase()] || val;
};

const formatMaritalStatus = (val?: string) => {
  if (!val) return 'Chưa cập nhật';
  const map: Record<string, string> = {
    SINGLE: 'Độc thân',
    DOC_THAN: 'Độc thân',
    MARRIED: 'Đã kết hôn',
    DA_KET_HON: 'Đã kết hôn',
    DIVORCED: 'Ly hôn',
    LY_HON: 'Ly hôn',
    WIDOWED: 'Góa',
  };
  return map[val.toUpperCase()] || val;
};

const editFields = [
  ['employeeCode', 'Mã nhân viên', 'text'],
  ['fullName', 'Họ và tên', 'text'], ['dob', 'Ngày sinh', 'date'], ['phone', 'Số điện thoại', 'text'],
  ['email', 'Email', 'email'], ['ethnicity', 'Dân tộc', 'text'], ['religion', 'Tôn giáo', 'text'],
  ['nationality', 'Quốc tịch', 'text'], ['cccdNumber', 'Số CCCD', 'text'],
  ['cccdDate', 'Ngày cấp CCCD', 'date'], ['cccdPlace', 'Nơi cấp CCCD', 'text'],
  ['cccdExpiry', 'Ngày hết hạn CCCD', 'date'], ['driverLicenseNumber', 'Số GPLX', 'text'],
  ['driverLicenseClass', 'Hạng GPLX', 'text'], ['driverLicenseDate', 'Ngày cấp GPLX', 'date'],
  ['driverLicenseExpiry', 'Ngày hết hạn GPLX', 'date'], ['driverLicensePlace', 'Nơi cấp GPLX', 'text'],
  ['educationLevel', 'Trình độ văn hóa', 'text'], ['trainingLevel', 'Trình độ đào tạo', 'text'],
  ['trainingPlace', 'Nơi đào tạo', 'text'], ['graduationYear', 'Năm tốt nghiệp', 'number'],
  ['graduationType', 'Loại tốt nghiệp', 'text'], ['emergencyContact', 'Liên hệ khẩn cấp', 'text'],
] as const;

export default function EmployeeDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const { confirm, showAlert, showToast } = useConfirm();
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isSystemAdminUser, setIsSystemAdminUser] = useState(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN');
  });
  const [isDirector, setIsDirector] = useState(false);
  const [deletingUniformTxId, setDeletingUniformTxId] = useState<string | null>(null);
  const [employee, setEmployee] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('profile');
  const [activityModuleFilter, setActivityModuleFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [showOffboarding, setShowOffboarding] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editData, setEditData] = useState<Record<string, any>>({});
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [activeContractInfo, setActiveContractInfo] = useState<any>(null);
  const [departments, setDepartments] = useState<any[]>([]);
  const [positions, setPositions] = useState<any[]>([]);
  const [jobTitles, setJobTitles] = useState<any[]>([]);
  const [transferError, setTransferError] = useState('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [transferData, setTransferData] = useState({
    effectiveDate: new Date().toISOString().split('T')[0],
    type: 'TRANSFER',
    newBranchId: '',
    staffSubGroup: '',
    newDeptId: '',
    newPositionId: '',
    newJobTitleId: '',
    newWorkArea: '',
    notes: '',
  });

  const [documents, setDocuments] = useState<any[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [showAddDocModal, setShowAddDocModal] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docCategory, setDocCategory] = useState('DRIVER_LICENSE');
  const [docCustomCategory, setDocCustomCategory] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docError, setDocError] = useState('');
  const [selectedDocCategory, setSelectedDocCategory] = useState('ALL');
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);

  // Quick Add Contract Modal state
  const [showAddContractModal, setShowAddContractModal] = useState(false);
  const [contractTypes, setContractTypes] = useState<any[]>([]);
  const [submittingContract, setSubmittingContract] = useState(false);
  const [contractError, setContractError] = useState('');
  const [contractFormData, setContractFormData] = useState({
    contractNumber: '',
    contractTypeId: '',
    startDate: new Date().toISOString().split('T')[0],
    durationUnit: 'MONTH',
    durationValue: '12',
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

  // Quick Issue Uniform Modal state
  const [showIssueUniformModal, setShowIssueUniformModal] = useState(false);
  const [branchUniformItems, setBranchUniformItems] = useState<any[]>([]);
  const [submittingUniform, setSubmittingUniform] = useState(false);
  const [uniformError, setUniformError] = useState('');
  const [uniformFile, setUniformFile] = useState<File | null>(null);
  const [uniformFormData, setUniformFormData] = useState({
    itemId: '',
    quantity: 1,
    date: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [uniformIssueRows, setUniformIssueRows] = useState<
    Array<{ key: string; itemId: string; quantity: number; notes: string }>
  >([]);

  // Quick Social Insurance Modal state
  const [showRegisterBhxhModal, setShowRegisterBhxhModal] = useState(false);
  const [showEditBhxhModal, setShowEditBhxhModal] = useState(false);
  const [showStopBhxhModal, setShowStopBhxhModal] = useState(false);
  const [showLogBhxhModal, setShowLogBhxhModal] = useState(false);
  const [submittingBhxh, setSubmittingBhxh] = useState(false);
  const [bhxhError, setBhxhError] = useState('');
  const [bhxhRegisterForm, setBhxhRegisterForm] = useState({
    bhxhCode: '',
    joinDate: new Date().toISOString().split('T')[0],
    initialSalary: 5000000,
    status: 'ACTIVE',
    notes: '',
  });
  const [bhxhEditForm, setBhxhEditForm] = useState({
    bhxhCode: '',
    joinDate: '',
    status: 'ACTIVE',
    decreaseDate: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [bhxhLogForm, setBhxhLogForm] = useState({
    type: 'ADJUST_SALARY',
    effectiveDate: new Date().toISOString().split('T')[0],
    appliedSalary: 5000000,
    status: 'DONE',
  });

  // Debt Confirmation & Offboarding Decision Export Modal state
  const [showDebtExportModal, setShowDebtExportModal] = useState(false);
  const [debtTemplates, setDebtTemplates] = useState<any[]>([]);
  const [allOffboardTemplates, setAllOffboardTemplates] = useState<any[]>([]);
  const [customDebtPreviewHtml, setCustomDebtPreviewHtml] = useState('');
  const [debtPreviewPdfUrl, setDebtPreviewPdfUrl] = useState('');
  const [loadingDebtPreview, setLoadingDebtPreview] = useState(false);
  const [exportingDebtDocx, setExportingDebtDocx] = useState(false);
  const [exportingDebtPdf, setExportingDebtPdf] = useState(false);
  const [autoOpenedDebtModal, setAutoOpenedDebtModal] = useState(false);
  const [debtExportForm, setDebtExportForm] = useState({
    docType: 'DEBT_CONFIRMATION' as 'DEBT_CONFIRMATION' | 'RESIGNED' | 'TERMINATED',
    templateId: 'BUILTIN',
    decisionNumber: '',
    issueDate: new Date().toISOString().slice(0, 10),
    resignationDate: new Date().toISOString().slice(0, 10),
    resignationReason: 'Theo nguyện vọng cá nhân',
    debtStatus: 'Đã hoàn thành đối chiếu — Không còn công nợ tồn đọng',
    debtAmount: '0',
    debtNotes:
      'Đã bàn giao đầy đủ phương tiện, trang thiết bị, đồng phục và thanh toán dứt điểm các khoản doanh thu / tạm ứng.',
    handoverDepartment: 'Bộ phận Quản lý trực tiếp, Phòng Kế toán & Phòng Hành chính - Nhân sự',
    signerName: '',
    signerTitle: 'GIÁM ĐỐC',
  });

  const getMatchingOffboardTemplates = (
    tplList: any[],
    emp: any,
    docType: 'DEBT_CONFIRMATION' | 'RESIGNED' | 'TERMINATED'
  ) => {
    const targetTypeId =
      docType === 'DEBT_CONFIRMATION'
        ? 'DEBT_CONFIRMATION'
        : docType === 'TERMINATED'
        ? 'DECISION_TERMINATED'
        : 'DECISION_RESIGNED';
    return tplList.filter((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== targetTypeId) return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(emp?.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !emp?.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(emp.branchId));
      return compOk && branchOk;
    });
  };

  const handleSwitchExportDocType = (nextDocType: 'DEBT_CONFIRMATION' | 'RESIGNED' | 'TERMINATED') => {
    if (!employee) return;
    const effectiveDate = debtExportForm.resignationDate || employee.resignationDate || new Date().toISOString().slice(0, 10);
    const year = effectiveDate.slice(0, 4) || String(new Date().getFullYear());
    const compCode = employee.company?.code || 'NT';
    const prefix = nextDocType === 'DEBT_CONFIRMATION' ? 'XNCN' : nextDocType === 'TERMINATED' ? 'QĐST' : 'QĐNV';
    const matched = getMatchingOffboardTemplates(allOffboardTemplates, employee, nextDocType);
    setDebtTemplates(matched);
    setDebtExportForm((prev) => ({
      ...prev,
      docType: nextDocType,
      templateId: matched.length > 0 ? matched[0].id : 'BUILTIN',
      decisionNumber: `${employee.employeeCode}/${year}/${prefix}-${compCode}`,
      resignationReason:
        nextDocType === 'TERMINATED'
          ? 'Vi phạm kỷ luật lao động và Nội quy Công ty'
          : 'Theo nguyện vọng cá nhân',
    }));
  };

  const openDebtExportModal = async (
    empObj?: any,
    initialDocType: 'DEBT_CONFIRMATION' | 'RESIGNED' | 'TERMINATED' = 'DEBT_CONFIRMATION'
  ) => {
    const emp = empObj || employee;
    if (!emp) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const effectiveDate = emp.resignationDate || todayStr;
    const year = effectiveDate.slice(0, 4) || String(new Date().getFullYear());
    const compCode = emp.company?.code || 'NT';
    const docPrefix =
      initialDocType === 'DEBT_CONFIRMATION' ? 'XNCN' : initialDocType === 'TERMINATED' ? 'QĐST' : 'QĐNV';
    const defaultSignerName =
      emp.branch?.authorizedSignerName ||
      emp.branch?.representativeName ||
      emp.company?.authorizedSignerName ||
      emp.company?.representativeName ||
      '';
    const defaultSignerTitle =
      emp.branch?.authorizedSignerTitle ||
      emp.branch?.representativeTitle ||
      emp.company?.authorizedSignerTitle ||
      emp.company?.representativeTitle ||
      'GIÁM ĐỐC';

    let fetchedAll: any[] = [];
    try {
      const res = await fetch('/api/contract-templates');
      if (res.ok) {
        const data = await res.json();
        fetchedAll = Array.isArray(data?.templates) ? data.templates : [];
      }
    } catch {}

    setAllOffboardTemplates(fetchedAll);
    const matchedList = getMatchingOffboardTemplates(fetchedAll, emp, initialDocType);
    setDebtTemplates(matchedList);
    setDebtExportForm({
      docType: initialDocType,
      templateId: matchedList.length > 0 ? matchedList[0].id : 'BUILTIN',
      decisionNumber: `${emp.employeeCode}/${year}/${docPrefix}-${compCode}`,
      issueDate: effectiveDate,
      resignationDate: effectiveDate,
      resignationReason:
        emp.resignationReason ||
        (initialDocType === 'TERMINATED'
          ? 'Vi phạm kỷ luật lao động và Nội quy Công ty'
          : 'Theo nguyện vọng cá nhân'),
      debtStatus: 'Đã hoàn thành đối chiếu — Không còn công nợ tồn đọng',
      debtAmount: '0',
      debtNotes:
        'Đã bàn giao đầy đủ phương tiện, trang thiết bị, đồng phục và thanh toán dứt điểm các khoản doanh thu / tạm ứng.',
      handoverDepartment: emp.departmentName
        ? `Bộ phận ${emp.departmentName}, Phòng Kế toán & Phòng Hành chính - Nhân sự`
        : 'Bộ phận Quản lý trực tiếp, Phòng Kế toán & Phòng Hành chính - Nhân sự',
      signerName: defaultSignerName,
      signerTitle: defaultSignerTitle,
    });
    setCustomDebtPreviewHtml('');
    setDebtPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setShowDebtExportModal(true);
  };

  useEffect(() => {
    if (!employee || autoOpenedDebtModal) return;
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const exportDocParam = sp.get('exportDoc');
      if (exportDocParam === 'RESIGNED' || exportDocParam === 'TERMINATED' || exportDocParam === 'DEBT_CONFIRMATION') {
        setAutoOpenedDebtModal(true);
        openDebtExportModal(employee, exportDocParam);
      } else if (sp.get('exportDebt') === '1') {
        setAutoOpenedDebtModal(true);
        openDebtExportModal(employee, 'DEBT_CONFIRMATION');
      }
    }
  }, [employee, autoOpenedDebtModal]);

  useEffect(() => {
    if (!employee || !showDebtExportModal) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingDebtPreview(true);
      try {
        const isDebtMode = debtExportForm.docType === 'DEBT_CONFIRMATION';
        const res = await fetch(`/api/employees/${params.id}/export-resignation-docx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...debtExportForm,
            docCategory: isDebtMode ? 'DEBT_CONFIRMATION' : undefined,
            resignationType: debtExportForm.docType,
            previewOnly: true,
          }),
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setCustomDebtPreviewHtml(data.html || '');
          if (data.pdfBase64) {
            const binary = window.atob(data.pdfBase64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
            setDebtPreviewPdfUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return blobUrl;
            });
          } else {
            setDebtPreviewPdfUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return '';
            });
          }
        } else if (!cancelled) {
          setCustomDebtPreviewHtml('');
          setDebtPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
          });
        }
      } catch {
        if (!cancelled) {
          setCustomDebtPreviewHtml('');
          setDebtPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
          });
        }
      } finally {
        if (!cancelled) setLoadingDebtPreview(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    employee,
    showDebtExportModal,
    debtExportForm.docType,
    debtExportForm.templateId,
    debtExportForm.decisionNumber,
    debtExportForm.issueDate,
    debtExportForm.resignationDate,
    debtExportForm.resignationReason,
    debtExportForm.debtStatus,
    debtExportForm.debtAmount,
    debtExportForm.debtNotes,
    debtExportForm.handoverDepartment,
    debtExportForm.signerName,
    debtExportForm.signerTitle,
  ]);

  const handleExportDebtFile = async (fmt: 'docx' | 'pdf' = 'pdf') => {
    if (!employee) return;
    if (fmt === 'pdf') setExportingDebtPdf(true);
    else setExportingDebtDocx(true);
    try {
      const isDebtMode = debtExportForm.docType === 'DEBT_CONFIRMATION';
      const res = await fetch(`/api/employees/${params.id}/export-resignation-docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...debtExportForm,
          docCategory: isDebtMode ? 'DEBT_CONFIRMATION' : undefined,
          resignationType: debtExportForm.docType,
          format: fmt,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Không thể xuất biểu mẫu');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const selectedTpl =
        debtExportForm.templateId && debtExportForm.templateId !== 'BUILTIN'
          ? debtTemplates.find((t: any) => t.id === debtExportForm.templateId)
          : null;
      const fallbackLabel =
        debtExportForm.docType === 'DEBT_CONFIRMATION'
          ? 'Biên bản Xác nhận Công nợ'
          : debtExportForm.docType === 'TERMINATED'
          ? 'Quyết định Kỷ luật Sa thải'
          : 'Quyết định Nghỉ việc';
      const docLabel = selectedTpl?.name?.trim() || fallbackLabel;
      a.download = `${employee.employeeCode}_${employee.fullName}_${docLabel}.${fmt}`.replace(
        /[/\\?%*:|"<>]/g,
        '_'
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi khi xuất biểu mẫu',
        message: err.message || 'Lỗi khi xuất biểu mẫu',
        variant: 'danger',
      });
    } finally {
      if (fmt === 'pdf') setExportingDebtPdf(false);
      else setExportingDebtDocx(false);
    }
  };

  const handlePrintDebt = () => {
    if (debtPreviewPdfUrl) {
      const iframeEl = document.getElementById('employee-debt-pdf-iframe') as HTMLIFrameElement | null;
      if (iframeEl?.contentWindow) {
        iframeEl.contentWindow.focus();
        iframeEl.contentWindow.print();
        return;
      }
      window.open(debtPreviewPdfUrl, '_blank');
      return;
    }
    const printEl = document.getElementById('employee-debt-confirmation-preview');
    if (!printEl) return;
    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    if (!printWindow) return;
    printWindow.document.write(`
      <html>
        <head>
          <title>Xác nhận Công nợ - ${employee?.fullName || ''}</title>
          <style>
            @page { size: A4; margin: 20mm; }
            body {
              font-family: "Times New Roman", Times, serif;
              font-size: 13pt;
              line-height: 1.5;
              color: #000;
            }
            .header-table, .sign-table { width: 100%; border-collapse: collapse; }
            .header-table td, .sign-table td { vertical-align: top; text-align: center; }
            .title { text-align: center; font-weight: bold; font-size: 16pt; margin-top: 20px; }
            .subtitle { text-align: center; font-weight: bold; font-size: 13pt; margin-bottom: 16px; }
          </style>
        </head>
        <body>
          ${printEl.innerHTML}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  useEffect(() => {
    if (contractFormData.durationUnit === 'INDEFINITE') {
      setContractFormData((cur) => (cur.endDate ? { ...cur, endDate: '' } : cur));
      return;
    }
    const duration = Number(contractFormData.durationValue);
    if (!contractFormData.startDate || !Number.isInteger(duration) || duration <= 0) {
      setContractFormData((cur) => (cur.endDate ? { ...cur, endDate: '' } : cur));
      return;
    }
    const sDate = parseISO(contractFormData.startDate);
    const calcEnd =
      contractFormData.durationUnit === 'YEAR' ? addYears(sDate, duration) : addMonths(sDate, duration);
    const endDate = format(calcEnd, 'yyyy-MM-dd');
    setContractFormData((cur) => (cur.endDate === endDate ? cur : { ...cur, endDate }));
  }, [contractFormData.startDate, contractFormData.durationUnit, contractFormData.durationValue]);

  const handleContractTypeChange = async (typeId: string, customStartDate?: string) => {
    setContractFormData((prev) => ({ ...prev, contractTypeId: typeId }));
    if (!typeId) return;
    try {
      const sDate = customStartDate ?? contractFormData.startDate;
      const qs = new URLSearchParams({
        contractTypeId: typeId,
        employeeId: String(params.id || ''),
      });
      if (employee?.companyId) qs.set('companyId', employee.companyId);
      if (sDate) qs.set('startDate', sDate);
      const res = await fetch(`/api/contracts/next-number?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.contractNumber) {
          setContractFormData((prev) => ({ ...prev, contractTypeId: typeId, contractNumber: data.contractNumber }));
        }
      }
    } catch {}
  };

  const isLockedForContractAndUniform = [
    'DEBT_CHECKING',
    'DEBT_CLEARED',
    'PENDING_DEBT',
    'RESIGNED',
    'TERMINATED',
    'NGHỈ VIỆC',
    'ĐANG XÁC NHẬN CÔNG NỢ',
  ].includes(String(employee?.status || '').trim().toUpperCase());

  const openAddContractModal = async () => {
    if (isLockedForContractAndUniform) return;
    setContractError('');
    let types = contractTypes;
    if (types.length === 0) {
      try {
        const res = await fetch('/api/catalogs?type=CONTRACT_TYPE');
        const data = await res.json();
        types = Array.isArray(data) ? data.filter((t: any) => t.status === 'ACTIVE') : [];
        setContractTypes(types);
      } catch {
        types = [];
      }
    }
    const defaultTypeId = types.length > 0 ? types[0].id : '';
    const initialStartDate = new Date().toISOString().split('T')[0];
    let defaultNumber = '';
    if (defaultTypeId) {
      try {
        const qs = new URLSearchParams({
          contractTypeId: defaultTypeId,
          employeeId: String(params.id || ''),
          startDate: initialStartDate,
        });
        if (employee?.companyId) qs.set('companyId', employee.companyId);
        const res = await fetch(`/api/contracts/next-number?${qs.toString()}`);
        if (res.ok) {
          const d = await res.json();
          defaultNumber = d.contractNumber || '';
        }
      } catch {}
    }
    setContractFormData({
      contractNumber: defaultNumber,
      contractTypeId: defaultTypeId,
      startDate: initialStartDate,
      durationUnit: 'MONTH',
      durationValue: '12',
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
    setShowAddContractModal(true);
  };

  const handleCreateContractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingContract(true);
    setContractError('');
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: params.id,
          ...contractFormData,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể tạo hợp đồng');
      clearClientCache();
      setShowAddContractModal(false);
      await refreshEmployee();
    } catch (err: any) {
      setContractError(err?.message || 'Không thể tạo hợp đồng');
    } finally {
      setSubmittingContract(false);
    }
  };

  const [selectedEmpContract, setSelectedEmpContract] = useState<any | null>(null);
  const [empContractDetailData, setEmpContractDetailData] = useState<{ contract?: any; formattedData?: any } | null>(null);
  const [loadingEmpContractDetail, setLoadingEmpContractDetail] = useState(false);
  const [downloadingContractInfo, setDownloadingContractInfo] = useState<{ id: string; fmt: 'docx' | 'pdf' } | null>(null);
  const [editingEmpContractSalary, setEditingEmpContractSalary] = useState(false);
  const [savingEmpContractSalary, setSavingEmpContractSalary] = useState(false);
  const [empContractSalaryForm, setEmpContractSalaryForm] = useState({
    baseSalary: '0',
    responsibilitySalary: '0',
    allowance: '0',
  });

  const openEmpContractDetail = (contract: any) => {
    setSelectedEmpContract(contract);
    setEmpContractDetailData(null);
    setEditingEmpContractSalary(false);
    if (!contract?.id) return;
    setLoadingEmpContractDetail(true);
    fetch(`/api/contracts/${contract.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setEmpContractDetailData(data);
      })
      .catch(() => setEmpContractDetailData(null))
      .finally(() => setLoadingEmpContractDetail(false));
  };

  const startEditEmpContractSalary = (contractObj: any) => {
    if (!isSystemAdminUser) return;
    setEmpContractSalaryForm({
      baseSalary:
        contractObj?.baseSalary != null
          ? String(Math.round(Number(contractObj.baseSalary) || 0))
          : '0',
      responsibilitySalary:
        contractObj?.responsibilitySalary != null
          ? String(Math.round(Number(contractObj.responsibilitySalary) || 0))
          : '0',
      allowance:
        contractObj?.allowance != null
          ? String(Math.round(Number(contractObj.allowance) || 0))
          : '0',
    });
    setEditingEmpContractSalary(true);
  };

  const handleSaveEmpContractSalary = async (contractObj: any) => {
    if (!contractObj?.id) return;
    setSavingEmpContractSalary(true);
    try {
      const res = await fetch(`/api/contracts/${contractObj.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseSalary: Number(empContractSalaryForm.baseSalary || 0),
          responsibilitySalary: Number(empContractSalaryForm.responsibilitySalary || 0),
          allowance: Number(empContractSalaryForm.allowance || 0),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await showAlert({
          title: 'Lỗi cập nhật lương & phụ cấp',
          message: data.error || 'Không thể cập nhật Lương cơ bản & Phụ cấp trên hợp đồng',
          variant: 'danger',
        });
        return;
      }
      clearClientCache();
      setEditingEmpContractSalary(false);
      showToast({
        message: 'Đã cập nhật Lương cơ bản & Phụ cấp hợp đồng',
        variant: 'success',
      });
      openEmpContractDetail({ ...contractObj, ...(data.contract || {}) });
      await refreshEmployee();
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Không thể kết nối máy chủ khi cập nhật Lương & Phụ cấp',
        variant: 'danger',
      });
    } finally {
      setSavingEmpContractSalary(false);
    }
  };

  const handleDownloadEmpContract = async (contract: any, fmt: 'docx' | 'pdf' = 'docx') => {
    if (!contract?.id || !employee) return;
    setDownloadingContractInfo({ id: contract.id, fmt });
    try {
      const res = await fetch(`/api/contracts/${contract.id}/export-docx?format=${fmt}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `Không thể xuất hợp đồng (${fmt.toUpperCase()})`);
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const docLabel = contract.contractTypeName || contract.contractType || 'HopDong';
      a.download = `${employee.employeeCode}_${employee.fullName}_${docLabel}.${fmt}`.replace(/[/\\?%*:|"<>]/g, '_');
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi xuất hợp đồng',
        message: err?.message || `Không thể xuất tệp hợp đồng ${fmt.toUpperCase()}`,
        variant: 'danger',
      });
    } finally {
      setDownloadingContractInfo(null);
    }
  };

  const openIssueUniformModal = async () => {
    if (isLockedForContractAndUniform) return;
    setUniformError('');
    setUniformFile(null);
    let items: any[] = [];
    try {
      const branchQuery = employee?.branchId ? `?branchId=${encodeURIComponent(employee.branchId)}` : '';
      const res = await fetch(`/api/uniforms${branchQuery}`);
      const data = await res.json();
      items = Array.isArray(data) ? data.filter((it: any) => Number(it.currentStock) > 0) : [];
      setBranchUniformItems(items);
    } catch {
      setBranchUniformItems([]);
    }
    const defaultItemId = items[0]?.id || '';
    setUniformFormData({
      itemId: defaultItemId,
      quantity: 1,
      date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setUniformIssueRows([
      {
        key: `emp-issue-${Date.now()}-0`,
        itemId: defaultItemId,
        quantity: 1,
        notes: '',
      },
    ]);
    setShowIssueUniformModal(true);
  };

  const addUniformIssueRow = () => {
    setUniformIssueRows((prev) => {
      const usedItemIds = new Set(prev.map((r) => r.itemId));
      const nextItem =
        branchUniformItems.find((it: any) => !usedItemIds.has(it.id)) ||
        branchUniformItems[0];
      return [
        ...prev,
        {
          key: `emp-issue-${Date.now()}-${prev.length}`,
          itemId: nextItem?.id || '',
          quantity: 1,
          notes: '',
        },
      ];
    });
  };

  const removeUniformIssueRow = (key: string) => {
    setUniformIssueRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const updateUniformIssueRow = (
    key: string,
    patch: Partial<{ itemId: string; quantity: number; notes: string }>
  ) => {
    setUniformIssueRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const updated = { ...r, ...patch };
        if (patch.itemId) {
          const itemObj = branchUniformItems.find((it: any) => it.id === patch.itemId);
          if (itemObj && updated.quantity > Number(itemObj.currentStock)) {
            updated.quantity = Math.max(1, Number(itemObj.currentStock));
          }
        }
        return updated;
      })
    );
  };

  const handleExportEmployeeIssueMinutes = () => {
    if (!employee) return;
    const targetBranch = employee.branchId || branchUniformItems[0]?.branchId || '';
    const itemsPayload = uniformIssueRows
      .map((row) => {
        const variant = branchUniformItems.find((v: any) => v.id === row.itemId);
        return {
          employeeCode: employee.employeeCode || '',
          employeeName: employee.fullName || '',
          itemName: variant?.itemName || '',
          size: variant?.size || 'Freesize',
          unit: variant?.unit || 'Bộ',
          quantity: Number(row.quantity) || 1,
          notes: row.notes?.trim() || uniformFormData.notes?.trim() || '',
        };
      })
      .filter((r) => r.itemName || r.employeeName);

    const sp = new URLSearchParams();
    if (targetBranch) sp.set('branchId', targetBranch);
    sp.set('mode', 'issue-minutes');
    if (uniformFormData.date) sp.set('date', uniformFormData.date);
    if (uniformFormData.notes) sp.set('notes', uniformFormData.notes);
    sp.set('items', JSON.stringify(itemsPayload));
    window.location.href = `/api/uniforms/export?${sp.toString()}`;
  };

  const handleIssueUniformSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUniformError('');
    const validRows = uniformIssueRows.filter((r) => r.itemId && Number(r.quantity) > 0);
    if (validRows.length === 0) {
      setUniformError('Vui lòng chọn ít nhất 1 loại và kích cỡ đồng phục cần cấp phát');
      return;
    }
    if (!uniformFile) {
      setUniformError('Khi cấp phát đồng phục BẮT BUỘC phải đính kèm biên bản xác nhận bàn giao');
      return;
    }
    setSubmittingUniform(true);
    try {
      const fd = new FormData();
      fd.append('type', 'ISSUE');
      fd.append('itemId', validRows[0].itemId);
      fd.append('employeeId', params.id);
      fd.append('quantity', String(validRows[0].quantity));
      fd.append('date', uniformFormData.date);
      fd.append('notes', uniformFormData.notes);
      fd.append(
        'items',
        JSON.stringify(
          validRows.map((r) => ({
            employeeId: params.id,
            itemId: r.itemId,
            quantity: Number(r.quantity) || 1,
            notes: r.notes || '',
          }))
        )
      );
      fd.append('file', uniformFile);

      const res = await fetch('/api/uniforms/transactions', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể cấp phát đồng phục');
      clearClientCache();
      setShowIssueUniformModal(false);
      await Promise.all([refreshEmployee(), fetchDocuments()]);
    } catch (err: any) {
      setUniformError(err?.message || 'Lỗi khi cấp phát đồng phục');
    } finally {
      setSubmittingUniform(false);
    }
  };

  const openRegisterBhxh = () => {
    setBhxhError('');
    const latestContractSalary = Number(employee?.contracts?.[0]?.baseSalary || 0) || 5000000;
    setBhxhRegisterForm({
      bhxhCode: '',
      joinDate: new Date().toISOString().split('T')[0],
      initialSalary: latestContractSalary,
      status: 'ACTIVE',
      notes: '',
    });
    setShowRegisterBhxhModal(true);
  };

  const handleRegisterBhxhSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBhxhError('');
    setSubmittingBhxh(true);
    try {
      const res = await fetch('/api/social-insurance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: params.id,
          ...bhxhRegisterForm,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể tạo hồ sơ BHXH');
      clearClientCache();
      setShowRegisterBhxhModal(false);
      await refreshEmployee();
    } catch (err: any) {
      setBhxhError(err?.message || 'Lỗi khi tạo hồ sơ BHXH');
    } finally {
      setSubmittingBhxh(false);
    }
  };

  const openEditBhxh = () => {
    if (!employee?.socialInsurance) return;
    const rec = employee.socialInsurance;
    setBhxhError('');
    const normalizedStatus = rec.status === 'ACTIVE' ? 'ACTIVE' : 'DECREASED';
    const latestDecreaseLog = Array.isArray(rec.logs)
      ? rec.logs.find((l: any) => l.type === 'DECREASE' || l.type === 'SUSPEND')
      : null;
    setBhxhEditForm({
      bhxhCode: rec.bhxhCode || '',
      joinDate: rec.joinDate || new Date().toISOString().split('T')[0],
      status: normalizedStatus,
      decreaseDate:
        latestDecreaseLog?.effectiveDate ||
        rec.decreaseDate ||
        new Date().toISOString().split('T')[0],
      notes: rec.notes || '',
    });
    setShowEditBhxhModal(true);
  };

  const openStopBhxh = () => {
    if (!employee?.socialInsurance) return;
    const rec = employee.socialInsurance;
    setBhxhError('');
    setBhxhEditForm({
      bhxhCode: rec.bhxhCode || '',
      joinDate: rec.joinDate || new Date().toISOString().split('T')[0],
      status: 'DECREASED',
      decreaseDate: new Date().toISOString().split('T')[0],
      notes: rec.notes || '',
    });
    setShowStopBhxhModal(true);
  };

  const handleStopBhxhSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee?.socialInsurance) return;
    setBhxhError('');
    setSubmittingBhxh(true);
    try {
      const res = await fetch(`/api/social-insurance/${employee.socialInsurance.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...bhxhEditForm,
          status: 'DECREASED',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể xác nhận ngừng BHXH');
      clearClientCache();
      setShowStopBhxhModal(false);
      await refreshEmployee();
    } catch (err: any) {
      setBhxhError(err?.message || 'Lỗi khi xác nhận ngừng BHXH');
    } finally {
      setSubmittingBhxh(false);
    }
  };

  const handleEditBhxhSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee?.socialInsurance) return;
    setBhxhError('');
    setSubmittingBhxh(true);
    try {
      const res = await fetch(`/api/social-insurance/${employee.socialInsurance.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bhxhEditForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể cập nhật sổ BHXH');
      clearClientCache();
      setShowEditBhxhModal(false);
      await refreshEmployee();
    } catch (err: any) {
      setBhxhError(err?.message || 'Lỗi khi cập nhật sổ BHXH');
    } finally {
      setSubmittingBhxh(false);
    }
  };

  const openLogBhxh = () => {
    if (!employee?.socialInsurance) return;
    setBhxhError('');
    const latestSalary =
      employee.socialInsurance.logs?.[0]?.appliedSalary ||
      Number(employee?.contracts?.[0]?.baseSalary || 0) ||
      5000000;
    setBhxhLogForm({
      type: 'ADJUST_SALARY',
      effectiveDate: new Date().toISOString().split('T')[0],
      appliedSalary: latestSalary,
      status: 'DONE',
    });
    setShowLogBhxhModal(true);
  };

  const handleLogBhxhSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee?.socialInsurance) return;
    setBhxhError('');
    setSubmittingBhxh(true);
    try {
      const res = await fetch('/api/social-insurance/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          socialInsuranceId: employee.socialInsurance.id,
          ...bhxhLogForm,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu biến động BHXH');
      clearClientCache();
      setShowLogBhxhModal(false);
      await refreshEmployee();
    } catch (err: any) {
      setBhxhError(err?.message || 'Lỗi khi lưu biến động BHXH');
    } finally {
      setSubmittingBhxh(false);
    }
  };

  const DOC_CATEGORY_OPTIONS = [
    { code: 'DRIVER_LICENSE', label: 'Bằng lái xe (GPLX)', color: 'bg-blue-50 text-blue-700 border-blue-200' },
    { code: 'CONTRACT', label: 'Hợp đồng & Phụ lục', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    { code: 'CCCD', label: 'Căn cước công dân (CCCD/CMND)', color: 'bg-sky-50 text-sky-700 border-sky-200' },
    { code: 'DEBT_CONFIRMATION', label: 'Xác nhận công nợ', color: 'bg-amber-50 text-amber-800 border-amber-200' },
    { code: 'UNIFORM_HANDOVER', label: 'Biên bản cấp phát đồng phục', color: 'bg-[#f1f8e9] text-[#33691e] border-[#c5e1a5]' },
    { code: 'ASSET_HANDOVER', label: 'Biên bản bàn giao tài sản', color: 'bg-lime-50 text-lime-800 border-lime-200' },
    { code: 'RESUME', label: 'Sơ yếu lý lịch / CV', color: 'bg-teal-50 text-teal-700 border-teal-200' },
    { code: 'DEGREE', label: 'Bằng cấp & Chứng chỉ', color: 'bg-amber-50 text-amber-800 border-amber-200' },
    { code: 'HEALTH_CERT', label: 'Giấy khám sức khỏe', color: 'bg-teal-50 text-teal-700 border-teal-200' },
    { code: 'DECISION', label: 'Quyết định nhân sự', color: 'bg-rose-50 text-rose-700 border-rose-200' },
    { code: 'BHXH', label: 'Hồ sơ Bảo hiểm xã hội', color: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    { code: 'COMMITMENT', label: 'Bản cam kết / Nội quy', color: 'bg-orange-50 text-orange-800 border-orange-200' },
    { code: 'OTHER', label: 'Tài liệu khác', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  ];

  const getDocCategoryBadge = (doc: any) => {
    const found = DOC_CATEGORY_OPTIONS.find((c) => c.code === doc.category);
    const label = doc.categoryName || found?.label || 'Tài liệu khác';
    const color = found?.color || 'bg-slate-100 text-slate-700 border-slate-200';
    return { label, color };
  };

  const isImageFile = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext || '');
  };

  const fetchDocuments = async () => {
    setLoadingDocs(true);
    try {
      const res = await fetch(`/api/employees/${params.id}/documents`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setDocuments(data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    // Đọc query param tab từ URL
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      if (tabParam && ['profile', 'contracts', 'documents', 'assets', 'uniforms', 'insurance', 'timeline', 'activity_logs'].includes(tabParam)) {
        setActiveTab(tabParam);
      }
    }
  }, []);

  const handleTabChange = (tabKey: string) => {
    setActiveTab(tabKey);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tabKey);
      window.history.replaceState({}, '', url.toString());
    }
  };

  useEffect(() => {
    fetchDocuments();
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((me) => {
        setIsAdminUser(
          Boolean(
            me?.user?.isSystemAdmin ||
              me?.currentRole === 'SYSTEM_ADMIN' ||
              me?.currentRole === 'COMPANY_ADMIN'
          )
        );
        setIsSystemAdminUser(
          Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN')
        );
        const directorFlag = Boolean(
          me?.user &&
            !me.user.isSystemAdmin &&
            (me.user.roleInCompany === 'DIRECTOR' ||
              me.user.roleInCompany === 'SUPERVISORY_BOARD' ||
              me.currentRole === 'DIRECTOR' ||
              me.currentRole === 'SUPERVISORY_BOARD')
        );
        setIsDirector(directorFlag);
        if (directorFlag) {
          setActiveTab((prev) => (prev === 'contracts' ? 'profile' : prev));
        }
      })
      .catch(() => {});
  }, [params.id]);

  const handleDeleteEmployeeUniformTx = async (tx: any) => {
    if (!tx?.id || deletingUniformTxId) return;
    const isLegacy = tx.type === 'LEGACY_ISSUE';
    const ok = await confirm({
      title: 'Xóa lệnh cấp phát đồng phục',
      message: `Xác nhận xóa dòng cấp phát:\n- Mặt hàng: ${tx.item?.itemName || 'Đồng phục'} (Size ${tx.item?.size || 'Freesize'})\n- Số lượng: ${tx.quantity}\n\n${
        isLegacy ? 'Dữ liệu cấp phát cũ sẽ được xóa khỏi hồ sơ.' : `Tồn kho sẽ tự động được hoàn trả +${tx.quantity}.`
      }`,
      confirmText: 'Xác nhận xóa',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingUniformTxId(tx.id);
    try {
      const res = await fetch(`/api/uniforms/transactions?id=${encodeURIComponent(tx.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await showAlert({
          title: 'Không thể xóa cấp phát đồng phục',
          message: data?.error || 'Không thể xóa dòng cấp phát này',
          variant: 'danger',
        });
        return;
      }
      showToast('Đã xóa lệnh cấp phát đồng phục');
      clearClientCache();
      await refreshEmployee();
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Lỗi kết nối máy chủ khi xóa lệnh cấp phát',
        variant: 'danger',
      });
    } finally {
      setDeletingUniformTxId(null);
    }
  };

  const handleAddDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      setDocError('Vui lòng chọn tệp tài liệu đính kèm');
      return;
    }
    setUploadingDoc(true);
    setDocError('');

    try {
      const formData = new FormData();
      formData.append('file', docFile);
      formData.append('category', docCategory);
      if (docCategory === 'OTHER' && docCustomCategory.trim()) {
        formData.append('customCategory', docCustomCategory.trim());
      }
      formData.append('notes', docNotes);

      const res = await fetch(`/api/employees/${params.id}/documents`, {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Tải tệp thất bại');
      }

      setShowAddDocModal(false);
      setDocFile(null);
      setDocCategory('DRIVER_LICENSE');
      setDocCustomCategory('');
      setDocNotes('');
      await Promise.all([fetchDocuments(), refreshEmployee()]);
    } catch (err: any) {
      setDocError(err.message || 'Lỗi khi tải tệp lên');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId: string, fileName: string) => {
    const ok = await confirm({
      title: 'Xác nhận xóa tài liệu',
      message: `Bạn có chắc chắn muốn xóa tài liệu "${fileName}" không?`,
      variant: 'danger',
      confirmText: 'Xóa tài liệu',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/employees/${params.id}/documents/${docId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== docId));
        refreshEmployee();
      } else {
        const data = await res.json();
        await showAlert({
          title: 'Không thể xóa tài liệu',
          message: data.error || 'Không thể xóa tài liệu',
          variant: 'danger',
        });
      }
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi khi xóa tài liệu',
        message: err.message || 'Lỗi khi xóa tài liệu',
        variant: 'danger',
      });
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const ensureOrgCatalogsLoaded = () => {
    if (departments.length > 0 && positions.length > 0 && jobTitles.length > 0) return;
    Promise.all([
      fetch('/api/catalogs?type=DEPARTMENT').then((res) => res.json()),
      fetch('/api/catalogs?type=POSITION').then((res) => res.json()),
      fetch('/api/catalogs?type=JOB_TITLE').then((res) => res.json()),
    ])
      .then(([deptData, posData, jobData]) => {
        setDepartments(Array.isArray(deptData) ? deptData : []);
        setPositions(Array.isArray(posData) ? posData : []);
        setJobTitles(Array.isArray(jobData) ? jobData : []);
      })
      .catch(() => {});
  };

  const openTransferModal = () => {
    setTransferError('');
    setTransferData({
      effectiveDate: new Date().toISOString().split('T')[0],
      type: 'TRANSFER',
      newBranchId: employee.branchId || '',
      staffSubGroup:
        employee.staffSubGroup ||
        (employee.staffGroup === 'OFFICE' ? 'VĂN PHÒNG TAXI ĐIỆN' : 'LÁI XE TAXI ĐIỆN'),
      newDeptId: employee.departmentId || '',
      newPositionId: employee.positionId || '',
      newJobTitleId: employee.jobTitleId || '',
      newWorkArea: employee.workArea || '',
      notes: '',
    });
    ensureOrgCatalogsLoaded();
    setShowTransferModal(true);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError('');

    const activeContract = employee?.contracts?.find((c: any) => c.status === 'ACTIVE');
    if (activeContract) {
      setActiveContractInfo(activeContract);
      setShowWarningModal(true);
      return;
    }

    executeTransferSubmit();
  };

  const executeTransferSubmit = async () => {
    setSubmittingTransfer(true);
    setTransferError('');

    try {
      const res = await fetch(`/api/employees/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isTransfer: true, ...transferData }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể điều chuyển nhân viên');

      setShowWarningModal(false);
      setShowTransferModal(false);
      clearClientCache();
      window.location.reload();
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Lỗi khi lưu điều chuyển');
      setShowWarningModal(false);
    } finally {
      setSubmittingTransfer(false);
    }
  };
  const [offboardingError, setOffboardingError] = useState('');
  const [debtNotes, setDebtNotes] = useState('');
  const [debtFile, setDebtFile] = useState<File | null>(null);
  const [submittingDebt, setSubmittingDebt] = useState(false);
  const [offboarding, setOffboarding] = useState({
    resignationDate: new Date().toISOString().split('T')[0],
    resignationType: 'RESIGNED',
    resignationReason: '',
    confirmUnreturnedAssets: false,
    skipDebtConfirmation: false,
  });
  const isTerminatedOffboarding = offboarding.resignationType === 'TERMINATED';
  const bypassDebtConfirmation = isTerminatedOffboarding || Boolean(offboarding.skipDebtConfirmation);

  const refreshEmployee = async () => {
    clearClientCache('/api/employees');
    clearClientCache('/api/dashboard');
    const res = await fetch(`/api/employees/${params.id}`, { cache: 'no-store' });
    const data = await res.json();
    setEmployee(data);
    if (data) {
      setOffboarding((prev) => ({
        ...prev,
        resignationDate: data.resignationDate || prev.resignationDate || new Date().toISOString().split('T')[0],
        resignationType:
          data.resignationType === 'TERMINATED' || data.status === 'TERMINATED'
            ? 'TERMINATED'
            : data.resignationType === 'RESIGNED' || data.status === 'RESIGNED'
            ? 'RESIGNED'
            : prev.resignationType || 'RESIGNED',
        resignationReason: data.resignationReason || prev.resignationReason || '',
      }));
    }
    setLoading(false);
  };

  const [contractAccountState, setContractAccountState] = useState<{
    loading: boolean;
    creating: boolean;
    exists: boolean;
    account: any | null;
  }>({
    loading: false,
    creating: false,
    exists: false,
    account: null,
  });

  const checkContractAppAccount = async (empId = params.id) => {
    if (!empId) return;
    setContractAccountState((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`/api/employees/${empId}/contract-account`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setContractAccountState((prev) => ({
          ...prev,
          loading: false,
          exists: Boolean(data?.exists),
          account: data?.account || null,
        }));
        return;
      }
    } catch {
      // ignore transient check failure so user can still attempt creation
    }
    setContractAccountState((prev) => ({ ...prev, loading: false }));
  };

  const handleCreateContractAppAccount = async () => {
    if (!employee?.id || contractAccountState.creating || contractAccountState.exists) return;
    const msnv = String(employee.employeeCode || '').trim().toUpperCase();
    setContractAccountState((prev) => ({ ...prev, creating: true }));
    try {
      const res = await fetch(`/api/employees/${employee.id}/contract-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => null);

      if (res.status === 201 || (res.ok && data?.success)) {
        const pwd = data?.defaultPassword || data?.account?.mat_khau_khoi_tao || '123123';
        const msg = `Đã tạo tài khoản Hợp đồng thành công (Tên đăng nhập: ${msnv} · Mật khẩu mặc định: ${pwd})`;
        setContractAccountState({
          loading: false,
          creating: false,
          exists: true,
          account: data?.account || null,
        });
        showToast({
          title: 'Tạo TK ĐK Hợp đồng thành công',
          message: msg,
          variant: 'success',
          durationMs: 7000,
        });
        refreshEmployee();
        return;
      }

      if (res.status === 409 || data?.alreadyExists) {
        const msg = `Nhân viên ${msnv} đã có tài khoản Hợp đồng trước đó`;
        setContractAccountState({
          loading: false,
          creating: false,
          exists: true,
          account: data?.account || null,
        });
        showToast({
          title: 'Đã có TK ĐK Hợp đồng',
          message: msg,
          variant: 'info',
          durationMs: 6000,
        });
        return;
      }

      setContractAccountState((prev) => ({ ...prev, creating: false }));
      await showAlert({
        title: 'Không thể tạo TK ĐK Hợp đồng',
        message: data?.error || data?.message || 'Không thể kết nối tới hệ thống Đăng ký hợp đồng.',
        variant: 'danger',
      });
    } catch (err: any) {
      setContractAccountState((prev) => ({ ...prev, creating: false }));
      await showAlert({
        title: 'Lỗi kết nối hệ thống Hợp đồng',
        message: err?.message || 'Không thể kết nối tới hệ thống Đăng ký hợp đồng.',
        variant: 'danger',
      });
    }
  };

  useEffect(() => {
    refreshEmployee();
    checkContractAppAccount(params.id);
  }, [params.id]);

  const handleDebtStatusChange = async (targetStatus: 'DEBT_CHECKING' | 'DEBT_CLEARED' | 'CANCEL_DEBT_CHECK') => {
    setOffboardingError('');
    if (targetStatus === 'DEBT_CLEARED' && !debtFile) {
      setOffboardingError('Bắt buộc phải đính kèm tệp xác nhận công nợ ở Bước 2 trước khi hoàn thành.');
      return;
    }

    setSubmittingDebt(true);
    try {
      let uploadedDocId = '';
      let uploadedFileName = '';

      if (targetStatus === 'DEBT_CLEARED' && debtFile) {
        const docForm = new FormData();
        docForm.append('file', debtFile);
        docForm.append('category', 'DEBT_CONFIRMATION');
        docForm.append(
          'notes',
          debtNotes.trim()
            ? `Xác nhận hoàn thành công nợ: ${debtNotes.trim()}`
            : 'Biên bản / Hồ sơ xác nhận hoàn thành công nợ'
        );

        const uploadRes = await fetch(`/api/employees/${params.id}/documents`, {
          method: 'POST',
          body: docForm,
        });
        const uploadData = await uploadRes.json().catch(() => null);
        if (!uploadRes.ok) {
          setOffboardingError(uploadData?.error || 'Không thể tải tệp xác nhận công nợ lên hệ thống');
          setSubmittingDebt(false);
          return;
        }
        uploadedDocId = uploadData?.id || '';
        uploadedFileName = debtFile.name;
      }

      const res = await fetch(`/api/employees/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          notes: debtNotes,
          docId: uploadedDocId,
          fileName: uploadedFileName,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setOffboardingError(data?.error || 'Không thể cập nhật trạng thái xác nhận công nợ');
        return;
      }
      setDebtNotes('');
      setDebtFile(null);
      clearClientCache();
      await Promise.all([refreshEmployee(), fetchDocuments()]);
    } catch {
      setOffboardingError('Lỗi kết nối khi cập nhật trạng thái công nợ');
    } finally {
      setSubmittingDebt(false);
    }
  };

  const handleOffboarding = async () => {
    setOffboardingError('');
    const canSubmitOffboarding =
      bypassDebtConfirmation || ['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status);
    if (!canSubmitOffboarding) {
      setOffboardingError('Vui lòng hoàn thành xác nhận công nợ hoặc tích chọn "Trường hợp không cần xác nhận công nợ" trước khi xử lý thủ tục nghỉ việc.');
      return;
    }
    const res = await fetch(`/api/employees/${params.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: offboarding.resignationType, ...offboarding }),
    });
    if (res.ok) {
      clearClientCache();
      window.location.reload();
      return;
    }
    const data = await res.json().catch(() => null);
    setOffboardingError(data?.error || 'Không thể xử lý nghỉ việc');
  };

  const [restoringWorking, setRestoringWorking] = useState(false);
  const [adminRestoreTarget, setAdminRestoreTarget] = useState<
    'AUTO' | 'WORKING' | 'DEBT_CHECKING' | 'DEBT_CLEARED'
  >('AUTO');

  const handleAdminRestorePrevious = async () => {
    const autoLabel =
      employee?.adminRestoreInfo?.autoPreviousStatusLabel || 'Trạng thái trước khi nghỉ việc';
    const workingLabel =
      employee?.adminRestoreInfo?.workingStatusLabel || 'Đang làm việc';
    const targetDesc =
      adminRestoreTarget === 'WORKING'
        ? workingLabel
        : adminRestoreTarget === 'DEBT_CHECKING'
        ? 'Đang xác nhận công nợ'
        : adminRestoreTarget === 'DEBT_CLEARED'
        ? 'Hoàn thành xác nhận công nợ'
        : autoLabel;

    const ok = await confirm({
      title: 'Khôi phục trạng thái nhân viên (Quyền Admin)',
      message: `Xác nhận hủy trạng thái nghỉ việc của nhân viên ${employee.fullName} (${employee.employeeCode}) và chuyển về trạng thái:\n• ${targetDesc}?`,
      confirmText: 'Xác nhận chuyển trạng thái',
      variant: 'info',
    });
    if (!ok) return;

    setRestoringWorking(true);
    try {
      const res = await fetch(`/api/employees/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'ADMIN_RESTORE_PREVIOUS',
          targetStatus: adminRestoreTarget,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể chuyển trạng thái',
          message: data?.error || 'Không thể khôi phục trạng thái trước đó',
          variant: 'danger',
        });
        return;
      }
      clearClientCache();
      setShowOffboarding(false);
      showToast({
        message: `Đã chuyển nhân viên về trạng thái: ${data?.restoredStatusLabel || targetDesc}`,
        variant: 'success',
      });
      await refreshEmployee();
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Lỗi kết nối máy chủ khi chuyển trạng thái nhân viên',
        variant: 'danger',
      });
    } finally {
      setRestoringWorking(false);
    }
  };

  const openEdit = () => {
    ensureOrgCatalogsLoaded();
    const data: Record<string, any> = {};
    for (const [field] of editFields) data[field] = employee[field] ?? '';
    for (const field of [
      'branchId',
      'staffGroup',
      'staffSubGroup',
      'departmentId',
      'positionId',
      'jobTitleId',
      'workArea',
      'gender',
      'maritalStatus',
      'addressPermanent',
      'addressCurrent',
      'notes',
      'resignationDate',
      'resignationType',
      'resignationReason',
    ]) {
      data[field] =
        employee[field] ??
        (field === 'staffGroup'
          ? 'DRIVER'
          : field === 'staffSubGroup'
          ? employee.staffGroup === 'OFFICE'
            ? 'VĂN PHÒNG TAXI ĐIỆN'
            : 'LÁI XE TAXI ĐIỆN'
          : field === 'resignationType'
          ? employee.status === 'TERMINATED'
            ? 'TERMINATED'
            : 'RESIGNED'
          : '');
    }
    setEditData(data);
    setEditError('');
    setEditCccdCheckData(null);
    setShowEditCccdPopup(false);
    setAcknowledgedEditCccd(String(employee.cccdNumber || '').trim());
    setPendingSaveAfterCccdConfirm(false);
    setShowEdit(true);
  };

  const [editCccdCheckData, setEditCccdCheckData] = useState<{
    cccdNumber: string;
    hasActiveBlocking: boolean;
    matches: CccdHistoryMatch[];
  } | null>(null);
  const [showEditCccdPopup, setShowEditCccdPopup] = useState(false);
  const [acknowledgedEditCccd, setAcknowledgedEditCccd] = useState('');
  const [pendingSaveAfterCccdConfirm, setPendingSaveAfterCccdConfirm] = useState(false);

  useEffect(() => {
    if (!showEdit) return;
    const trimmed = String(editData.cccdNumber || '').trim();
    const originalCccd = String(employee?.cccdNumber || '').trim();
    if (trimmed.length < 9 || trimmed === originalCccd) {
      setEditCccdCheckData(null);
      return;
    }
    const targetGroup = String(editData.staffGroup || employee?.staffGroup || 'DRIVER');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/employees?checkCccd=${encodeURIComponent(trimmed)}&excludeId=${encodeURIComponent(
            params.id
          )}&targetStaffGroup=${encodeURIComponent(targetGroup)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.matches) && data.matches.length > 0) {
          setEditCccdCheckData(data);
          if (acknowledgedEditCccd !== trimmed) {
            setShowEditCccdPopup(true);
          }
        } else {
          setEditCccdCheckData(null);
        }
      } catch {}
    }, 350);
    return () => clearTimeout(timer);
  }, [editData.cccdNumber, showEdit, employee?.cccdNumber, params.id, acknowledgedEditCccd]);

  const isDriverEmployee = Boolean(
    employee && (editData.staffGroup ? editData.staffGroup !== 'OFFICE' : employee.staffGroup !== 'OFFICE')
  );
  const driverRequiredFields = new Set([
    'cccdNumber',
    'cccdDate',
    'cccdPlace',
    'cccdExpiry',
    'driverLicenseNumber',
    'driverLicenseClass',
    'driverLicenseDate',
    'driverLicenseExpiry',
  ]);

  const executeSaveProfile = async () => {
    setSavingEdit(true);
    const payloadToSave: Record<string, any> = { ...editData };
    if (!isSystemAdminUser) {
      delete payloadToSave.employeeCode;
      delete payloadToSave.fullName;
      delete payloadToSave.staffGroup;
      delete payloadToSave.staffSubGroup;
      delete payloadToSave.branchId;
      delete payloadToSave.departmentId;
      delete payloadToSave.positionId;
      delete payloadToSave.jobTitleId;
      delete payloadToSave.workArea;
    }
    const res = await fetch(`/api/employees/${params.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payloadToSave),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setEditError(data?.error || 'Không thể cập nhật hồ sơ');
    } else {
      setShowEdit(false);
      await refreshEmployee();
    }
    setSavingEdit(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    if (isSystemAdminUser && !String(editData.workArea ?? '').trim()) {
      setEditError('Vui lòng nhập Khu vực công tác.');
      return;
    }
    if (isDriverEmployee) {
      for (const f of driverRequiredFields) {
        if (!String(editData[f] ?? '').trim()) {
          setEditError(
            'Đối với Khối Lái xe (Tài xế), bắt buộc phải nhập đầy đủ thông tin Căn cước công dân (CCCD / CMND) và Giấy phép Lái xe (GPLX).'
          );
          return;
        }
      }
    }

    const trimmedCccd = String(editData.cccdNumber || '').trim();
    const originalCccd = String(employee?.cccdNumber || '').trim();
    if (trimmedCccd && trimmedCccd !== originalCccd) {
      let currentCheck =
        editCccdCheckData && editCccdCheckData.cccdNumber === trimmedCccd ? editCccdCheckData : null;
      if (!currentCheck) {
        try {
          const targetGroup = String(editData.staffGroup || employee?.staffGroup || 'DRIVER');
          const checkRes = await fetch(
            `/api/employees?checkCccd=${encodeURIComponent(trimmedCccd)}&excludeId=${encodeURIComponent(
              params.id
            )}&targetStaffGroup=${encodeURIComponent(targetGroup)}`
          );
          if (checkRes.ok) {
            const checkJson = await checkRes.json();
            if (Array.isArray(checkJson?.matches) && checkJson.matches.length > 0) {
              currentCheck = checkJson;
              setEditCccdCheckData(checkJson);
            }
          }
        } catch {}
      }

      if (currentCheck && currentCheck.matches.length > 0) {
        if (currentCheck.hasActiveBlocking) {
          setShowEditCccdPopup(true);
          return;
        }
        if (acknowledgedEditCccd !== trimmedCccd) {
          setPendingSaveAfterCccdConfirm(true);
          setShowEditCccdPopup(true);
          return;
        }
      }
    }

    await executeSaveProfile();
  };

  if (loading || !employee) {
    return <div className="p-8 text-slate-500">Đang tải hồ sơ chi tiết nhân viên...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/employees" className="flex items-center gap-2 text-sm text-[#689f38] hover:text-[#2e4619] font-semibold">
          <ArrowLeft className="w-4 h-4" /> Quay lại danh sách
        </Link>
        {!isDirector && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {contractAccountState.exists ? (
            <button
              type="button"
              disabled
              title={
                contractAccountState.account
                  ? `Đã có TK trên tracuu.taxinamthang.vn — Tên đăng nhập: ${
                      contractAccountState.account.msnv || employee.employeeCode
                    } · Vai trò: ${contractAccountState.account.vai_tro || 'taixe'}`
                  : `Nhân viên ${employee.employeeCode} đã có tài khoản bên hệ thống Hợp đồng`
              }
              className="bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap shadow-2xs"
            >
              <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
              Đã có TK ĐK Hợp đồng
            </button>
          ) : (
            !['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) && (
              <button
                type="button"
                disabled={contractAccountState.loading || contractAccountState.creating}
                onClick={handleCreateContractAppAccount}
                title="Khởi tạo tài khoản trên hệ thống Đăng ký Hợp đồng (tracuu.taxinamthang.vn) — Vai trò mặc định: Tài xế, Mật khẩu mặc định: 123123"
                className="bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-60 disabled:cursor-not-allowed text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                {contractAccountState.loading
                  ? 'Đang kiểm tra TK...'
                  : contractAccountState.creating
                  ? 'Đang tạo TK ĐK HĐ...'
                  : 'Tạo TK ĐK Hợp đồng'}
              </button>
            )
          )}
          {!['RESIGNED', 'TERMINATED'].includes(employee.status) && (
            <button
              type="button"
              onClick={openTransferModal}
              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4 text-slate-950" />
              Quyết định Điều chuyển / Bổ nhiệm
            </button>
          )}
          <button
            type="button"
            onClick={openEdit}
            className="bg-white text-slate-700 hover:bg-slate-50 border border-slate-300 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Pencil className="w-4 h-4 text-slate-600" />
            Chỉnh sửa / bổ sung hồ sơ
          </button>
          {!['RESIGNED', 'TERMINATED'].includes(employee.status) && (
            <>
              {employee.status !== 'DEBT_CHECKING' && employee.status !== 'DEBT_CLEARED' && (
                <button
                  type="button"
                  onClick={() => {
                    setOffboardingError('');
                    setShowOffboarding(true);
                  }}
                  className="bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                >
                  <Clock className="w-4 h-4 text-amber-600" />
                  Xác nhận Công nợ & Nghỉ việc
                </button>
              )}
              {(employee.status === 'DEBT_CHECKING' || employee.status === 'DEBT_CLEARED') && (
                <>
                  <button
                    type="button"
                    onClick={() => openDebtExportModal(employee, 'DEBT_CONFIRMATION')}
                    className="bg-sky-600 hover:bg-sky-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4" />
                    Xuất XNCN
                  </button>
                  <button
                    type="button"
                    onClick={() => openDebtExportModal(employee, 'RESIGNED')}
                    className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 text-amber-600" />
                    Xuất QĐ Nghỉ việc
                  </button>
                  <button
                    type="button"
                    onClick={() => openDebtExportModal(employee, 'TERMINATED')}
                    className="bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 text-rose-600" />
                    Xuất QĐ Sa thải
                  </button>
                </>
              )}
              {employee.status === 'DEBT_CHECKING' && (
                <>
                  <button
                    type="button"
                    disabled={submittingDebt}
                    onClick={() => handleDebtStatusChange('CANCEL_DEBT_CHECK')}
                    className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs whitespace-nowrap disabled:opacity-50"
                    title="Hủy trạng thái đang xác nhận công nợ để nhân viên khôi phục làm lại"
                  >
                    <RotateCcw className="w-4 h-4 text-emerald-700" />
                    {submittingDebt ? 'Đang khôi phục...' : 'Hủy xác nhận công nợ (Khôi phục làm lại)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOffboardingError('');
                      setShowOffboarding(true);
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm whitespace-nowrap"
                  >
                    <Clock className="w-4 h-4" />
                    Đang xác nhận công nợ (Bấm để hoàn thành)
                  </button>
                </>
              )}
              {employee.status === 'DEBT_CLEARED' && (
                <button
                  type="button"
                  onClick={() => {
                    setOffboardingError('');
                    setShowOffboarding(true);
                  }}
                  className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Xử lý Thủ tục Nghỉ việc (Đã xong công nợ)
                </button>
              )}
            </>
          )}
          {['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) && (
            <button
              type="button"
              onClick={() => {
                setOffboardingError('');
                setShowOffboarding(true);
              }}
              className="bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-300 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
            >
              <Pencil className="w-4 h-4 text-amber-700" />
              Sửa Ngày nghỉ việc & Phân loại
            </button>
          )}
        </div>
        )}
      </div>

      {/* Profile Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row gap-6 items-start md:items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-[#f1f8e9] text-[#33691e] rounded-full flex items-center justify-center font-bold text-xl border-2 border-[#c5e1a5]">
            {employee.fullName.substring(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">{employee.fullName}</h1>
              <span className="font-mono bg-[#f1f8e9] text-[#2e4619] text-xs font-bold px-2 py-0.5 rounded border border-[#c5e1a5]">
                {employee.employeeCode}
              </span>

              {/* Badge Hợp đồng tương tác - Nhấp để chuyển ngay sang tab Hợp đồng */}
              {isDirector ? (
                <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs px-2.5 py-1 rounded-full font-semibold">
                  {employee.status === 'TERMINATED'
                    ? 'Đã sa thải'
                    : employee.status === 'RESIGNED'
                    ? 'Đã nghỉ việc'
                    : 'Đang làm việc'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTabChange('contracts')}
                  title="Bấm để chuyển tới tab Hợp đồng lao động"
                  className="group inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 hover:text-emerald-950 border border-emerald-300 hover:border-emerald-400 text-xs px-2.5 py-1 rounded-full font-semibold transition cursor-pointer shadow-xs active:scale-95"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-600 group-hover:scale-110 transition" />
                  <span>
                    {employee.status === 'TERMINATED'
                      ? 'Đã sa thải'
                      : employee.status === 'RESIGNED'
                        ? 'Đã nghỉ việc'
                        : employee.currentContractTypeName
                          ? employee.currentContractTypeName
                          : employee.status === 'NO_CONTRACT'
                      ? 'Chưa có hợp đồng'
                      : employee.status === 'PROBATION'
                        ? 'Thử việc'
                        : employee.status === 'LABOR'
                          ? 'Lao động'
                          : employee.status === 'BUSINESS_COOPERATION'
                            ? 'Hợp tác kinh doanh'
                            : employee.status}
                  </span>
                  <span className="bg-emerald-200/90 text-emerald-900 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                    {employee.contracts?.length || 0} HĐ
                  </span>
                </button>
              )}

              {employee.status === 'DEBT_CHECKING' && (
                <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 border border-amber-300 text-xs px-2.5 py-1 rounded-full font-bold">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  Đang xác nhận công nợ
                </span>
              )}
              {employee.status === 'DEBT_CLEARED' && (
                <span className="inline-flex items-center gap-1 bg-blue-100 text-blue-800 border border-blue-300 text-xs px-2.5 py-1 rounded-full font-bold">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                  Hoàn thành xác nhận công nợ
                </span>
              )}
            </div>
            
            <p className="text-sm text-slate-500 mt-1 leading-relaxed">
              Khối nhân sự:{' '}
              <strong className="text-[#2E7D32]">
                {formatStaffSubGroupLabel(employee.staffSubGroup, employee.staffGroup)}
              </strong>{' '}
              | Chi nhánh công tác:{' '}
              <strong className="text-[#2E7D32]">
                {employee.branch?.name
                  ? `${employee.branch.name}${employee.branch.code ? ` (${employee.branch.code})` : ''}`
                  : 'Chưa phân chi nhánh'}
              </strong>{' '}
              | Khu vực: <strong className="text-slate-700">{employee.workArea || 'Chưa cập nhật'}</strong> | Phòng ban:{' '}
              <strong className="text-slate-700">{employee.departmentName || 'Chưa phân bổ'}</strong> | Chức vụ:{' '}
              <strong className="text-slate-700">{employee.positionName || '-'}</strong>
              {employee.jobTitleName ? (
                <>
                  {' '}
                  | Vị trí: <strong className="text-sky-700">{employee.jobTitleName}</strong>
                </>
              ) : null}{' '}
              |{' '}
              {isDirector ? (
                <>
                  Ngày vào làm: <strong className="text-slate-700">{formatVNDate(employee.firstContractDate || employee.joinDate)}</strong>
                </>
              ) : employee.firstContractDate ? (
                <>
                  Ngày vào làm (theo HĐ đầu tiên): <strong className="text-slate-700">{formatVNDate(employee.firstContractDate)}</strong>
                </>
              ) : employee.status === 'NO_CONTRACT' || employee.status === 'CHƯA CÓ HỢP ĐỒNG' ? (
                <>
                  Ngày nhập lên app: <strong className="text-slate-700">{formatVNDate(employee.onboardingDate || employee.joinDate)}</strong>{' '}
                  <span className="text-xs italic text-amber-700">(Ngày vào làm tính theo HĐ đầu tiên)</span>
                </>
              ) : (
                <>
                  Ngày vào làm: <strong className="text-slate-700">{formatVNDate(employee.joinDate)}</strong>
                </>
              )}
            </p>


          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 space-x-2 md:space-x-4 overflow-x-auto no-scrollbar">
        {[
          { key: 'profile', name: 'Thông tin Cá nhân & CCCD', icon: User, count: null },
          ...(!isDirector
            ? [{ key: 'contracts', name: 'Hợp đồng lao động', icon: FileText, count: employee.contracts?.length || 0 }]
            : []),
          {
            key: 'documents',
            name: 'Tài liệu đính kèm',
            icon: Paperclip,
            count: isDirector ? documents.filter((d) => d.category !== 'CONTRACT').length : documents.length,
          },
          { key: 'uniforms', name: 'Đồng phục đã nhận', icon: Shirt, count: employee.uniformTransactions?.length || 0 },
          { key: 'insurance', name: 'Bảo hiểm xã hội', icon: ShieldCheck, count: employee.socialInsurance?.bhxhCode ? 1 : 0 },
          { key: 'timeline', name: 'Quá trình công tác', icon: Clock, count: employee.workProcess?.length || 0 },
          { key: 'activity_logs', name: 'Lịch sử thao tác', icon: History, count: employee.activityLogs?.length || 0 },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`pb-3 font-semibold text-xs md:text-sm flex items-center gap-2 border-b-2 transition whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'border-[#689f38] text-[#33691e]'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.name}</span>
              {tab.count !== null && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  isActive ? 'bg-[#33691e] text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-slate-700">
            <div className="space-y-3">
              <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2">Thông tin Cơ bản</h3>
              <div>
                <span className="text-slate-400">Khối nhân sự:</span>{' '}
                <strong className="text-[#2E7D32]">
                  {formatStaffSubGroupLabel(employee.staffSubGroup, employee.staffGroup)}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Đơn vị / Công ty:</span>{' '}
                <strong className="text-slate-800">{employee.company?.name || '-'}</strong>
              </div>
              <div>
                <span className="text-slate-400">Chi nhánh công tác:</span>{' '}
                <strong className="inline-flex items-center gap-1 bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md text-xs align-middle">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  {employee.branch?.name
                    ? `${employee.branch.name}${employee.branch.code ? ` (${employee.branch.code})` : ''}`
                    : 'Chưa phân chi nhánh'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Khu vực công tác:</span>{' '}
                <strong>{employee.workArea || '-'}</strong>
              </div>
              <div><span className="text-slate-400">Phòng ban:</span> <strong>{employee.departmentName || '-'}</strong></div>
              <div><span className="text-slate-400">Chức vụ:</span> <strong>{employee.positionName || '-'}</strong></div>
              <div>
                <span className="text-slate-400">Vị trí công việc:</span>{' '}
                <strong className="text-sky-700">{employee.jobTitleName || '-'}</strong>
              </div>
              <div><span className="text-slate-400">Giới tính:</span> {employee.gender || '-'}</div>
              <div><span className="text-slate-400">Ngày sinh:</span> {formatVNDate(employee.dob, '-')}</div>
              <div><span className="text-slate-400">Số điện thoại:</span> {employee.phone || '-'}</div>
              <div><span className="text-slate-400">Email:</span> {employee.email || '-'}</div>
              <div><span className="text-slate-400">Dân tộc:</span> {employee.ethnicity || '-'}</div>
              <div><span className="text-slate-400">Tôn giáo:</span> {employee.religion || '-'}</div>
              <div><span className="text-slate-400">Quốc tịch:</span> {employee.nationality || '-'}</div>
              <div><span className="text-slate-400">Hôn nhân:</span> {employee.maritalStatus || '-'}</div>
              <div><span className="text-slate-400">Địa chỉ thường trú:</span> {employee.addressPermanent || '-'}</div>
              <div><span className="text-slate-400">Địa chỉ tạm trú:</span> {employee.addressCurrent || '-'}</div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2">Giấy tờ & GPLX</h3>
              <div><span className="text-slate-400">Số CCCD:</span> <strong>{employee.cccdNumber || '-'}</strong></div>
              <div><span className="text-slate-400">Ngày cấp CCCD:</span> {formatVNDate(employee.cccdDate, '-')} ({employee.cccdPlace || ''})</div>
              <div><span className="text-slate-400">Ngày hết hạn CCCD:</span> {formatVNDate(employee.cccdExpiry, '-')}</div>
              <div><span className="text-slate-400">GPLX Hạng/Số:</span> {employee.driverLicenseClass || '-'} / {employee.driverLicenseNumber || '-'}</div>
              <div><span className="text-slate-400">Ngày cấp GPLX:</span> {formatVNDate(employee.driverLicenseDate, '-')}</div>
              <div><span className="text-slate-400">Ngày hết hạn GPLX:</span> <strong className="text-amber-700">{employee.driverLicenseExpiry ? formatVNDate(employee.driverLicenseExpiry) : 'Không có'}</strong></div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2">Học vấn & Đào tạo</h3>
              <div><span className="text-slate-400">Trình độ văn hóa:</span> {employee.educationLevel || '-'}</div>
              <div><span className="text-slate-400">Trình độ đào tạo:</span> {employee.trainingLevel || '-'}</div>
              <div><span className="text-slate-400">Nơi đào tạo:</span> {employee.trainingPlace || '-'}</div>
              <div><span className="text-slate-400">Năm tốt nghiệp:</span> {employee.graduationYear || '-'}</div>
              <div><span className="text-slate-400">Loại tốt nghiệp:</span> {employee.graduationType || '-'}</div>
              {employee.resignationDate && <div className="pt-2 border-t border-slate-100"><span className="text-slate-400">Ngày nghỉ việc:</span> {formatVNDate(employee.resignationDate)}<br/><span className="text-slate-400">Lý do:</span> {employee.resignationReason}</div>}
            </div>
          </div>
        )}

        {activeTab === 'contracts' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#689f38]" />
                  Danh sách Hợp đồng đã ký
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tạo hợp đồng mới trực tiếp tại đây, nhấn đúp vào dòng hợp đồng để xem chi tiết hoặc xuất file Word (.DOCX) / PDF nhanh chóng.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/contracts"
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition"
                >
                  <ExternalLink className="w-4 h-4 text-slate-600" />
                  Mở danh mục Hợp đồng
                </Link>
                {!isLockedForContractAndUniform ? (
                  <button
                    type="button"
                    onClick={openAddContractModal}
                    className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-950" />
                    Tạo Hợp đồng mới
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold">
                    Không thể thêm hợp đồng (Đang xác nhận công nợ / Đã nghỉ việc)
                  </span>
                )}
              </div>
            </div>
            {employee.contracts?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                <table className="w-full text-left text-xs text-slate-700 border-collapse">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">Số hợp đồng</th>
                      <th className="px-4 py-3 whitespace-nowrap">Loại hợp đồng</th>
                      <th className="px-4 py-3 whitespace-nowrap">Ngày bắt đầu</th>
                      <th className="px-4 py-3 whitespace-nowrap">Ngày kết thúc</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Lương & Phụ cấp</th>
                      <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employee.contracts.map((c: any) => (
                      <tr
                        key={c.id}
                        onDoubleClick={() => openEmpContractDetail(c)}
                        title="Nhấn đúp để xem chi tiết & xuất hợp đồng"
                        className="hover:bg-[#F1F8E9]/50 transition select-text"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono font-bold text-[#2E7D32] flex items-center gap-1.5">
                            <FileText className="w-4 h-4 text-[#2E7D32]" />
                            {c.contractNumber}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                              {c.contractTypeName || c.contractType || 'Hợp đồng lao động'}
                            </span>
                            {(c.vehicleCategory || c.licensePlate) && (
                              <span className="text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-md px-2 py-0.5 inline-flex items-center gap-1">
                                <span>{c.vehicleCategory || 'Xe HTKD'}</span>
                                {c.licensePlate && <span className="font-mono font-bold">• {c.licensePlate}</span>}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-slate-800">
                          {formatVNDate(c.startDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-700">
                          {c.endDate ? formatVNDate(c.endDate) : 'Không xác định'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap font-mono">
                          <div className="font-bold text-slate-900">
                            {Number(c.baseSalary || c.salary || 0).toLocaleString('vi-VN')} đ
                          </div>
                          {Number(c.responsibilitySalary || 0) > 0 && (
                            <div className="text-[11px] text-[#2E7D32] font-semibold">
                              TN: {Number(c.responsibilitySalary).toLocaleString('vi-VN')} đ
                            </div>
                          )}
                          {Number(c.allowance || 0) > 0 && (
                            <div className="text-[11px] text-slate-500">
                              PC: {Number(c.allowance).toLocaleString('vi-VN')} đ
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                              c.status === 'ACTIVE'
                                ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                : c.status === 'EXPIRED'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {c.status === 'ACTIVE'
                              ? 'ĐANG HIỆU LỰC'
                              : c.status === 'EXPIRED'
                              ? 'ĐÃ HẾT HẠN'
                              : 'ĐÃ CHẤM DỨT'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap" onDoubleClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEmpContractDetail(c)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition cursor-pointer"
                              title="Xem chi tiết hợp đồng"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              <span>Chi tiết</span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(downloadingContractInfo)}
                              onClick={() => handleDownloadEmpContract(c, 'docx')}
                              className="inline-flex items-center gap-1 text-xs font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1.5 rounded-lg shadow-2xs transition cursor-pointer disabled:opacity-50"
                              title="Tải xuống file Word (.DOCX)"
                            >
                              <Download className="w-3.5 h-3.5 text-sky-700" />
                              <span>
                                {downloadingContractInfo?.id === c.id && downloadingContractInfo?.fmt === 'docx'
                                  ? 'Đang tạo...'
                                  : 'Xuất DOCX'}
                              </span>
                            </button>
                            <Link
                              href={`/contracts?search=${encodeURIComponent(c.contractNumber)}&contractId=${c.id}`}
                              className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition"
                            >
                              <span>Xem & Chọn mẫu</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-slate-400 text-center py-10 border-2 border-dashed border-slate-200 rounded-xl space-y-3">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">Chưa tạo hợp đồng nào cho nhân viên này.</p>
                {!isLockedForContractAndUniform && (
                  <button
                    type="button"
                    onClick={openAddContractModal}
                    className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-950" />
                    Tạo Hợp đồng mới ngay
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'documents' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <Paperclip className="w-5 h-5 text-[#689f38]" />
                  Hồ sơ & Tài liệu đính kèm
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lưu trữ Bằng lái xe, Hợp đồng, CCCD, Bằng cấp, Sơ yếu lý lịch và các giấy tờ nhân sự khác.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-60">
                  <SearchableSelect
                    value={selectedDocCategory}
                    onChange={(val) => setSelectedDocCategory(val)}
                    placeholder="Tất cả danh mục"
                    options={[
                      {
                        value: 'ALL',
                        label: `Tất cả danh mục (${
                          isDirector ? documents.filter((d) => d.category !== 'CONTRACT').length : documents.length
                        })`,
                      },
                      ...DOC_CATEGORY_OPTIONS.filter((cat) => !isDirector || cat.code !== 'CONTRACT').map((cat) => {
                        const count = documents.filter((d) => (d.category || 'OTHER') === cat.code).length;
                        return {
                          value: cat.code,
                          label: `${cat.label} (${count})`,
                        };
                      }),
                    ]}
                  />
                </div>
                {!isDirector && (
                  <button
                    type="button"
                    onClick={() => {
                      setDocFile(null);
                      setDocCategory('DRIVER_LICENSE');
                      setDocCustomCategory('');
                      setDocNotes('');
                      setDocError('');
                      setShowAddDocModal(true);
                    }}
                    className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-950" />
                    Đính kèm tài liệu mới
                  </button>
                )}
              </div>
            </div>

            {loadingDocs ? (
              <div className="text-slate-500 text-center py-6 text-sm">Đang tải danh sách tài liệu...</div>
            ) : documents
                .filter((d) => !isDirector || d.category !== 'CONTRACT')
                .filter((d) => selectedDocCategory === 'ALL' || (d.category || 'OTHER') === selectedDocCategory).length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Danh mục tài liệu</th>
                      <th className="px-4 py-3">Tên tài liệu / Tệp</th>
                      <th className="px-4 py-3">Dung lượng</th>
                      <th className="px-4 py-3">Ghi chú / Diễn giải</th>
                      <th className="px-4 py-3">Người tải</th>
                      <th className="px-4 py-3">Ngày tải lên</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {documents
                      .filter((d) => !isDirector || d.category !== 'CONTRACT')
                      .filter((d) => selectedDocCategory === 'ALL' || (d.category || 'OTHER') === selectedDocCategory)
                      .map((doc: any) => {
                        const badge = getDocCategoryBadge(doc);
                        return (
                          <tr key={doc.id} className="hover:bg-slate-50 transition">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${badge.color}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800 flex items-center gap-2">
                              <FileText className="w-4 h-4 text-[#689f38] shrink-0" />
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="truncate max-w-[240px] text-blue-700 hover:underline font-semibold cursor-pointer text-left"
                                title="Bấm để xem trước tài liệu"
                              >
                                {doc.fileName}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-slate-500 font-mono">{formatFileSize(doc.fileSize)}</td>
                            <td className="px-4 py-3 text-slate-700 max-w-[300px]">
                              {doc.notes ? (
                                <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-md block text-xs leading-relaxed font-medium">
                                  {doc.notes}
                                </span>
                              ) : (
                                <span className="text-slate-400 italic">Không có ghi chú</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{doc.uploadedBy || 'Hệ thống'}</td>
                            <td className="px-4 py-3 text-slate-500 font-mono">
                              {formatVNDateTime(doc.createdAt, null, '-')}
                            </td>
                            <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" /> Xem trước
                              </button>
                              <a
                                href={`/api/employees/${params.id}/documents/${doc.id}/download`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 bg-[#f1f8e9] hover:bg-[#e8f5e9] text-[#33691e] border border-[#c5e1a5] px-2.5 py-1 rounded-lg text-xs font-bold transition"
                              >
                                <Download className="w-3.5 h-3.5" /> Tải về
                              </a>
                              {!isDirector && !String(doc.id).startsWith('uniform_') && !String(doc.id).startsWith('asset_') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDoc(doc.id, doc.fileName)}
                                  className="inline-flex items-center gap-1 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Xóa
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-slate-400 text-center py-10 border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                <Paperclip className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium">
                  {selectedDocCategory === 'ALL'
                    ? 'Chưa có tài liệu đính kèm nào cho nhân viên này.'
                    : 'Không có tài liệu đính kèm nào thuộc danh mục đã chọn.'}
                </p>
                <p className="text-xs text-slate-400">Bấm nút "Đính kèm tài liệu mới" ở góc trên để chọn danh mục và file đính kèm.</p>
              </div>
            )}
          </div>
        )}


        {activeTab === 'uniforms' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <Shirt className="w-5 h-5 text-[#689f38]" />
                  Đồng phục Đã Cấp phát
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lịch sử quân trang, đồng phục doanh nghiệp đã cấp cho nhân viên.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/uniforms"
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition"
                >
                  <ExternalLink className="w-4 h-4 text-slate-600" />
                  Mở Kho Đồng phục
                </Link>
                {!isDirector && (
                  !isLockedForContractAndUniform ? (
                    <button
                      type="button"
                      onClick={openIssueUniformModal}
                      className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-slate-950" />
                      Cấp phát Đồng phục
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold">
                      Không thể cấp phát đồng phục (Đang xác nhận công nợ / Đã nghỉ việc)
                    </span>
                  )
                )}
              </div>
            </div>
            {employee.uniformTransactions?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                <table className="w-full text-left text-xs text-slate-700 border-collapse">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">Tên đồng phục / Phụ kiện</th>
                      <th className="px-4 py-3 whitespace-nowrap">Kích cỡ (Size)</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Số lượng</th>
                      <th className="px-4 py-3 whitespace-nowrap">Thời gian cấp phát</th>
                      <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                      <th className="px-4 py-3">Ghi chú</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employee.uniformTransactions.map((tx: any) => {
                      const rawNotes = String(tx.notes || '').trim();
                      let parsedNote = rawNotes;
                      if (rawNotes.startsWith('{') && rawNotes.endsWith('}')) {
                        try {
                          parsedNote = JSON.parse(rawNotes)?.notes || '';
                        } catch {}
                      }
                      const isLegacy =
                        tx.type === 'LEGACY_ISSUE' || parsedNote.toLowerCase().includes('dữ liệu cũ');
                      return (
                        <tr key={tx.id} className="hover:bg-[#F1F8E9]/50 transition">
                          <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <Shirt className="w-4 h-4 text-[#2E7D32]" />
                              {tx.item?.itemName || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="nt-plate-badge">{tx.item?.size || '-'}</span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                            {tx.quantity}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600">
                            {isLegacy ? formatVNDate(tx.date) : formatVNDateTime(tx.date, tx.createdAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {isLegacy ? (
                              <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[11px] px-2.5 py-0.5 rounded-full font-bold">
                                Đã cấp (Dữ liệu cũ)
                              </span>
                            ) : (
                              <span className="bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-[11px] px-2.5 py-0.5 rounded-full font-bold">
                                Đã cấp
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {parsedNote || (isLegacy ? 'Dữ liệu cũ - Không trừ tồn kho' : '—')}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                            {tx.docFileId && (
                              <a
                                href={`/api/uniforms/transactions/${tx.id}/download?inline=1`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#33691e] bg-white hover:bg-[#F1F8E9] border border-[#8BC34A] px-2.5 py-1.5 rounded-lg shadow-2xs transition"
                                title="Xem trước biên bản bàn giao"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Xem biên bản</span>
                              </a>
                            )}
                            <Link
                              href="/uniforms"
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#2E7D32] bg-[#F1F8E9] hover:bg-[#DCEDC8] border border-[#C5E1A5] px-2.5 py-1.5 rounded-lg shadow-2xs transition"
                            >
                              <span>Mở Kho Đồng phục</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            {isAdminUser && (
                              <button
                                type="button"
                                disabled={deletingUniformTxId === tx.id}
                                onClick={() => handleDeleteEmployeeUniformTx(tx)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1.5 rounded-lg shadow-2xs transition cursor-pointer disabled:opacity-40"
                                title="Xóa lệnh cấp phát đồng phục này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-slate-400 text-center py-10 border-2 border-dashed border-slate-200 rounded-xl space-y-3">
                <Shirt className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">Chưa có lịch sử cấp phát đồng phục.</p>
                {!isDirector && !isLockedForContractAndUniform && (
                  <button
                    type="button"
                    onClick={openIssueUniformModal}
                    className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-950" />
                    Cấp phát Đồng phục ngay
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'insurance' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#689f38]" />
                  Thông tin Bảo hiểm Xã hội
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chế độ, mã số BHXH và lịch sử biến động đóng bảo hiểm của nhân viên.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/social-insurance?search=${encodeURIComponent(employee.socialInsurance?.bhxhCode || employee.fullName)}`}
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition"
                >
                  <ExternalLink className="w-4 h-4 text-slate-600" />
                  Mở danh mục BHXH
                </Link>
                {!isDirector && (
                  employee.socialInsurance ? (
                    <>
                      <button
                        type="button"
                        onClick={openEditBhxh}
                        className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-slate-600" />
                        Chỉnh sửa Sổ BHXH
                      </button>
                      {employee.socialInsurance.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={openStopBhxh}
                          className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 text-slate-600" />
                          Xác nhận ngừng BHXH
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openLogBhxh}
                        className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                      >
                        <TrendingUp className="w-4 h-4 text-slate-950" />
                        + Biến động BHXH
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={openRegisterBhxh}
                      className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-slate-950" />
                      Đăng ký Mã BHXH mới
                    </button>
                  )
                )}
              </div>
            </div>
            {employee.socialInsurance ? (
              <div className="space-y-4">
                <div className="p-5 bg-gradient-to-br from-[#f1f8e9] to-emerald-50/50 border border-[#c5e1a5] rounded-xl space-y-3 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#c5e1a5]/50 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-emerald-700" />
                      <span className="text-sm font-bold text-slate-800">Sổ BHXH Nhân viên:</span>
                      <strong className="font-mono text-base text-[#2e4619] bg-white px-2.5 py-0.5 rounded border border-[#c5e1a5]">
                        {employee.socialInsurance.bhxhCode}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs px-2.5 py-1 rounded font-semibold border ${
                          employee.socialInsurance.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {employee.socialInsurance.status === 'ACTIVE' ? 'ĐANG THAM GIA' : 'ĐÃ BÁO GIẢM / NGƯNG'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                    <div>
                      Ngày bắt đầu tham gia:{' '}
                      <strong className="text-slate-800 font-mono">
                        {employee.socialInsurance.joinDate ? formatVNDate(employee.socialInsurance.joinDate) : 'Chưa cập nhật'}
                      </strong>
                    </div>
                    <div>
                      Họ tên nhân viên: <strong className="text-slate-800">{employee.fullName} ({employee.employeeCode})</strong>
                    </div>
                    {employee.socialInsurance.status !== 'ACTIVE' && (() => {
                      const stopLog = Array.isArray(employee.socialInsurance.logs)
                        ? employee.socialInsurance.logs.find((l: any) => l.type === 'DECREASE' || l.type === 'SUSPEND')
                        : null;
                      return stopLog?.effectiveDate ? (
                        <div>
                          Ngày ngừng / báo giảm BHXH:{' '}
                          <strong className="text-slate-900 font-mono">{formatVNDate(stopLog.effectiveDate)}</strong>
                        </div>
                      ) : null;
                    })()}
                    {employee.socialInsurance.notes && (
                      <div className="sm:col-span-2">
                        Ghi chú: <strong className="text-slate-800">{employee.socialInsurance.notes}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {Array.isArray(employee.socialInsurance.logs) && employee.socialInsurance.logs.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                    <table className="w-full text-left text-xs text-slate-700 border-collapse">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">Ngày hiệu lực</th>
                          <th className="px-4 py-3 whitespace-nowrap">Loại biến động</th>
                          <th className="px-4 py-3 text-right whitespace-nowrap">Mức lương đóng BHXH</th>
                          <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {employee.socialInsurance.logs.map((log: any) => (
                          <tr key={log.id} className="hover:bg-[#F1F8E9]/50 transition">
                            <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-slate-800">
                              {formatVNDate(log.effectiveDate)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  log.type === 'INCREASE'
                                    ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                    : log.type === 'ADJUST_SALARY'
                                    ? 'bg-slate-100 text-slate-800 border-slate-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                              >
                                {log.type === 'INCREASE'
                                  ? 'Báo tăng mới'
                                  : log.type === 'ADJUST_SALARY'
                                  ? 'Điều chỉnh mức lương'
                                  : log.type === 'DECREASE'
                                  ? 'Báo giảm / Ngừng BHXH'
                                  : log.type === 'SUSPEND'
                                  ? 'Tạm dừng đóng BHXH'
                                  : log.type}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                              {Number(log.appliedSalary || 0).toLocaleString('vi-VN')} đ
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="text-[11px] font-semibold text-slate-600">Đã ghi nhận</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-slate-400 text-center py-10 border-2 border-dashed border-slate-200 rounded-xl space-y-3">
                <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">Chưa đăng ký mã số BHXH cho nhân viên này.</p>
                {!isDirector && (
                  <button
                    type="button"
                    onClick={openRegisterBhxh}
                    className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-950" />
                    Đăng ký Mã BHXH mới ngay
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#689f38]" />
                Quá trình Công tác của Nhân viên
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Theo dõi các giai đoạn làm việc (từ ngày đến ngày), vị trí chức vụ, phòng ban và loại hợp đồng tương ứng theo từng mốc thời gian.
              </p>
            </div>
            {employee.workProcess?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                <table className="w-full text-left text-xs text-slate-700 border-collapse">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">Từ ngày</th>
                      <th className="px-4 py-3 whitespace-nowrap">Đến ngày</th>
                      <th className="px-4 py-3 whitespace-nowrap">Vị trí / Chức vụ</th>
                      <th className="px-4 py-3 whitespace-nowrap">Phòng ban</th>
                      {!isDirector && (
                        <th className="px-4 py-3 whitespace-nowrap">Loại hợp đồng ký kết</th>
                      )}
                      <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                      <th className="px-4 py-3 min-w-[200px]">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employee.workProcess.map((wp: any) => (
                      <tr key={wp.id} className="hover:bg-[#F1F8E9]/50 transition">
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-slate-800">
                          {formatVNDate(wp.fromDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-slate-800">
                          {wp.toDate === 'Hiện tại' ? (
                            <span className="text-[#2E7D32] font-bold">Hiện tại</span>
                          ) : (
                            formatVNDate(wp.toDate)
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-900">
                          <div>{wp.positionName || '—'}</div>
                          {wp.jobTitleName ? (
                            <div className="text-[11px] font-semibold text-sky-700">{wp.jobTitleName}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                          <div className="font-medium text-slate-800">{wp.departmentName || '—'}</div>
                          <div className="text-[11px] text-slate-400">
                            {[wp.branchName ? `CN: ${wp.branchName}` : '', wp.workArea ? `KV: ${wp.workArea}` : '']
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        </td>
                        {!isDirector && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{wp.contractTypeName || '—'}</div>
                            {wp.contractNumber && (
                              <div className="text-[11px] font-mono text-slate-500">Số HĐ: {wp.contractNumber}</div>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3 whitespace-nowrap">
                          {wp.status === 'ACTIVE' || (isDirector && wp.status === 'NO_CONTRACT') ? (
                            <span className="bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                              Đang công tác
                            </span>
                          ) : wp.status === 'NO_CONTRACT' ? (
                            <span className="bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                              Chờ ký HĐ mới
                            </span>
                          ) : wp.status === 'EXPIRED' ? (
                            <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                              Đã hết hạn
                            </span>
                          ) : (
                            <span className="bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                              Đã kết thúc
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{wp.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-xl">
                Chưa có dữ liệu quá trình công tác.
              </div>
            )}
          </div>
        )}

        {activeTab === 'activity_logs' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-5 h-5 text-[#689f38]" />
                  Lịch sử Thao tác Hồ sơ Nhân viên
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ghi nhận chi tiết tài khoản (User) nào đã tiếp nhận nhân viên, tạo/xuất hợp đồng, cấp phát đồng phục, đính kèm tài liệu, xác nhận công nợ, nghỉ việc...
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-56">
                  <SearchableSelect
                    value={activityModuleFilter}
                    onChange={(val) => setActivityModuleFilter(val)}
                    placeholder="Tất cả thao tác"
                    options={[
                      { value: 'ALL', label: `Tất cả thao tác (${employee.activityLogs?.length || 0})` },
                      { value: 'EMPLOYEE', label: 'Hồ sơ / Công nợ / Nghỉ việc' },
                      ...(!isDirector ? [{ value: 'CONTRACT', label: 'Hợp đồng lao động' }] : []),
                      { value: 'UNIFORM', label: 'Cấp phát đồng phục' },
                      { value: 'EMPLOYEE_DOCUMENT', label: 'Tài liệu đính kèm' },
                      { value: 'BHXH', label: 'Bảo hiểm xã hội' },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={refreshEmployee}
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                  Làm mới
                </button>
              </div>
            </div>

            {(() => {
              const allLogs: any[] = Array.isArray(employee.activityLogs) ? employee.activityLogs : [];
              const filteredLogs = allLogs.filter(
                (log) => activityModuleFilter === 'ALL' || log.module === activityModuleFilter
              );

              const getModuleBadge = (log: any) => {
                const summary = String(log.summary || '');
                if (log.module === 'EMPLOYEE') {
                  if (log.action === 'CREATE') {
                    return { label: 'Tiếp nhận nhân viên', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
                  }
                  if (log.action === 'CREATE_CONTRACT_ACCOUNT') {
                    return { label: 'Tạo TK ĐK Hợp đồng', cls: 'bg-[#f1f8e9] text-[#2e7d32] border-[#c5e1a5]' };
                  }
                  if (summary.includes('công nợ') || log.details?.status === 'DEBT_CHECKING' || log.details?.status === 'DEBT_CLEARED') {
                    return { label: 'Xác nhận công nợ', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
                  }
                  if (summary.includes('nghỉ việc') || summary.includes('sa thải') || summary.includes('Quyết định Nghỉ việc') || summary.includes('Quyết định Sa thải')) {
                    return { label: 'Thủ tục nghỉ việc', cls: 'bg-red-50 text-red-700 border-red-200' };
                  }
                  if (summary.includes('điều chuyển') || summary.includes('bổ nhiệm')) {
                    return { label: 'Điều chuyển / Bổ nhiệm', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
                  }
                  return { label: 'Cập nhật hồ sơ', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                }
                if (log.module === 'CONTRACT') {
                  if (log.action === 'CREATE') {
                    return { label: 'Tạo hợp đồng', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
                  }
                  if (log.action === 'EXPORT') {
                    return { label: 'Xuất file hợp đồng', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
                  }
                  if (log.action === 'DELETE') {
                    return { label: 'Xóa hợp đồng', cls: 'bg-red-50 text-red-700 border-red-200' };
                  }
                  return { label: 'Cập nhật hợp đồng', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
                }
                if (log.module === 'UNIFORM' || log.module === 'UNIFORM_ISSUE') {
                  if (log.action === 'DELETE') {
                    return { label: 'Hủy cấp đồng phục', cls: 'bg-red-50 text-red-700 border-red-200' };
                  }
                  return { label: 'Cấp phát đồng phục', cls: 'bg-[#f1f8e9] text-[#33691e] border-[#c5e1a5]' };
                }
                if (log.module === 'EMPLOYEE_DOCUMENT') {
                  if (log.action === 'DELETE') {
                    return { label: 'Xóa tài liệu', cls: 'bg-red-50 text-red-700 border-red-200' };
                  }
                  return { label: 'Đính kèm tài liệu', cls: 'bg-teal-50 text-teal-800 border-teal-200' };
                }
                if (log.module === 'BHXH') {
                  return { label: 'Bảo hiểm xã hội', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' };
                }
                return { label: log.module || 'Hệ thống', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
              };

              if (filteredLogs.length === 0) {
                return (
                  <div className="text-slate-400 text-center py-10 border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                    <History className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-medium text-slate-600">Chưa có lịch sử thao tác nào phù hợp với bộ lọc.</p>
                  </div>
                );
              }

              return (
                <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
                        <th className="px-4 py-3 whitespace-nowrap">Người thực hiện (User)</th>
                        <th className="px-4 py-3 whitespace-nowrap">Loại thao tác</th>
                        <th className="px-4 py-3">Nội dung chi tiết thao tác</th>
                        <th className="px-4 py-3 whitespace-nowrap">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLogs.map((log: any) => {
                        const badge = getModuleBadge(log);
                        return (
                          <tr key={log.id} className="hover:bg-[#F1F8E9]/50 transition-colors">
                            <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                              {formatVNDateTime(log.createdAt)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-bold text-slate-900">{log.userName || 'Hệ thống'}</div>
                              {log.userEmail && (
                                <div className="text-[11px] text-slate-400 font-mono">{log.userEmail}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-800 font-medium leading-relaxed max-w-xl">
                              {log.summary}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                              {log.ipAddress || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      
      {/* MODAL ĐIỀU CHUYỂN / BỔ NHIỆM */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-gradient-to-r from-[#558B2F] via-[#8BC34A] to-[#2E7D32]" />
            <div className="p-6 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <ArrowRightLeft className="w-5 h-5 text-[#689f38]" />
                  Quyết định Điều chuyển / Bổ nhiệm
                </h2>
                <button type="button" onClick={() => setShowTransferModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
              </div>

              <form onSubmit={handleTransferSubmit} className="space-y-4">
                {transferError && (
                  <div className="rounded-lg border border-[#c5e1a5] bg-[#f1f8e9] p-3 text-xs text-[#33691e] font-medium">
                    {transferError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Loại quyết định *</label>
                  <SearchableSelect
                    value={transferData.type}
                    onChange={(val) => setTransferData({ ...transferData, type: val || 'TRANSFER' })}
                    placeholder="Chọn loại quyết định..."
                    options={[
                      { value: 'TRANSFER', label: 'Điều chuyển phòng ban / chi nhánh' },
                      { value: 'PROMOTION', label: 'Bổ nhiệm / Thăng chức' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày hiệu lực *</label>
                  <DateInput
                    required
                    value={transferData.effectiveDate}
                    onChange={(e) => setTransferData({ ...transferData, effectiveDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800"
                  />
                </div>

                {Array.isArray(employee.company?.branches) && employee.company.branches.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Chi nhánh công tác
                    </label>
                    <SearchableSelect
                      value={transferData.newBranchId}
                      onChange={(val) => {
                        const selectedBr = employee.company.branches.find((b: any) => b.id === val);
                        const oldBr = employee.company.branches.find((b: any) => b.id === transferData.newBranchId);
                        const shouldAutoSyncArea =
                          selectedBr &&
                          (!transferData.newWorkArea ||
                            transferData.newWorkArea === oldBr?.name ||
                            transferData.newWorkArea === employee.branch?.name);
                        setTransferData({
                          ...transferData,
                          newBranchId: val,
                          ...(shouldAutoSyncArea ? { newWorkArea: selectedBr.name } : {}),
                        });
                      }}
                      placeholder="-- Chọn Chi nhánh công tác --"
                      options={employee.company.branches.map((b: any) => ({
                        value: b.id,
                        label: `CN ${b.name}`,
                        subLabel: b.code,
                      }))}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Khối nhân sự</label>
                    <SearchableSelect
                      value={transferData.staffSubGroup}
                      onChange={(val) => {
                        const allowedDepts = getDepartmentsForStaffSubGroup(departments, val);
                        const nextDeptId =
                          allowedDepts.length === 1
                            ? allowedDepts[0].id
                            : allowedDepts.some((d) => d.id === transferData.newDeptId)
                            ? transferData.newDeptId
                            : '';
                        const dept = departments.find((d) => d.id === nextDeptId);
                        const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
                        const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
                        const allowedPos = nextDeptId
                          ? positions.filter(
                              (pos) =>
                                deptPosSet.has(pos.id) ||
                                pos.parentId === nextDeptId ||
                                (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(nextDeptId))
                            )
                          : [];
                        const allowedJobs = nextDeptId
                          ? jobTitles.filter(
                              (job) =>
                                deptJobSet.has(job.id) ||
                                job.parentId === nextDeptId ||
                                (Array.isArray(job.departmentIds) && job.departmentIds.includes(nextDeptId))
                            )
                          : [];
                        const keepPos =
                          Boolean(nextDeptId && transferData.newPositionId) &&
                          allowedPos.some((pos) => pos.id === transferData.newPositionId);
                        const keepJob =
                          Boolean(nextDeptId && transferData.newJobTitleId) &&
                          allowedJobs.some((job) => job.id === transferData.newJobTitleId);
                        setTransferData({
                          ...transferData,
                          staffSubGroup: val,
                          newDeptId: nextDeptId,
                          newPositionId: keepPos
                            ? transferData.newPositionId
                            : allowedPos.length === 1
                            ? allowedPos[0].id
                            : '',
                          newJobTitleId: keepJob
                            ? transferData.newJobTitleId
                            : allowedJobs.length === 1
                            ? allowedJobs[0].id
                            : '',
                        });
                      }}
                      placeholder="-- Chọn Khối nhân sự --"
                      options={STAFF_SUB_GROUP_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Khu vực công tác</label>
                    <input
                      type="text"
                      list="transfer-work-areas"
                      placeholder="Nhập khu vực công tác..."
                      value={transferData.newWorkArea}
                      onChange={(e) => setTransferData({ ...transferData, newWorkArea: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800"
                    />
                    <datalist id="transfer-work-areas">
                      {DEFAULT_WORK_AREA_SUGGESTIONS.map((area) => (
                        <option key={area} value={area} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phòng ban mới</label>
                  <SearchableSelect
                    value={transferData.newDeptId}
                    onChange={(val) => {
                      const dept = departments.find((d) => d.id === val);
                      const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
                      const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
                      const allowedPos = val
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
                        Boolean(val && transferData.newPositionId) &&
                        allowedPos.some((pos) => pos.id === transferData.newPositionId);
                      const keepJob =
                        Boolean(val && transferData.newJobTitleId) &&
                        allowedJobs.some((job) => job.id === transferData.newJobTitleId);
                      setTransferData({
                        ...transferData,
                        newDeptId: val,
                        newPositionId: keepPos
                          ? transferData.newPositionId
                          : allowedPos.length === 1
                          ? allowedPos[0].id
                          : '',
                        newJobTitleId: keepJob
                          ? transferData.newJobTitleId
                          : allowedJobs.length === 1
                          ? allowedJobs[0].id
                          : '',
                      });
                    }}
                    placeholder="-- Chọn Phòng ban mới --"
                    options={[
                      { value: '', label: '-- Chọn Phòng ban mới --' },
                      ...getDepartmentsForStaffSubGroup(
                        departments,
                        transferData.staffSubGroup,
                        transferData.newDeptId === employee?.departmentId ? employee?.departmentId : null
                      ).map((d) => ({ value: d.id, label: d.name })),
                    ]}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Chức vụ mới</label>
                    <SearchableSelect
                      value={transferData.newPositionId}
                      disabled={!transferData.newDeptId}
                      onChange={(val) => setTransferData({ ...transferData, newPositionId: val })}
                      placeholder={
                        transferData.newDeptId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --'
                      }
                      options={[
                        {
                          value: '',
                          label: transferData.newDeptId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --',
                        },
                        ...positions
                          .filter((pos) => {
                            if (!transferData.newDeptId) return false;
                            const dept = departments.find((d) => d.id === transferData.newDeptId);
                            const deptPosSet = new Set<string>(
                              Array.isArray(dept?.positionIds) ? dept.positionIds : []
                            );
                            return (
                              deptPosSet.has(pos.id) ||
                              pos.parentId === transferData.newDeptId ||
                              (Array.isArray(pos.departmentIds) &&
                                pos.departmentIds.includes(transferData.newDeptId))
                            );
                          })
                          .map((p) => ({ value: p.id, label: p.name })),
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Vị trí công việc mới</label>
                    <SearchableSelect
                      value={transferData.newJobTitleId}
                      disabled={!transferData.newDeptId}
                      onChange={(val) => setTransferData({ ...transferData, newJobTitleId: val })}
                      placeholder={
                        transferData.newDeptId ? '-- Chọn Vị trí công việc --' : '-- Chọn Phòng ban trước --'
                      }
                      options={[
                        {
                          value: '',
                          label: transferData.newDeptId ? '-- Chọn Vị trí công việc --' : '-- Chọn Phòng ban trước --',
                        },
                        ...jobTitles
                          .filter((job) => {
                            if (!transferData.newDeptId) return false;
                            const dept = departments.find((d) => d.id === transferData.newDeptId);
                            const deptJobSet = new Set<string>(
                              Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []
                            );
                            return (
                              deptJobSet.has(job.id) ||
                              job.parentId === transferData.newDeptId ||
                              (Array.isArray(job.departmentIds) &&
                                job.departmentIds.includes(transferData.newDeptId))
                            );
                          })
                          .map((j) => ({ value: j.id, label: j.name })),
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Số quyết định / Ghi chú</label>
                  <textarea
                    rows={3}
                    placeholder="VD: Quyết định số 15/QĐ-NTG ngày điều chuyển cán bộ..."
                    value={transferData.notes}
                    onChange={(e) => setTransferData({ ...transferData, notes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800"
                  />
                </div>

                <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowTransferModal(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submittingTransfer}
                    className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 px-5 py-2 text-xs font-bold shadow-xs transition"
                  >
                    {submittingTransfer ? 'Đang lưu...' : 'Lưu Quyết định'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* POPUP CẢNH BÁO HỢP ĐỒNG CÒN HIỆU LỰC */}
      {showWarningModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-amber-600 border-b border-amber-100 pb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 font-heading">
                Cảnh báo: Hợp đồng đang còn hiệu lực
              </h3>
            </div>

            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Nhân viên <strong className="text-slate-900">{employee.fullName}</strong> hiện đang có hợp đồng{' '}
                <strong className="text-slate-900">{activeContractInfo?.contractNumber || 'Đang hiệu lực'}</strong>{' '}
                với thời hạn đến ngày <strong className="text-slate-900">{formatVNDate(activeContractInfo?.endDate, 'Vô thời hạn')}</strong>.
              </p>
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 space-y-1.5 text-amber-900 font-medium">
                <p className="font-bold text-amber-950">Quy trình tự động khi xác nhận điều chuyển:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-700">
                  <li>Chấm dứt hiệu lực hợp đồng hiện tại từ ngày <strong className="text-slate-900">{formatVNDate(transferData.effectiveDate)}</strong>.</li>
                  <li>Trạng thái nhân viên chuyển thành <strong className="text-[#33691e] font-bold">Chưa có hợp đồng</strong>.</li>
                  <li>Cho phép phòng Nhân sự ký hợp đồng mới tương ứng với Phòng ban/Chức vụ mới.</li>
                </ul>
              </div>
              <p className="italic text-slate-500">Bạn có chắc chắn muốn tiến hành điều chuyển nhân viên này?</p>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowWarningModal(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={executeTransferSubmit}
                disabled={submittingTransfer}
                className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 px-4 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
              >
                {submittingTransfer ? 'Đang xử lý...' : 'Đồng ý chấm dứt HĐ & Điều chuyển'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showOffboarding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  Quy trình Xác nhận Công nợ & Thủ tục Nghỉ việc
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isTerminatedOffboarding ? (
                    <span className="text-amber-800 font-medium">
                      Lưu ý: Phân loại <strong>Sa thải</strong> được phép bỏ qua bước kiểm tra công nợ và thực hiện thủ tục sa thải ngay tại Bước 3.
                    </span>
                  ) : offboarding.skipDebtConfirmation ? (
                    <span className="text-[#2E7D32] font-medium">
                      Đã chọn <strong>Không cần xác nhận công nợ</strong> — cho phép thực hiện thủ tục nghỉ việc trực tiếp ngay tại Bước 3.
                    </span>
                  ) : (
                    <>
                      Nhân sự cần chuyển trạng thái <strong>Đang xác nhận công nợ</strong> và bấm <strong>Hoàn thành xác nhận công nợ</strong> (hoặc tích chọn <strong>Không cần xác nhận công nợ</strong> ở Bước 3 đối với trường hợp ngoại lệ).
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOffboarding(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            {offboardingError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-semibold">
                {offboardingError}
              </div>
            )}

            {/* BƯỚC 1 & BƯỚC 2: XÁC NHẬN CÔNG NỢ */}
            <div className="space-y-3">
              {/* Bước 1 */}
              <div
                className={`rounded-xl border p-4 space-y-3 transition ${
                  employee.status === 'DEBT_CHECKING' || employee.status === 'DEBT_CLEARED'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : bypassDebtConfirmation
                    ? 'border-slate-200 bg-slate-50/70 opacity-75'
                    : 'border-amber-300 bg-amber-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        employee.status === 'DEBT_CHECKING' || employee.status === 'DEBT_CLEARED'
                          ? 'bg-emerald-600 text-white'
                          : bypassDebtConfirmation
                          ? 'bg-slate-400 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      1
                    </span>
                    <span>Bước 1: Chuyển trạng thái Đang xác nhận công nợ</span>
                  </div>
                  {employee.status === 'DEBT_CHECKING' || employee.status === 'DEBT_CLEARED' ? (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      ✓ Đã kích hoạt
                    </span>
                  ) : bypassDebtConfirmation ? (
                    <span className="text-[11px] font-semibold text-slate-600 bg-slate-200 px-2.5 py-0.5 rounded-full">
                      {isTerminatedOffboarding ? 'Có thể bỏ qua (Sa thải)' : 'Đã bỏ qua (Không cần XNCN)'}
                    </span>
                  ) : null}
                </div>

                {employee.status !== 'DEBT_CHECKING' && employee.status !== 'DEBT_CLEARED' && (
                  <div className="space-y-2.5 pt-1">
                    <input
                      type="text"
                      placeholder="Ghi chú kiểm tra công nợ (tùy chọn)..."
                      value={debtNotes}
                      onChange={(e) => setDebtNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                    />
                    <button
                      type="button"
                      disabled={submittingDebt}
                      onClick={() => handleDebtStatusChange('DEBT_CHECKING')}
                      className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white px-4 py-2.5 text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      {submittingDebt ? 'Đang chuyển trạng thái...' : 'Bấm chuyển thành: Đang xác nhận công nợ'}
                    </button>
                  </div>
                )}
              </div>

              {/* Bước 2 */}
              <div
                className={`rounded-xl border p-4 space-y-3 transition ${
                  employee.status === 'DEBT_CLEARED'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : employee.status === 'DEBT_CHECKING'
                    ? isTerminatedOffboarding
                      ? 'border-blue-200 bg-blue-50/40'
                      : 'border-blue-300 bg-blue-50/70'
                    : 'border-slate-200 bg-slate-50 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        employee.status === 'DEBT_CLEARED'
                          ? 'bg-emerald-600 text-white'
                          : employee.status === 'DEBT_CHECKING'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-300 text-slate-600'
                      }`}
                    >
                      2
                    </span>
                    <span>Bước 2: Hoàn thành xác nhận công nợ</span>
                  </div>
                  {employee.status === 'DEBT_CLEARED' ? (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      ✓ Đã hoàn thành công nợ
                    </span>
                  ) : bypassDebtConfirmation ? (
                    <span className="text-[11px] font-semibold text-slate-600 bg-slate-200 px-2.5 py-0.5 rounded-full">
                      {isTerminatedOffboarding ? 'Có thể bỏ qua (Sa thải)' : 'Đã bỏ qua (Không cần XNCN)'}
                    </span>
                  ) : null}
                </div>

                {employee.status === 'DEBT_CHECKING' && (
                  <div className="space-y-3 pt-1">
                    <div className="bg-white border border-sky-200 rounded-xl p-2.5 space-y-2">
                      <span className="block text-xs text-slate-700 font-medium">
                        Xuất nhanh biểu mẫu (điền sẵn thông tin nhân viên — cho phép xuất ngay cả khi đang xác nhận công nợ):
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowOffboarding(false);
                            openDebtExportModal(
                              {
                                ...employee,
                                resignationDate: offboarding.resignationDate || employee.resignationDate,
                              },
                              'DEBT_CONFIRMATION'
                            );
                          }}
                          className="bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Xuất Xác nhận Công nợ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowOffboarding(false);
                            openDebtExportModal(
                              {
                                ...employee,
                                resignationDate: offboarding.resignationDate || employee.resignationDate,
                              },
                              'RESIGNED'
                            );
                          }}
                          className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-amber-600" />
                          Xuất QĐ Nghỉ việc
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowOffboarding(false);
                            openDebtExportModal(
                              {
                                ...employee,
                                resignationDate: offboarding.resignationDate || employee.resignationDate,
                              },
                              'TERMINATED'
                            );
                          }}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-rose-600" />
                          Xuất QĐ Sa thải
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Đính kèm tệp xác nhận công nợ <span className="text-red-600">* (Bắt buộc)</span>
                      </label>
                      <input
                        type="file"
                        required
                        onChange={(e) => setDebtFile(e.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-700 bg-white border border-blue-300 rounded-xl p-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
                      />
                      {debtFile ? (
                        <p className="text-[11px] text-emerald-700 font-semibold mt-1 font-mono">
                          ✓ Đã chọn tệp: <strong>{debtFile.name}</strong> ({formatFileSize(debtFile.size)}) — Sẽ tự động lưu vào mục Tài liệu đính kèm
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 mt-1">
                          Tệp xác nhận công nợ sẽ tự động được lưu tập trung tại thẻ <strong>Tài liệu đính kèm</strong> của nhân viên.
                        </p>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="Ghi chú kết quả hoàn thành công nợ (tùy chọn)..."
                      value={debtNotes}
                      onChange={(e) => setDebtNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submittingDebt}
                        onClick={() => handleDebtStatusChange('DEBT_CLEARED')}
                        className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white px-4 py-2.5 text-xs font-bold shadow-xs transition cursor-pointer"
                      >
                        {submittingDebt ? 'Đang tải tệp & xử lý...' : '✓ Đính kèm tệp & Hoàn thành xác nhận công nợ'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingDebt}
                        onClick={() => handleDebtStatusChange('CANCEL_DEBT_CHECK')}
                        className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3.5 py-2.5 text-xs font-bold transition cursor-pointer"
                        title="Hủy trạng thái đang xác nhận công nợ để nhân viên khôi phục làm lại"
                      >
                        ↩ Hủy xác nhận công nợ (Khôi phục làm lại)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* BƯỚC 3: XỬ LÝ THỦ TỤC NGHỈ VIỆC */}
            <div
              className={`rounded-xl border p-4 space-y-4 transition ${
                bypassDebtConfirmation || ['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status)
                  ? 'border-red-300 bg-white shadow-xs'
                  : 'border-slate-300 bg-slate-50/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      bypassDebtConfirmation || ['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status)
                        ? 'bg-red-600 text-white'
                        : 'bg-[#2E7D32] text-white'
                    }`}
                  >
                    3
                  </span>
                  <span>Bước 3: Xử lý thủ tục nghỉ việc chính thức (Cho phép chỉnh sửa Ngày nghỉ & Phân loại)</span>
                </div>
                {bypassDebtConfirmation && !['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) ? (
                  <span className="text-[11px] font-bold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded whitespace-nowrap">
                    {isTerminatedOffboarding
                      ? '✓ Được phép xử lý ngay (Sa thải - Bỏ qua công nợ)'
                      : '✓ Được phép xử lý ngay (Không cần XNCN)'}
                  </span>
                ) : !['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) ? (
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded whitespace-nowrap">
                    Chờ hoàn thành công nợ
                  </span>
                ) : null}
              </div>

              {!isTerminatedOffboarding && !['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) && (
                <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/80 hover:bg-amber-50 px-3.5 py-2.5 cursor-pointer transition select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(offboarding.skipDebtConfirmation)}
                    onChange={(e) => setOffboarding({ ...offboarding, skipDebtConfirmation: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300 text-[#2E7D32] focus:ring-[#8BC34A] w-4 h-4 shrink-0"
                  />
                  <div className="text-xs leading-relaxed">
                    <span className="font-bold text-slate-900">
                      Trường hợp không cần xác nhận công nợ (Cho phép xử lý nghỉ việc ngay)
                    </span>
                    <span className="block text-[11px] text-slate-600">
                      Tích chọn nếu nhân sự này không phát sinh công nợ cần đối chiếu để xác nhận nghỉ việc trực tiếp không cần qua Bước 1 &amp; Bước 2.
                    </span>
                  </div>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Ngày nghỉ việc *</label>
                  <DateInput
                    value={offboarding.resignationDate}
                    onChange={(e) => setOffboarding({ ...offboarding, resignationDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phân loại *</label>
                  <SearchableSelect
                    value={offboarding.resignationType}
                    onChange={(val) => setOffboarding({ ...offboarding, resignationType: val || 'RESIGNED' })}
                    placeholder="Chọn phân loại..."
                    options={[
                      { value: 'RESIGNED', label: 'Nghỉ việc' },
                      { value: 'TERMINATED', label: 'Sa thải' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Lý do nghỉ việc *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Nhập lý do giải quyết nghỉ việc..."
                  value={offboarding.resignationReason}
                  onChange={(e) => setOffboarding({ ...offboarding, resignationReason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
                />
              </div>

              {employee.heldAssets && employee.heldAssets.filter((a: any) => a.status === 'IN_USE').length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 text-xs">
                  <div className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    Cảnh báo tài sản chưa thu hồi ({employee.heldAssets.filter((a: any) => a.status === 'IN_USE').length}):
                  </div>
                  <ul className="list-disc list-inside text-amber-800 space-y-1 pl-1">
                    {employee.heldAssets
                      .filter((a: any) => a.status === 'IN_USE')
                      .map((asset: any) => (
                        <li key={asset.id} className="font-medium">
                          <strong>{asset.assetName}</strong> ({asset.assetCode}){' '}
                          {asset.serialNumber ? `- Serial: ${asset.serialNumber}` : ''}
                        </li>
                      ))}
                  </ul>
                  <label className="flex items-center gap-2 pt-1 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={offboarding.confirmUnreturnedAssets}
                      onChange={(e) => setOffboarding({ ...offboarding, confirmUnreturnedAssets: e.target.checked })}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 w-4 h-4"
                    />
                    <span>Xác nhận đã lập biên bản thu hồi hoặc bàn giao tài sản</span>
                  </label>
                </div>
              )}
            </div>

            {isSystemAdminUser &&
              ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'ĐÃ NGHỈ VIỆC', 'ĐÃ SA THẢI', 'ĐÃ CHẤM DỨT'].includes(
                employee.status
              ) && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Khôi phục trạng thái trước đó (Quyền Quản trị hệ thống)</span>
                      </div>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Trạng thái liền trước ghi nhận:{' '}
                        <strong>
                          {employee.adminRestoreInfo?.autoPreviousStatusLabel || 'Đang làm việc'}
                        </strong>
                      </p>
                    </div>
                    <div className="w-full sm:w-64 shrink-0">
                      <select
                        value={adminRestoreTarget}
                        onChange={(e) => setAdminRestoreTarget(e.target.value as any)}
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="AUTO">
                          Trạng thái trước đó ({employee.adminRestoreInfo?.autoPreviousStatusLabel || ' Tự động'})
                        </option>
                        <option value="WORKING">
                          Đang làm việc ({employee.adminRestoreInfo?.workingStatusLabel || 'Khôi phục làm việc'})
                        </option>
                        <option value="DEBT_CHECKING">Đang xác nhận công nợ</option>
                        <option value="DEBT_CLEARED">Hoàn thành xác nhận công nợ</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

            <div className="flex flex-wrap justify-between items-center gap-3 border-t border-slate-100 pt-3">
              {employee.status === 'DEBT_CHECKING' || employee.status === 'ĐANG XÁC NHẬN CÔNG NỢ' ? (
                <button
                  type="button"
                  disabled={submittingDebt}
                  onClick={() => handleDebtStatusChange('CANCEL_DEBT_CHECK')}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 px-3 py-2 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-700" />
                  {submittingDebt ? 'Đang khôi phục...' : 'Hủy xác nhận công nợ (Khôi phục làm lại)'}
                </button>
              ) : isSystemAdminUser &&
                ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'ĐÃ NGHỈ VIỆC', 'ĐÃ SA THẢI', 'ĐÃ CHẤM DỨT'].includes(
                  employee.status
                ) ? (
                <button
                  type="button"
                  disabled={restoringWorking}
                  onClick={handleAdminRestorePrevious}
                  className="rounded-lg border border-emerald-400 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-300 px-3.5 py-2 text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {restoringWorking ? 'Đang khôi phục...' : 'Chuyển về trạng thái trước đó'}
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOffboarding(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={!bypassDebtConfirmation && !['DEBT_CLEARED', 'RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status)}
                  onClick={handleOffboarding}
                  className="rounded-lg bg-red-600 disabled:bg-slate-300 disabled:cursor-not-allowed px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition cursor-pointer"
                >
                  {['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status)
                    ? '✓ Lưu cập nhật ngày nghỉ & phân loại'
                    : isTerminatedOffboarding
                    ? '✓ Xác nhận sa thải (Bỏ qua công nợ)'
                    : offboarding.skipDebtConfirmation
                    ? '✓ Xác nhận nghỉ việc (Không cần XNCN)'
                    : '✓ Xác nhận xử lý nghỉ việc'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900">Chỉnh sửa / bổ sung hồ sơ nhân viên</h2>
            <p className="mt-1 text-xs text-slate-500">
              {isSystemAdminUser
                ? 'Cập nhật thông tin cá nhân, mã nhân viên, phân bổ tổ chức, giấy tờ tùy thân và bằng cấp.'
                : 'Cập nhật thông tin cá nhân, giấy tờ tùy thân và bằng cấp (Mã nhân viên, Họ tên và Phân bổ tổ chức đã được khóa cố định).'}
            </p>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              {editError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 font-medium flex items-start gap-3 shadow-xs">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1 leading-relaxed">{editError}</div>
                </div>
              )}
              {/* Phân bổ Tổ chức, Phòng ban, Chức vụ, Vị trí & Khu vực */}
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  isSystemAdminUser
                    ? 'border-[#c5e1a5] bg-[#f1f8e9]/45'
                    : 'border-slate-200 bg-slate-50/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isSystemAdminUser ? 'text-[#33691e]' : 'text-slate-600'
                    }`}
                  >
                    Phân bổ Tổ chức, Phòng ban &amp; Khu vực công tác
                  </div>
                  {!isSystemAdminUser && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      <Lock className="w-3 h-3 text-slate-500" />
                      <span>Chỉ Quản trị hệ thống chỉnh sửa (Hoặc dùng Quyết định Điều chuyển / Bổ nhiệm)</span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Khối nhân sự *</label>
                    <SearchableSelect
                      value={editData.staffSubGroup ?? 'LÁI XE TAXI ĐIỆN'}
                      disabled={!isSystemAdminUser}
                      onChange={(val) => {
                        if (!isSystemAdminUser) return;
                        const nextSub = val || 'LÁI XE TAXI ĐIỆN';
                        const nextBase = deriveBaseStaffGroup(nextSub, 'DRIVER');
                        const allowedDepts = getDepartmentsForStaffSubGroup(departments, nextSub);
                        const nextDeptId =
                          allowedDepts.length === 1
                            ? allowedDepts[0].id
                            : allowedDepts.some((d) => d.id === editData.departmentId)
                            ? editData.departmentId
                            : '';
                        const dept = departments.find((d) => d.id === nextDeptId);
                        const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
                        const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
                        const allowedPos = nextDeptId
                          ? positions.filter(
                              (pos) =>
                                deptPosSet.has(pos.id) ||
                                pos.parentId === nextDeptId ||
                                (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(nextDeptId))
                            )
                          : [];
                        const allowedJobs = nextDeptId
                          ? jobTitles.filter(
                              (job) =>
                                deptJobSet.has(job.id) ||
                                job.parentId === nextDeptId ||
                                (Array.isArray(job.departmentIds) && job.departmentIds.includes(nextDeptId))
                            )
                          : [];
                        const keepPos =
                          Boolean(nextDeptId && editData.positionId) &&
                          allowedPos.some((pos) => pos.id === editData.positionId);
                        const keepJob =
                          Boolean(nextDeptId && editData.jobTitleId) &&
                          allowedJobs.some((job) => job.id === editData.jobTitleId);
                        setEditData({
                          ...editData,
                          staffSubGroup: nextSub,
                          staffGroup: nextBase,
                          departmentId: nextDeptId,
                          positionId: keepPos
                            ? editData.positionId
                            : allowedPos.length === 1
                            ? allowedPos[0].id
                            : '',
                          jobTitleId: keepJob
                            ? editData.jobTitleId
                            : allowedJobs.length === 1
                            ? allowedJobs[0].id
                            : '',
                        });
                      }}
                      placeholder="-- Chọn Khối nhân sự --"
                      options={STAFF_SUB_GROUP_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Chi nhánh công tác
                    </label>
                    <SearchableSelect
                      value={editData.branchId ?? ''}
                      disabled={!isSystemAdminUser}
                      onChange={(val) => {
                        if (!isSystemAdminUser) return;
                        setEditData({ ...editData, branchId: val });
                      }}
                      placeholder="-- Chọn Chi nhánh --"
                      options={(Array.isArray(employee.company?.branches)
                        ? employee.company.branches
                        : employee.branch
                        ? [employee.branch]
                        : []
                      ).map((b: any) => ({
                        value: b.id,
                        label: `CN ${b.name}`,
                        subLabel: b.code,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Khu vực công tác <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required={isSystemAdminUser}
                      disabled={!isSystemAdminUser}
                      readOnly={!isSystemAdminUser}
                      list={isSystemAdminUser ? 'edit-work-areas' : undefined}
                      placeholder="Nhập tự do (VD: Rạch Giá, Phú Quốc...)"
                      value={editData.workArea ?? ''}
                      onChange={(e) => {
                        if (!isSystemAdminUser) return;
                        setEditData({ ...editData, workArea: e.target.value });
                      }}
                      className={`w-full rounded-lg border px-3 py-2 text-sm ${
                        isSystemAdminUser
                          ? 'border-slate-300 bg-white text-slate-900'
                          : 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed select-text'
                      }`}
                    />
                    <datalist id="edit-work-areas">
                      {DEFAULT_WORK_AREA_SUGGESTIONS.map((area) => (
                        <option key={area} value={area} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Phòng ban</label>
                    <SearchableSelect
                      value={editData.departmentId ?? ''}
                      disabled={!isSystemAdminUser}
                      onChange={(val) => {
                        if (!isSystemAdminUser) return;
                        const dept = departments.find((d) => d.id === val);
                        const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
                        const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
                        const allowedPos = val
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
                          Boolean(val && editData.positionId) &&
                          allowedPos.some((pos) => pos.id === editData.positionId);
                        const keepJob =
                          Boolean(val && editData.jobTitleId) &&
                          allowedJobs.some((job) => job.id === editData.jobTitleId);
                        setEditData({
                          ...editData,
                          departmentId: val,
                          positionId: keepPos
                            ? editData.positionId
                            : allowedPos.length === 1
                            ? allowedPos[0].id
                            : '',
                          jobTitleId: keepJob
                            ? editData.jobTitleId
                            : allowedJobs.length === 1
                            ? allowedJobs[0].id
                            : '',
                        });
                      }}
                      placeholder="-- Chọn Phòng ban --"
                      options={[
                        { value: '', label: '-- Chọn Phòng ban --' },
                        ...getDepartmentsForStaffSubGroup(
                          departments,
                          editData.staffSubGroup,
                          editData.departmentId === employee?.departmentId ? employee?.departmentId : null
                        ).map((d) => ({ value: d.id, label: d.name })),
                      ]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Chức vụ</label>
                    <SearchableSelect
                      value={editData.positionId ?? ''}
                      disabled={!isSystemAdminUser || !editData.departmentId}
                      onChange={(val) => {
                        if (!isSystemAdminUser) return;
                        setEditData({ ...editData, positionId: val });
                      }}
                      placeholder={editData.departmentId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --'}
                      options={[
                        {
                          value: '',
                          label: editData.departmentId ? '-- Chọn Chức vụ --' : '-- Chọn Phòng ban trước --',
                        },
                        ...positions
                          .filter((pos) => {
                            if (!editData.departmentId) return false;
                            const dept = departments.find((d) => d.id === editData.departmentId);
                            const deptPosSet = new Set<string>(
                              Array.isArray(dept?.positionIds) ? dept.positionIds : []
                            );
                            return (
                              deptPosSet.has(pos.id) ||
                              pos.parentId === editData.departmentId ||
                              (Array.isArray(pos.departmentIds) &&
                                pos.departmentIds.includes(editData.departmentId))
                            );
                          })
                          .map((p) => ({ value: p.id, label: p.name })),
                      ]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Vị trí công việc</label>
                    <SearchableSelect
                      value={editData.jobTitleId ?? ''}
                      disabled={!isSystemAdminUser || !editData.departmentId}
                      onChange={(val) => {
                        if (!isSystemAdminUser) return;
                        setEditData({ ...editData, jobTitleId: val });
                      }}
                      placeholder={
                        editData.departmentId ? '-- Chọn Vị trí công việc --' : '-- Chọn Phòng ban trước --'
                      }
                      options={[
                        {
                          value: '',
                          label: editData.departmentId
                            ? '-- Chọn Vị trí công việc --'
                            : '-- Chọn Phòng ban trước --',
                        },
                        ...jobTitles
                          .filter((job) => {
                            if (!editData.departmentId) return false;
                            const dept = departments.find((d) => d.id === editData.departmentId);
                            const deptJobSet = new Set<string>(
                              Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []
                            );
                            return (
                              deptJobSet.has(job.id) ||
                              job.parentId === editData.departmentId ||
                              (Array.isArray(job.departmentIds) &&
                                job.departmentIds.includes(editData.departmentId))
                            );
                          })
                          .map((j) => ({ value: j.id, label: j.name })),
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {editFields.map(([field, label, type]) => {
                  const isLockedForUser =
                    !isSystemAdminUser && (field === 'employeeCode' || field === 'fullName');
                  const isReq =
                    field === 'employeeCode' ||
                    field === 'fullName' ||
                    (isDriverEmployee && driverRequiredFields.has(field));
                  return (
                    <div key={field}>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                        <span>
                          {label}
                          {isReq ? <span className="text-red-600"> *</span> : ''}
                        </span>
                        {isLockedForUser && (
                          <Lock
                            className="w-3 h-3 text-slate-400"
                            aria-label="Chỉ Quản trị hệ thống được chỉnh sửa"
                          />
                        )}
                      </label>
                      {field === 'cccdPlace' ? (
                        <SearchableSelect
                          value={editData.cccdPlace ?? ''}
                          onChange={(val) => setEditData({ ...editData, cccdPlace: val })}
                          placeholder="-- Chọn nơi cấp CCCD --"
                          options={[
                            { value: '', label: '-- Chọn nơi cấp CCCD --' },
                            ...CCCD_ISSUED_BY_OPTIONS,
                            ...(editData.cccdPlace &&
                            !CCCD_ISSUED_BY_OPTIONS.some((o) => o.value === editData.cccdPlace)
                              ? [{ value: String(editData.cccdPlace), label: String(editData.cccdPlace) }]
                              : []),
                          ]}
                        />
                      ) : type === 'date' ? (
                        <DateInput
                          required={isReq}
                          value={editData[field] ?? ''}
                          onChange={(e) =>
                            setEditData({
                              ...editData,
                              [field]: e.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      ) : (
                        <input
                          type={type}
                          required={isReq && !isLockedForUser}
                          disabled={isLockedForUser}
                          readOnly={isLockedForUser}
                          value={editData[field] ?? ''}
                          onChange={(e) => {
                            if (isLockedForUser) return;
                            setEditData({
                              ...editData,
                              [field]: field === 'employeeCode' ? e.target.value.toUpperCase() : e.target.value,
                            });
                          }}
                          className={`w-full rounded-lg border px-3 py-2 text-sm ${
                            isLockedForUser
                              ? `border-slate-200 bg-slate-100 cursor-not-allowed select-text ${
                                  field === 'employeeCode' ? 'font-mono font-bold text-slate-500' : 'text-slate-500'
                                }`
                              : `border-slate-300 bg-white ${
                                  field === 'employeeCode' ? 'font-mono font-bold text-[#33691e]' : ''
                                }`
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Giới tính</label>
                  <SearchableSelect
                    value={editData.gender ?? ''}
                    onChange={(val) => setEditData({ ...editData, gender: val })}
                    placeholder="-- Chọn --"
                    options={[
                      { value: '', label: '-- Chọn --' },
                      { value: 'Nam', label: 'Nam' },
                      { value: 'Nữ', label: 'Nữ' },
                      { value: 'Khác', label: 'Khác' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Tình trạng hôn nhân</label>
                  <SearchableSelect
                    value={editData.maritalStatus ?? ''}
                    onChange={(val) => setEditData({ ...editData, maritalStatus: val })}
                    placeholder="-- Chọn --"
                    options={[
                      { value: '', label: '-- Chọn --' },
                      { value: 'Độc thân', label: 'Độc thân' },
                      { value: 'Đã kết hôn', label: 'Đã kết hôn' },
                      { value: 'Khác', label: 'Khác' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Địa chỉ thường trú</label><textarea rows={2} value={editData.addressPermanent ?? ''} onChange={(e) => setEditData({ ...editData, addressPermanent: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Địa chỉ tạm trú</label><textarea rows={2} value={editData.addressCurrent ?? ''} onChange={(e) => setEditData({ ...editData, addressCurrent: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              </div>
              {(['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status) || Boolean(employee.resignationDate)) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Thông tin Nghỉ việc / Sa thải
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Ngày nghỉ việc / sa thải</label>
                      <DateInput
                        value={editData.resignationDate ?? ''}
                        onChange={(e) => setEditData({ ...editData, resignationDate: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Phân loại (Nghỉ việc / Sa thải)</label>
                      <SearchableSelect
                        value={editData.resignationType || 'RESIGNED'}
                        onChange={(val) => setEditData({ ...editData, resignationType: val || 'RESIGNED' })}
                        placeholder="Chọn phân loại..."
                        options={[
                          { value: 'RESIGNED', label: 'Nghỉ việc' },
                          { value: 'TERMINATED', label: 'Sa thải' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Lý do nghỉ việc / sa thải</label>
                      <input
                        type="text"
                        value={editData.resignationReason ?? ''}
                        onChange={(e) => setEditData({ ...editData, resignationReason: e.target.value })}
                        placeholder="Nhập lý do..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">Ghi chú</label><textarea rows={3} value={editData.notes ?? ''} onChange={(e) => setEditData({ ...editData, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" onClick={() => setShowEdit(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Hủy</button><button type="submit" disabled={savingEdit} className="rounded-lg bg-[#8BC34A] px-5 py-2 text-sm font-bold text-slate-950 hover:bg-[#7cb342] disabled:bg-slate-300 transition shadow-xs">{savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div>
            </form>
          </div>
        </div>
      )}

      {showAddDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                <Paperclip className="w-5 h-5 text-[#689f38]" />
                Đính kèm tài liệu / hồ sơ nhân viên
              </h2>
              <button
                type="button"
                onClick={() => setShowAddDocModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDocSubmit} className="space-y-4">
              {docError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                  {docError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Danh mục tài liệu đính kèm *
                </label>
                <SearchableSelect
                  value={docCategory}
                  onChange={(val) => setDocCategory(val || 'DRIVER_LICENSE')}
                  placeholder="Chọn danh mục tài liệu..."
                  options={DOC_CATEGORY_OPTIONS.map((cat) => ({
                    value: cat.code,
                    label: cat.label,
                  }))}
                />
              </div>

              {docCategory === 'OTHER' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên danh mục khác (Tùy chọn)
                  </label>
                  <input
                    type="text"
                    placeholder="VD: Chứng chỉ hành nghề, Hồ sơ thuế TNCN..."
                    value={docCustomCategory}
                    onChange={(e) => setDocCustomCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8BC34A]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn tệp đính kèm * (PDF, Word, Excel, Hình ảnh...)
                </label>
                <input
                  type="file"
                  required
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-700 border border-slate-300 rounded-xl p-2.5 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#e8f5e9]"
                />
                {docFile && (
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    Tệp đã chọn: <strong>{docFile.name}</strong> ({formatFileSize(docFile.size)})
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú / Trích yếu tài liệu
                </label>
                <textarea
                  rows={3}
                  placeholder="VD: Bằng cử nhân đại học, Sơ yếu lý lịch, Giấy khám sức khỏe năm 2026..."
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddDocModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploadingDoc}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 px-5 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  {uploadingDoc ? 'Đang tải lên...' : 'Lưu tài liệu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-5xl h-[88vh] rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm md:text-base">{previewDoc.fileName}</h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Dung lượng: {formatFileSize(previewDoc.fileSize)} | Tải bởi: {previewDoc.uploadedBy || 'Hệ thống'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/api/employees/${params.id}/documents/${previewDoc.id}/view`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Mở tab mới
                </a>
                <a
                  href={`/api/employees/${params.id}/documents/${previewDoc.id}/download`}
                  download
                  className="inline-flex items-center gap-1.5 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-xs transition"
                >
                  <Download className="w-3.5 h-3.5" /> Tải về
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="text-slate-400 hover:text-slate-600 font-bold p-1 rounded-lg text-lg ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Note banner */}
            {previewDoc.notes && (
              <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 font-medium flex items-center gap-2">
                <strong>Ghi chú tài liệu:</strong> {previewDoc.notes}
              </div>
            )}

            {/* Content preview iframe/image */}
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center">
              {isImageFile(previewDoc.fileName) ? (
                <img
                  src={`/api/employees/${params.id}/documents/${previewDoc.id}/view`}
                  alt={previewDoc.fileName}
                  className="max-h-full max-w-full object-contain rounded-lg border border-slate-300 shadow-md"
                />
              ) : (
                <iframe
                  src={`/api/employees/${params.id}/documents/${previewDoc.id}/view`}
                  className="w-full h-full rounded-lg border border-slate-300 bg-white shadow-sm"
                  title={previewDoc.fileName}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL TẠO HỢP ĐỒNG MỚI TRỰC TIẾP */}
      {showAddContractModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <FileText className="w-5 h-5 text-[#689f38]" />
                  Tạo Hợp đồng Lao động mới
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Nhân viên: <strong>{employee.fullName}</strong> ({employee.employeeCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddContractModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateContractSubmit} className="space-y-4">
              {contractError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {contractError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loại hợp đồng *</label>
                <SearchableSelect
                  value={contractFormData.contractTypeId}
                  onChange={(val) => handleContractTypeChange(val)}
                  placeholder="-- Chọn loại hợp đồng --"
                  options={[
                    { value: '', label: '-- Chọn loại hợp đồng --' },
                    ...contractTypes.map((type: any) => ({
                      value: type.id,
                      label: `${type.name} (${type.code})`,
                    })),
                  ]}
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Số Hợp đồng *</label>
                  {contractFormData.contractTypeId && (
                    <button
                      type="button"
                      onClick={() => handleContractTypeChange(contractFormData.contractTypeId)}
                      className="text-[11px] font-bold text-[#689f38] hover:text-[#558b2f] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Tạo số tự động
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  placeholder="VD: 0001/2026/HDLD/NTRG"
                  value={contractFormData.contractNumber}
                  onChange={(e) => setContractFormData({ ...contractFormData, contractNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 font-mono font-bold bg-slate-50 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu *</label>
                <DateInput
                  required
                  value={contractFormData.startDate}
                  onChange={(e) => {
                    const nextStartDate = e.target.value;
                    const prevYear = String(contractFormData.startDate || '').slice(0, 4);
                    const nextYear = String(nextStartDate || '').slice(0, 4);
                    setContractFormData((prev) => ({ ...prev, startDate: nextStartDate }));
                    if (contractFormData.contractTypeId && nextYear.length === 4 && prevYear !== nextYear) {
                      handleContractTypeChange(contractFormData.contractTypeId, nextStartDate);
                    }
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Thời hạn theo</label>
                  <SearchableSelect
                    value={contractFormData.durationUnit}
                    onChange={(val) =>
                      setContractFormData({
                        ...contractFormData,
                        durationUnit: val || 'MONTH',
                        durationValue: val === 'INDEFINITE' ? '' : contractFormData.durationValue,
                        endDate: val === 'INDEFINITE' ? '' : contractFormData.endDate,
                      })
                    }
                    placeholder="Chọn thời hạn..."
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
                    required={contractFormData.durationUnit !== 'INDEFINITE'}
                    disabled={contractFormData.durationUnit === 'INDEFINITE'}
                    placeholder={contractFormData.durationUnit === 'INDEFINITE' ? '—' : 'VD: 12'}
                    value={contractFormData.durationValue}
                    onChange={(e) => setContractFormData({ ...contractFormData, durationValue: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc tự động</label>
                  <input
                    type="text"
                    readOnly
                    value={contractFormData.durationUnit === 'INDEFINITE' ? 'Không thời hạn' : formatVNDate(contractFormData.endDate, 'dd/mm/yyyy')}
                    className="w-full px-3 py-2 border border-[#c5e1a5] bg-[#f1f8e9] rounded-lg text-sm font-mono font-semibold text-[#33691e]"
                  />
                </div>
              </div>

              {(() => {
                const selectedType = contractTypes.find((t: any) => t.id === contractFormData.contractTypeId);
                const isHdhtkd = Boolean(
                  selectedType &&
                    (selectedType.code === 'HDHTKD' ||
                      String(selectedType.name || '').toLowerCase().includes('hợp tác kinh doanh'))
                );
                if (!isHdhtkd) return null;
                const feeNum = Number(String(contractFormData.managementFee || '0').replace(/\D/g, '')) || 0;
                const feeWordsRaw = feeNum > 0 ? numberToVietnameseCurrency(feeNum) : '';
                const feeWords = feeWordsRaw
                  ? feeWordsRaw.charAt(0).toLocaleUpperCase('vi-VN') + feeWordsRaw.slice(1)
                  : '';
                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Loại xe *</label>
                      <SearchableSelect
                        value={contractFormData.vehicleCategory}
                        onChange={(val) =>
                          setContractFormData((prev) => ({
                            ...prev,
                            vehicleCategory: val || '',
                          }))
                        }
                        placeholder="-- Chọn loại xe --"
                        options={HDHTKD_VEHICLE_CATEGORIES}
                      />
                    </div>

                    {Boolean(contractFormData.vehicleCategory && contractFormData.vehicleCategory !== 'Xe Công ty') && (
                      <div className="rounded-xl border border-[#c5e1a5] bg-[#f1f8e9]/70 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c5e1a5]/70 pb-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#33691e]">
                            Thông tin Tài sản HTKD (Phương tiện) & Phí quản lý
                          </span>
                          <span className="text-[11px] font-semibold text-[#33691e] bg-white px-2.5 py-0.5 rounded-full border border-[#c5e1a5]">
                            {contractFormData.vehicleCategory}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Dòng xe (Loại xe trên HĐ) *</label>
                            <input
                              type="text"
                              required
                              placeholder="VD: LIMO GREEN, VF 5..."
                              value={contractFormData.vehicleType}
                              onChange={(e) => setContractFormData({ ...contractFormData, vehicleType: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Biển kiểm soát *</label>
                            <input
                              type="text"
                              required
                              placeholder="VD: 68H-180.22"
                              value={contractFormData.licensePlate}
                              onChange={(e) => setContractFormData({ ...contractFormData, licensePlate: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Số khung *</label>
                            <input
                              type="text"
                              required
                              placeholder="VD: RLLVFPNT0TH823460"
                              value={contractFormData.chassisNumber}
                              onChange={(e) => setContractFormData({ ...contractFormData, chassisNumber: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Số máy *</label>
                            <input
                              type="text"
                              required
                              placeholder="VD: ENBALB266130549"
                              value={contractFormData.engineNumber}
                              onChange={(e) => setContractFormData({ ...contractFormData, engineNumber: e.target.value })}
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
                              value={contractFormData.manufactureYear}
                              onChange={(e) => setContractFormData({ ...contractFormData, manufactureYear: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Phí quản lý (VNĐ/ngày)</label>
                            <MoneyInput
                              placeholder="VD: 170.000"
                              value={contractFormData.managementFee}
                              onValueChange={(rawDigits) => {
                                setContractFormData((prev) => ({ ...prev, managementFee: rawDigits }));
                              }}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                            />
                            {feeWords && (
                              <p className="text-[11px] text-[#33691e] italic mt-1">
                                Bằng chữ: <strong>{feeWords}/ngày</strong>
                              </p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú xe</label>
                          <input
                            type="text"
                            placeholder="Ghi chú tình trạng xe / phụ kiện (nếu có)..."
                            value={contractFormData.vehicleNotes}
                            onChange={(e) => setContractFormData({ ...contractFormData, vehicleNotes: e.target.value })}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lương cơ bản (VNĐ)</label>
                  <MoneyInput
                    value={contractFormData.baseSalary}
                    onValueChange={(rawDigits) => {
                      setContractFormData((prev) => ({ ...prev, baseSalary: rawDigits }));
                    }}
                    placeholder="VD: 10.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lương trách nhiệm (VNĐ)</label>
                  <MoneyInput
                    value={contractFormData.responsibilitySalary}
                    onValueChange={(rawDigits) => {
                      setContractFormData((prev) => ({ ...prev, responsibilitySalary: rawDigits }));
                    }}
                    placeholder="VD: 2.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phụ cấp (VNĐ)</label>
                  <MoneyInput
                    value={contractFormData.allowance}
                    onValueChange={(rawDigits) => {
                      setContractFormData((prev) => ({ ...prev, allowance: rawDigits }));
                    }}
                    placeholder="VD: 1.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  placeholder="Loại hợp đồng, mức lương thỏa thuận..."
                  value={contractFormData.notes}
                  onChange={(e) => setContractFormData({ ...contractFormData, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddContractModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingContract}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingContract ? 'Đang tạo...' : 'Tạo Hợp đồng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CẤP PHÁT ĐỒNG PHỤC TRỰC TIẾP */}
      {showIssueUniformModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <Shirt className="w-5 h-5 text-[#689f38]" />
                  Cấp phát Đồng phục cho Nhân viên
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Nhân viên: <strong>{employee.fullName}</strong> ({employee.employeeCode}) — Chi nhánh: <strong>{employee.branch?.name || 'Chi nhánh hiện tại'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueUniformModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleIssueUniformSubmit} className="space-y-4">
              {uniformError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {uniformError}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                    Danh sách đồng phục & phụ kiện cấp phát ({uniformIssueRows.length} mục) *
                  </label>
                  <button
                    type="button"
                    onClick={handleExportEmployeeIssueMinutes}
                    className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#1b5e20] border border-emerald-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                    title="Xuất file Excel Biên bản cấp phát đồng phục theo mẫu Tập đoàn Nam Thắng (để in và ký xác nhận)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất Biên Bản Cấp Phát
                  </button>
                </div>

                {branchUniformItems.length === 0 && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                    Kho chi nhánh hiện chưa có đồng phục tồn kho. Vui lòng nhập kho tại phân hệ Kho Đồng phục trước.
                  </p>
                )}

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {uniformIssueRows.map((row, idx) => {
                    const selectedVariant = branchUniformItems.find((v: any) => v.id === row.itemId);
                    const maxStock = selectedVariant ? Number(selectedVariant.currentStock) : undefined;
                    return (
                      <div
                        key={row.key}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                      >
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            #{idx + 1}. Chọn loại đồng phục & kích cỡ (Tồn kho tại chi nhánh) *
                          </label>
                          <SearchableSelect
                            size="sm"
                            value={row.itemId}
                            onChange={(val) => updateUniformIssueRow(row.key, { itemId: val })}
                            placeholder="-- Chọn đồng phục & size --"
                            options={branchUniformItems.map((it: any) => ({
                              value: it.id,
                              label: `${it.itemName} — Size ${it.size} (Tồn kho: ${it.currentStock} ${it.unit || 'Bộ'})`,
                            }))}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Số lượng cấp *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxStock}
                            required
                            value={row.quantity}
                            onChange={(e) =>
                              updateUniformIssueRow(row.key, {
                                quantity: Math.max(1, parseInt(e.target.value) || 1),
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-xl text-xs font-bold text-slate-900 font-mono"
                          />
                        </div>

                        <div className="sm:col-span-4 flex items-end gap-1.5">
                          <div className="flex-1">
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Ghi chú
                            </label>
                            <input
                              type="text"
                              value={row.notes || ''}
                              onChange={(e) => updateUniformIssueRow(row.key, { notes: e.target.value })}
                              placeholder="Ghi chú dòng này..."
                              className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-xl text-xs text-slate-800"
                            />
                          </div>
                          {uniformIssueRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeUniformIssueRow(row.key)}
                              title="Xóa dòng này"
                              className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addUniformIssueRow}
                  disabled={branchUniformItems.length === 0}
                  className="w-full py-2 rounded-xl border border-dashed border-[#8BC34A] bg-[#f1f8e9]/40 hover:bg-[#f1f8e9] text-[#33691e] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                  Thêm dòng
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Đính kèm Biên bản xác nhận bàn giao đồng phục * <span className="text-red-600 font-bold">(Bắt buộc)</span>
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                  onChange={(e) => setUniformFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-700 border border-slate-300 rounded-xl p-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#e8f5e9]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Tệp biên bản này cũng sẽ tự động xuất hiện trong tab <strong>Tài liệu đính kèm</strong> của nhân viên.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="px-3 py-2 rounded-xl bg-[#f1f8e9]/70 border border-[#c5e1a5] text-xs text-[#1b5e20] flex items-center justify-between">
                  <span className="font-semibold">
                    Tổng cấp phát: <strong>{uniformIssueRows.length}</strong> dòng — Tổng SL:{' '}
                    <strong>{uniformIssueRows.reduce((s, r) => s + (Number(r.quantity) || 0), 0)}</strong>
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày cấp phát *</label>
                  <DateInput
                    required
                    value={uniformFormData.date}
                    onChange={(e) => setUniformFormData({ ...uniformFormData, date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú cấp phát</label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú đợt cấp phát đồng phục..."
                  value={uniformFormData.notes}
                  onChange={(e) => setUniformFormData({ ...uniformFormData, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowIssueUniformModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingUniform || branchUniformItems.length === 0}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingUniform ? 'Đang cấp phát...' : `Xác nhận Cấp phát (${uniformIssueRows.length} mục)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ĐĂNG KÝ MÃ BHXH MỚI TRỰC TIẾP */}
      {showRegisterBhxhModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <ShieldCheck className="w-5 h-5 text-[#689f38]" />
                  Đăng ký Mã số BHXH Nhân viên
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Nhân viên: <strong>{employee.fullName}</strong> ({employee.employeeCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterBhxhModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRegisterBhxhSubmit} className="space-y-4">
              {bhxhError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {bhxhError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mã số sổ BHXH *</label>
                <input
                  type="text"
                  required
                  placeholder="Nhập mã số BHXH (10 chữ số)..."
                  value={bhxhRegisterForm.bhxhCode}
                  onChange={(e) => setBhxhRegisterForm({ ...bhxhRegisterForm, bhxhCode: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu tham gia *</label>
                  <DateInput
                    required
                    value={bhxhRegisterForm.joinDate}
                    onChange={(e) => setBhxhRegisterForm({ ...bhxhRegisterForm, joinDate: e.target.value })}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mức lương đóng BHXH (VNĐ) *</label>
                  <MoneyInput
                    required
                    value={bhxhRegisterForm.initialSalary ? bhxhRegisterForm.initialSalary : ''}
                    onValueChange={(_rawDigits, num) => {
                      setBhxhRegisterForm((prev) => ({ ...prev, initialSalary: num }));
                    }}
                    placeholder="VD: 5.000.000"
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú sổ BHXH</label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú nơi khám chữa bệnh ban đầu, tình trạng sổ..."
                  value={bhxhRegisterForm.notes}
                  onChange={(e) => setBhxhRegisterForm({ ...bhxhRegisterForm, notes: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRegisterBhxhModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingBhxh}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingBhxh ? 'Đang lưu...' : 'Đăng ký BHXH'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN NGỪNG / BÁO GIẢM BHXH TRỰC TIẾP */}
      {showStopBhxhModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <ShieldCheck className="w-5 h-5 text-[#2E7D32]" />
                  Xác nhận Ngừng / Báo giảm BHXH
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sổ BHXH: <strong className="font-mono">{employee.socialInsurance?.bhxhCode}</strong> — {employee.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStopBhxhModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleStopBhxhSubmit} className="space-y-4">
              {bhxhError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {bhxhError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày ngừng / báo giảm BHXH *
                </label>
                <DateInput
                  required
                  value={bhxhEditForm.decreaseDate}
                  onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, decreaseDate: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lý do ngừng đóng / Ghi chú
                </label>
                <textarea
                  rows={2}
                  placeholder="VD: Chốt sổ báo giảm BHXH do nghỉ việc / chuyển công tác..."
                  value={bhxhEditForm.notes}
                  onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, notes: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowStopBhxhModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingBhxh}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingBhxh ? 'Đang lưu...' : 'Xác nhận ngừng BHXH'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CHỈNH SỬA SỔ BHXH TRỰC TIẾP */}
      {showEditBhxhModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                <Pencil className="w-5 h-5 text-[#689f38]" />
                Chỉnh sửa Sổ BHXH Nhân viên
              </h2>
              <button
                type="button"
                onClick={() => setShowEditBhxhModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditBhxhSubmit} className="space-y-4">
              {bhxhError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {bhxhError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mã số sổ BHXH *</label>
                <input
                  type="text"
                  required
                  value={bhxhEditForm.bhxhCode}
                  onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, bhxhCode: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu tham gia *</label>
                  <DateInput
                    required
                    value={bhxhEditForm.joinDate}
                    onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, joinDate: e.target.value })}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Trạng thái tham gia</label>
                  <SearchableSelect
                    value={bhxhEditForm.status}
                    onChange={(val) => setBhxhEditForm({ ...bhxhEditForm, status: val || 'ACTIVE' })}
                    placeholder="Chọn trạng thái..."
                    options={[
                      { value: 'ACTIVE', label: 'Đang tham gia' },
                      { value: 'DECREASED', label: 'Đã báo giảm / Ngưng' },
                    ]}
                  />
                </div>
              </div>

              {bhxhEditForm.status === 'DECREASED' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày báo giảm *</label>
                  <DateInput
                    required
                    value={bhxhEditForm.decreaseDate}
                    onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, decreaseDate: e.target.value })}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  value={bhxhEditForm.notes}
                  onChange={(e) => setBhxhEditForm({ ...bhxhEditForm, notes: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditBhxhModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingBhxh}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingBhxh ? 'Đang lưu...' : 'Lưu cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BIẾN ĐỘNG BHXH TRỰC TIẾP */}
      {showLogBhxhModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                  <TrendingUp className="w-5 h-5 text-[#689f38]" />
                  Ghi nhận Biến động BHXH
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sổ BHXH: <strong className="font-mono">{employee.socialInsurance?.bhxhCode}</strong> — {employee.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLogBhxhModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleLogBhxhSubmit} className="space-y-4">
              {bhxhError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                  {bhxhError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loại biến động *</label>
                <SearchableSelect
                  value={bhxhLogForm.type}
                  onChange={(val) => setBhxhLogForm({ ...bhxhLogForm, type: val || 'ADJUST_SALARY' })}
                  placeholder="Chọn loại biến động..."
                  options={[
                    { value: 'INCREASE', label: 'Báo tăng mới' },
                    { value: 'ADJUST_SALARY', label: 'Điều chỉnh mức lương đóng BHXH' },
                    { value: 'DECREASE', label: 'Báo giảm (Nghỉ việc / Chuyển công tác)' },
                    { value: 'SUSPEND', label: 'Tạm dừng đóng (Nghỉ ốm / Thai sản / Không lương)' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày hiệu lực *</label>
                  <DateInput
                    required
                    value={bhxhLogForm.effectiveDate}
                    onChange={(e) => setBhxhLogForm({ ...bhxhLogForm, effectiveDate: e.target.value })}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mức lương đóng BHXH (VNĐ) *</label>
                  <MoneyInput
                    required
                    value={bhxhLogForm.appliedSalary ? bhxhLogForm.appliedSalary : ''}
                    onValueChange={(_rawDigits, num) => {
                      setBhxhLogForm((prev) => ({ ...prev, appliedSalary: num }));
                    }}
                    placeholder="VD: 5.500.000"
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLogBhxhModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingBhxh}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  {submittingBhxh ? 'Đang lưu...' : 'Lưu biến động'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL XEM TRƯỚC & XUẤT XÁC NHẬN CÔNG NỢ / QUYẾT ĐỊNH NGHỈ VIỆC / SA THẢI */}
      {showDebtExportModal && (() => {
        const curDocTitle =
          debtExportForm.docType === 'DEBT_CONFIRMATION'
            ? 'Xác nhận Công nợ'
            : debtExportForm.docType === 'TERMINATED'
            ? 'Quyết định Sa thải'
            : 'Quyết định Nghỉ việc';
        const curPreviewHeading =
          debtExportForm.docType === 'DEBT_CONFIRMATION'
            ? 'BIÊN BẢN ĐỐI CHIẾU & XÁC NHẬN CÔNG NỢ'
            : debtExportForm.docType === 'TERMINATED'
            ? 'QUYẾT ĐỊNH KỶ LUẬT SA THẢI'
            : 'QUYẾT ĐỊNH CHẤM DỨT HỢP ĐỒNG (NGHỈ VIỆC)';
        return (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="h-[3px] w-full shrink-0 bg-[#8BC34A]" />
            {/* Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono bg-[#8BC34A] text-[#0F1F0E] font-extrabold px-2.5 py-0.5 rounded-lg text-xs">
                    {employee.employeeCode}
                  </span>
                  <h2 className="text-lg font-bold text-slate-900">
                    Xem trước & Xuất {curDocTitle} — {employee.fullName}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-amber-50 text-amber-800 border-amber-200">
                    {employee.status === 'DEBT_CLEARED' ? 'Đã xác nhận công nợ' : 'Đang xác nhận công nợ'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Chi nhánh: {employee.branch?.name || employee.company?.name || '—'} · Phòng ban:{' '}
                  {employee.departmentName || '—'} · Chức danh: {employee.positionName || '—'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportDebtFile('docx')}
                  disabled={exportingDebtDocx || exportingDebtPdf}
                  className="font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 border border-[#8BC34A] bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e5318] shadow-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingDebtDocx ? 'Đang xuất DOCX...' : `Tải ${curDocTitle} (.DOCX)`}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportDebtFile('pdf')}
                  disabled={exportingDebtDocx || exportingDebtPdf}
                  className="font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingDebtPdf ? 'Đang chuyển đổi PDF...' : `Tải ${curDocTitle} (.PDF)`}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDebtExportModal(false)}
                  className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Form */}
                <div className="lg:col-span-5 bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3.5 h-fit">
                  <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider border-b border-slate-200 pb-2">
                    1. Chọn Loại Văn bản & Mẫu xuất file
                  </h3>

                  {/* 3 Loại hồ sơ: Xác nhận công nợ / Nghỉ việc / Sa thải */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitchExportDocType('DEBT_CONFIRMATION')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        debtExportForm.docType === 'DEBT_CONFIRMATION'
                          ? 'bg-sky-50 border-sky-400 ring-2 ring-sky-200/70'
                          : 'bg-white border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold text-slate-900 text-xs">1. Công nợ</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        Biên bản xác nhận công nợ
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSwitchExportDocType('RESIGNED')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        debtExportForm.docType === 'RESIGNED'
                          ? 'bg-[#F1F8E9] border-[#8BC34A] ring-2 ring-[#C5E1A5]/60'
                          : 'bg-white border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold text-slate-900 text-xs">2. Nghỉ việc</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        QĐ chấm dứt HĐ (Thôi việc)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSwitchExportDocType('TERMINATED')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        debtExportForm.docType === 'TERMINATED'
                          ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-200/70'
                          : 'bg-white border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold text-slate-900 text-xs">3. Sa thải</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        QĐ kỷ luật lao động Sa thải
                      </div>
                    </button>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      {debtExportForm.docType === 'DEBT_CONFIRMATION'
                        ? 'Ngày chốt công nợ / nghỉ việc'
                        : debtExportForm.docType === 'TERMINATED'
                        ? 'Ngày sa thải ghi trên Quyết định'
                        : 'Ngày nghỉ việc ghi trên Quyết định'}
                    </label>
                    <DateInput
                      value={debtExportForm.resignationDate}
                      onChange={(e) =>
                        setDebtExportForm((prev) => ({
                          ...prev,
                          resignationDate: e.target.value,
                          issueDate: e.target.value || prev.issueDate,
                        }))
                      }
                      className="w-full h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Mẫu Template áp dụng ({curDocTitle})
                      </label>
                      <Link
                        href="/contract-templates"
                        className="text-[11px] text-[#33691e] font-bold hover:underline"
                      >
                        + Khai báo mẫu DOCX riêng
                      </Link>
                    </div>
                    <SearchableSelect
                      value={debtExportForm.templateId}
                      onChange={(val) => setDebtExportForm({ ...debtExportForm, templateId: val || 'BUILTIN' })}
                      placeholder="Chọn mẫu áp dụng..."
                      options={[
                        ...debtTemplates.map((tpl: any) => ({
                          value: tpl.id,
                          label: `[Mẫu DOCX đã tải lên] ${tpl.name} (${tpl.fileName})`,
                        })),
                        {
                          value: 'BUILTIN',
                          label:
                            debtExportForm.docType === 'DEBT_CONFIRMATION'
                              ? 'Mẫu chuẩn Hệ thống — Biên bản Xác nhận Công nợ'
                              : debtExportForm.docType === 'TERMINATED'
                              ? 'Mẫu chuẩn Hệ thống — Quyết định Kỷ luật Sa thải'
                              : 'Mẫu chuẩn Hệ thống — Quyết định Nghỉ việc (Cho thôi việc)',
                        },
                      ]}
                    />
                  </div>

                  <div className="pt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportDebtFile('pdf')}
                      disabled={exportingDebtDocx || exportingDebtPdf}
                      className="w-full py-2.5 font-bold rounded-xl text-xs shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950"
                    >
                      <Download className="w-4 h-4" />
                      {exportingDebtPdf ? 'Đang tạo file PDF...' : `Tải xuống File (.PDF) — ${curDocTitle}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportDebtFile('docx')}
                      disabled={exportingDebtDocx || exportingDebtPdf}
                      className="w-full py-2 border border-[#8BC34A] bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e5318] font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" />
                      {exportingDebtDocx ? 'Đang tạo file Word (.DOCX)...' : `Tải xuống File Word (.DOCX) — ${curDocTitle}`}
                    </button>
                  </div>
                </div>

                {/* Right Live A4 Preview */}
                <div className="lg:col-span-7 bg-slate-100 p-4 rounded-2xl border border-slate-200 overflow-x-auto flex flex-col">
                  <div className="mb-3 flex items-center justify-between px-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-white text-slate-700 border-slate-200">
                      <FileText className="w-3.5 h-3.5 text-sky-600" />
                      Đang xem mẫu chuẩn PDF (Khổ A4): {curPreviewHeading}
                    </span>
                    {loadingDebtPreview && (
                      <span className="text-[11px] text-[#33691e] font-semibold animate-pulse">
                        Đang kết xuất bản xem trước chuẩn PDF...
                      </span>
                    )}
                  </div>

                  {debtPreviewPdfUrl ? (
                    <div className="relative flex-1 min-h-[760px] rounded-xl overflow-hidden border border-slate-300 bg-slate-700 shadow-md">
                      {loadingDebtPreview && (
                        <div className="absolute inset-0 bg-slate-900/25 backdrop-blur-[1px] z-10 flex items-center justify-center">
                          <span className="bg-white text-slate-800 px-4 py-2 rounded-full text-xs font-bold shadow-lg">
                            Đang đồng bộ bản xem trước PDF...
                          </span>
                        </div>
                      )}
                      <iframe
                        id="employee-debt-pdf-iframe"
                        src={`${debtPreviewPdfUrl}#toolbar=1&navpanes=0&view=FitH`}
                        className="w-full h-[760px] border-0 bg-white"
                        title={`Xem trước ${curDocTitle} (PDF)`}
                      />
                    </div>
                  ) : (
                  <div
                    id="employee-debt-confirmation-preview"
                    className="bg-white mx-auto p-8 shadow-md border border-slate-200 text-slate-950 leading-relaxed"
                    style={{ fontFamily: '"Times New Roman", Times, serif', fontSize: '13px', maxWidth: '720px' }}
                  >
                    {customDebtPreviewHtml ? (
                      <div
                        className="prose prose-sm max-w-none text-slate-950"
                        dangerouslySetInnerHTML={{ __html: customDebtPreviewHtml }}
                      />
                    ) : (
                      <>
                        {(() => {
                          const s = String(debtExportForm.issueDate || '').trim();
                          const [yyyy = '', mm = '', dd = ''] = /^\d{4}-\d{2}-\d{2}/.test(s)
                            ? s.slice(0, 10).split('-')
                            : [
                                String(new Date().getFullYear()),
                                String(new Date().getMonth() + 1).padStart(2, '0'),
                                String(new Date().getDate()).padStart(2, '0'),
                              ];
                          return (
                            <table className="header-table w-full text-center mb-5">
                              <tbody>
                                <tr>
                                  <td className="w-5/12 align-top">
                                    <div className="font-bold uppercase text-xs">
                                      {employee.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                                    </div>
                                    <div className="text-xs mt-1">Số: {debtExportForm.decisionNumber}</div>
                                  </td>
                                  <td className="w-7/12 align-top">
                                    <div className="font-bold uppercase text-xs">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                                    <div className="font-bold underline text-xs">Độc lập - Tự do - Hạnh phúc</div>
                                    <div className="italic text-xs mt-1.5">
                                      Ngày {dd} tháng {mm} năm {yyyy}
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          );
                        })()}

                        <div className="title text-center font-bold text-lg mt-4">{curPreviewHeading}</div>
                        <div className="text-center text-xs text-slate-600 mt-2">
                          Nhân sự: <strong>{employee.fullName}</strong> ({employee.employeeCode}) — Ngày áp dụng:{' '}
                          <strong>{formatVNDate(debtExportForm.resignationDate)}</strong>
                        </div>
                      </>
                    )}
                  </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {selectedEmpContract && (() => {
        const detailC = empContractDetailData?.contract || selectedEmpContract;
        const fmt = empContractDetailData?.formattedData || {};
        const isHdhtkdDetail = Boolean(
          detailC?.contractType === 'HDHTKD' ||
            detailC?.contractType === 'BUSINESS_COOPERATION' ||
            String(detailC?.contractTypeName || selectedEmpContract?.contractTypeName || fmt?.contractTypeName || '')
              .toLowerCase()
              .includes('hợp tác kinh doanh') ||
            detailC?.vehicleCategory ||
            detailC?.licensePlate
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
              <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
              <div className="p-6 space-y-4 flex-1 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <FileText className="w-5 h-5 text-[#689f38]" />
                      Chi tiết Hợp đồng — {detailC?.contractNumber || '—'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Nhân viên: <strong className="text-slate-800">{employee.fullName}</strong> ({employee.employeeCode})
                      {loadingEmpContractDetail && (
                        <span className="ml-2 text-slate-400 animate-pulse">• Đang tải chi tiết...</span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpContract(null)}
                    className="text-slate-400 hover:text-slate-600 font-bold p-1 text-lg cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                    <h3 className="font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-1.5">
                      Thông tin Hợp đồng & Thời hạn
                    </h3>
                    <div className="grid grid-cols-2 gap-y-2 gap-x-3">
                      <div className="text-slate-500">Số hợp đồng:</div>
                      <div className="font-mono font-bold text-[#2E7D32]">{detailC?.contractNumber || '—'}</div>

                      <div className="text-slate-500">Loại hợp đồng:</div>
                      <div className="font-semibold text-slate-800">
                        {selectedEmpContract?.contractTypeName || fmt?.contractTypeName || detailC?.contractType || '—'}
                      </div>

                      <div className="text-slate-500">Ngày ký:</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {formatVNDate(detailC?.signDate || detailC?.startDate, '—')}
                      </div>

                      <div className="text-slate-500">Ngày bắt đầu:</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {formatVNDate(detailC?.startDate, '—')}
                      </div>

                      <div className="text-slate-500">Ngày kết thúc:</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {detailC?.endDate ? formatVNDate(detailC.endDate) : 'Không thời hạn'}
                      </div>

                      <div className="text-slate-500">Thời hạn:</div>
                      <div className="font-semibold text-slate-800">
                        {fmt?.thoiHanHopDong || (detailC?.endDate ? 'Có thời hạn' : 'Không thời hạn')}
                      </div>

                      <div className="text-slate-500">Trạng thái:</div>
                      <div>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                            detailC?.status === 'ACTIVE'
                              ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                              : detailC?.status === 'EXPIRED'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {detailC?.status === 'ACTIVE'
                            ? 'ĐANG HIỆU LỰC'
                            : detailC?.status === 'EXPIRED'
                            ? 'ĐÃ HẾT HẠN'
                            : detailC?.status === 'TERMINATED'
                            ? 'ĐÃ CHẤM DỨT'
                            : detailC?.status || '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                      <h3 className="font-bold uppercase tracking-wider text-slate-800">
                        Lương, Phụ cấp &amp; Đơn vị ký
                      </h3>
                      {isSystemAdminUser && !editingEmpContractSalary && (
                        <button
                          type="button"
                          onClick={() => startEditEmpContractSalary(detailC)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F1F8E9] border border-[#8BC34A] text-[#33691e] hover:bg-[#DCEDC8] font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          <Pencil size={11} /> Sửa Lương &amp; Phụ cấp
                        </button>
                      )}
                    </div>

                    {isSystemAdminUser && editingEmpContractSalary ? (
                      <div className="rounded-lg border border-[#8BC34A]/60 bg-white p-3 space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Lương cơ bản (VNĐ) *
                          </label>
                          <MoneyInput
                            value={empContractSalaryForm.baseSalary}
                            onValueChange={(raw) =>
                              setEmpContractSalaryForm((prev) => ({ ...prev, baseSalary: raw }))
                            }
                            placeholder="VD: 6.050.000"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900"
                          />
                          {Number(empContractSalaryForm.baseSalary || 0) > 0 && (
                            <p className="text-[10px] text-[#33691e] italic mt-0.5">
                              {numberToVietnameseCurrency(Number(empContractSalaryForm.baseSalary))}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Lương trách nhiệm (VNĐ)
                          </label>
                          <MoneyInput
                            value={empContractSalaryForm.responsibilitySalary}
                            onValueChange={(raw) =>
                              setEmpContractSalaryForm((prev) => ({ ...prev, responsibilitySalary: raw }))
                            }
                            placeholder="VD: 2.000.000"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900"
                          />
                          {Number(empContractSalaryForm.responsibilitySalary || 0) > 0 && (
                            <p className="text-[10px] text-[#33691e] italic mt-0.5">
                              {numberToVietnameseCurrency(Number(empContractSalaryForm.responsibilitySalary))}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Phụ cấp (VNĐ)
                          </label>
                          <MoneyInput
                            value={empContractSalaryForm.allowance}
                            onValueChange={(raw) =>
                              setEmpContractSalaryForm((prev) => ({ ...prev, allowance: raw }))
                            }
                            placeholder="VD: 1.000.000"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900"
                          />
                          {Number(empContractSalaryForm.allowance || 0) > 0 && (
                            <p className="text-[10px] text-[#33691e] italic mt-0.5">
                              {numberToVietnameseCurrency(Number(empContractSalaryForm.allowance))}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingEmpContractSalary(false)}
                            disabled={savingEmpContractSalary}
                            className="px-2.5 py-1 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEmpContractSalary(detailC)}
                            disabled={savingEmpContractSalary}
                            className="px-3 py-1 bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            {savingEmpContractSalary ? 'Đang lưu...' : 'Lưu'}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-2 gap-y-2 gap-x-3">
                      <div className="text-slate-500">Lương cơ bản:</div>
                      <div className="font-mono font-bold text-slate-900">
                        {formatCurrency(detailC?.baseSalary || 0)} đ
                      </div>

                      <div className="text-slate-500">Lương trách nhiệm:</div>
                      <div className="font-mono font-bold text-slate-900">
                        {formatCurrency(detailC?.responsibilitySalary || 0)} đ
                      </div>

                      <div className="text-slate-500">Phụ cấp:</div>
                      <div className="font-mono font-bold text-slate-900">
                        {formatCurrency(detailC?.allowance || 0)} đ
                      </div>

                      {isHdhtkdDetail && (
                        <>
                          <div className="text-slate-500">Phí quản lý:</div>
                          <div className="font-mono font-bold text-[#2E7D32]">
                            {formatCurrency(detailC?.managementFee || 0)} đ/ngày
                          </div>
                        </>
                      )}

                      <div className="text-slate-500">Đơn vị / Chi nhánh:</div>
                      <div className="font-semibold text-slate-800">
                        {fmt?.companyName || employee.company?.name || '—'}
                        {(fmt?.branchName || employee.branch?.name) ? ` — CN ${fmt?.branchName || employee.branch?.name}` : ''}
                      </div>

                      <div className="text-slate-500">Phòng ban / Chức vụ:</div>
                      <div className="font-semibold text-slate-800">
                        {[employee.departmentName || fmt?.departmentName, employee.positionName || fmt?.positionName]
                          .filter(Boolean)
                          .join(' • ') || '—'}
                      </div>

                      <div className="text-slate-500">Ghi chú HĐ:</div>
                      <div className="text-slate-700 break-words">{detailC?.notes || '—'}</div>
                    </div>
                  </div>
                </div>

                {isHdhtkdDetail && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-2 text-xs">
                    <h3 className="font-bold uppercase tracking-wider text-sky-950 border-b border-sky-200/70 pb-1.5">
                      Thông tin Phương tiện / Tài sản HTKD
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <span className="text-slate-500 block">Loại xe:</span>
                        <strong className="text-slate-900">{detailC?.vehicleCategory || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Dòng xe:</span>
                        <strong className="text-slate-900">{detailC?.vehicleType || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Biển kiểm soát:</span>
                        <strong className="font-mono text-sky-900">{detailC?.licensePlate || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Số khung:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailC?.chassisNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Số máy:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailC?.engineNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Năm sản xuất:</span>
                        <span className="font-mono font-semibold text-slate-800">{detailC?.manufactureYear || '—'}</span>
                      </div>
                      {detailC?.vehicleNotes && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-slate-500">Ghi chú xe: </span>
                          <span className="text-slate-800">{detailC.vehicleNotes}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                  <Link
                    href={`/contracts?search=${encodeURIComponent(detailC?.contractNumber || '')}&contractId=${detailC?.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-2xs transition"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#689f38]" />
                    <span>Xem trước A4 & Chọn mẫu khác</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedEmpContract(null)}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(downloadingContractInfo)}
                      onClick={() => handleDownloadEmpContract(selectedEmpContract, 'docx')}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      {downloadingContractInfo?.id === selectedEmpContract.id && downloadingContractInfo?.fmt === 'docx'
                        ? 'Đang tạo DOCX...'
                        : 'Tải xuống Word (.DOCX)'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(downloadingContractInfo)}
                      onClick={() => handleDownloadEmpContract(selectedEmpContract, 'pdf')}
                      className="px-4 py-2 rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      {downloadingContractInfo?.id === selectedEmpContract.id && downloadingContractInfo?.fmt === 'pdf'
                        ? 'Đang tạo PDF...'
                        : 'Tải xuống (.PDF)'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <CccdHistoryPopupModal
        open={showEditCccdPopup && Boolean(editCccdCheckData && editCccdCheckData.matches.length > 0)}
        cccdNumber={editCccdCheckData?.cccdNumber || String(editData.cccdNumber || '').trim()}
        matches={editCccdCheckData?.matches || []}
        hasActiveBlocking={Boolean(editCccdCheckData?.hasActiveBlocking)}
        onClose={() => {
          setShowEditCccdPopup(false);
          setPendingSaveAfterCccdConfirm(false);
          if (editCccdCheckData?.cccdNumber && !editCccdCheckData.hasActiveBlocking) {
            setAcknowledgedEditCccd(editCccdCheckData.cccdNumber);
          }
        }}
        onConfirmContinue={
          editCccdCheckData && !editCccdCheckData.hasActiveBlocking
            ? async () => {
                const confirmedNum = editCccdCheckData.cccdNumber;
                setAcknowledgedEditCccd(confirmedNum);
                setShowEditCccdPopup(false);
                if (pendingSaveAfterCccdConfirm) {
                  setPendingSaveAfterCccdConfirm(false);
                  await executeSaveProfile();
                }
              }
            : undefined
        }
      />

    </div>
  );
}
