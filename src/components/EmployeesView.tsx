import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { calculateMasaKerja } from '../shared/payrollLogic';
import {
  downloadEmployeeTemplateXlsx,
  parseEmployeeImportFile,
  type ParsedImportRow,
} from '../utils/exportUtils';
import type { Employee, Jenjang, RiceOption } from '../shared/types';

interface EmployeesViewProps {
  employees: Employee[];
  onRefreshData: () => Promise<void>;
}

const defaultTmt = new Date().toISOString().slice(0, 10);

const emptyForm = {
  noUrut: 1,
  namaLengkap: '',
  niy: '',
  noHp: '',
  role: 'pegawai' as 'admin' | 'pegawai',
  jenjang: 'SDIT' as Jenjang,
  jabatan: '',
  tmt: defaultTmt,
  masaKerja: calculateMasaKerja(defaultTmt),
  jumlahJpPerPekan: 24,
  riceOption: 'uang' as RiceOption,
  statusAktif: 'Aktif' as 'Aktif' | 'Nonaktif',
  password: '',
};

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employees,
  onRefreshData,
}) => {
  const [search, setSearch] = useState('');
  const [jenjangFilter, setJenjangFilter] = useState<'Semua' | Jenjang>('Semua');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add/Edit Modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  // Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<string>('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      const matchJenjang = jenjangFilter === 'Semua' || e.jenjang === jenjangFilter;
      const matchSearch =
        !q ||
        e.namaLengkap.toLowerCase().includes(q) ||
        e.niy.toLowerCase().includes(q) ||
        e.noHp.includes(q) ||
        e.jabatan.toLowerCase().includes(q);
      return matchJenjang && matchSearch;
    });
  }, [employees, search, jenjangFilter]);

  const openAddModal = () => {
    const nextUrut = employees.reduce((m, e) => Math.max(m, e.noUrut), 0) + 1;
    setEditingId(null);
    setForm({ ...emptyForm, noUrut: nextUrut });
    setShowFormModal(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      noUrut: emp.noUrut,
      namaLengkap: emp.namaLengkap,
      niy: emp.niy,
      noHp: emp.noHp,
      role: emp.role,
      jenjang: emp.jenjang,
      jabatan: emp.jabatan,
      tmt: emp.tmt,
      masaKerja: calculateMasaKerja(emp.tmt),
      jumlahJpPerPekan: emp.jumlahJpPerPekan,
      riceOption: emp.riceOption,
      statusAktif: emp.statusAktif,
      password: '',
    });
    setShowFormModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/employees/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...form,
            resetPassword: form.password.trim() || undefined,
          }),
        });
        setFeedback({ type: 'success', text: `Data ${form.namaLengkap} berhasil diperbarui.` });
      } else {
        const res = await apiRequest<{ employee: Employee; generatedPassword: string }>(
          '/api/employees',
          {
            method: 'POST',
            body: JSON.stringify(form),
          },
        );
        setFeedback({
          type: 'success',
          text: `Pegawai ${res.employee.namaLengkap} ditambahkan. Password awal: ${res.generatedPassword}`,
        });
      }
      setShowFormModal(false);
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data pegawai.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmployee = async (emp: Employee) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/employees/${emp.id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: `Pegawai ${emp.namaLengkap} dihapus.` });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus pegawai.',
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult('');
    try {
      const existingPhones = new Set(employees.map((emp) => emp.noHp));
      const parsed = await parseEmployeeImportFile(file, existingPhones);
      setImportRows(parsed);
    } catch (err) {
      setImportResult(
        err instanceof Error ? err.message : 'Gagal membaca file import.',
      );
    }
  };

  const handleConfirmImport = async () => {
    const validRows = importRows.filter((r) => !r.error);
    if (validRows.length === 0) return;
    setImportBusy(true);
    try {
      const res = await apiRequest<{
        importedCount: number;
        skippedCount: number;
      }>('/api/employees/import', {
        method: 'POST',
        body: JSON.stringify({ rows: validRows }),
      });
      await onRefreshData();
      setImportResult(
        `Berhasil mengimpor ${res.importedCount} pegawai (${res.skippedCount} dilewati).`,
      );
      setImportRows([]);
    } catch (err) {
      setImportResult(err instanceof Error ? err.message : 'Gagal mengimpor pegawai.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Master Data Pegawai & Guru</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Total {employees.length} pegawai · Username login menggunakan No. HP masing-masing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={downloadEmployeeTemplateXlsx}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-teal-700" />
            <span>Unduh Template (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setImportRows([]);
              setImportResult('');
              setShowImportModal(true);
            }}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 text-teal-700" />
            <span>Import Data Pegawai</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[42px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Pegawai</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search & Jenjang Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Cari pegawai"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIY, No. HP, atau jabatan..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['Semua', 'TKIT', 'SDIT', 'SMPIT', 'Yayasan'] as const).map((j) => (
              <button
                key={j}
                type="button"
                onClick={() => setJenjangFilter(j)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  jenjangFilter === j
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {j}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2.5 pr-3 font-semibold">No</th>
                <th className="py-2.5 pr-4 font-semibold">Nama & NIY</th>
                <th className="py-2.5 pr-4 font-semibold">No. HP (Login)</th>
                <th className="py-2.5 pr-4 font-semibold">Jenjang & Jabatan</th>
                <th className="py-2.5 pr-4 font-semibold">Masa Kerja / JP</th>
                <th className="py-2.5 pr-4 font-semibold">Opsi Beras</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-mono tabular-nums text-xs text-slate-600">
                    {emp.noUrut}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{emp.namaLengkap}</div>
                    <div className="text-xs text-slate-500 font-mono">NIY: {emp.niy}</div>
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-800">
                    <div>{emp.noHp}</div>
                    <div className="text-slate-500 font-sans">
                      {emp.role === 'admin' ? 'Admin Yayasan' : 'Pegawai / Guru'}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    <div className="font-semibold text-teal-800">{emp.jenjang}</div>
                    <div className="text-slate-600">{emp.jabatan}</div>
                  </td>
                  <td className="py-3 pr-4 text-xs font-mono tabular-nums text-slate-700">
                    <div>{calculateMasaKerja(emp.tmt)}</div>
                    <div className="text-slate-500">
                      TMT {emp.tmt} · {emp.jumlahJpPerPekan} JP
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs font-medium">
                    <span
                      className={
                        emp.riceOption === 'beras' ? 'text-teal-700' : 'text-slate-700'
                      }
                    >
                      {emp.riceOption === 'beras' ? 'Beras Fisik (Kg)' : 'Terima Uang'}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    <span
                      className={
                        emp.statusAktif === 'Aktif' ? 'text-emerald-700' : 'text-red-700'
                      }
                    >
                      {emp.statusAktif}
                    </span>
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${emp.namaLengkap}`}
                        onClick={() => openEditModal(emp)}
                        className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus ${emp.namaLengkap}`}
                        onClick={() => handleDeleteEmployee(emp)}
                        className="min-h-[36px] min-w-[36px] px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Edit Data Pegawai' : 'Tambah Pegawai Baru'}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Data Pegawai' : 'Tambah Pegawai Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="emp-nama" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap & Gelar
                </label>
                <input
                  id="emp-nama"
                  required
                  value={form.namaLengkap}
                  onChange={(e) => setForm({ ...form, namaLengkap: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="emp-niy" className="block text-xs font-semibold text-slate-700 mb-1">
                  NIY
                </label>
                <input
                  id="emp-niy"
                  required
                  value={form.niy}
                  onChange={(e) => setForm({ ...form, niy: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label htmlFor="emp-hp" className="block text-xs font-semibold text-slate-700 mb-1">
                  No. HP (Username Login)
                </label>
                <input
                  id="emp-hp"
                  required
                  type="tel"
                  value={form.noHp}
                  onChange={(e) => setForm({ ...form, noHp: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label htmlFor="emp-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingId ? 'Reset Password (Opsional)' : 'Password Awal (Kosongkan = Auto)'}
                </label>
                <input
                  id="emp-pass"
                  type="text"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={editingId ? 'Isi jika ingin reset password' : 'Min. 6 karakter / otomatis'}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="emp-jenjang" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jenjang / Unit
                </label>
                <select
                  id="emp-jenjang"
                  value={form.jenjang}
                  onChange={(e) => setForm({ ...form, jenjang: e.target.value as Jenjang })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="TKIT">TKIT</option>
                  <option value="SDIT">SDIT</option>
                  <option value="SMPIT">SMPIT</option>
                  <option value="Yayasan">Yayasan</option>
                </select>
              </div>

              <div>
                <label htmlFor="emp-jabatan" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jabatan / Tugas Tambahan
                </label>
                <input
                  id="emp-jabatan"
                  required
                  value={form.jabatan}
                  onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="emp-urut" className="block text-xs font-semibold text-slate-700 mb-1">
                  No. Urut
                </label>
                <input
                  id="emp-urut"
                  type="number"
                  value={form.noUrut}
                  onChange={(e) => setForm({ ...form, noUrut: Number(e.target.value) || 1 })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label htmlFor="emp-jp" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jumlah JP / Pekan
                </label>
                <input
                  id="emp-jp"
                  type="number"
                  value={form.jumlahJpPerPekan}
                  onChange={(e) =>
                    setForm({ ...form, jumlahJpPerPekan: Number(e.target.value) || 0 })
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label htmlFor="emp-tmt" className="block text-xs font-semibold text-slate-700 mb-1">
                  TMT (Tanggal Mulai Tugas)
                </label>
                <input
                  id="emp-tmt"
                  type="date"
                  required
                  value={form.tmt}
                  onChange={(e) => {
                    const nextTmt = e.target.value;
                    setForm({
                      ...form,
                      tmt: nextTmt,
                      masaKerja: calculateMasaKerja(nextTmt),
                    });
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label htmlFor="emp-masakerja" className="block text-xs font-semibold text-slate-700 mb-1">
                  Masa Kerja (Otomatis dari TMT)
                </label>
                <input
                  id="emp-masakerja"
                  readOnly
                  value={calculateMasaKerja(form.tmt)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-200 bg-slate-50 text-slate-700 font-medium rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="emp-rice" className="block text-xs font-semibold text-slate-700 mb-1">
                  Opsi Konversi Beras
                </label>
                <select
                  id="emp-rice"
                  value={form.riceOption}
                  onChange={(e) => setForm({ ...form, riceOption: e.target.value as RiceOption })}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="uang">Diterima Uang</option>
                  <option value="beras">Dijadikan Beras Fisik (Kg)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="emp-role" className="block text-xs font-semibold text-slate-700 mb-1">
                    Peran Akun
                  </label>
                  <select
                    id="emp-role"
                    value={form.role}
                    onChange={(e) =>
                      setForm({ ...form, role: e.target.value as 'admin' | 'pegawai' })
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="pegawai">Pegawai / Guru</option>
                    <option value="admin">Admin / Bendahara</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="emp-status" className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    id="emp-status"
                    value={form.statusAktif}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        statusAktif: e.target.value as 'Aktif' | 'Nonaktif',
                      })
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data Pegawai'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Template Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Import Data Pegawai"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-teal-700" />
                <h3 className="text-lg font-bold text-slate-900">
                  Import Data Pegawai dari Template Excel / CSV
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-900">Langkah Import:</p>
                <p>1. Unduh template Excel standar jika belum punya. 2. Isi data pegawai. 3. Unggah untuk preview & validasi duplikat No. HP.</p>
              </div>
              <button
                type="button"
                onClick={downloadEmployeeTemplateXlsx}
                className="min-h-[40px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Unduh Template (.xlsx)
              </button>
            </div>

            <div>
              <label className="min-h-[52px] px-4 py-3 border border-dashed border-slate-300 rounded-xl flex items-center justify-center gap-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-teal-700" />
                <span>Pilih file .xlsx atau .csv untuk dipreview</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            {importResult && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                {importResult}
              </div>
            )}

            {importRows.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-700">
                  Preview ({importRows.filter((r) => !r.error).length} valid ·{' '}
                  {importRows.filter((r) => r.error).length} bermasalah):
                </p>
                <div className="max-h-64 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="p-2">Baris</th>
                        <th className="p-2">Nama</th>
                        <th className="p-2">No. HP</th>
                        <th className="p-2">Jenjang</th>
                        <th className="p-2">Opsi Beras</th>
                        <th className="p-2">Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="p-2 font-mono">{row.rowNumber}</td>
                          <td className="p-2 font-medium">{row.namaLengkap || '-'}</td>
                          <td className="p-2 font-mono">{row.noHp || '-'}</td>
                          <td className="p-2">{row.jenjang}</td>
                          <td className="p-2">{row.riceOption}</td>
                          <td className="p-2">
                            {row.error ? (
                              <span className="text-red-700 font-semibold">{row.error}</span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">Siap Diimpor</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={
                      importBusy || importRows.filter((r) => !r.error).length === 0
                    }
                    onClick={handleConfirmImport}
                    className="min-h-[42px] px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {importBusy
                      ? 'Mengimpor...'
                      : `Simpan ${importRows.filter((r) => !r.error).length} Pegawai Valid`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
