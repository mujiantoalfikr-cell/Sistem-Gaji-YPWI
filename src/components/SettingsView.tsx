import React, { useState } from 'react';
import {
  Clock,
  Crosshair,
  MapPin,
  MessageCircle,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatRupiah } from '../shared/payrollLogic';
import type { FoundationSettings, Jenjang, LocationPoint } from '../shared/types';

interface SettingsViewProps {
  settings: FoundationSettings;
  onRefreshData: () => Promise<void>;
}

const JENJANG_LIST: Jenjang[] = ['TKIT', 'SDIT', 'SMPIT', 'Yayasan'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onRefreshData,
}) => {
  const [form, setForm] = useState<FoundationSettings>(() =>
    JSON.parse(JSON.stringify(settings)) as FoundationSettings,
  );
  const [waTokenInput, setWaTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        logoDataUrl: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleKopUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        kopSuratDataUrl: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddLocation = () => {
    const newLoc: LocationPoint = {
      id: `loc-${Date.now()}`,
      nama: 'Titik Lokasi Baru',
      latitude: -2.6167,
      longitude: 120.4333,
      radiusMeter: 100,
      aktif: true,
    };
    setForm((prev) => ({ ...prev, locations: [...prev.locations, newLoc] }));
  };

  const handleDetectLocationFor = (index: number) => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setForm((prev) => {
        const next = [...prev.locations];
        next[index] = {
          ...next[index],
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        };
        return { ...prev, locations: next };
      });
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          waTokenInput: waTokenInput.trim() || undefined,
        }),
      });
      setWaTokenInput('');
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: 'Seluruh pengaturan yayasan, lokasi geofence, jadwal jam pulang, beras, dan WhatsApp berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Pengaturan Yayasan, Lokasi & Jadwal Pulang
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Logo & data yayasan di sini otomatis tampil di Kop Slip Gaji PDF dan header aplikasi.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[42px] px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}</span>
        </button>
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

      {/* 1. Identitas Yayasan & Upload Logo */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="text-base font-bold text-slate-900">
          1. Identitas Yayasan & Logo Resmi Slip Gaji
        </h3>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-4 border-b border-slate-100">
          <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 p-2 flex items-center justify-center shrink-0 overflow-hidden">
            {form.logoDataUrl ? (
              <img
                src={form.logoDataUrl}
                alt="Preview Logo Yayasan"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">Belum ada logo</span>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-800">
              Logo Yayasan (PNG / JPG)
            </p>
            <p className="text-xs text-slate-500">
              Tampil otomatis pada header aplikasi, tampilan cetak, dan kop Slip Gaji PDF.
            </p>
            <label className="inline-flex min-h-[38px] px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-teal-700" />
              <span>Unggah Logo Baru</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label htmlFor="set-yayasan" className="block font-semibold text-slate-700 mb-1">
              Nama Yayasan
            </label>
            <input
              id="set-yayasan"
              value={form.namaYayasan}
              onChange={(e) => setForm({ ...form, namaYayasan: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="set-sit" className="block font-semibold text-slate-700 mb-1">
              Nama Satuan Pendidikan / SIT
            </label>
            <input
              id="set-sit"
              value={form.namaSit}
              onChange={(e) => setForm({ ...form, namaSit: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-alamat" className="block font-semibold text-slate-700 mb-1">
              Alamat Lengkap
            </label>
            <input
              id="set-alamat"
              value={form.alamatLengkap}
              onChange={(e) => setForm({ ...form, alamatLengkap: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-kontak" className="block font-semibold text-slate-700 mb-1">
              Kontak / Website Kop Yayasan (Telp / Email)
            </label>
            <input
              id="set-kontak"
              value={form.kontakYayasan || ''}
              onChange={(e) => setForm({ ...form, kontakYayasan: e.target.value })}
              placeholder="Contoh: Telp. (0473) 21045 · Email: sekretariat@alwahdahbonebone.sch.id"
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-800">
                  Banner Kop Surat Yayasan Kustom (Opsional)
                </p>
                <p className="text-slate-500">
                  Jika kosong, slip gaji otomatis menggunakan Kop Resmi Yayasan dari logo, nama, alamat, dan kontak di atas.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold rounded-lg items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-teal-700" />
                  <span>Unggah Banner Kop</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleKopUpload}
                    className="sr-only"
                  />
                </label>
                {form.kopSuratDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, kopSuratDataUrl: '' })}
                    className="min-h-[36px] px-3 py-1.5 bg-white border border-red-200 text-red-700 hover:bg-red-50 font-semibold rounded-lg cursor-pointer"
                  >
                    Pakai Kop Otomatis
                  </button>
                )}
              </div>
            </div>
            {form.kopSuratDataUrl && (
              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <img
                  src={form.kopSuratDataUrl}
                  alt="Preview Banner Kop Yayasan"
                  referrerPolicy="no-referrer"
                  className="max-h-24 w-full object-contain"
                />
              </div>
            )}
          </div>
          <div>
            <label htmlFor="set-kota" className="block font-semibold text-slate-700 mb-1">
              Kota Cetak Slip
            </label>
            <input
              id="set-kota"
              value={form.kotaCetak}
              onChange={(e) => setForm({ ...form, kotaCetak: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="set-ttd-jab" className="block font-semibold text-slate-700 mb-1">
              Jabatan Penandatangan Slip
            </label>
            <input
              id="set-ttd-jab"
              value={form.jabatanPenandatangan}
              onChange={(e) => setForm({ ...form, jabatanPenandatangan: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="set-ttd-nama" className="block font-semibold text-slate-700 mb-1">
              Nama Penandatangan Slip
            </label>
            <input
              id="set-ttd-nama"
              value={form.namaPenandatangan}
              onChange={(e) => setForm({ ...form, namaPenandatangan: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* 2. Geofencing & Attendance Policy */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-teal-700" />
            <span>2. Titik Lokasi Absensi (Geofencing) & Kebijakan Radius</span>
          </h3>
          <button
            type="button"
            onClick={handleAddLocation}
            className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Lokasi</span>
          </button>
        </div>

        <div className="space-y-3">
          {form.locations.map((loc, idx) => (
            <div
              key={loc.id}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 items-end text-xs"
            >
              <div className="md:col-span-4">
                <label className="block font-semibold text-slate-700 mb-1">Nama Lokasi</label>
                <input
                  value={loc.nama}
                  onChange={(e) => {
                    const next = [...form.locations];
                    next[idx] = { ...loc, nama: e.target.value };
                    setForm({ ...form, locations: next });
                  }}
                  className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={loc.latitude}
                  onChange={(e) => {
                    const next = [...form.locations];
                    next[idx] = { ...loc, latitude: Number(e.target.value) };
                    setForm({ ...form, locations: next });
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={loc.longitude}
                  onChange={(e) => {
                    const next = [...form.locations];
                    next[idx] = { ...loc, longitude: Number(e.target.value) };
                    setForm({ ...form, locations: next });
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Radius (m)</label>
                <input
                  type="number"
                  min={10}
                  value={loc.radiusMeter}
                  onChange={(e) => {
                    const next = [...form.locations];
                    next[idx] = { ...loc, radiusMeter: Math.max(10, Number(e.target.value)) };
                    setForm({ ...form, locations: next });
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="md:col-span-2 flex items-center gap-1.5">
                <button
                  type="button"
                  title="Ambil GPS Perangkat"
                  onClick={() => handleDetectLocationFor(idx)}
                  className="min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Hapus Lokasi"
                  onClick={() =>
                    setForm({
                      ...form,
                      locations: form.locations.filter((_, i) => i !== idx),
                    })
                  }
                  className="min-h-[38px] px-2.5 py-1.5 bg-white border border-red-200 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
          <div>
            <label htmlFor="pol-radius" className="block font-semibold text-slate-700 mb-1">
              Kebijakan Absen Di Luar Radius
            </label>
            <select
              id="pol-radius"
              value={form.outsideRadiusPolicy}
              onChange={(e) =>
                setForm({
                  ...form,
                  outsideRadiusPolicy: e.target.value as 'flag' | 'block',
                })
              }
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="flag">Simpan & Tandai "Perlu Verifikasi Admin"</option>
              <option value="block">Tolak Otomatis Jika Di Luar Radius</option>
            </select>
          </div>
          <div>
            <label htmlFor="pol-early" className="block font-semibold text-slate-700 mb-1">
              Kebijakan Absen Pulang Sebelum Jam Keluar
            </label>
            <select
              id="pol-early"
              value={form.earlyCheckoutPolicy}
              onChange={(e) =>
                setForm({
                  ...form,
                  earlyCheckoutPolicy: e.target.value as 'warn' | 'block',
                })
              }
              className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="warn">Tampilkan Peringatan & Catat "Pulang Cepat"</option>
              <option value="block">Blokir Absen Pulang Sebelum Batas Jam Keluar</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. Batas Jam Masuk & Jam Keluar Paling Cepat */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-teal-700" />
            <span>3. Batas Jam Masuk & Jam Keluar Paling Cepat per Jenjang</span>
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="jam-masuk-batas" className="font-semibold text-slate-700">
              Batas Jam Masuk (Tepat Waktu):
            </label>
            <input
              id="jam-masuk-batas"
              type="time"
              value={form.checkoutRules.jamMasukBatas}
              onChange={(e) =>
                setForm({
                  ...form,
                  checkoutRules: {
                    ...form.checkoutRules,
                    jamMasukBatas: e.target.value,
                  },
                })
              }
              className="min-h-[38px] px-2.5 py-1 border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-semibold">Hari Kerja</th>
                {JENJANG_LIST.map((j) => (
                  <th key={j} className="py-2 pr-4 font-semibold">
                    {j}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(
                [
                  { key: 'seninKamis', label: 'Senin – Kamis' },
                  { key: 'jumat', label: 'Hari Jumat' },
                  { key: 'sabtu', label: 'Hari Sabtu' },
                ] as const
              ).map(({ key, label }) => (
                <tr key={key}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">{label}</td>
                  {JENJANG_LIST.map((j) => (
                    <td key={j} className="py-3 pr-4">
                      <input
                        type="time"
                        aria-label={`${label} ${j}`}
                        value={form.checkoutRules[key][j]}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            checkoutRules: {
                              ...form.checkoutRules,
                              [key]: {
                                ...form.checkoutRules[key],
                                [j]: e.target.value,
                              },
                            },
                          })
                        }
                        className="min-h-[38px] px-2.5 py-1 border border-slate-300 rounded-lg font-mono"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Pengaturan Beras & WhatsApp Gateway */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            4. Pengaturan Konversi Beras
          </h3>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="rice-kg" className="block font-semibold text-slate-700 mb-1">
                Kuota Beras (Kg / Bulan)
              </label>
              <input
                id="rice-kg"
                type="number"
                min={0}
                value={form.riceKg}
                onChange={(e) =>
                  setForm({ ...form, riceKg: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label htmlFor="rice-price" className="block font-semibold text-slate-700 mb-1">
                Harga Beras / Kg (Rp)
              </label>
              <input
                id="rice-price"
                type="number"
                min={0}
                value={form.ricePricePerKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    ricePricePerKg: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            Nilai Tunjangan Beras:{' '}
            <strong className="font-mono text-teal-800">
              {formatRupiah(form.riceKg * form.ricePricePerKg)}
            </strong>
            . Pegawai yang memilih <em>Beras Fisik</em> otomatis dikurangi nominal ini pada Total
            Gaji Diuangkan (Tunai), namun harga beras tetap tercantum transparan di slip gaji.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-700" />
            <span>5. Integrasi Kirim Slip WhatsApp</span>
          </h3>
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="wa-provider" className="block font-semibold text-slate-700 mb-1">
                Metode Pengiriman
              </label>
              <select
                id="wa-provider"
                value={form.waConfig.provider}
                onChange={(e) =>
                  setForm({
                    ...form,
                    waConfig: {
                      ...form.waConfig,
                      provider: e.target.value as 'cloud_api' | 'webhook' | 'wa_web',
                    },
                  })
                }
                className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="wa_web">WhatsApp Web / App (wa.me fallback langsung)</option>
                <option value="cloud_api">Meta WhatsApp Cloud API</option>
                <option value="webhook">Custom HTTPS Webhook Gateway</option>
              </select>
            </div>

            {form.waConfig.provider === 'cloud_api' && (
              <div>
                <label htmlFor="wa-phone-id" className="block font-semibold text-slate-700 mb-1">
                  Phone Number ID (Meta Cloud API)
                </label>
                <input
                  id="wa-phone-id"
                  value={form.waConfig.phoneNumberId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      waConfig: { ...form.waConfig, phoneNumberId: e.target.value },
                    })
                  }
                  placeholder="Contoh: 109876543210987"
                  className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}

            {form.waConfig.provider === 'webhook' && (
              <div>
                <label htmlFor="wa-webhook" className="block font-semibold text-slate-700 mb-1">
                  URL Webhook (HTTPS)
                </label>
                <input
                  id="wa-webhook"
                  type="url"
                  value={form.waConfig.webhookUrl}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      waConfig: { ...form.waConfig, webhookUrl: e.target.value },
                    })
                  }
                  placeholder="https://gateway.domainanda.com/send-wa"
                  className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}

            {form.waConfig.provider !== 'wa_web' && (
              <div>
                <label htmlFor="wa-token" className="block font-semibold text-slate-700 mb-1">
                  API Bearer Token {form.waConfig.hasToken ? `(Tersimpan: ${form.waConfig.tokenPreview})` : ''}
                </label>
                <input
                  id="wa-token"
                  type="password"
                  value={waTokenInput}
                  onChange={(e) => setWaTokenInput(e.target.value)}
                  placeholder="Masukkan token baru jika ingin mengubah (tersimpan aman di server)"
                  className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </form>
  );
};
