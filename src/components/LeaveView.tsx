import React, { useState } from 'react';
import { Check, FileText, Upload, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { AuthUser, Employee, LeaveRequest } from '../shared/types';

interface LeaveViewProps {
  user: AuthUser;
  employees: Employee[];
  leaves: LeaveRequest[];
  onRefreshData: () => Promise<void>;
}

export const LeaveView: React.FC<LeaveViewProps> = ({
  user,
  employees,
  leaves,
  onRefreshData,
}) => {
  const todayStr = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [jenis, setJenis] = useState<'Ijin' | 'Sakit'>('Ijin');
  const [tanggalMulai, setTanggalMulai] = useState(todayStr);
  const [tanggalSelesai, setTanggalSelesai] = useState(todayStr);
  const [alasan, setAlasan] = useState('');
  const [buktiDataUrl, setBuktiDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filterStatus, setFilterStatus] = useState<'Semua' | 'Menunggu' | 'Disetujui' | 'Ditolak'>('Semua');

  const handleUploadProof = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBuktiDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!alasan.trim()) {
      setMessage({ type: 'error', text: 'Alasan atau keterangan wajib diisi.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({
          jenis,
          tanggalMulai,
          tanggalSelesai,
          alasan: alasan.trim(),
          buktiDataUrl: buktiDataUrl || undefined,
        }),
      });
      setAlasan('');
      setBuktiDataUrl('');
      await onRefreshData();
      setMessage({
        type: 'success',
        text: `Pengajuan ${jenis} berhasil dikirim dan menunggu persetujuan Admin.`,
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengirim pengajuan.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (id: string, status: 'Disetujui' | 'Ditolak') => {
    setMessage(null);
    try {
      await apiRequest(`/api/leaves/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          catatanAdmin:
            status === 'Disetujui' ? 'Disetujui oleh Admin Yayasan.' : 'Ditolak oleh Admin Yayasan.',
        }),
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses pengajuan.',
      });
    }
  };

  const visibleLeaves = leaves.filter((l) =>
    filterStatus === 'Semua' ? true : l.status === filterStatus,
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Submission Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
        <div>
          <h3 className="text-base font-bold text-slate-900">Ajukan Ijin / Sakit</h3>
          <p className="text-xs text-slate-500 mt-1">
            Pengajuan yang disetujui otomatis tersinkron ke rekap ketidakhadiran & penggajian.
          </p>
        </div>

        {message && (
          <div
            role="alert"
            className={`p-3 rounded-lg border text-xs ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jenis Pengajuan
            </span>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              {(['Ijin', 'Sakit'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setJenis(item)}
                  className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    jenis === item
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="leave-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Dari Tanggal
              </label>
              <input
                id="leave-start"
                type="date"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label htmlFor="leave-end" className="block text-xs font-semibold text-slate-700 mb-1">
                Sampai Tanggal
              </label>
              <input
                id="leave-end"
                type="date"
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leave-reason" className="block text-xs font-semibold text-slate-700 mb-1">
              Alasan / Keterangan
            </label>
            <textarea
              id="leave-reason"
              rows={3}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              placeholder="Tuliskan alasan ijin atau keterangan sakit..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1">
              Lampiran Surat Dokter / Bukti (Opsional)
            </span>
            <label className="min-h-[44px] px-3 py-2 border border-dashed border-slate-300 rounded-lg flex items-center justify-center gap-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4 text-teal-700" />
              <span>{buktiDataUrl ? 'Bukti terlampir (klik untuk ganti)' : 'Unggah gambar/surat'}</span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={handleUploadProof}
                className="sr-only"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
          </button>
        </form>
      </div>

      {/* Leaves List & Admin Approval */}
      <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {user.role === 'admin' ? 'Daftar Pengajuan Ijin & Sakit' : 'Riwayat Pengajuan Anda'}
            </h3>
            <p className="text-xs text-slate-500">
              {visibleLeaves.length} pengajuan tercatat
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['Semua', 'Menunggu', 'Disetujui', 'Ditolak'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  filterStatus === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {visibleLeaves.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Belum ada pengajuan ijin/sakit untuk filter ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleLeaves.map((lv) => {
              const emp = employees.find((e) => e.id === lv.employeeId);
              return (
                <div
                  key={lv.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-bold text-slate-900 text-sm">
                        {emp?.namaLengkap || lv.employeeId}
                      </span>
                      <span>·</span>
                      <span>{emp?.jenjang}</span>
                      <span>·</span>
                      <span className="font-semibold text-teal-800">{lv.jenis}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {lv.tanggalMulai} s/d {lv.tanggalSelesai}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{lv.alasan}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                      <span
                        className={`font-semibold ${
                          lv.status === 'Disetujui'
                            ? 'text-emerald-700'
                            : lv.status === 'Ditolak'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        Status: {lv.status}
                      </span>
                      {lv.catatanAdmin && (
                        <span className="text-slate-500">· {lv.catatanAdmin}</span>
                      )}
                      {lv.buktiDataUrl && (
                        <a
                          href={lv.buktiDataUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-700 hover:underline inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Lihat Bukti</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {user.role === 'admin' && lv.status === 'Menunggu' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReview(lv.id, 'Disetujui')}
                        className="min-h-[40px] px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Setujui</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReview(lv.id, 'Ditolak')}
                        className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
