'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { toggleSortState, type SortState } from '@/lib/table-sort';
import { DateInput } from '@/components/ui/DateInput';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { cachedFetchJson, peekClientCache, clearClientCache } from '@/lib/client-cache';
import { formatStaffSubGroupLabel } from '@/lib/db-value-map';
import {
  UserMinus,
  Search,
  Building2,
  FileText,
  Download,
  Printer,
  X,
  User,
  Calendar,
  Briefcase,
  ShieldCheck,
  ExternalLink,
  Eye,
  FileCheck2,
  AlertTriangle,
  Settings,
  RotateCcw,
} from 'lucide-react';

function formatDateDMY(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return s;
}

function getDateParts(raw: string | null | undefined) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [yyyy, mm, dd] = s.slice(0, 10).split('-');
    return { dd, mm, yyyy };
  }
  const now = new Date();
  return {
    dd: String(now.getDate()).padStart(2, '0'),
    mm: String(now.getMonth() + 1).padStart(2, '0'),
    yyyy: String(now.getFullYear()),
  };
}

export default function ResignedEmployeesPage() {
  const { confirm, showAlert, showToast } = useConfirm();
  const [savingResignInfo, setSavingResignInfo] = useState<boolean>(false);
  const [restoringEmp, setRestoringEmp] = useState<boolean>(false);
  const [isSystemAdmin, setIsSystemAdmin] = useState<boolean>(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN');
  });
  const [isDirector, setIsDirector] = useState<boolean>(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(
      me?.user &&
        !me.user.isSystemAdmin &&
        (me.user.roleInCompany === 'DIRECTOR' || me.user.roleInCompany === 'SUPERVISORY_BOARD')
    );
  });
  const defaultResignedUrl = '/api/employees?onlyResigned=true&paginated=true&page=1&pageSize=50&sortBy=employeeCode&sortDir=desc';
  const initialResignedData = peekClientCache(defaultResignedUrl);
  const [employees, setEmployees] = useState<any[]>(() => (Array.isArray(initialResignedData?.items) ? initialResignedData.items : []));
  const [totalItems, setTotalItems] = useState<number>(() => (typeof initialResignedData?.total === 'number' ? initialResignedData.total : 0));
  const [statsSummary, setStatsSummary] = useState<{ total: number; voluntary: number; terminated: number; thisMonth: number }>(
    () => initialResignedData?.stats || { total: 0, voluntary: 0, terminated: 0, thisMonth: 0 }
  );
  const [branches, setBranches] = useState<any[]>(() => peekClientCache('/api/branches') || []);
  const [departments, setDepartments] = useState<any[]>(() => peekClientCache('/api/catalogs?type=DEPARTMENT') || []);
  const [allTemplates, setAllTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !initialResignedData);

  const [search, setSearch] = useState<string>('');
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [sort, setSort] = useState<SortState>({ key: 'employeeCode', dir: 'desc' });
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const [selectedEmp, setSelectedEmp] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'DETAIL' | 'DECISION' | 'DEBT'>('DETAIL');
  const [exportingDocx, setExportingDocx] = useState<boolean>(false);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [customPreviewHtml, setCustomPreviewHtml] = useState<string>('');
  const [decisionPreviewPdfUrl, setDecisionPreviewPdfUrl] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [customDebtPreviewHtml, setCustomDebtPreviewHtml] = useState<string>('');
  const [debtPreviewPdfUrl, setDebtPreviewPdfUrl] = useState<string>('');
  const [loadingDebtPreview, setLoadingDebtPreview] = useState<boolean>(false);

  const [decisionForm, setDecisionForm] = useState({
    resignationType: 'RESIGNED' as 'RESIGNED' | 'TERMINATED',
    templateId: 'BUILTIN',
    decisionNumber: '',
    issueDate: new Date().toISOString().slice(0, 10),
    resignationDate: '',
    contractNumber: '',
    resignationReason: '',
    handoverDepartment: 'Bộ phận Quản lý trực tiếp & Phòng Hành chính - Nhân sự',
    signerName: '',
    signerTitle: 'GIÁM ĐỐC',
  });

  const [debtForm, setDebtForm] = useState({
    templateId: 'BUILTIN',
    decisionNumber: '',
    issueDate: new Date().toISOString().slice(0, 10),
    resignationDate: '',
    debtStatus: 'Đã hoàn thành đối chiếu — Không còn công nợ tồn đọng',
    debtAmount: '0',
    debtNotes:
      'Đã bàn giao đầy đủ phương tiện, trang thiết bị, đồng phục và thanh toán dứt điểm các khoản doanh thu / tạm ứng.',
    handoverDepartment: 'Bộ phận Quản lý trực tiếp, Phòng Kế toán & Phòng Hành chính - Nhân sự',
    signerName: '',
    signerTitle: 'GIÁM ĐỐC',
  });

  const fetchResignedEmployees = async (forceRefresh = false, targetPage = currentPage) => {
    const params = new URLSearchParams({
      onlyResigned: 'true',
      paginated: 'true',
      page: String(targetPage),
      pageSize: String(pageSize),
      sortBy: sort.key,
      sortDir: sort.dir,
    });
    if (search.trim()) params.set('search', search.trim());
    if (selectedBranch) params.set('branchId', selectedBranch);
    if (selectedDept) params.set('departmentId', selectedDept);
    if (selectedType && selectedType !== 'ALL') params.set('resignationType', selectedType);
    const url = `/api/employees?${params.toString()}`;

    const cached = !forceRefresh ? peekClientCache(url) : undefined;
    if (cached && Array.isArray(cached.items)) {
      setEmployees(cached.items);
      setTotalItems(typeof cached.total === 'number' ? cached.total : cached.items.length);
      if (cached.stats) setStatsSummary(cached.stats);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const data = await cachedFetchJson(url, 30000, forceRefresh);
      if (data && Array.isArray(data.items)) {
        setEmployees(data.items);
        setTotalItems(typeof data.total === 'number' ? data.total : data.items.length);
        if (data.stats) setStatsSummary(data.stats);
      } else if (Array.isArray(data)) {
        setEmployees(data);
        setTotalItems(data.length);
      } else {
        setEmployees([]);
        setTotalItems(0);
      }
    } catch {
      if (!cached) {
        setEmployees([]);
        setTotalItems(0);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      cachedFetchJson('/api/branches', 60000).catch(() => []),
      cachedFetchJson('/api/catalogs?type=DEPARTMENT', 60000).catch(() => []),
      cachedFetchJson('/api/contract-templates', 60000).catch(() => ({ templates: [] })),
      cachedFetchJson('/api/auth/me', 60000).catch(() => null),
    ]).then(([branchData, deptData, tplData, meData]) => {
      setBranches(Array.isArray(branchData) ? branchData : []);
      setDepartments(Array.isArray(deptData) ? deptData : []);
      setAllTemplates(Array.isArray(tplData?.templates) ? tplData.templates : []);
      if (meData) {
        setIsSystemAdmin(Boolean(meData?.user?.isSystemAdmin || meData?.currentRole === 'SYSTEM_ADMIN'));
        setIsDirector(
          Boolean(
            meData?.user &&
              !meData.user.isSystemAdmin &&
              (meData.user.roleInCompany === 'DIRECTOR' || meData.user.roleInCompany === 'SUPERVISORY_BOARD')
          )
        );
      }
    });
  }, []);

  useEffect(() => {
    fetchResignedEmployees(false, currentPage);
  }, [search, selectedBranch, selectedDept, selectedType, sort.key, sort.dir, currentPage, pageSize]);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  // Server đã lọc, phân trang và sắp xếp sẵn đúng page hiện tại
  const filteredList = employees;
  const paginatedList = employees;

  // Lọc danh sách mẫu DOCX tùy chỉnh khớp với trạng thái (DECISION_RESIGNED hoặc DECISION_TERMINATED) và Công ty / Chi nhánh của NV
  const matchingCustomTemplates = useMemo(() => {
    if (!selectedEmp) return [];
    const targetContractTypeId =
      decisionForm.resignationType === 'TERMINATED' ? 'DECISION_TERMINATED' : 'DECISION_RESIGNED';
    return allTemplates.filter((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== targetContractTypeId) return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(selectedEmp.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !selectedEmp.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(selectedEmp.branchId));
      return compOk && branchOk;
    });
  }, [allTemplates, selectedEmp, decisionForm.resignationType]);

  const matchingDebtTemplates = useMemo(() => {
    if (!selectedEmp) return [];
    return allTemplates.filter((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== 'DEBT_CONFIRMATION') return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(selectedEmp.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !selectedEmp.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(selectedEmp.branchId));
      return compOk && branchOk;
    });
  }, [allTemplates, selectedEmp]);

  const openDetailModal = (emp: any, defaultTab: 'DETAIL' | 'DECISION' | 'DEBT' = 'DETAIL') => {
    const isTerminated = emp.resignationType === 'TERMINATED' || emp.status === 'TERMINATED';
    const initialType: 'RESIGNED' | 'TERMINATED' = isTerminated ? 'TERMINATED' : 'RESIGNED';
    const latestContract = emp.contracts?.[0] || null;
    const offboardingHistory = emp.histories?.find((h: any) => h.type === 'OFFBOARDING') || null;
    const effectiveResignDate =
      emp.resignationDate || offboardingHistory?.effectiveDate || new Date().toISOString().slice(0, 10);
    const defaultReason =
      emp.resignationReason ||
      offboardingHistory?.notes ||
      (isTerminated ? 'Vi phạm kỷ luật lao động và Nội quy Công ty' : 'Theo nguyện vọng cá nhân');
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
    const year = effectiveResignDate.slice(0, 4) || String(new Date().getFullYear());
    const compCode = emp.company?.code || 'NT';
    const docPrefix = isTerminated ? 'QĐST' : 'QĐNV';

    const targetTypeId = isTerminated ? 'DECISION_TERMINATED' : 'DECISION_RESIGNED';
    const matchedTpl = allTemplates.find((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== targetTypeId) return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(emp.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !emp.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(emp.branchId));
      return compOk && branchOk;
    });

    const matchedDebtTpl = allTemplates.find((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== 'DEBT_CONFIRMATION') return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(emp.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !emp.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(emp.branchId));
      return compOk && branchOk;
    });

    setDecisionForm({
      resignationType: initialType,
      templateId: matchedTpl ? matchedTpl.id : 'BUILTIN',
      decisionNumber: `${emp.employeeCode}/${year}/${docPrefix}-${compCode}`,
      issueDate: effectiveResignDate,
      resignationDate: effectiveResignDate,
      contractNumber: latestContract?.contractNumber || '',
      resignationReason: defaultReason,
      handoverDepartment: emp.departmentName
        ? `Bộ phận ${emp.departmentName} & Phòng Hành chính - Nhân sự`
        : 'Bộ phận Quản lý trực tiếp & Phòng Hành chính - Nhân sự',
      signerName: defaultSignerName,
      signerTitle: defaultSignerTitle,
    });

    setDebtForm({
      templateId: matchedDebtTpl ? matchedDebtTpl.id : 'BUILTIN',
      decisionNumber: `${emp.employeeCode}/${year}/XNCN-${compCode}`,
      issueDate: effectiveResignDate,
      resignationDate: effectiveResignDate,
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

    setCustomPreviewHtml('');
    setDecisionPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setCustomDebtPreviewHtml('');
    setDebtPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setDetailTab(defaultTab);
    setSelectedEmp(emp);
  };

  const handleSwitchResignationType = (newType: 'RESIGNED' | 'TERMINATED') => {
    if (!selectedEmp) return;
    const isTerm = newType === 'TERMINATED';
    const targetTypeId = isTerm ? 'DECISION_TERMINATED' : 'DECISION_RESIGNED';
    const matchedTpl = allTemplates.find((t) => {
      if (t.status !== 'ACTIVE' && t.status !== 'HOẠT ĐỘNG') return false;
      if (t.contractTypeId !== targetTypeId) return false;
      const compOk = t.isAllCompanies || (Array.isArray(t.companyIds) && t.companyIds.includes(selectedEmp.companyId));
      const branchOk =
        t.isAllBranches !== false ||
        !selectedEmp.branchId ||
        (Array.isArray(t.branchIds) && t.branchIds.includes(selectedEmp.branchId));
      return compOk && branchOk;
    });

    setDecisionForm((prev) => {
      const updatedNumber = isTerm
        ? prev.decisionNumber.replace('/QĐNV-', '/QĐST-')
        : prev.decisionNumber.replace('/QĐST-', '/QĐNV-');
      let updatedReason = prev.resignationReason;
      if (isTerm && updatedReason === 'Theo nguyện vọng cá nhân') {
        updatedReason = 'Vi phạm kỷ luật lao động và Nội quy Công ty';
      } else if (!isTerm && updatedReason === 'Vi phạm kỷ luật lao động và Nội quy Công ty') {
        updatedReason = 'Theo nguyện vọng cá nhân';
      }
      return {
        ...prev,
        resignationType: newType,
        templateId: matchedTpl ? matchedTpl.id : 'BUILTIN',
        decisionNumber: updatedNumber,
        resignationReason: updatedReason,
      };
    });
  };

  const handleSaveResignationInfo = async () => {
    if (!selectedEmp) return;
    setSavingResignInfo(true);
    try {
      const res = await fetch(`/api/employees/${selectedEmp.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: decisionForm.resignationType,
          resignationType: decisionForm.resignationType,
          resignationDate: decisionForm.resignationDate,
          resignationReason: decisionForm.resignationReason,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể cập nhật thông tin nghỉ việc',
          message: data?.error || 'Lỗi khi lưu thay đổi',
          variant: 'danger',
        });
        return;
      }
      clearClientCache('/api/employees');
      clearClientCache('/api/dashboard');
      const updatedEmp = {
        ...selectedEmp,
        status: decisionForm.resignationType,
        resignationType: decisionForm.resignationType,
        resignationDate: decisionForm.resignationDate,
        resignationReason: decisionForm.resignationReason,
      };
      setSelectedEmp(updatedEmp);
      setEmployees((prev) => prev.map((e) => (e.id === updatedEmp.id ? updatedEmp : e)));
      showToast('Đã lưu cập nhật ngày nghỉ việc và phân loại (Nghỉ việc / Sa thải)');
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Không thể kết nối máy chủ khi lưu thay đổi',
        variant: 'danger',
      });
    } finally {
      setSavingResignInfo(false);
    }
  };

  // Tải bản xem trước chuẩn PDF khi người dùng mở tab DECISION
  useEffect(() => {
    if (!selectedEmp || detailTab !== 'DECISION') return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingPreview(true);
      try {
        const res = await fetch(`/api/employees/${selectedEmp.id}/export-resignation-docx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...decisionForm, previewOnly: true }),
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setCustomPreviewHtml(data.html || '');
          if (data.pdfBase64) {
            const binary = window.atob(data.pdfBase64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
            setDecisionPreviewPdfUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return blobUrl;
            });
          } else {
            setDecisionPreviewPdfUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return '';
            });
          }
        } else if (!cancelled) {
          setCustomPreviewHtml('');
          setDecisionPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
          });
        }
      } catch {
        if (!cancelled) {
          setCustomPreviewHtml('');
          setDecisionPreviewPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
          });
        }
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    selectedEmp,
    detailTab,
    decisionForm.templateId,
    decisionForm.resignationType,
    decisionForm.decisionNumber,
    decisionForm.issueDate,
    decisionForm.resignationDate,
    decisionForm.contractNumber,
    decisionForm.resignationReason,
    decisionForm.handoverDepartment,
    decisionForm.signerName,
    decisionForm.signerTitle,
  ]);

  const handleExportDecision = async (format: 'docx' | 'pdf' = 'docx') => {
    if (!selectedEmp) return;
    if (format === 'pdf') setExportingPdf(true);
    else setExportingDocx(true);
    try {
      const res = await fetch(`/api/employees/${selectedEmp.id}/export-resignation-docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...decisionForm, format }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Không thể xuất file quyết định');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const selectedCustomTpl =
        decisionForm.templateId && decisionForm.templateId !== 'BUILTIN'
          ? matchingCustomTemplates.find((t: any) => t.id === decisionForm.templateId)
          : null;
      const docLabel =
        selectedCustomTpl?.name?.trim() ||
        (decisionForm.resignationType === 'TERMINATED' ? 'Quyết định Sa thải' : 'Quyết định Nghỉ việc');
      a.download = `${selectedEmp.employeeCode}_${selectedEmp.fullName}_${docLabel}.${format}`.replace(
        /[/\\?%*:|"<>]/g,
        '_'
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi khi xuất Quyết định',
        message: err.message || 'Lỗi khi xuất Quyết định',
        variant: 'danger',
      });
    } finally {
      if (format === 'pdf') setExportingPdf(false);
      else setExportingDocx(false);
    }
  };

  const handlePrintDecision = () => {
    if (decisionPreviewPdfUrl) {
      const iframeEl = document.getElementById('resignation-decision-pdf-iframe') as HTMLIFrameElement | null;
      if (iframeEl?.contentWindow) {
        iframeEl.contentWindow.focus();
        iframeEl.contentWindow.print();
        return;
      }
      window.open(decisionPreviewPdfUrl, '_blank');
      return;
    }
    const printEl = document.getElementById('resignation-decision-preview');
    if (!printEl) return;
    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    if (!printWindow) return;
    const docTitle =
      decisionForm.resignationType === 'TERMINATED'
        ? `Quyết định Sa thải - ${selectedEmp?.fullName || ''}`
        : `Quyết định Nghỉ việc - ${selectedEmp?.fullName || ''}`;
    printWindow.document.write(`
      <html>
        <head>
          <title>${docTitle}</title>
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
            .basis { font-style: italic; margin: 4px 0 4px 24px; }
            .article { margin: 10px 0; text-align: justify; }
            .info-list { margin-left: 24px; }
            .info-list div { margin: 4px 0; }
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

  const issueParts = getDateParts(decisionForm.issueDate);
  const debtIssueParts = getDateParts(debtForm.issueDate);
  const isTerminatedMode = decisionForm.resignationType === 'TERMINATED';

  useEffect(() => {
    if (!selectedEmp || detailTab !== 'DEBT') return;
    if (!debtForm.templateId || debtForm.templateId === 'BUILTIN') {
      setCustomDebtPreviewHtml('');
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingDebtPreview(true);
      try {
        const res = await fetch(`/api/employees/${selectedEmp.id}/export-resignation-docx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...debtForm,
            docCategory: 'DEBT_CONFIRMATION',
            resignationType: 'DEBT_CONFIRMATION',
            previewOnly: true,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setCustomDebtPreviewHtml(data.html || '');
        } else {
          setCustomDebtPreviewHtml('');
        }
      } catch {
        setCustomDebtPreviewHtml('');
      } finally {
        setLoadingDebtPreview(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [
    selectedEmp,
    detailTab,
    debtForm.templateId,
    debtForm.decisionNumber,
    debtForm.issueDate,
    debtForm.resignationDate,
    debtForm.debtStatus,
    debtForm.debtAmount,
    debtForm.debtNotes,
    debtForm.handoverDepartment,
    debtForm.signerName,
    debtForm.signerTitle,
  ]);

  const handleExportDebt = async (format: 'docx' | 'pdf' = 'docx') => {
    if (!selectedEmp) return;
    if (format === 'pdf') setExportingPdf(true);
    else setExportingDocx(true);
    try {
      const res = await fetch(`/api/employees/${selectedEmp.id}/export-resignation-docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...debtForm,
          docCategory: 'DEBT_CONFIRMATION',
          resignationType: 'DEBT_CONFIRMATION',
          format,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Không thể xuất file xác nhận công nợ');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const selectedCustomTpl =
        debtForm.templateId && debtForm.templateId !== 'BUILTIN'
          ? matchingDebtTemplates.find((t: any) => t.id === debtForm.templateId)
          : null;
      const docLabel = selectedCustomTpl?.name?.trim() || 'Biên bản Xác nhận Công nợ';
      a.download = `${selectedEmp.employeeCode}_${selectedEmp.fullName}_${docLabel}.${format}`.replace(
        /[/\\?%*:|"<>]/g,
        '_'
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi khi xuất Xác nhận Công nợ',
        message: err.message || 'Lỗi khi xuất Xác nhận Công nợ',
        variant: 'danger',
      });
    } finally {
      if (format === 'pdf') setExportingPdf(false);
      else setExportingDocx(false);
    }
  };

  const handlePrintDebt = () => {
    const printEl = document.getElementById('debt-confirmation-preview');
    if (!printEl) return;
    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    if (!printWindow) return;
    const docTitle = `Xác nhận Công nợ - ${selectedEmp?.fullName || ''}`;
    printWindow.document.write(`
      <html>
        <head>
          <title>${docTitle}</title>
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

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <UserMinus className="w-6 h-6 text-[#2E7D32]" />
            Danh sách Nhân viên Đã nghỉ việc & Xuất Quyết định (Nghỉ việc / Sa thải)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Tự động phân loại mẫu Quyết định theo 2 trạng thái: <strong>Nghỉ việc</strong> và <strong>Sa thải</strong>. Bấm vào dòng nhân viên để xem chi tiết và xuất file.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDirector && (
            <Link
              href="/contract-templates"
              className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold px-3.5 py-2 rounded-xl text-xs shadow-xs transition inline-flex items-center gap-1.5"
            >
              <Settings className="w-4 h-4 text-[#689f38]" />
              Khai báo Mẫu DOCX (Nghỉ việc / Sa thải / Công nợ)
            </Link>
          )}
          <Link
            href="/employees"
            className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold px-3.5 py-2 rounded-xl text-xs shadow-xs transition inline-flex items-center gap-1.5"
          >
            <User className="w-4 h-4 text-[#689f38]" />
            Hồ sơ NV Đang làm việc
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => setSelectedType('ALL')}
          className={`bg-white p-4 rounded-2xl border shadow-xs flex items-center justify-between cursor-pointer transition ${
            selectedType === 'ALL' ? 'border-[#8BC34A] ring-2 ring-[#F1F8E9]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">Tổng NV đã nghỉ / sa thải</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 font-mono">{statsSummary.total}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-100 text-slate-700">
            <UserMinus className="w-6 h-6" />
          </div>
        </div>

        <div
          onClick={() => setSelectedType('RESIGNED')}
          className={`bg-white p-4 rounded-2xl border shadow-xs flex items-center justify-between cursor-pointer transition ${
            selectedType === 'RESIGNED' ? 'border-[#8BC34A] ring-2 ring-[#F1F8E9]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">Trạng thái 1: Nghỉ việc</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 font-mono">{statsSummary.voluntary}</div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">Mẫu QĐ Nghỉ việc (QĐNV)</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-100 text-slate-700">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        <div
          onClick={() => setSelectedType('TERMINATED')}
          className={`bg-white p-4 rounded-2xl border shadow-xs flex items-center justify-between cursor-pointer transition ${
            selectedType === 'TERMINATED' ? 'border-[#8BC34A] ring-2 ring-[#F1F8E9]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">Trạng thái 2: Sa thải</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 font-mono">{statsSummary.terminated}</div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">Mẫu QĐ Kỷ luật Sa thải (QĐST)</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-100 text-slate-700">
            <Briefcase className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">Trong tháng này</div>
            <div className="text-2xl font-extrabold text-[#33691e] mt-1 font-mono">{statsSummary.thisMonth}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#f1f8e9] text-[#689f38]">
            <Calendar className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <SearchBar
            value={search}
            onSearch={(val) => {
              setSearch(val);
              setCurrentPage(1);
            }}
            size="sm"
            placeholder="Tìm theo Mã NV, Họ và tên, CCCD, Số điện thoại..."
            className="w-full lg:w-96 shrink-0"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 w-full text-xs">
            <div className="w-full">
              <SearchableSelect
                value={selectedBranch}
                onChange={(val) => {
                  setSelectedBranch(val);
                  setCurrentPage(1);
                }}
                placeholder="Tất cả chi nhánh"
                options={[
                  { value: '', label: 'Tất cả chi nhánh' },
                  ...branches.map((b) => ({
                    value: b.id,
                    label: `${b.name} (${b.code})`,
                  })),
                ]}
              />
            </div>

            <div className="w-full">
              <SearchableSelect
                value={selectedDept}
                onChange={(val) => {
                  setSelectedDept(val);
                  setCurrentPage(1);
                }}
                placeholder="Tất cả phòng ban"
                options={[
                  { value: '', label: 'Tất cả phòng ban' },
                  ...departments.map((d) => ({
                    value: d.id,
                    label: d.name,
                  })),
                ]}
              />
            </div>

            <div className="w-full">
              <SearchableSelect
                value={selectedType}
                onChange={(val) => {
                  setSelectedType(val || 'ALL');
                  setCurrentPage(1);
                }}
                placeholder="Tất cả trạng thái"
                options={[
                  { value: 'ALL', label: 'Tất cả trạng thái (Nghỉ việc & Sa thải)' },
                  { value: 'RESIGNED', label: 'Trạng thái: Nghỉ việc' },
                  { value: 'TERMINATED', label: 'Trạng thái: Sa thải' },
                ]}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Resigned Employees Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs animate-pulse">
            Đang tải danh sách nhân viên đã nghỉ việc...
          </div>
        ) : filteredList.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-slate-400">
            <UserMinus className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="font-semibold text-slate-600 text-sm">Chưa có hồ sơ nhân viên nghỉ việc nào khớp bộ lọc</div>
            <p className="text-xs">Khi thực hiện thủ tục nghỉ việc hoặc sa thải cho nhân viên, hồ sơ sẽ tự động hiển thị tại đây.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Chi nhánh / Phòng ban" sortKey="branchName" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Chức vụ & Vị trí" sortKey="positionName" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Ngày vào làm" sortKey="joinDate" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Ngày nghỉ / sa thải" sortKey="resignationDate" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Trạng thái" sortKey="resignationType" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Lý do" sortKey="resignationReason" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <th className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[180px]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedList.map((emp) => {
                  const isTerminated = emp.resignationType === 'TERMINATED' || emp.status === 'TERMINATED';
                  const offboardingHistory = emp.histories?.find((h: any) => h.type === 'OFFBOARDING');
                  const resignDateDisplay = formatDateDMY(emp.resignationDate || offboardingHistory?.effectiveDate);
                  const reasonDisplay =
                    emp.resignationReason ||
                    offboardingHistory?.notes ||
                    (isTerminated ? 'Vi phạm kỷ luật lao động' : 'Theo nguyện vọng cá nhân');

                  return (
                    <tr
                      key={emp.id}
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                          return;
                        }
                        openDetailModal(emp, 'DETAIL');
                      }}
                      onDoubleClick={() => openDetailModal(emp, 'DETAIL')}
                      className="hover:bg-[#F1F8E9]/60 transition-colors select-text group"
                      title="Bấm hoặc nhấn đúp vào dòng này để xem chi tiết và xuất Quyết định"
                    >
                      <td className="px-4 py-3.5 font-mono font-bold text-[#33691e] whitespace-nowrap group-hover:underline">
                        {emp.employeeCode}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[170px]">
                        <div className="font-bold text-slate-900 text-sm">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          CCCD: {emp.cccdNumber || '—'} · SĐT: {emp.phone || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[160px]">
                        <div className="font-semibold text-slate-800">
                          {emp.branchName || '—'}
                          {emp.workArea ? <span className="text-[11px] font-normal text-slate-500"> ({emp.workArea})</span> : null}
                        </div>
                        <div className="text-[11px] text-slate-500">{emp.departmentName || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-slate-700">{emp.positionName || '—'}</div>
                        {emp.jobTitleName ? (
                          <div className="text-[11px] font-semibold text-sky-700">{emp.jobTitleName}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 whitespace-nowrap">{formatDateDMY(emp.joinDate) || '—'}</td>
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-800 whitespace-nowrap">{resignDateDisplay || '—'}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {isTerminated ? 'Sa thải' : 'Nghỉ việc'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 max-w-xs truncate text-slate-600 whitespace-nowrap" title={reasonDisplay}>
                        {reasonDisplay}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[180px] z-10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(emp, 'DETAIL')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            Chi tiết
                          </button>
                          {!isDirector && (
                            <button
                              type="button"
                              onClick={() => openDetailModal(emp, 'DECISION')}
                              className="px-3 py-1.5 rounded-lg font-bold text-xs inline-flex items-center gap-1 shadow-xs cursor-pointer bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              {isTerminated ? 'Xuất QĐ Sa thải' : 'Xuất QĐ Nghỉ việc'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && totalItems > 0 && (
          <TablePagination
            totalItems={totalItems}
            currentPage={currentPage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setCurrentPage(1);
            }}
          />
        )}
      </div>

      {/* DETAIL & RESIGNATION/TERMINATION DECISION EXPORT MODAL */}
      {selectedEmp && (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="h-[3px] w-full shrink-0 bg-[#8BC34A]" />
            {/* Modal Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-200 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono bg-[#8BC34A] text-[#0F1F0E] font-extrabold px-2.5 py-0.5 rounded-lg text-xs">
                    {selectedEmp.employeeCode}
                  </span>
                  <h2 className="text-lg font-bold text-slate-900">{selectedEmp.fullName}</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-slate-100 text-slate-700 border-slate-200">
                    {isTerminatedMode ? 'Trạng thái: Sa thải' : 'Trạng thái: Nghỉ việc'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Khối: {formatStaffSubGroupLabel(selectedEmp.staffSubGroup, selectedEmp.staffGroup)} · Khu vực:{' '}
                  {selectedEmp.workArea || selectedEmp.branchName || '—'} · Phòng ban:{' '}
                  {selectedEmp.departmentName || '—'} · Chức vụ: {selectedEmp.positionName || '—'}
                  {selectedEmp.jobTitleName ? ` · Vị trí: ${selectedEmp.jobTitleName}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {isSystemAdmin && (
                  <button
                    type="button"
                    disabled={restoringEmp}
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Chuyển về trạng thái trước đó (Quyền Admin)',
                        message: `Xác nhận hủy trạng thái nghỉ việc của nhân viên ${selectedEmp.fullName} (${selectedEmp.employeeCode}) và khôi phục về trạng thái liền trước đó?`,
                        confirmText: 'Xác nhận chuyển trạng thái',
                        variant: 'info',
                      });
                      if (!ok) return;
                      setRestoringEmp(true);
                      try {
                        const res = await fetch(`/api/employees/${selectedEmp.id}`, {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ status: 'ADMIN_RESTORE_PREVIOUS', targetStatus: 'AUTO' }),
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
                        const targetEmp = selectedEmp;
                        setSelectedEmp(null);
                        showToast({
                          message: `Đã chuyển ${targetEmp.fullName} về trạng thái: ${data?.restoredStatusLabel || 'trước đó'}`,
                          variant: 'success',
                        });
                        fetchResignedEmployees(true, currentPage);
                      } catch {
                        await showAlert({
                          title: 'Lỗi kết nối',
                          message: 'Không thể kết nối máy chủ khi chuyển trạng thái nhân viên',
                          variant: 'danger',
                        });
                      } finally {
                        setRestoringEmp(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl border border-emerald-400 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {restoringEmp ? 'Đang chuyển...' : 'Chuyển về trạng thái trước đó'}
                  </button>
                )}
                <Link
                  href={`/employees/${selectedEmp.id}`}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#2E7D32]" />
                  Mở Hồ sơ gốc
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedEmp(null)}
                  className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Sub-navigation Tabs */}
            <div className="px-6 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDetailTab('DETAIL')}
                  className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    detailTab === 'DETAIL'
                      ? 'bg-white text-[#33691e] border-t border-x border-slate-200 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-200/60'
                  }`}
                >
                  <User className="w-4 h-4" />
                  1. Thông tin Chi tiết Nhân viên
                </button>
                {!isDirector && (
                  <button
                    type="button"
                    onClick={() => setDetailTab('DECISION')}
                    className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      detailTab === 'DECISION'
                        ? 'bg-white text-[#33691e] border-t border-x border-slate-200 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-200/60'
                    }`}
                  >
                    <FileCheck2 className="w-4 h-4" />
                    2. Xem trước & Xuất {isTerminatedMode ? 'Quyết định Sa thải' : 'Quyết định Nghỉ việc'} (.DOCX / PDF)
                  </button>
                )}
              </div>

              {!isDirector && (
                <div className="pb-2 hidden sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportDecision('docx')}
                    disabled={exportingDocx || exportingPdf}
                    className="font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 border border-[#8BC34A] bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e5318] shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingDocx ? 'Đang xuất DOCX...' : 'Tải xuống (.DOCX)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportDecision('pdf')}
                    disabled={exportingDocx || exportingPdf}
                    className="font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingPdf
                      ? 'Đang chuyển đổi PDF...'
                      : isTerminatedMode
                      ? 'Tải Quyết định Sa thải (.PDF)'
                      : 'Tải Quyết định Nghỉ việc (.PDF)'}
                  </button>
                </div>
              )}
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6 text-xs">
              {detailTab === 'DETAIL' ? (
                <>
                  {/* Resignation Highlight & Quick Edit Box */}
                  <div className="rounded-2xl p-4 space-y-3 border bg-[#F1F8E9]/60 border-[#C5E1A5]">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#C5E1A5]/60 pb-2.5">
                      <div className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                        {isDirector ? 'Thông tin Nghỉ việc / Sa thải' : 'Thông tin Nghỉ việc / Sa thải (Cho phép chỉnh sửa trực tiếp)'}
                      </div>
                      {!isDirector && (
                        <button
                          type="button"
                          onClick={handleSaveResignationInfo}
                          disabled={savingResignInfo}
                          className="px-3.5 py-1.5 rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 font-bold text-xs shadow-2xs transition cursor-pointer"
                        >
                          {savingResignInfo ? 'Đang lưu...' : '✓ Lưu thay đổi Ngày nghỉ & Phân loại'}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div>
                        <span className="text-slate-600 font-semibold block mb-1">Ngày vào làm</span>
                        <div className="h-9 px-3 rounded-lg bg-white/80 border border-slate-200 flex items-center text-slate-900 text-xs font-mono font-bold">
                          {formatDateDMY(selectedEmp.joinDate) || 'Chưa cập nhật'}
                        </div>
                      </div>
                      <div>
                        <label className="text-slate-700 font-semibold block mb-1">
                          {isTerminatedMode ? 'Ngày sa thải chính thức *' : 'Ngày nghỉ việc chính thức *'}
                        </label>
                        {isDirector ? (
                          <div className="h-9 px-3 rounded-lg bg-white/80 border border-slate-200 flex items-center text-slate-900 text-xs font-mono font-bold">
                            {formatDateDMY(decisionForm.resignationDate) || '—'}
                          </div>
                        ) : (
                          <DateInput
                            value={decisionForm.resignationDate}
                            onChange={(e) =>
                              setDecisionForm((prev) => ({
                                ...prev,
                                resignationDate: e.target.value,
                                issueDate: e.target.value || prev.issueDate,
                              }))
                            }
                            className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900"
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-slate-700 font-semibold block mb-1">Phân loại (Nghỉ việc / Sa thải) *</label>
                        {isDirector ? (
                          <div className="h-9 px-3 rounded-lg bg-white/80 border border-slate-200 flex items-center text-slate-900 text-xs font-bold">
                            {decisionForm.resignationType === 'TERMINATED' ? 'Sa thải (Kỷ luật lao động)' : 'Nghỉ việc (Theo đơn)'}
                          </div>
                        ) : (
                          <SearchableSelect
                            value={decisionForm.resignationType}
                            onChange={(val) =>
                              handleSwitchResignationType((val as 'RESIGNED' | 'TERMINATED') || 'RESIGNED')
                            }
                            options={[
                              { value: 'RESIGNED', label: 'Nghỉ việc (Theo đơn)' },
                              { value: 'TERMINATED', label: 'Sa thải (Kỷ luật lao động)' },
                            ]}
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-slate-700 font-semibold block mb-1">
                          {isTerminatedMode ? 'Lý do sa thải' : 'Lý do nghỉ việc'}
                        </label>
                        {isDirector ? (
                          <div className="h-9 px-3 rounded-lg bg-white/80 border border-slate-200 flex items-center text-slate-900 text-xs">
                            {decisionForm.resignationReason || '—'}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={decisionForm.resignationReason}
                            onChange={(e) =>
                              setDecisionForm((prev) => ({ ...prev, resignationReason: e.target.value }))
                            }
                            placeholder="Nhập lý do..."
                            className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Personal & Job Info Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
                      <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider border-b border-slate-200 pb-2 flex items-center gap-1.5">
                        <User className="w-4 h-4 text-[#689f38]" />
                        Thông tin Cá nhân & Định danh
                      </h3>
                      <div className="grid grid-cols-2 gap-y-2.5 gap-x-4">
                        <div>
                          <span className="text-slate-400 block">Họ và tên:</span>
                          <span className="font-bold text-slate-800">{selectedEmp.fullName}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Mã nhân viên:</span>
                          <span className="font-mono font-bold text-[#33691e]">{selectedEmp.employeeCode}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Ngày sinh / Giới tính:</span>
                          <span className="font-semibold text-slate-800">
                            {formatDateDMY(selectedEmp.dob) || '—'} ({selectedEmp.gender || '—'})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Số điện thoại:</span>
                          <span className="font-mono font-semibold text-slate-800">{selectedEmp.phone || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Số CCCD/CMND:</span>
                          <span className="font-mono font-semibold text-slate-800">{selectedEmp.cccdNumber || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Ngày cấp & Nơi cấp CCCD:</span>
                          <span className="font-semibold text-slate-800">
                            {formatDateDMY(selectedEmp.cccdDate) || '—'} · {selectedEmp.cccdPlace || '—'}
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-400 block">Địa chỉ thường trú:</span>
                          <span className="font-semibold text-slate-800">{selectedEmp.addressPermanent || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Trình độ văn hóa:</span>
                          <span className="font-semibold text-slate-800">{selectedEmp.educationLevel || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Trình độ chuyên môn:</span>
                          <span className="font-semibold text-slate-800">{selectedEmp.trainingLevel || '—'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
                      <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider border-b border-slate-200 pb-2 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#689f38]" />
                        Hợp đồng Lao động & Bảo hiểm Xã hội
                      </h3>
                      <div className="space-y-2.5">
                        <div className="flex justify-between py-1 border-b border-slate-200/60">
                          <span className="text-slate-500">Đơn vị / Công ty:</span>
                          <span className="font-bold text-slate-800">{selectedEmp.company?.name || '—'}</span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-slate-200/60">
                          <span className="text-slate-500">Chi nhánh / Khu vực:</span>
                          <span className="font-semibold text-slate-800">
                            {[selectedEmp.branchName, selectedEmp.workArea].filter(Boolean).join(' • ') || '—'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-slate-200/60">
                          <span className="text-slate-500">Khối nhân sự:</span>
                          <span className="font-semibold text-[#2E7D32]">
                            {formatStaffSubGroupLabel(selectedEmp.staffSubGroup, selectedEmp.staffGroup)}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-slate-200/60">
                          <span className="text-slate-500">Phòng ban / Chức vụ / Vị trí:</span>
                          <span className="font-semibold text-slate-800 text-right">
                            {[selectedEmp.departmentName, selectedEmp.positionName, selectedEmp.jobTitleName]
                              .filter(Boolean)
                              .join(' / ') || '—'}
                          </span>
                        </div>
                        {!isDirector && (
                          <div className="flex justify-between py-1 border-b border-slate-200/60">
                            <span className="text-slate-500">Số Hợp đồng gần nhất:</span>
                            <span className="font-mono font-bold text-slate-800">
                              {selectedEmp.contracts?.[0]?.contractNumber || 'Chưa có hợp đồng'}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between py-1 border-b border-slate-200/60">
                          <span className="text-slate-500">Mã số BHXH:</span>
                          <span className="font-mono font-bold text-[#33691e]">
                            {selectedEmp.socialInsurance?.bhxhCode || 'Chưa tham gia BHXH'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1">
                          <span className="text-slate-500">Trạng thái sổ BHXH:</span>
                          <span className="font-semibold text-slate-800">
                            {selectedEmp.socialInsurance?.status || '—'}
                          </span>
                        </div>
                      </div>

                      {!isDirector && (
                        <div className="pt-3">
                          <button
                            type="button"
                            onClick={() => setDetailTab('DECISION')}
                            className="w-full py-2.5 font-bold rounded-xl text-xs shadow-xs flex items-center justify-center gap-2 transition cursor-pointer bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950"
                          >
                            <FileCheck2 className="w-4 h-4" />
                            Chuyển sang Xem trước & Xuất {isTerminatedMode ? 'Quyết định Sa thải' : 'Quyết định Nghỉ việc'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left Column: Decision Parameters Form */}
                  <div className="lg:col-span-5 bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3.5 h-fit">
                    <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider border-b border-slate-200 pb-2">
                      1. Chọn Trạng thái & Mẫu Quyết định
                    </h3>

                    {/* 2 Trạng thái: Nghỉ việc vs Sa thải */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleSwitchResignationType('RESIGNED')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          !isTerminatedMode
                            ? 'bg-[#F1F8E9] border-[#8BC34A] ring-2 ring-[#C5E1A5]/60'
                            : 'bg-white border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 text-xs">1. Nghỉ việc</span>
                          {!isTerminatedMode && (
                            <span className="text-[10px] font-bold bg-[#8BC34A] text-[#0F1F0E] px-1.5 py-0.5 rounded">
                              Đang chọn
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">
                          Mẫu QĐ chấm dứt HĐLĐ (Cho thôi việc theo đơn)
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSwitchResignationType('TERMINATED')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          isTerminatedMode
                            ? 'bg-[#F1F8E9] border-[#8BC34A] ring-2 ring-[#C5E1A5]/60'
                            : 'bg-white border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 text-xs">2. Sa thải</span>
                          {isTerminatedMode && (
                            <span className="text-[10px] font-bold bg-[#8BC34A] text-[#0F1F0E] px-1.5 py-0.5 rounded">
                              Đang chọn
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">
                          Mẫu QĐ xử lý kỷ luật lao động Sa thải
                        </div>
                      </button>
                    </div>

                    {/* Chọn file template DOCX theo trạng thái */}
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        {isTerminatedMode ? 'Ngày sa thải chính thức *' : 'Ngày nghỉ việc chính thức *'}
                      </label>
                      <DateInput
                        value={decisionForm.resignationDate}
                        onChange={(e) =>
                          setDecisionForm((prev) => ({
                            ...prev,
                            resignationDate: e.target.value,
                            issueDate: e.target.value || prev.issueDate,
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 mb-2.5"
                      />
                      <button
                        type="button"
                        onClick={handleSaveResignationInfo}
                        disabled={savingResignInfo}
                        className="w-full py-2 mb-3 rounded-xl border border-[#7CB342] bg-[#F1F8E9] hover:bg-[#DCEDC8] text-[#1B5E20] font-bold text-xs transition cursor-pointer disabled:opacity-50"
                      >
                        {savingResignInfo ? 'Đang lưu...' : '✓ Lưu cập nhật Ngày nghỉ & Phân loại vào hệ thống'}
                      </button>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Mẫu Template áp dụng ({isTerminatedMode ? 'Sa thải' : 'Nghỉ việc'})
                        </label>
                        <Link
                          href="/contract-templates"
                          className="text-[11px] text-[#33691e] font-bold hover:underline"
                        >
                          + Khai báo mẫu DOCX riêng
                        </Link>
                      </div>
                      <SearchableSelect
                        value={decisionForm.templateId}
                        onChange={(val) => setDecisionForm({ ...decisionForm, templateId: val || 'BUILTIN' })}
                        placeholder="Chọn mẫu quyết định..."
                        options={[
                          ...matchingCustomTemplates.map((tpl) => ({
                            value: tpl.id,
                            label: `[Mẫu DOCX đã tải lên] ${tpl.name} (${tpl.fileName})`,
                          })),
                          {
                            value: 'BUILTIN',
                            label: isTerminatedMode
                              ? 'Mẫu chuẩn Hệ thống — Quyết định Kỷ luật Sa thải'
                              : 'Mẫu chuẩn Hệ thống — Quyết định Nghỉ việc (Cho thôi việc)',
                          },
                        ]}
                      />
                    </div>

                    <div className="pt-2 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => handleExportDecision('pdf')}
                        disabled={exportingDocx || exportingPdf}
                        className="w-full py-2.5 font-bold rounded-xl text-xs shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950"
                      >
                        <Download className="w-4 h-4" />
                        {exportingPdf
                          ? 'Đang tạo file PDF...'
                          : isTerminatedMode
                          ? 'Tải xuống File (.PDF) — Quyết định Sa thải'
                          : 'Tải xuống File (.PDF) — Quyết định Nghỉ việc'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportDecision('docx')}
                        disabled={exportingDocx || exportingPdf}
                        className="w-full py-2 border border-[#8BC34A] bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e5318] font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-4 h-4" />
                        {exportingDocx
                          ? 'Đang tạo file Word (.DOCX)...'
                          : isTerminatedMode
                          ? 'Tải xuống File Word (.DOCX) — Quyết định Sa thải'
                          : 'Tải xuống File Word (.DOCX) — Quyết định Nghỉ việc'}
                      </button>
                    </div>
                  </div>

                  {/* Right Column: Live A4 Preview (2 distinct templates + custom DOCX support) */}
                  <div className="lg:col-span-7 bg-slate-100 p-4 rounded-2xl border border-slate-200 overflow-x-auto flex flex-col">
                    <div className="mb-3 flex items-center justify-between px-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-white text-slate-700 border-slate-200">
                        <FileCheck2 className="w-3.5 h-3.5 text-[#2E7D32]" />
                        {isTerminatedMode
                          ? 'Đang xem mẫu chuẩn PDF (Khổ A4): QUYẾT ĐỊNH KỶ LUẬT SA THẢI'
                          : 'Đang xem mẫu chuẩn PDF (Khổ A4): QUYẾT ĐỊNH NGHỈ VIỆC (CHO THÔI VIỆC)'}
                      </span>
                      {loadingPreview && (
                        <span className="text-[11px] text-[#33691e] font-semibold animate-pulse">
                          Đang kết xuất bản xem trước chuẩn PDF...
                        </span>
                      )}
                    </div>

                    {decisionPreviewPdfUrl ? (
                      <div className="relative flex-1 min-h-[760px] rounded-xl overflow-hidden border border-slate-300 bg-slate-700 shadow-md">
                        {loadingPreview && (
                          <div className="absolute inset-0 bg-slate-900/25 backdrop-blur-[1px] z-10 flex items-center justify-center">
                            <span className="bg-white text-slate-800 px-4 py-2 rounded-full text-xs font-bold shadow-lg">
                              Đang đồng bộ bản xem trước PDF...
                            </span>
                          </div>
                        )}
                        <iframe
                          id="resignation-decision-pdf-iframe"
                          src={`${decisionPreviewPdfUrl}#toolbar=1&navpanes=0&view=FitH`}
                          className="w-full h-[760px] border-0 bg-white"
                          title="Xem trước Quyết định (PDF)"
                        />
                      </div>
                    ) : (
                    <div
                      id="resignation-decision-preview"
                      className="bg-white mx-auto p-8 shadow-md border border-slate-200 text-slate-950 leading-relaxed"
                      style={{ fontFamily: '"Times New Roman", Times, serif', fontSize: '13px', maxWidth: '720px' }}
                    >
                      {decisionForm.templateId !== 'BUILTIN' && customPreviewHtml ? (
                        <div
                          className="prose prose-sm max-w-none text-slate-950"
                          dangerouslySetInnerHTML={{ __html: customPreviewHtml }}
                        />
                      ) : isTerminatedMode ? (
                        /* ================= TEMPLATE 2: QUYẾT ĐỊNH SA THẢI (TERMINATED, BỎ ĐIỀU 2) ================= */
                        <>
                          <table className="header-table w-full text-center mb-4">
                            <tbody>
                              <tr>
                                <td className="w-5/12 align-top">
                                  <div className="font-bold uppercase text-xs">
                                    {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                                  </div>
                                  <div className="text-xs">-----***-----</div>
                                  <div className="text-xs text-left mt-3">Số:</div>
                                </td>
                                <td className="w-7/12 align-top">
                                  <div className="font-bold uppercase text-xs">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                                  <div className="font-bold text-xs">Độc lập – Tự do – Hạnh phúc</div>
                                  <div className="text-xs">-----***-----</div>
                                  <div className="italic text-xs mt-3">
                                    Ngày {issueParts.dd} Tháng {issueParts.mm} Năm {issueParts.yyyy}
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <div className="title text-center font-bold text-base mt-2">QUYẾT ĐỊNH</div>
                          <div className="subtitle text-center font-bold text-xs mt-1">
                            Chấm dứt Hợp đồng với Ông/Bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')}
                          </div>
                          <div className="text-center font-bold uppercase text-xs mt-1 mb-4">
                            BAN GIÁM ĐỐC {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                          </div>

                          <div className="space-y-1 italic text-xs mb-4">
                            <div>Căn cứ Bộ luật Lao động Việt Nam;</div>
                            <div>Căn cứ nhiệm vụ và quyền hạn của Giám đốc Công ty;</div>
                            <div>
                              Căn cứ Hợp đồng giữa{' '}
                              {(selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG').toLocaleUpperCase('vi-VN')} và
                              ông/bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')}
                            </div>
                          </div>

                          <div className="text-center font-bold text-xs my-3">QUYẾT ĐỊNH</div>

                          <div className="space-y-2 text-xs leading-relaxed">
                            <div>
                              Điều 1: Nay quyết định chấm dứt hiệu lực Hợp đồng giữa{' '}
                              {(selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG').toLocaleUpperCase('vi-VN')} và
                              Ông/bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} - MNV:{' '}
                              {selectedEmp.employeeCode}
                            </div>
                            <div>Chức vụ: {selectedEmp.positionName || 'Nhân viên'}</div>
                            <div>
                              Lý do: Ông/bà {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} có đơn xin thôi việc
                            </div>
                            <div>
                              Điều 2: Ông/bà {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} sẽ được thanh toán tiền
                              công cho thời gian làm việc tại Công ty.
                            </div>
                            <div>
                              Điều 3: Quyết định này có hiệu lực kể từ ngày:{' '}
                              {formatDateDMY(decisionForm.resignationDate)}
                            </div>
                            <div className="pb-4">
                              Trưởng phòng hành chính nhân sự, các phòng ban liên quan và Ông/bà{' '}
                              {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} có trách nhiệm thi hành quyết định này.
                            </div>
                          </div>

                          <table className="sign-table w-full mt-6 text-xs">
                            <tbody>
                              <tr>
                                <td className="w-4/12 text-left align-top pt-10">
                                  <div className="font-bold text-[11px]">Nơi nhận:</div>
                                  <div className="italic text-[11px]">- Như điều 3;</div>
                                  <div className="italic text-[11px]">- Lưu P.HCNS</div>
                                </td>
                                <td className="w-8/12 text-center align-top">
                                  <div className="font-bold uppercase">
                                    {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                                  </div>
                                  <div className="font-bold uppercase mb-16">
                                    {decisionForm.signerTitle || 'GIÁM ĐỐC'}
                                  </div>
                                  <div className="font-bold uppercase">{decisionForm.signerName}</div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      ) : (
                        /* ================= TEMPLATE 1: QUYẾT ĐỊNH NGHỈ VIỆC (RESIGNED) ================= */
                        <>
                          <table className="header-table w-full text-center mb-4">
                            <tbody>
                              <tr>
                                <td className="w-5/12 align-top">
                                  <div className="font-bold uppercase text-xs">
                                    {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                                  </div>
                                  <div className="text-xs">-----***-----</div>
                                  <div className="text-xs text-left mt-3">Số:</div>
                                </td>
                                <td className="w-7/12 align-top">
                                  <div className="font-bold uppercase text-xs">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                                  <div className="font-bold text-xs">Độc lập – Tự do – Hạnh phúc</div>
                                  <div className="text-xs">-----***-----</div>
                                  <div className="italic text-xs mt-3">
                                    Ngày {issueParts.dd} Tháng {issueParts.mm} Năm {issueParts.yyyy}
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <div className="title text-center font-bold text-base mt-2">QUYẾT ĐỊNH</div>
                          <div className="subtitle text-center font-bold text-xs mt-1">
                            Chấm dứt Hợp đồng với Ông/Bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')}
                          </div>
                          <div className="text-center font-bold uppercase text-xs mt-1 mb-4">
                            BAN GIÁM ĐỐC {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                          </div>

                          <div className="space-y-1 italic text-xs mb-4">
                            <div>Căn cứ Bộ luật Lao động Việt Nam;</div>
                            <div>Căn cứ nhiệm vụ và quyền hạn của Giám đốc Công ty;</div>
                            <div>
                              Căn cứ Hợp đồng giữa{' '}
                              {(selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG').toLocaleUpperCase('vi-VN')} và
                              ông/bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')}
                            </div>
                          </div>

                          <div className="text-center font-bold text-xs my-3">QUYẾT ĐỊNH</div>

                          <div className="space-y-2 text-xs leading-relaxed">
                            <div>
                              Điều 1: Nay quyết định chấm dứt hiệu lực Hợp đồng giữa{' '}
                              {(selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG').toLocaleUpperCase('vi-VN')} và
                              Ông/bà: {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} - MNV:{' '}
                              {selectedEmp.employeeCode}
                            </div>
                            <div>Chức vụ: {selectedEmp.positionName || 'Nhân viên'}</div>
                            <div>
                              Lý do: Ông/bà {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} có đơn xin thôi việc
                            </div>
                            <div>
                              Điều 2: Ông/bà {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} có trách nhiệm bàn giao
                              công việc cho Phòng quản lý trực tiếp và toàn bộ trang thiết bị cấp phát (nếu có) cho
                              Phòng Hành chính – Nhân sự trước khi nghỉ việc.
                            </div>
                            <div>
                              Điều 3: Ông/bà {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} sẽ được thanh toán tiền
                              công cho thời gian làm việc tại Công ty.
                            </div>
                            <div>
                              Điều 4: Quyết định này có hiệu lực kể từ ngày:{' '}
                              {formatDateDMY(decisionForm.resignationDate)}
                            </div>
                            <div className="pb-4">
                              Trưởng phòng hành chính nhân sự, các phòng ban liên quan và Ông/bà{' '}
                              {selectedEmp.fullName?.toLocaleUpperCase('vi-VN')} có trách nhiệm thi hành quyết định này.
                            </div>
                          </div>

                          <table className="sign-table w-full mt-6 text-xs">
                            <tbody>
                              <tr>
                                <td className="w-4/12 text-left align-top pt-10">
                                  <div className="font-bold text-[11px]">Nơi nhận:</div>
                                  <div className="italic text-[11px]">- Như điều 4;</div>
                                  <div className="italic text-[11px]">- Lưu P.HCNS</div>
                                </td>
                                <td className="w-8/12 text-center align-top">
                                  <div className="font-bold uppercase">
                                    {selectedEmp.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG'}
                                  </div>
                                  <div className="font-bold uppercase mb-16">
                                    {decisionForm.signerTitle || 'GIÁM ĐỐC'}
                                  </div>
                                  <div className="font-bold uppercase">{decisionForm.signerName}</div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}
                    </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
