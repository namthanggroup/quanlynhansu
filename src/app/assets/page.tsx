'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HardDrive, Plus, UserCheck, X, FileText, Upload, Download, ArrowRightLeft } from 'lucide-react';
import ItemTransferManager from '@/components/ItemTransferManager';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';
import { MoneyInput } from '@/components/ui/CurrencyInput';

export default function AssetsPage() {
  const [activeTab, setActiveTab] = useState<'INVENTORY' | 'TRANSFERS'>('INVENTORY');
  const [assets, setAssets] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);

  // Asset creation form state
  const [formData, setFormData] = useState({
    assetCode: '',
    assetName: '',
    categoryId: '',
    serialNumber: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    purchaseCost: 15000000,
    location: 'Trụ sở chính',
  });

  // Asset handover modal state
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [selectedAssetForHandover, setSelectedAssetForHandover] = useState<any>(null);
  const [handoverFile, setHandoverFile] = useState<File | null>(null);
  const [handoverError, setHandoverError] = useState('');
  const [submittingHandover, setSubmittingHandover] = useState(false);
  const [handoverForm, setHandoverForm] = useState({
    employeeId: '',
    date: new Date().toISOString().split('T')[0],
    conditionNotes: '',
  });

  const fetchAssets = () => {
    if (!selectedBranch) {
      setAssets([]);
      return;
    }
    fetch(`/api/assets?branchId=${encodeURIComponent(selectedBranch)}`)
      .then((res) => res.json())
      .then((data) => setAssets(Array.isArray(data) ? data : []))
      .catch(() => setAssets([]));
  };

  useEffect(() => {
    fetch('/api/branches').then((res) => res.json()).then((data) => {
      const list = Array.isArray(data) ? data : [];
      setBranches(list);
      setSelectedBranch((current) => current || list[0]?.id || '');
    });
    fetch('/api/employees').then((res) => res.json()).then((data) => setEmployees(Array.isArray(data) ? data : [])).catch(() => setEmployees([]));
    fetch('/api/catalogs?type=ASSET_GROUP').then((res) => res.json()).then((data) => setCategories(Array.isArray(data) ? data : [])).catch(() => setCategories([]));
  }, []);

  useEffect(() => { fetchAssets(); }, [selectedBranch]);

  const assetGroups = useMemo(() => {
    const getGroupName = (name: string) => {
      const normalized = name.trim().toLocaleLowerCase('vi');
      if (normalized.includes('laptop') || normalized.includes('máy tính xách tay')) return 'Laptop';
      if (normalized.includes('điện thoại')) return 'Điện thoại';
      if (normalized.includes('máy tính để bàn') || normalized.includes('desktop')) return 'Máy tính để bàn';
      if (normalized.includes('màn hình') || normalized.includes('monitor')) return 'Màn hình';
      if (normalized.includes('máy in')) return 'Máy in';
      return name.trim();
    };
    const groups = new Map<string, any>();
    for (const asset of assets) {
      const name = getGroupName(asset.assetName);
      const key = name.toLocaleLowerCase('vi');
      const group = groups.get(key) || { key, name, items: [], total: 0, issued: 0, remaining: 0 };
      group.items.push(asset);
      group.total += 1;
      if (asset.currentHolder || asset.status === 'IN_USE') group.issued += 1;
      if (!asset.currentHolder && asset.status === 'IN_STOCK') group.remaining += 1;
      groups.set(key, group);
    }
    return Array.from(groups.values());
  }, [assets]);

  const eligibleEmployeesForHandover = useMemo(() => {
    return employees.filter((emp) => {
      if (!emp) return false;
      if (['NO_CONTRACT', 'RESIGNED', 'TERMINATED'].includes(emp.status)) return false;
      if (Array.isArray(emp.contracts) && emp.contracts.length > 0) {
        return emp.contracts.some((c: any) => c.status === 'ACTIVE');
      }
      return emp.status !== 'NO_CONTRACT';
    });
  }, [employees]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...formData, branchId: selectedBranch }),
    });
    if (res.ok) {
      setShowModal(false);
      fetchAssets();
    }
  };

  const openHandoverModal = (asset: any) => {
    setSelectedAssetForHandover(asset);
    setHandoverFile(null);
    setHandoverError('');
    setHandoverForm({
      employeeId: eligibleEmployeesForHandover[0]?.id || '',
      date: new Date().toISOString().split('T')[0],
      conditionNotes: 'Tài sản hoạt động tốt, đầy đủ phụ kiện...',
    });
    setShowHandoverModal(true);
  };

  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHandoverError('');

    if (!handoverFile) {
      setHandoverError('Khi bàn giao tài sản BẮT BUỘC phải đính kèm biên bản bàn giao.');
      return;
    }

    setSubmittingHandover(true);

    try {
      const payload = new FormData();
      payload.append('assetId', selectedAssetForHandover.id);
      payload.append('employeeId', handoverForm.employeeId);
      payload.append('date', handoverForm.date);
      payload.append('conditionNotes', handoverForm.conditionNotes);
      payload.append('file', handoverFile);

      const res = await fetch('/api/assets/handovers', {
        method: 'POST',
        body: payload,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lưu biên bản bàn giao');

      setShowHandoverModal(false);
      setSelectedGroup(null);
      fetchAssets();
    } catch (err: any) {
      setHandoverError(err.message || 'Lỗi khi bàn giao tài sản');
    } finally {
      setSubmittingHandover(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <HardDrive className="w-6 h-6 text-[#689f38]" />
            Quản lý Tài sản Công ty & Biên bản Bàn giao
          </h1>
        </div>
        <button
          onClick={() => setShowModal(true)}
          disabled={!selectedBranch}
          className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-lg font-semibold text-sm shadow-sm flex items-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Khai báo Tài sản mới
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('INVENTORY')}
          className={`px-4 py-2.5 font-bold text-xs rounded-t-xl transition flex items-center gap-2 ${
            activeTab === 'INVENTORY'
              ? 'bg-[#8BC34A] text-slate-950 border-b-2 border-[#689f38] shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <HardDrive className="w-4 h-4" />
          Tài Sản Kho Chi Nhánh
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('TRANSFERS')}
          className={`px-4 py-2.5 font-bold text-xs rounded-t-xl transition flex items-center gap-2 ${
            activeTab === 'TRANSFERS'
              ? 'bg-[#8BC34A] text-slate-950 border-b-2 border-[#689f38] shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          Điều Chuyển Tài Sản (Cần Xác Nhận / Từ Chối)
        </button>
      </div>

      {activeTab === 'TRANSFERS' ? (
        <ItemTransferManager
          defaultType="ASSET"
          currentBranchId={selectedBranch}
          onRefreshParent={fetchAssets}
        />
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3 shadow-xs">
            <label className="text-sm font-semibold text-slate-700">Tài sản chi nhánh</label>
            <div className="w-72">
              <SearchableSelect
                value={selectedBranch}
                onChange={(val) => setSelectedBranch(val)}
                placeholder="-- Chọn chi nhánh --"
                options={[
                  { value: '', label: '-- Chọn chi nhánh --' },
                  ...branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.name} (${branch.code})`,
                  })),
                ]}
              />
            </div>
          </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {assetGroups.map((group) => (
          <button key={group.key} type="button" onClick={() => setSelectedGroup(group)} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm text-left hover:border-red-300 hover:shadow-md transition cursor-pointer">
            <div className="flex justify-between">
              <div>
                <div className="p-2 bg-[#f1f8e9] rounded-lg w-fit"><HardDrive className="w-5 h-5 text-[#689f38]" /></div>
                <h2 className="mt-2 font-bold text-slate-800">{group.name}</h2>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Tổng số</div>
                <div className="text-2xl font-bold">{group.total}</div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between text-sm">
              <span>Đã cấp: <strong className="text-amber-700">{group.issued}</strong></span>
              <span>Còn kho: <strong className="text-emerald-700">{group.remaining}</strong></span>
            </div>
          </button>
        ))}
      </div>
      {assetGroups.length === 0 && <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500">Chưa khai báo tài sản nào.</div>}

      {/* GROUP DETAILS & ASSETS LIST MODAL */}
      {selectedGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[85vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white flex justify-between items-center p-5 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-800">Chi tiết {selectedGroup.name}</h2>
                <p className="text-xs text-slate-500">Tổng {selectedGroup.total} · Đã cấp {selectedGroup.issued} · Còn kho {selectedGroup.remaining}</p>
              </div>
              <button onClick={() => setSelectedGroup(null)} className="p-2 rounded hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-3 text-left">Mã / Serial</th>
                    <th className="p-3 text-left">Tên tài sản</th>
                    <th className="p-3 text-left">Người được cấp</th>
                    <th className="p-3 text-left">Vị trí</th>
                    <th className="p-3 text-right">Trạng thái / Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedGroup.items.map((asset: any) => {
                    const latestHandover = asset.handovers?.[0];
                    return (
                      <tr key={asset.id} className="border-t border-slate-100">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#33691e]">{asset.assetCode}</div>
                          <div className="text-xs text-slate-500">{asset.serialNumber || 'Không có serial'}</div>
                        </td>
                        <td className="p-3 font-semibold text-slate-800">{asset.assetName}</td>
                        <td className="p-3">
                          {asset.currentHolder ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                                <UserCheck className="w-4 h-4 text-[#689f38]" />
                                {asset.currentHolder.fullName}
                              </span>
                              {latestHandover?.docFileId && (
                                <div>
                                  <a
                                    href={`/api/assets/handovers/${latestHandover.id}/download`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#33691e] hover:underline bg-[#f1f8e9] px-2 py-0.5 rounded border border-[#c5e1a5]"
                                  >
                                    <FileText className="w-3 h-3" />
                                    Tải biên bản bàn giao
                                    <Download className="w-3 h-3 text-[#689f38]" />
                                  </a>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Chưa cấp</span>
                          )}
                        </td>
                        <td className="p-3 text-xs text-slate-600">{asset.location || '-'}</td>
                        <td className="p-3 text-right space-x-2">
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${asset.status === 'IN_STOCK' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : asset.status === 'IN_USE' ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-700'}`}>
                            {asset.status === 'IN_STOCK' ? 'Còn kho' : asset.status === 'IN_USE' ? 'Đang sử dụng' : asset.status}
                          </span>
                          {asset.status === 'IN_STOCK' && (
                            <button
                              type="button"
                              onClick={() => openHandoverModal(asset)}
                              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 px-3 py-1 rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
                            >
                              Bàn giao cho NV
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
        </div>
      )}

      {/* CREATE ASSET MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800">Thêm Tài sản Công ty mới</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mã tài sản *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: TS-IT-001"
                    value={formData.assetCode}
                    onChange={(e) => setFormData({ ...formData, assetCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Số Serial</label>
                  <input
                    type="text"
                    placeholder="SN-12345678"
                    value={formData.serialNumber}
                    onChange={(e) => setFormData({ ...formData, serialNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tên tài sản *</label>
                <input
                  type="text"
                  required
                  placeholder="Laptop Dell XPS 15 inch M3"
                  value={formData.assetName}
                  onChange={(e) => setFormData({ ...formData, assetName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loại danh mục tài sản (Nhóm tài sản)</label>
                <SearchableSelect
                  value={formData.categoryId}
                  onChange={(val) => setFormData({ ...formData, categoryId: val })}
                  placeholder="-- Chọn nhóm tài sản (Laptop, Bàn ghế, Máy in, Màn hình...) --"
                  options={[
                    { value: '', label: '-- Chọn nhóm tài sản (Laptop, Bàn ghế, Máy in, Màn hình...) --' },
                    ...categories.map((cat) => ({
                      value: cat.id,
                      label: `${cat.name} (${cat.code})`,
                    })),
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày mua</label>
                  <DateInput
                    value={formData.purchaseDate}
                    onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Giá trị mua (VNĐ)</label>
                  <MoneyInput
                    value={formData.purchaseCost ? formData.purchaseCost : ''}
                    onValueChange={(_rawDigits, num) => {
                      setFormData((prev) => ({ ...prev, purchaseCost: num }));
                    }}
                    placeholder="VD: 15.000.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 font-mono font-semibold"
                  />
                </div>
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
                  disabled={!selectedBranch}
                  className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold rounded-lg text-sm font-semibold shadow-sm disabled:opacity-40 cursor-pointer"
                >
                  Lưu Tài sản
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSET HANDOVER MODAL */}
      {showHandoverModal && selectedAssetForHandover && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl space-y-4 border border-slate-200 text-xs">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 font-heading">
                  Bàn giao tài sản: {selectedAssetForHandover.assetName}
                </h2>
                <p className="text-[11px] font-mono text-[#33691e]">Mã TS: {selectedAssetForHandover.assetCode}</p>
              </div>
              <button type="button" onClick={() => setShowHandoverModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>

            <form onSubmit={handleHandoverSubmit} className="space-y-4">
              {handoverError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {handoverError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nhân viên nhận bàn giao (Có hợp đồng còn hiệu lực) *</label>
                <SearchableSelect
                  value={handoverForm.employeeId}
                  onChange={(val) => setHandoverForm({ ...handoverForm, employeeId: val })}
                  placeholder="-- Chọn nhân viên nhận tài sản --"
                  options={[
                    { value: '', label: '-- Chọn nhân viên nhận tài sản --' },
                    ...eligibleEmployeesForHandover.map((e) => ({
                      value: e.id,
                      label: `${e.employeeCode} - ${e.fullName}`,
                    })),
                  ]}
                />
                {eligibleEmployeesForHandover.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-1 font-semibold">
                    Không có nhân viên nào đang có hợp đồng lao động còn hiệu lực.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ngày bàn giao *</label>
                <DateInput
                  required
                  value={handoverForm.date}
                  onChange={(e) => setHandoverForm({ ...handoverForm, date: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                />
              </div>

              {/* BẮT BUỘC ĐÍNH KÈM TỆP BIÊN BẢN BÀN GIAO */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="block font-semibold text-slate-800 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-[#689f38]" />
                  Biên bản xác nhận bàn giao * <strong className="text-red-600">(Bắt buộc đính kèm tệp)</strong>
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.zip"
                  onChange={(e) => setHandoverFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 border border-slate-300 rounded-lg p-1.5 bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tình trạng tài sản khi bàn giao</label>
                <textarea
                  rows={2}
                  placeholder="VD: Máy hoạt động bình thường, kèm sạc + túi đựng..."
                  value={handoverForm.conditionNotes}
                  onChange={(e) => setHandoverForm({ ...handoverForm, conditionNotes: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowHandoverModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingHandover}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submittingHandover ? 'Đang lưu...' : 'Xác nhận Bàn giao'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
