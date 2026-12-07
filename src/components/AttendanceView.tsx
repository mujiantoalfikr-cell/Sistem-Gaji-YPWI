import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  evaluateGeofence,
  getEarliestCheckoutTime,
  isEarlyCheckout,
} from '../shared/payrollLogic';
import { apiRequest } from '../utils/api';
import type {
  AttendanceRecord,
  AuthUser,
  Employee,
  FoundationSettings,
} from '../shared/types';

interface AttendanceViewProps {
  user: AuthUser;
  employees: Employee[];
  attendance: AttendanceRecord[];
  settings: FoundationSettings;
  onRefreshData: () => Promise<void>;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  user,
  employees,
  attendance,
  settings,
  onRefreshData,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [useWita, setUseWita] = useState(true);

  // GPS state
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Camera / Selfie state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');

  // Action state
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warn'; text: string } | null>(null);
  const [previewSelfie, setPreviewSelfie] = useState<string | null>(null);
  const [filterDate, setFilterDate] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const displayTime = useMemo(() => {
    const target = useWita ? new Date(now.getTime() + 8 * 60 * 60 * 1000) : now;
    if (useWita) {
      const iso = target.toISOString();
      return {
        tanggal: iso.slice(0, 10),
        hhmmss: iso.slice(11, 19),
        hhmm: iso.slice(11, 16),
        dayOfWeek: target.getUTCDay(),
        labelDate: new Intl.DateTimeFormat('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Asia/Makassar',
        }).format(now),
      };
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const tanggal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const hhmmss = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    return {
      tanggal,
      hhmmss,
      hhmm: hhmmss.slice(0, 5),
      dayOfWeek: now.getDay(),
      labelDate: new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now),
    };
  }, [now, useWita]);

  const geofenceResult = useMemo(() => {
    if (!coords) return null;
    return evaluateGeofence(coords.lat, coords.lng, settings.locations);
  }, [coords, settings.locations]);

  const earliestCheckout = useMemo(
    () =>
      getEarliestCheckoutTime(
        user.jenjang,
        displayTime.dayOfWeek,
        settings.checkoutRules,
      ),
    [user.jenjang, displayTime.dayOfWeek, settings.checkoutRules],
  );

  const isTooEarlyToLeave = isEarlyCheckout(
    displayTime.hhmm,
    earliestCheckout.earliestTime,
  );

  const myTodayRecord = attendance.find(
    (a) => a.employeeId === user.id && a.tanggal === displayTime.tanggal,
  );

  const detectLocation = () => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('Browser tidak mendukung GPS Geolocation.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(
          `Gagal membaca GPS (${err.message}). Pastikan izin lokasi diaktifkan atau gunakan titik simulasi kampus untuk uji coba.`,
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    detectLocation();
  }, []);

  const useCampusLocationForTest = (lat: number, lng: number) => {
    setCoords({ lat, lng });
    setGpsError('');
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Kamera web tidak tersedia di browser ini.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `${err.message} Gunakan unggah foto kamera di bawah sebagai alternatif.`
          : 'Kamera tidak dapat diakses. Gunakan unggah foto kamera di bawah.',
      );
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Bake timestamp & location watermark onto selfie
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, canvas.height - 44, canvas.width, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(
      `${user.namaLengkap} · ${displayTime.tanggal} ${displayTime.hhmmss} WITA`,
      12,
      canvas.height - 22,
    );
    ctx.font = '12px monospace';
    ctx.fillText(
      coords ? `GPS: ${coords.lat}, ${coords.lng}` : 'GPS: Belum terbaca',
      12,
      canvas.height - 7,
    );

    setSelfieDataUrl(canvas.toDataURL('image/jpeg', 0.85));
    stopCamera();
  };

  const handleSelfieUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 640;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.fillRect(0, canvas.height - 40, canvas.width, 40);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(
          `${user.namaLengkap} · ${displayTime.tanggal} ${displayTime.hhmmss}`,
          10,
          canvas.height - 20,
        );
        ctx.font = '11px monospace';
        ctx.fillText(
          coords ? `GPS: ${coords.lat}, ${coords.lng}` : 'GPS: Menunggu',
          10,
          canvas.height - 6,
        );
        setSelfieDataUrl(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAttendanceSubmit = async (mode: 'check-in' | 'check-out') => {
    setFeedback(null);
    if (!coords) {
      setFeedback({
        type: 'error',
        text: 'Koordinat lokasi GPS belum terbaca. Klik "Deteksi Ulang GPS" terlebih dahulu.',
      });
      return;
    }
    if (!selfieDataUrl) {
      setFeedback({
        type: 'error',
        text: 'Foto selfie wajib diambil atau diunggah sebelum menyimpan absensi.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === 'check-in' ? '/api/attendance/check-in' : '/api/attendance/check-out';
      const res = await apiRequest<{ record: AttendanceRecord }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          latitude: coords.lat,
          longitude: coords.lng,
          selfieDataUrl,
        }),
      });
      await onRefreshData();
      setSelfieDataUrl('');
      if (mode === 'check-out' && res.record.checkOutStatus === 'Pulang Cepat') {
        setFeedback({
          type: 'warn',
          text: `Absen pulang tercatat pukul ${res.record.checkOutTime} dengan status PULANG CEPAT (batas paling cepat ${res.record.checkOutEarliestAllowed}).`,
        });
      } else if (res.record.checkInGeofenceStatus === 'Di Luar Radius') {
        setFeedback({
          type: 'warn',
          text: `Absensi berhasil disimpan, namun Anda berada di luar radius (${res.record.checkInDistanceMeters}m) dan ditandai Perlu Verifikasi Admin.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text:
            mode === 'check-in'
              ? `Absen masuk berhasil dicatat pukul ${res.record.checkInTime} (${res.record.checkInStatus}).`
              : `Absen pulang berhasil dicatat pukul ${res.record.checkOutTime}.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan absensi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOutsideRadius = async (id: string) => {
    try {
      await apiRequest(`/api/attendance/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Disetujui Admin Yayasan' }),
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memverifikasi absensi.',
      });
    }
  };

  const filteredAttendance = attendance.filter((a) =>
    filterDate ? a.tanggal === filterDate : true,
  );

  return (
    <div className="space-y-6">
      {/* Real-time Clock & Checkout Rule Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <Clock className="w-3.5 h-3.5 text-teal-700" />
              <span>Waktu Otomatis</span>
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setUseWita((v) => !v)}
              className="text-teal-700 font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              {useWita ? 'Zona WITA (UTC+8)' : 'Waktu Lokal Perangkat'}
            </button>
          </div>
          <p className="text-3xl sm:text-4xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {displayTime.hhmmss}
          </p>
          <p className="text-sm text-slate-600 mt-1">{displayTime.labelDate}</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1 text-sm">
          <p className="font-semibold text-slate-900">
            Jadwal Hari Ini ({user.jenjang})
          </p>
          <p className="text-xs text-slate-600">
            Batas Masuk: <span className="font-mono font-semibold">{settings.checkoutRules.jamMasukBatas}</span> ·
            Batas Pulang Paling Cepat:{' '}
            <span className="font-mono font-semibold text-teal-700">
              {earliestCheckout.earliestTime}
            </span>
          </p>
          <p className="text-xs text-slate-500">{earliestCheckout.ruleLabel}</p>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-xl border text-sm flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Main Check-in / Check-out Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Step 1: GPS Geofence Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-700 shrink-0" />
              <span>1. Titik Lokasi (GPS)</span>
            </h3>
            <button
              type="button"
              onClick={detectLocation}
              disabled={gpsLoading}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              <span>{gpsLoading ? 'Membaca...' : 'Deteksi Ulang'}</span>
            </button>
          </div>

          {gpsError && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p>{gpsError}</p>
            </div>
          )}

          {coords && geofenceResult ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Koordinat Terdeteksi</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {coords.lat}, {coords.lng}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Titik Yayasan Terdekat</span>
                <span className="font-medium text-slate-900 text-right">
                  {geofenceResult.nearestLocation?.nama || 'Belum diatur'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Jarak ke Titik</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {geofenceResult.distanceMeters} meter (Maks{' '}
                  {geofenceResult.nearestLocation?.radiusMeter ?? 0}m)
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Status Geofence</span>
                <span
                  className={`text-xs font-bold flex items-center gap-1 ${
                    geofenceResult.inRadius ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {geofenceResult.inRadius ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Dalam Radius</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>
                        Di Luar Radius ({settings.outsideRadiusPolicy === 'block' ? 'Ditolak' : 'Perlu Verifikasi'})
                      </span>
                    </>
                  )}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Menunggu koordinat GPS perangkat...
            </div>
          )}

          {/* Quick Campus Coordinate Helper for testing on desktop without GPS */}
          {settings.locations.length > 0 && (
            <div className="pt-2">
              <p className="text-xs text-slate-500 mb-2">
                Simulasi koordinat titik kampus (jika akses GPS perangkat desktop diblokir):
              </p>
              <div className="flex flex-wrap gap-2">
                {settings.locations.slice(0, 2).map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => useCampusLocationForTest(loc.latitude, loc.longitude)}
                    className="min-h-[36px] px-2.5 py-1 text-xs border border-slate-200 hover:border-teal-600 rounded-lg text-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3 text-teal-700" />
                    <span className="truncate max-w-[180px]">{loc.nama}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Mandatory Selfie Capture */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-teal-700 shrink-0" />
              <span>2. Foto Selfie (Wajib)</span>
            </h3>
            {!cameraActive && (
              <button
                type="button"
                onClick={startCamera}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Buka Kamera</span>
              </button>
            )}
          </div>

          {cameraError && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {cameraError}
            </div>
          )}

          {cameraActive && (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-video">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={captureFromVideo}
                  className="flex-1 min-h-[44px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Ambil Foto Sekarang
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {selfieDataUrl && !cameraActive && (
            <div className="space-y-2">
              <img
                src={selfieDataUrl}
                alt="Preview Selfie Absensi"
                className="w-full max-h-60 object-cover rounded-xl border border-slate-200"
              />
              <button
                type="button"
                onClick={() => setSelfieDataUrl('')}
                className="text-xs text-red-700 hover:underline font-medium cursor-pointer"
              >
                Hapus & ambil ulang foto selfie
              </button>
            </div>
          )}

          {!cameraActive && !selfieDataUrl && (
            <div className="border border-dashed border-slate-300 rounded-xl p-5 text-center space-y-3">
              <p className="text-xs text-slate-600">
                Belum ada foto selfie. Buka kamera di atas atau pilih foto langsung dari kamera perangkat:
              </p>
              <label className="inline-flex min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg items-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-teal-700" />
                <span>Ambil / Pilih Foto Kamera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleSelfieUpload}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            {isTooEarlyToLeave && myTodayRecord?.checkInTime && !myTodayRecord?.checkOutTime && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Peringatan: Sekarang masih sebelum batas jam pulang paling cepat (
                  <strong className="font-mono">{earliestCheckout.earliestTime}</strong>).{' '}
                  {settings.earlyCheckoutPolicy === 'block'
                    ? 'Absen pulang saat ini diblokir oleh kebijakan admin.'
                    : 'Jika Anda tetap absen pulang sekarang, status akan dicatat sebagai Pulang Cepat.'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting || Boolean(myTodayRecord?.checkInTime)}
                onClick={() => handleAttendanceSubmit('check-in')}
                className="min-h-[48px] px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {myTodayRecord?.checkInTime
                  ? `Sudah Masuk (${myTodayRecord.checkInTime})`
                  : 'Simpan Absen Masuk'}
              </button>

              <button
                type="button"
                disabled={
                  submitting ||
                  !myTodayRecord?.checkInTime ||
                  Boolean(myTodayRecord?.checkOutTime)
                }
                onClick={() => handleAttendanceSubmit('check-out')}
                className="min-h-[48px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {myTodayRecord?.checkOutTime
                  ? `Sudah Pulang (${myTodayRecord.checkOutTime})`
                  : 'Simpan Absen Pulang'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Attendance Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {user.role === 'admin' ? 'Log Absensi Seluruh Pegawai' : 'Riwayat Absensi Pribadi'}
            </h3>
            <p className="text-xs text-slate-500">
              Menampilkan {filteredAttendance.length} catatan absensi lengkap dengan status radius & jam pulang.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="att-date-filter" className="text-xs font-medium text-slate-600">
              Filter Tanggal:
            </label>
            <input
              id="att-date-filter"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
            />
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="text-xs text-teal-700 hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {filteredAttendance.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Tidak ada data absensi pada tanggal yang dipilih.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Tanggal</th>
                  <th className="py-2.5 pr-4 font-semibold">Pegawai</th>
                  <th className="py-2.5 pr-4 font-semibold">Jam Masuk</th>
                  <th className="py-2.5 pr-4 font-semibold">Jam Pulang</th>
                  <th className="py-2.5 pr-4 font-semibold">Geofence</th>
                  <th className="py-2.5 pr-4 font-semibold">Selfie</th>
                  {user.role === 'admin' && <th className="py-2.5 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAttendance.map((rec) => {
                  const emp = employees.find((e) => e.id === rec.employeeId);
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {rec.tanggal}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">
                          {emp?.namaLengkap || rec.employeeId}
                        </div>
                        <div className="text-xs text-slate-500">
                          {emp?.jenjang} · {emp?.jabatan}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-xs">
                        <div>{rec.checkInTime || '-'}</div>
                        <div
                          className={
                            rec.checkInStatus === 'Terlambat'
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700 font-semibold'
                          }
                        >
                          {rec.checkInStatus || '-'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-xs">
                        <div>{rec.checkOutTime || '-'}</div>
                        {rec.checkOutStatus && (
                          <div
                            className={
                              rec.checkOutStatus === 'Pulang Cepat'
                                ? 'text-red-700 font-semibold'
                                : 'text-slate-600'
                            }
                          >
                            {rec.checkOutStatus}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <div className="text-slate-800">{rec.checkInLocationName || '-'}</div>
                        <div
                          className={
                            rec.checkInGeofenceStatus === 'Di Luar Radius'
                              ? 'text-red-700 font-semibold'
                              : 'text-emerald-700'
                          }
                        >
                          {rec.checkInGeofenceStatus} ({rec.checkInDistanceMeters ?? 0}m)
                          {rec.verifiedByAdmin ? ' · Terverifikasi' : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {rec.checkInSelfieUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewSelfie(rec.checkInSelfieUrl || null)}
                            className="text-teal-700 hover:underline font-medium cursor-pointer"
                          >
                            Lihat Foto
                          </button>
                        ) : (
                          <span className="text-slate-400">Tersimpan</span>
                        )}
                      </td>
                      {user.role === 'admin' && (
                        <td className="py-3 text-xs">
                          {rec.checkInGeofenceStatus === 'Di Luar Radius' && !rec.verifiedByAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleVerifyOutsideRadius(rec.id)}
                              className="min-h-[34px] px-2.5 py-1 bg-teal-700 hover:bg-teal-800 text-white rounded-md font-medium cursor-pointer"
                            >
                              Verifikasi
                            </button>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selfie Preview Modal */}
      {previewSelfie && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Preview Foto Selfie Absensi"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900">Foto Selfie Absensi</h4>
              <button
                type="button"
                onClick={() => setPreviewSelfie(null)}
                className="min-h-[36px] px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <img
              src={previewSelfie}
              alt="Foto Selfie Pegawai"
              className="w-full rounded-xl border border-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  );
};
