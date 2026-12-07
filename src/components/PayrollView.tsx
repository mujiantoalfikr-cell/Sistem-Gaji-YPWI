import React, { useMemo, useState } from 'react';
import {
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import {
  calculatePayroll,
  formatPeriodeLabel,
  formatRupiah,
} from '../shared/payrollLogic';
import { apiRequest } from '../utils/api';
import {
  downloadPayrollRecapXlsx,
  downloadSlipGajiPdf,
} from '../utils/exportUtils';
import { SlipGajiModal } from './SlipGajiModal';
import type {
  AuthUser,
  Employee,
  FoundationSettings,
  Jenjang,
  PayrollComputed,
  PayrollEntry,
  RiceOption,
  WhatsAppLogItem,
} from '../shared/types';

interface PayrollViewProps {
  user: AuthUser;
  employees: Employee[];
  payroll: PayrollEntry[];
  settings: FoundationSettings;
  periode: string;
  onChangePeriode: (p: string) => void;
  onRefreshData: () => Promise<void>;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  user,
  employees,
  payroll,
  settings,
  periode,
  onChangePeriode,
  onRefreshData,
}) => {
  const isAdmin = user.role === 'admin';
  const [search, setSearch] = useState('');
  const [jenjangFilter, setJenjangFilter] = useState<'Semua' | Jenjang>('Semua');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Edit Payroll Modal
  const [editingRow, setEditingRow] = useState<{
    employee: Employee;
    entry: PayrollEntry;
  } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);

  // Slip Preview Modal
  const [slipModalData, setSlipModalData] = useState<{
    employee: Employee;
    entry: PayrollEntry;
    computed: PayrollComputed;
  } | null>(null);

  // WhatsApp Queue Modal
  const [waModalResults, setWaModalResults] = useState<
    Array<WhatsAppLogItem & { waUrl?: string }>
  >([]);
  const [showWaModal, setShowWaModal] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  const computedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payroll
      .map((entry) => {
        const employee = employees.find((e) => e.id === entry.employeeId);
        if (!employee) return null;
        const computed = calculatePayroll(entry, employee, settings);
        return { employee, entry, computed };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter(({ employee }) => {
        const matchJ = jenjangFilter === 'Semua' || employee.jenjang === jenjangFilter;
        const matchQ =
          !q ||
          employee.namaLengkap.toLowerCase().includes(q) ||
          employee.niy.toLowerCase().includes(q);
        return matchJ && matchQ;
      })
      .sort((a, b) => a.employee.noUrut - b.employee.noUrut);
  }, [payroll, employees, settings, search, jenjangFilter]);

  const totals = useMemo(
    () =>
      computedRows.reduce(
        (acc, r) => ({
          kotorPlusBeras: acc.kotorPlusBeras + r.computed.gajiKotorPlusBeras,
          potongan: acc.potongan + r.computed.totalPotongan,
          diterima: acc.diterima + r.computed.gajiDiterima,
          tunai: acc.tunai + r.computed.uangTunaiDiterima,
          berasKg:
            acc.berasKg + (r.computed.riceOption === 'beras' ? r.computed.riceKg : 0),
        }),
        { kotorPlusBeras: 0, potongan: 0, diterima: 0, tunai: 0, berasKg: 0 },
      ),
    [computedRows],
  );

  const handleToggleRiceOption = async (emp: Employee) => {
    if (!isAdmin) return;
    const nextOption: RiceOption = emp.riceOption === 'beras' ? 'uang' : 'beras';
    try {
      await apiRequest(`/api/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ riceOption: nextOption }),
      });
      await onRefreshData();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengubah opsi konversi beras.',
      });
    }
  };

  const handleSyncAttendance = async () => {
    setSyncing(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ updatedCount: number }>(
        '/api/payroll/sync-attendance',
        {
          method: 'POST',
          body: JSON.stringify({ periode }),
        },
      );
      await onRefreshData();
      setStatusMsg({
        type: 'success',
        text: `Sinkronisasi absensi & ijin/sakit selesai untuk ${res.updatedCount} pegawai pada periode ${formatPeriodeLabel(periode)}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan absensi.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSavingEntry(true);
    try {
      await apiRequest(`/api/payroll/${editingRow.entry.id}`, {
        method: 'PUT',
        body: JSON.stringify(editingRow.entry),
      });
      setEditingRow(null);
      await onRefreshData();
      setStatusMsg({
        type: 'success',
        text: `Komponen gaji ${editingRow.employee.namaLengkap} berhasil disimpan.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan komponen gaji.',
      });
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSendWhatsApp = async (employeeIds: string[]) => {
    if (employeeIds.length === 0) return;
    setSendingWa(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{
        results: Array<WhatsAppLogItem & { waUrl?: string }>;
      }>('/api/whatsapp/send', {
        method: 'POST',
        body: JSON.stringify({ employeeIds, periode }),
      });
      setWaModalResults(res.results);
      setShowWaModal(true);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengirim slip gaji via WhatsApp.',
      });
    } finally {
      setSendingWa(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">
            {isAdmin
              ? `Penggajian & Rekapitulasi · ${formatPeriodeLabel(periode)}`
              : `Slip Gaji Pribadi · ${formatPeriodeLabel(periode)}`}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Standar Beras: {settings.riceKg} Kg × {formatRupiah(settings.ricePricePerKg)} ={' '}
            <span className="font-mono font-semibold text-slate-800">
              {formatRupiah(settings.riceKg * settings.ricePricePerKg)}
            </span>{' '}
            (tampil transparan di slip gaji)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor="payroll-periode" className="text-xs font-semibold text-slate-600">
              Periode:
            </label>
            <input
              id="payroll-periode"
              type="month"
              value={periode}
              onChange={(e) => onChangePeriode(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
            />
          </div>

          {isAdmin && (
            <>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncAttendance}
                className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-teal-700 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sinkron Absensi</span>
              </button>

              <button
                type="button"
                onClick={() => downloadPayrollRecapXlsx(computedRows, settings, periode)}
                className="min-h-[40px] px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Rekap Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                disabled={sendingWa || computedRows.length === 0}
                onClick={() =>
                  handleSendWhatsApp(computedRows.map((r) => r.employee.id))
                }
                className="min-h-[40px] px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingWa ? 'Memproses...' : 'Kirim WA Massal'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-sm ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Summary Totals Strip */}
      {isAdmin && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Gaji Kotor + Beras (A)</span>
            <p className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatRupiah(totals.kotorPlusBeras)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Total Potongan (B)</span>
            <p className="text-lg font-bold text-red-700 font-mono tabular-nums mt-1">
              {formatRupiah(totals.potongan)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Gaji Diterima (A - B)</span>
            <p className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatRupiah(totals.diterima)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">
              Total Uang Tunai ({totals.berasKg} Kg Beras Fisik)
            </span>
            <p className="text-lg font-bold text-teal-800 font-mono tabular-nums mt-1">
              {formatRupiah(totals.tunai)}
            </p>
          </div>
        </div>
      )}

      {/* Payroll Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {isAdmin && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari pegawai di daftar gaji"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau NIY..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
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
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-semibold">Pegawai</th>
                <th className="py-2.5 pr-3 font-semibold text-right">Gaji Kotor</th>
                <th className="py-2.5 pr-3 font-semibold text-right">Beras (A)</th>
                <th className="py-2.5 pr-3 font-semibold text-right">Potongan (B)</th>
                <th className="py-2.5 pr-3 font-semibold text-right">Diterima (A-B)</th>
                <th className="py-2.5 pr-3 font-semibold">Opsi Beras</th>
                <th className="py-2.5 pr-3 font-semibold text-right">Uang Tunai</th>
                <th className="py-2.5 font-semibold text-right">Aksi Slip & WA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {computedRows.map(({ employee, entry, computed }) => (
                <tr key={entry.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-slate-900 text-sm">
                      {employee.namaLengkap}
                    </div>
                    <div className="text-slate-500">
                      {employee.jenjang} · {employee.jabatan} · NIY {employee.niy}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    {formatRupiah(computed.totalGajiKotor)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    <div>{formatRupiah(computed.gajiKotorPlusBeras)}</div>
                    <div className="text-[11px] text-slate-500">
                      +{formatRupiah(computed.nilaiTunjanganBeras)}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                    {formatRupiah(computed.totalPotongan)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatRupiah(computed.gajiDiterima)}
                  </td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleToggleRiceOption(employee)}
                        title="Klik untuk ubah opsi beras"
                        className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                          employee.riceOption === 'beras'
                            ? 'bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100'
                            : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {employee.riceOption === 'beras'
                          ? `Beras Fisik (${computed.riceKg} Kg)`
                          : 'Terima Uang'}
                      </button>
                    ) : (
                      <span className="font-medium text-slate-700">
                        {employee.riceOption === 'beras'
                          ? `Beras Fisik (${computed.riceKg} Kg)`
                          : 'Terima Uang'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums font-bold text-teal-800 whitespace-nowrap text-sm">
                    {formatRupiah(computed.uangTunaiDiterima)}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRow({ employee, entry: { ...entry } })
                          }
                          className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setSlipModalData({ employee, entry, computed })
                        }
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Slip PDF</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Unduh PDF ${employee.namaLengkap}`}
                        onClick={() =>
                          downloadSlipGajiPdf(employee, entry, computed, settings)
                        }
                        className="min-h-[34px] px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                      >
                        Unduh
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp([employee.id])}
                          className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WA</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Payroll Component Modal */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit Komponen Gaji ${editingRow.employee.namaLengkap}`}
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit Komponen Gaji · {editingRow.employee.namaLengkap}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRow.employee.jenjang} · {editingRow.employee.jabatan} · Periode{' '}
                  {formatPeriodeLabel(editingRow.entry.periode)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="space-y-5 text-xs">
              <div>
                <h4 className="font-bold text-teal-800 mb-3">A. Penghasilan</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <NumField
                    label="Gaji Pokok (Rp)"
                    value={editingRow.entry.gapok}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, gapok: v },
                      })
                    }
                  />
                  <NumField
                    label="Tunjangan Jabatan (Rp)"
                    value={editingRow.entry.tunjanganJabatan}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tunjanganJabatan: v },
                      })
                    }
                  />
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Uraian Tunj. Jabatan
                    </label>
                    <input
                      type="text"
                      value={editingRow.entry.uraianTunjanganJabatan}
                      onChange={(e) =>
                        setEditingRow({
                          ...editingRow,
                          entry: {
                            ...editingRow.entry,
                            uraianTunjanganJabatan: e.target.value,
                          },
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <NumField
                    label="Tunj. Pengajar BTHQ (Rp)"
                    value={editingRow.entry.tunjanganBthq}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tunjanganBthq: v },
                      })
                    }
                  />
                  <NumField
                    label="Tunj. Kinerja (Rp)"
                    value={editingRow.entry.tunjanganKinerja}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tunjanganKinerja: v },
                      })
                    }
                  />
                  <NumField
                    label="Kelebihan Jam (JP/Pekan)"
                    value={editingRow.entry.kelebihanJamQty}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, kelebihanJamQty: v },
                      })
                    }
                  />
                  <NumField
                    label="Pekan Aktif"
                    value={editingRow.entry.pekanAktif}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, pekanAktif: v },
                      })
                    }
                  />
                  <NumField
                    label="Tarif Kelebihan / JP (Rp)"
                    value={editingRow.entry.tarifPerJp}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tarifPerJp: v },
                      })
                    }
                  />
                  <NumField
                    label="Jam Mengganti (JP)"
                    value={editingRow.entry.jamMenggantiQty}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, jamMenggantiQty: v },
                      })
                    }
                  />
                  <NumField
                    label="Tarif Jam Mengganti (Rp)"
                    value={editingRow.entry.tarifJamMengganti}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tarifJamMengganti: v },
                      })
                    }
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200">
                <h4 className="font-bold text-slate-800 mb-3">B. Potongan</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <NumField
                    label="Ketidakhadiran (Hari)"
                    value={editingRow.entry.tidakHadirHari}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tidakHadirHari: v },
                      })
                    }
                  />
                  <NumField
                    label="Tarif Tidak Hadir / Hr (Rp)"
                    value={editingRow.entry.tarifTidakHadir}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tarifTidakHadir: v },
                      })
                    }
                  />
                  <NumField
                    label="Keterlambatan (Kali)"
                    value={editingRow.entry.terlambatKali}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, terlambatKali: v },
                      })
                    }
                  />
                  <NumField
                    label="Tarif Terlambat / Kali (Rp)"
                    value={editingRow.entry.tarifTerlambat}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tarifTerlambat: v },
                      })
                    }
                  />
                  <NumField
                    label="Pot. Sertifikasi (% Gapok)"
                    value={editingRow.entry.potonganSertifikasiPersen}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, potonganSertifikasiPersen: v },
                      })
                    }
                  />
                  <NumField
                    label="Jam Ditinggalkan (JP)"
                    value={editingRow.entry.jamDitinggalkanQty}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, jamDitinggalkanQty: v },
                      })
                    }
                  />
                  <NumField
                    label="Tarif Jam Ditinggalkan (Rp)"
                    value={editingRow.entry.tarifJamDitinggalkan}
                    onChange={(v) =>
                      setEditingRow({
                        ...editingRow,
                        entry: { ...editingRow.entry, tarifJamDitinggalkan: v },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="min-h-[40px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="min-h-[40px] px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  {savingEntry ? 'Menyimpan...' : 'Simpan Perubahan Gaji'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Slip Gaji Modal */}
      {slipModalData && (
        <SlipGajiModal
          employee={slipModalData.employee}
          entry={slipModalData.entry}
          computed={slipModalData.computed}
          settings={settings}
          onClose={() => setSlipModalData(null)}
        />
      )}

      {/* WhatsApp Dispatch Queue Modal */}
      {showWaModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Antrean Pengiriman Slip Gaji WhatsApp"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Status Pengiriman Slip Gaji via WhatsApp
              </h3>
              <button
                type="button"
                onClick={() => setShowWaModal(false)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {waModalResults.map((res) => (
                <div
                  key={res.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">
                      {res.namaLengkap} ({res.noHp})
                    </p>
                    <p className="text-slate-500 mt-0.5">{res.detail}</p>
                    <p
                      className={`font-semibold mt-1 ${
                        res.status === 'Gagal'
                          ? 'text-red-700'
                          : res.status === 'Terkirim'
                            ? 'text-emerald-700'
                            : 'text-teal-700'
                      }`}
                    >
                      Status: {res.status}
                    </p>
                  </div>
                  {res.waUrl && (
                    <a
                      href={res.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>Buka WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block font-semibold text-slate-700 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums"
      />
    </div>
  );
}
