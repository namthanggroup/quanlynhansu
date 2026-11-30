'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { SearchBar } from '@/components/ui/SearchBar';
import {
  FolderTree,
  Plus,
  Search,
  Check,
  AlertCircle,
  CornerDownRight,
  Edit3,
  ChevronRight,
  ChevronDown,
  Folder,
  Tag,
  Ban,
  Power,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { clearClientCache } from '@/lib/client-cache';

const catalogTypes = [
  {
    code: 'DEPARTMENT',
    name: 'Phòng ban',
    codePlaceholder: 'VD: IT, HR, KETOAN, HCSU',
    namePlaceholder: 'VD: Phòng Công nghệ thông tin, Phòng Nhân sự',
  },
  {
    code: 'POSITION',
    name: 'Chức vụ',
    codePlaceholder: 'VD: CV_TRUONG_PHONG, CV_NHAN_VIEN',
    namePlaceholder: 'VD: Trưởng Phòng, Phó Phòng, Nhân Viên',
  },
  {
    code: 'JOB_TITLE',
    name: 'Vị trí công việc',
    codePlaceholder: 'VD: VT_IT, VT_KE_TOAN, VT_LAI_XE_DIEN',
    namePlaceholder: 'VD: IT, Kế Toán, Lái Xe Điện, Điều Hành Tổng Đài',
  },
  {
    code: 'LEAVE_TYPE',
    name: 'Loại nghỉ phép',
    codePlaceholder: 'VD: AL, SL, PL, UP',
    namePlaceholder: 'VD: Nghỉ phép năm, Nghỉ ốm đau, Nghỉ kết hôn',
  },
  {
    code: 'UNIFORM_TYPE',
    name: 'Loại đồng phục',
    codePlaceholder: 'VD: AO_THUN, AO_SOMI, QUAN_TAY',
    namePlaceholder: 'VD: Áo thun đồng phục, Áo sơ mi đồng phục',
  },
  {
    code: 'ASSET_GROUP',
    name: 'Nhóm tài sản',
    codePlaceholder: 'VD: LAPTOP, DESKTOP, XE, MAYIN',
    namePlaceholder: 'VD: Máy tính xách tay, Xe ô tô công ty, Máy in',
  },
  {
    code: 'CONTRACT_TYPE',
    name: 'Loại hợp đồng',
    codePlaceholder: 'VD: HDXD, HDKXD, TV',
    namePlaceholder: 'VD: Hợp đồng xác định thời hạn, Hợp đồng thử việc',
  },
];

export default function CatalogsPage() {
  const [catalogs, setCatalogs] = useState<any[]>([]);
  const [selectedType, setSelectedType] = useState('DEPARTMENT');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [showModal, setShowModal] = useState(false);
  const [editingCatalogId, setEditingCatalogId] = useState<string | null>(null);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    parentId: '',
    hasSizes: true,
    allowedSizesText: 'S, M, L, XL, XXL, 3XL',
    status: 'ACTIVE',
  });
  const [loading, setLoading] = useState(true);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);

  const fetchCatalogs = () => {
    setLoading(true);
    fetch(`/api/catalogs?type=${selectedType}&includeInactive=true`)
      .then((res) => res.json())
      .then((data) => {
        setCatalogs(Array.isArray(data) ? data : []);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchCatalogs();
  }, [selectedType]);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        setIsSystemAdmin(Boolean(data.user?.isSystemAdmin));
      })
      .catch(() => setIsSystemAdmin(false));
  }, []);

  const toggleExpand = (id: string) => {
    setExpandedParents((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCreateModal = (parentId = '') => {
    setEditingCatalogId(null);
    setFormData({
      code: '',
      name: '',
      description: '',
      parentId,
      hasSizes: true,
      allowedSizesText: 'S, M, L, XL, XXL, 3XL',
      status: 'ACTIVE',
    });
    setShowModal(true);
  };

  const openEditModal = (cat: any) => {
    if (!isSystemAdmin) return;
    setEditingCatalogId(cat.id);
    setFormData({
      code: cat.code,
      name: cat.name,
      description: cat.descriptionText || cat.description || '',
      parentId: cat.parentId || '',
      hasSizes: Boolean(cat.hasSizes),
      allowedSizesText: (cat.allowedSizes || []).join(', '),
      status: cat.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setShowModal(true);
  };

  const handleToggleStatus = async (cat: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!isSystemAdmin || togglingId === cat.id) return;
    const nextStatus = cat.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
    setTogglingId(cat.id);
    try {
      const res = await fetch('/api/catalogs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: cat.id,
          status: nextStatus,
        }),
      });
      if (res.ok) {
        clearClientCache('/api/catalogs');
        setCatalogs((prev) =>
          prev.map((item) => (item.id === cat.id ? { ...item, status: nextStatus } : item))
        );
      }
    } finally {
      setTogglingId(null);
    }
  };

  const renderStatusBadge = (cat: any) => {
    const isInactive = cat.status === 'INACTIVE';
    const isBusy = togglingId === cat.id;

    return (
      <button
        type="button"
        disabled={!isSystemAdmin || isBusy}
        onClick={(e) => handleToggleStatus(cat, e)}
        title={
          isSystemAdmin
            ? isInactive
              ? 'Nhấp để bật Đang hoạt động'
              : 'Nhấp để chuyển sang Ngưng hoạt động'
            : undefined
        }
        className={`text-xs px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1.5 border transition select-none ${
          isSystemAdmin ? 'cursor-pointer hover:shadow-xs active:scale-[0.98]' : 'cursor-default'
        } ${isBusy ? 'opacity-60' : ''} ${
          isInactive
            ? 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1] hover:bg-[#E2E8F0] hover:text-[#0F172A]'
            : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5] hover:bg-[#DCEDC8]'
        }`}
      >
        {isInactive ? (
          <>
            <Ban className="w-3 h-3 text-[#64748B]" /> Ngưng hoạt động
          </>
        ) : (
          <>
            <Check className="w-3 h-3" /> Đang hoạt động
          </>
        )}
      </button>
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = Boolean(editingCatalogId);
    const method = isEdit ? 'PUT' : 'POST';

    const allowedSizes = formData.allowedSizesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      ...(isEdit ? { id: editingCatalogId } : {}),
      type: selectedType,
      code: formData.code,
      name: formData.name,
      description: formData.description,
      ...(selectedType === 'UNIFORM_TYPE' ? { parentId: formData.parentId } : {}),
      hasSizes: selectedType === 'UNIFORM_TYPE' ? formData.hasSizes : false,
      allowedSizes: selectedType === 'UNIFORM_TYPE' ? allowedSizes : [],
      status: formData.status,
    };

    const res = await fetch('/api/catalogs', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      clearClientCache('/api/catalogs');
      setShowModal(false);
      setEditingCatalogId(null);
      setFormData({
        code: '',
        name: '',
        description: '',
        parentId: '',
        hasSizes: true,
        allowedSizesText: 'S, M, L, XL, XXL, 3XL',
        status: 'ACTIVE',
      });
      fetchCatalogs();
    }
  };

  const filteredCatalogs = catalogs.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.code.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    const itemStatus = c.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (statusFilter !== 'ALL' && itemStatus !== statusFilter) return false;
    return true;
  });

  const rootCatalogs = filteredCatalogs.filter((c) => !c.parentId);
  const rootCatalogsForSelect = catalogs.filter((c) => !c.parentId && c.id !== editingCatalogId);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedType, search, statusFilter]);

  const paginatedRootCatalogs = rootCatalogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const paginatedFlatCatalogs = filteredCatalogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
            <FolderTree className="w-6 h-6 text-[#2E7D32]" />
            Quản lý Danh mục Hệ thống
          </h1>
          <p className="text-[#475569] text-xs sm:text-sm mt-1">
            Danh mục khai báo dùng chung cho toàn tập đoàn. Nhấp đúp dòng để chỉnh sửa.
          </p>
        </div>
        <Button
          variant="primary"
          leftIcon={<Plus className="w-4 h-4" />}
          disabled={!isSystemAdmin}
          onClick={() => openCreateModal('')}
        >
          Thêm Danh mục mới
        </Button>
      </div>

      {/* Catalog Type Selector Tabs */}
      <div className="flex overflow-x-auto gap-2 border-b border-[#E2E8F0] pb-2">
        {catalogTypes.map((cat) => (
          <button
            key={cat.code}
            type="button"
            onClick={() => setSelectedType(cat.code)}
            className={`h-9 px-4 rounded-md text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              selectedType === cat.code
                ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                : 'bg-white text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {(selectedType === 'DEPARTMENT' || selectedType === 'POSITION' || selectedType === 'JOB_TITLE') && (
        <div className="bg-[#F1F8E9] border border-[#C5E1A5] p-4 rounded-xl text-xs text-[#0F1F0E] font-medium flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
            <p className="leading-relaxed text-[#1F2937]">
              Để phân quyền <strong>Chức vụ</strong> và <strong>Vị trí công việc</strong> trực thuộc từng <strong>Phòng ban</strong> (giúp lọc tự động khi thêm/điều chuyển nhân sự), vui lòng thao tác tại màn hình chuyên dụng:
            </p>
          </div>
          <Link
            href="/departments"
            className="px-3 py-1.5 rounded-lg bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs whitespace-nowrap transition"
          >
            Mở Quản lý Phòng ban, Chức vụ &amp; Vị trí →
          </Link>
        </div>
      )}

      {selectedType === 'UNIFORM_TYPE' && (
        <div className="bg-[#F1F8E9] border border-[#C5E1A5] p-4 rounded-xl text-xs text-[#0F1F0E] font-medium flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <strong>Hướng dẫn Danh mục Đồng phục Cấp Nhóm & Mặt hàng con:</strong>
            <p className="leading-relaxed text-[#1F2937]">
              Nhấp vào thư mục nhóm chính (ví dụ: <strong>Áo</strong>, <strong>Quần</strong>) để mở rộng xem các mặt hàng con. Quản trị viên tick chọn <strong className="text-[#2E7D32]">Phân loại Kích cỡ (Size)</strong> và khai báo các size cho phép khi nhập kho.
            </p>
          </div>
        </div>
      )}

      {/* Search & Content Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <SearchBar
              value={search}
              onSearch={setSearch}
              placeholder="Tìm theo Mã hoặc Tên danh mục..."
              className="w-full sm:w-96"
            />
            <div className="flex items-center gap-1 bg-white border border-[#CBD5E1] rounded-md p-0.5">
              {[
                { value: 'ALL', label: 'Tất cả' },
                { value: 'ACTIVE', label: 'Đang hoạt động' },
                { value: 'INACTIVE', label: 'Không hoạt động' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                    statusFilter === opt.value
                      ? 'bg-[#8BC34A] text-[#0F1F0E]'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="text-xs text-[#64748B] font-mono">
            Tổng cộng: <strong className="text-[#0F172A]">{filteredCatalogs.length}</strong> mục
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs text-[#1F2937]">
            <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
              {selectedType === 'UNIFORM_TYPE' ? (
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Mã danh mục</th>
                  <th className="px-4 py-3 whitespace-nowrap min-w-[200px]">Tên hiển thị / Nhóm hàng</th>
                  <th className="px-4 py-3 whitespace-nowrap">Phân loại Size</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px]">
                    Thao tác
                  </th>
                </tr>
              ) : (
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Mã danh mục</th>
                  <th className="px-4 py-3 whitespace-nowrap min-w-[200px]">Tên hiển thị</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px]">
                    Thao tác
                  </th>
                </tr>
              )}
            </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {selectedType === 'UNIFORM_TYPE' ? (
              paginatedRootCatalogs.length > 0 ? (
                paginatedRootCatalogs.map((rootCat) => {
                  const children = catalogs.filter((c) => {
                    if (c.parentId !== rootCat.id) return false;
                    const itemStatus = c.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
                    if (statusFilter !== 'ALL' && itemStatus !== statusFilter) return false;
                    return true;
                  });
                  const hasChildren = children.length > 0;
                  const isExpanded = Boolean(expandedParents[rootCat.id]) || Boolean(search.trim());

                  return (
                    <React.Fragment key={rootCat.id}>
                      {/* Root Category Row */}
                      <tr
                        onDoubleClick={() => openEditModal(rootCat)}
                        className={`hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none font-medium ${
                          rootCat.status === 'INACTIVE' ? 'opacity-70 bg-[#F8FAFC]/50' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <span className="nt-plate-badge">{rootCat.code}</span>
                        </td>
                        <td className="px-4 py-3 font-bold text-[#0F172A]">
                          <div className="flex items-center gap-2">
                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={() => toggleExpand(rootCat.id)}
                                className="p-1 rounded hover:bg-[#F1F5F9] text-[#475569] transition flex items-center gap-1.5 cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-[#2E7D32]" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-[#64748B]" />
                                )}
                                <Folder className="w-4 h-4 text-[#2E7D32] fill-[#F1F8E9]" />
                              </button>
                            ) : (
                              <Tag className="w-4 h-4 text-[#64748B] shrink-0 ml-1" />
                            )}
                            <span
                              className={hasChildren ? 'cursor-pointer hover:text-[#2E7D32]' : ''}
                              onClick={() => hasChildren && toggleExpand(rootCat.id)}
                            >
                              {rootCat.name}
                            </span>
                            {hasChildren && (
                              <span className="text-[11px] bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md font-mono font-bold">
                                {children.length} mặt hàng con
                              </span>
                            )}
                          </div>
                          {Boolean(rootCat.descriptionText?.trim()) && (
                            <div className="text-xs text-[#64748B] font-normal mt-0.5 ml-7">
                              {rootCat.descriptionText}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {rootCat.hasSizes ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="bg-[#F8FAFC] text-[#1F2937] border border-[#CBD5E1] font-bold px-2 py-0.5 rounded-md text-[11px]">
                                Có size
                              </span>
                              <span className="text-[#475569] font-mono text-[11px]">
                                ({(rootCat.allowedSizes || []).join(', ')})
                              </span>
                            </div>
                          ) : (
                            <span className="bg-[#F1F5F9] text-[#64748B] border border-[#E2E8F0] font-medium px-2 py-0.5 rounded-md text-[11px]">
                              Không phân size
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">{renderStatusBadge(rootCat)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {isSystemAdmin && (
                              <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<Edit3 className="w-3 h-3" />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(rootCat);
                                }}
                              >
                                Sửa
                              </Button>
                            )}
                            {isSystemAdmin && (
                              <Button
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="w-3 h-3" />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openCreateModal(rootCat.id);
                                }}
                              >
                                Thêm mục con
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Child Sub-Items */}
                      {isExpanded &&
                        children.map((child) => (
                          <tr
                            key={child.id}
                            onDoubleClick={() => openEditModal(child)}
                            className={`bg-[#F8FAFC] hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none border-l-4 border-l-[#8BC34A] ${
                              child.status === 'INACTIVE' ? 'opacity-70' : ''
                            }`}
                          >
                            <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#2E7D32] pl-8">
                              <span className="text-[#CBD5E1] mr-2">└─</span>
                              {child.code}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-[#0F172A] pl-8">
                              <div className="flex items-center gap-1.5">
                                <CornerDownRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                <span>{child.name}</span>
                              </div>
                              {Boolean(child.descriptionText?.trim()) && (
                                <div className="text-xs text-[#64748B] font-normal mt-0.5 pl-5">
                                  {child.descriptionText}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-xs">
                              {child.hasSizes ? (
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="bg-[#F8FAFC] text-[#1F2937] border border-[#CBD5E1] font-bold px-2 py-0.5 rounded-md text-[11px]">
                                    Có size
                                  </span>
                                  <span className="text-[#475569] font-mono text-[11px]">
                                    ({(child.allowedSizes || []).join(', ')})
                                  </span>
                                </div>
                              ) : (
                                <span className="bg-[#F1F5F9] text-[#64748B] border border-[#E2E8F0] font-medium px-2 py-0.5 rounded-md text-[11px]">
                                  Không phân size
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">{renderStatusBadge(child)}</td>
                            <td className="px-4 py-2.5 text-right">
                              {isSystemAdmin && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  leftIcon={<Edit3 className="w-3 h-3" />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(child);
                                  }}
                                >
                                  Sửa
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </React.Fragment>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-[#64748B]">
                    Chưa có danh mục đồng phục nào. Hãy nhấn nút thêm mới!
                  </td>
                </tr>
              )
            ) : paginatedFlatCatalogs.length > 0 ? (
              paginatedFlatCatalogs.map((cat) => (
                <tr
                  key={cat.id}
                  onDoubleClick={() => openEditModal(cat)}
                  className={`hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none ${
                    cat.status === 'INACTIVE' ? 'opacity-70 bg-[#F8FAFC]/50' : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <span className="nt-plate-badge">{cat.code}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#0F172A]">
                    <div>{cat.name}</div>
                    {Boolean(cat.descriptionText?.trim()) && (
                      <div className="text-xs text-[#64748B] font-normal mt-0.5">
                        {cat.descriptionText}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">{renderStatusBadge(cat)}</td>
                  <td className="px-4 py-3 text-right">
                    {isSystemAdmin && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Edit3 className="w-3 h-3" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(cat);
                        }}
                      >
                        Sửa
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="text-center py-8 text-[#64748B]">
                  Chưa có danh mục nào thuộc loại này. Hãy nhấn nút thêm mới!
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
        <TablePagination
          totalItems={selectedType === 'UNIFORM_TYPE' ? rootCatalogs.length : filteredCatalogs.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Create / Edit Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={FolderTree}
        title={`${editingCatalogId ? 'Cập nhật' : 'Thêm'} Danh mục (${
          catalogTypes.find((t) => t.code === selectedType)?.name || ''
        })`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={handleSubmit as any}>
              {editingCatalogId ? 'Cập nhật' : 'Lưu danh mục'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {selectedType === 'UNIFORM_TYPE' && rootCatalogsForSelect.length > 0 && (
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Danh mục cha / Nhóm chính (Tùy chọn)
              </label>
              <SearchableSelect
                value={formData.parentId}
                options={[
                  { value: '', label: '-- Là Danh mục Cấp 1 (Gốc/Nhóm chính) --' },
                  ...rootCatalogsForSelect.map((rootCat) => ({
                    value: rootCat.id,
                    label: `[Cấp 1] ${rootCat.name}`,
                    subLabel: rootCat.code,
                  })),
                ]}
                onChange={(val) => setFormData({ ...formData, parentId: val })}
              />
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mã danh mục (Duy nhất) <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              disabled={Boolean(editingCatalogId)}
              placeholder={catalogTypes.find((t) => t.code === selectedType)?.codePlaceholder || 'VD: MA_DANH_MUC'}
              value={formData.code}
              onChange={(e) => setFormData({ ...formData, code: e.target.value })}
              className="nt-input font-mono font-bold uppercase"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Tên hiển thị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder={catalogTypes.find((t) => t.code === selectedType)?.namePlaceholder || 'VD: Tên danh mục'}
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="nt-input font-semibold"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Trạng thái hoạt động
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, status: 'ACTIVE' })}
                className={`h-9 px-3 rounded-md border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  formData.status !== 'INACTIVE'
                    ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#7CB342] shadow-2xs'
                    : 'bg-white text-[#64748B] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                Đang hoạt động
              </button>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, status: 'INACTIVE' })}
                className={`h-9 px-3 rounded-md border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  formData.status === 'INACTIVE'
                    ? 'bg-[#F1F5F9] text-[#0F172A] border-[#64748B] shadow-2xs'
                    : 'bg-white text-[#64748B] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                Không hoạt động
              </button>
            </div>
          </div>

          {selectedType === 'UNIFORM_TYPE' && (
            <div className="bg-[#F8FAFC] p-3.5 rounded-lg border border-[#E2E8F0] space-y-3">
              <label className="flex items-center gap-2 font-bold text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.hasSizes}
                  onChange={(e) => setFormData({ ...formData, hasSizes: e.target.checked })}
                  className="w-4 h-4 rounded border-[#CBD5E1] text-[#2E7D32] focus:ring-[#8BC34A]"
                />
                <span>Phân loại theo Kích cỡ (Size)</span>
              </label>

              {formData.hasSizes ? (
                <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
                  <label className="block text-xs font-semibold text-[#1F2937]">
                    Danh sách các size cho phép (phân cách bằng dấu phẩy) <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required={formData.hasSizes}
                    placeholder="VD: S, M, L, XL, XXL, 3XL"
                    value={formData.allowedSizesText}
                    onChange={(e) => setFormData({ ...formData, allowedSizesText: e.target.value })}
                    className="nt-input font-mono font-bold"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    <span className="text-[11px] text-[#64748B] font-medium">Chọn nhanh:</span>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, allowedSizesText: 'S, M, L, XL, XXL, 3XL' })}
                      className="text-[11px] px-2 py-0.5 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded text-[#1F2937] font-medium cursor-pointer"
                    >
                      Chữ (S, M, L...)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, allowedSizesText: '28, 29, 30, 31, 32, 33, 34' })}
                      className="text-[11px] px-2 py-0.5 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded text-[#1F2937] font-medium cursor-pointer"
                    >
                      Quần tây (28 - 34)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, allowedSizesText: '37, 38, 39, 40, 41, 42, 43' })}
                      className="text-[11px] px-2 py-0.5 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded text-[#1F2937] font-medium cursor-pointer"
                    >
                      Giày da (37 - 43)
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#64748B] italic">
                  Mặt hàng này không có phân loại kích cỡ (dành cho Cavat, Bảng tên, Nón, Thẻ nhân viên...).
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Mô tả</label>
            <textarea
              placeholder="Ghi chú mô tả chi tiết danh mục..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/30 focus:outline-none"
              rows={2}
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
