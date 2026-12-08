import React from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  MapPin,
  Users,
  Wallet,
} from 'lucide-react';
import {
  calculatePayroll,
  formatPeriodeLabel,
  formatRupiah,
  getEarliestCheckoutTime,
} from '../shared/payrollLogic';
import type {
  AttendanceRecord,
  AuthUser,
  Employee,
  FoundationSettings,
  LeaveRequest,
  PayrollEntry,
} from '../shared/types';

export type ActiveTab =
  | 'dashboard'
  | 'absensi'
  | 'ijin'
  | 'pegawai'
  | 'penggajian'
  | 'sheets'
  | 'pengaturan'
  | 'profil';

interface DashboardViewProps {
  user: AuthUser;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  payroll: PayrollEntry[];
  settings: FoundationSettings;
  periode: string;
  onNavigate: (tab: ActiveTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  employees,
  attendance,
  leaves,
  payroll,
  settings,
  periode,
  onNavigate,
}) => {
  const isAdmin = user.role === 'admin';
  const nowWita = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const todayStr = nowWita.toISOString().slice(0, 10);
  const todayDay = nowWita.getUTCDay();

  const todayAttendance = attendance.filter((a) => a.tanggal === todayStr);
  const myToday = todayAttendance.find((a) => a.employeeId === user.id);
  const checkoutRule = getEarliestCheckoutTime(user.jenjang, todayDay, settings.checkoutRules);

  const activeEmployees = employees.filter((e) => e.statusAktif === 'Aktif');
  const pendingLeaves = leaves.filter((l) => l.status === 'Menunggu');
  const outsideRadiusUnverified = attendance.filter(
    (a) => a.checkInGeofenceStatus === 'Di Luar Radius' && !a.verifiedByAdmin,
  );

  const totalPayrollCash = payroll.reduce((sum, entry) => {
    const emp = employees.find((e) => e.id === entry.employeeId);
    if (!emp) return sum;
    return sum + calculatePayroll(entry, emp, settings).uangTunaiDiterima;
  }, 0);

  const berasCount = activeEmployees.filter((e) => e.riceOption === 'beras').length;

  const myPayrollEntry = payroll.find((p) => p.employeeId === user.id);
  const myEmployee = employees.find((e) => e.id === user.id);
  const myComputed =
    myPayrollEntry && myEmployee
      ? calculatePayroll(myPayrollEntry, myEmployee, settings)
      : null;

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Action Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {settings.namaSit} · {settings.namaYayasan}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 text-balance">
            Selamat Datang, {user.namaLengkap}
          </h2>
          <p className="text-sm text-slate-600">
            {user.jabatan} · Jenjang {user.jenjang} · NIY {user.niy}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('absensi')}
            className="min-h-[44px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <CameraIcon />
            <span>Buka Absensi Hari Ini</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('penggajian')}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isAdmin ? 'Kelola Penggajian' : 'Lihat Slip Gaji'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {isAdmin ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Pegawai Aktif</span>
              <Users className="w-4 h-4 text-teal-700" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {activeEmployees.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {berasCount} pilih Beras Fisik · {activeEmployees.length - berasCount} pilih Uang
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Hadir Hari Ini ({todayStr})</span>
              <CalendarCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {todayAttendance.length} / {activeEmployees.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {todayAttendance.filter((a) => a.checkInStatus === 'Terlambat').length} terlambat ·{' '}
              {outsideRadiusUnverified.length} perlu verifikasi
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Pengajuan Ijin / Sakit</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {pendingLeaves.length} Menunggu
            </p>
            <button
              type="button"
              onClick={() => onNavigate('ijin')}
              className="text-xs font-medium text-teal-700 hover:underline mt-1 cursor-pointer"
            >
              Tinjau pengajuan ijin/sakit
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Total Uang Tunai ({formatPeriodeLabel(periode)})</span>
              <Wallet className="w-4 h-4 text-teal-700" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {formatRupiah(totalPayrollCash)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Alokasi beras: {berasCount * settings.riceKg} Kg
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Status Absensi Hari Ini</span>
              <CheckCircle2 className="w-4 h-4 text-teal-700" />
            </div>
            <p className="text-lg font-bold text-slate-900">
              {myToday?.checkInTime
                ? `Masuk ${myToday.checkInTime} (${myToday.checkInStatus})`
                : 'Belum Absen Masuk'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {myToday?.checkOutTime
                ? `Pulang ${myToday.checkOutTime} (${myToday.checkOutStatus})`
                : 'Belum absen pulang'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Batas Jam Pulang ({user.jenjang})</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {checkoutRule.earliestTime}
            </p>
            <p className="text-xs text-slate-500 mt-1">{checkoutRule.ruleLabel}</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Estimasi Tunai ({formatPeriodeLabel(periode)})</span>
              <FileSpreadsheet className="w-4 h-4 text-teal-700" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {myComputed ? formatRupiah(myComputed.uangTunaiDiterima) : 'Rp 0'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Opsi Beras: {user.riceOption === 'beras' ? `Terima Beras ${settings.riceKg} Kg` : 'Terima Uang'}
            </p>
          </div>
        </div>
      )}

      {/* Two-Column Summary: Today's Attendance & Foundation Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900">
              {isAdmin ? 'Aktivitas Absensi Hari Ini' : 'Riwayat Absensi Terakhir Anda'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('absensi')}
              className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Lihat semua
            </button>
          </div>

          {todayAttendance.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Belum ada catatan absensi untuk hari ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Pegawai</th>
                    <th className="py-2.5 pr-4 font-semibold">Masuk</th>
                    <th className="py-2.5 pr-4 font-semibold">Pulang</th>
                    <th className="py-2.5 font-semibold">Lokasi / Radius</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todayAttendance.slice(0, 6).map((att) => {
                    const emp = employees.find((e) => e.id === att.employeeId);
                    return (
                      <tr key={att.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">
                            {emp?.namaLengkap || att.employeeId}
                          </div>
                          <div className="text-xs text-slate-500">
                            {emp?.jenjang} · {emp?.jabatan}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-xs">
                          <div className="text-slate-900">{att.checkInTime || '-'}</div>
                          <div
                            className={
                              att.checkInStatus === 'Terlambat'
                                ? 'text-amber-700 font-medium'
                                : 'text-emerald-700 font-medium'
                            }
                          >
                            {att.checkInStatus || '-'}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-xs">
                          <div className="text-slate-900">{att.checkOutTime || '-'}</div>
                          {att.checkOutStatus && (
                            <div
                              className={
                                att.checkOutStatus === 'Pulang Cepat'
                                  ? 'text-red-700 font-medium'
                                  : 'text-slate-600'
                              }
                            >
                              {att.checkOutStatus}
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-xs">
                          <div className="text-slate-700 truncate max-w-[180px]">
                            {att.checkInLocationName || '-'}
                          </div>
                          <div
                            className={
                              att.checkInGeofenceStatus === 'Di Luar Radius'
                                ? 'text-red-700 font-medium'
                                : 'text-emerald-700'
                            }
                          >
                            {att.checkInGeofenceStatus} ({att.checkInDistanceMeters ?? 0}m)
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Active Geofence & Checkout Schedule */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 mb-3">Titik Lokasi Absensi</h3>
            <ul className="space-y-3">
              {settings.locations.map((loc) => (
                <li key={loc.id} className="text-xs border-b border-slate-100 pb-2.5 last:border-none">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-900">{loc.nama}</p>
                      <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                        {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)} · Radius {loc.radiusMeter}m
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <h4 className="text-sm font-bold text-slate-900 mb-3">
              Batas Jam Pulang Paling Cepat
            </h4>
            <div className="space-y-2.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="font-medium text-slate-600 mb-1">Senin – Kamis</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                  TKIT {settings.checkoutRules.seninKamis.TKIT} · SDIT{' '}
                  {settings.checkoutRules.seninKamis.SDIT} · SMPIT{' '}
                  {settings.checkoutRules.seninKamis.SMPIT}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="font-medium text-slate-600 mb-1">Hari Jumat</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                  TKIT {settings.checkoutRules.jumat.TKIT} · SDIT{' '}
                  {settings.checkoutRules.jumat.SDIT} · SMPIT{' '}
                  {settings.checkoutRules.jumat.SMPIT}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="font-medium text-slate-600 mb-1">Hari Sabtu</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                  TKIT {settings.checkoutRules.sabtu.TKIT} · SDIT{' '}
                  {settings.checkoutRules.sabtu.SDIT} · SMPIT{' '}
                  {settings.checkoutRules.sabtu.SMPIT}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function CameraIcon() {
  return (
    <svg
      className="w-4 h-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}
