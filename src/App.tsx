import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  ClipboardCheck,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { AttendanceView } from './components/AttendanceView';
import { DashboardView, type ActiveTab } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { GoogleSheetsView } from './components/GoogleSheetsView';
import { LeaveView } from './components/LeaveView';
import { LoginView } from './components/LoginView';
import { PayrollView } from './components/PayrollView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { DEFAULT_LOGO_PATH, INITIAL_SETTINGS } from './shared/seedData';
import type {
  AttendanceRecord,
  AuthUser,
  Employee,
  FoundationSettings,
  LeaveRequest,
  PayrollEntry,
} from './shared/types';
import { apiRequest, setAuthToken } from './utils/api';
import { clearCachedAccessToken } from './utils/googleAuth';

function getCurrentWitaPeriod(): string {
  const wita = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return wita.toISOString().slice(0, 7);
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [publicFoundation, setPublicFoundation] = useState({
    namaYayasan: INITIAL_SETTINGS.namaYayasan,
    namaSit: INITIAL_SETTINGS.namaSit,
    alamatLengkap: INITIAL_SETTINGS.alamatLengkap,
    logoDataUrl: DEFAULT_LOGO_PATH,
  });

  const [settings, setSettings] = useState<FoundationSettings>(INITIAL_SETTINGS);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payroll, setPayroll] = useState<PayrollEntry[]>([]);
  const [periode, setPeriode] = useState<string>(getCurrentWitaPeriod);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    apiRequest<{
      namaYayasan: string;
      namaSit: string;
      alamatLengkap: string;
      logoDataUrl: string;
    }>('/api/public/foundation')
      .then((res) => {
        if (res && typeof res === 'object' && typeof res.namaSit === 'string') {
          setPublicFoundation(res);
        }
      })
      .catch(() => {
        // Fallback to defaults if initial request fails
      });
  }, []);

  const loadAllData = useCallback(
    async (targetPeriod?: string) => {
      if (!user) return;
      const p = targetPeriod || periode;
      setLoadingData(true);
      try {
        const [setRes, empRes, attRes, lvRes, payRes] = await Promise.all([
          apiRequest<{ settings: FoundationSettings }>('/api/settings'),
          apiRequest<{ employees: Employee[] }>('/api/employees'),
          apiRequest<{ attendance: AttendanceRecord[] }>('/api/attendance'),
          apiRequest<{ leaves: LeaveRequest[] }>('/api/leaves'),
          apiRequest<{ payroll: PayrollEntry[] }>(
            `/api/payroll?periode=${encodeURIComponent(p)}`,
          ),
        ]);
        setSettings(setRes.settings);
        setPublicFoundation({
          namaYayasan: setRes.settings.namaYayasan,
          namaSit: setRes.settings.namaSit,
          alamatLengkap: setRes.settings.alamatLengkap,
          logoDataUrl: setRes.settings.logoDataUrl,
        });
        setEmployees(empRes.employees);
        setAttendance(attRes.attendance);
        setLeaves(lvRes.leaves);
        setPayroll(payRes.payroll);
      } finally {
        setLoadingData(false);
      }
    },
    [user, periode],
  );

  useEffect(() => {
    if (user) {
      loadAllData();
    }
  }, [user, loadAllData]);

  const handleLogout = () => {
    setAuthToken(null);
    clearCachedAccessToken();
    setUser(null);
    setActiveTab('dashboard');
    setMobileMenuOpen(false);
  };

  if (!user) {
    return (
      <LoginView
        foundation={publicFoundation}
        onLoginSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveTab(loggedInUser.role === 'admin' ? 'dashboard' : 'absensi');
        }}
      />
    );
  }

  const isAdmin = user.role === 'admin';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }> = [
    {
      id: 'dashboard',
      label: 'Ringkasan',
      shortLabel: 'Beranda',
      icon: LayoutDashboard,
    },
    {
      id: 'absensi',
      label: 'Absensi & Selfie',
      shortLabel: 'Absensi',
      icon: CalendarClock,
    },
    {
      id: 'ijin',
      label: 'Ijin & Sakit',
      shortLabel: 'Ijin',
      icon: ClipboardCheck,
    },
    {
      id: 'pegawai',
      label: 'Data Pegawai',
      shortLabel: 'Pegawai',
      icon: Users,
      adminOnly: true,
    },
    {
      id: 'penggajian',
      label: isAdmin ? 'Penggajian & Slip' : 'Slip Gaji Saya',
      shortLabel: 'Gaji',
      icon: FileSpreadsheet,
    },
    {
      id: 'sheets',
      label: 'Google Sheets',
      shortLabel: 'Sheets',
      icon: Table2,
    },
    {
      id: 'pengaturan',
      label: 'Pengaturan Yayasan',
      shortLabel: 'Setelan',
      icon: Settings,
      adminOnly: true,
    },
    {
      id: 'profil',
      label: 'Profil & Password',
      shortLabel: 'Profil',
      icon: KeyRound,
    },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);
  const mobileBottomIds: ActiveTab[] = ['dashboard', 'absensi', 'ijin', 'penggajian'];
  const mobileBottomItems = visibleNavItems.filter((item) =>
    mobileBottomIds.includes(item.id),
  );

  const activeTitle =
    visibleNavItems.find((n) => n.id === activeTab)?.label || 'SIMGAJI & ABSENSI';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 no-print">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 p-1 bg-white shrink-0 flex items-center justify-center overflow-hidden">
            {settings.logoDataUrl && (
              <img
                src={settings.logoDataUrl}
                alt={`Logo ${settings.namaSit}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-teal-800 truncate">{settings.namaYayasan}</p>
            <p className="text-xs font-semibold text-slate-900 truncate">{settings.namaSit}</p>
          </div>
        </div>

        <nav aria-label="Menu Utama" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">{user.namaLengkap}</p>
            <p className="text-slate-500 truncate">
              {user.role === 'admin' ? 'Admin / Bendahara' : `${user.jenjang} · Pegawai`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {loadingData && (
              <span className="text-xs text-slate-500 hidden sm:inline">Memuat data...</span>
            )}
            <span className="hidden sm:inline text-xs text-slate-600 font-medium truncate max-w-[200px]">
              {user.namaLengkap}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 top-14 z-40 bg-slate-900/40 backdrop-blur-xs no-print">
            <div className="bg-white border-b border-slate-200 p-4 space-y-1 shadow-lg">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 cursor-pointer ${
                      active
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              user={user}
              employees={employees}
              attendance={attendance}
              leaves={leaves}
              payroll={payroll}
              settings={settings}
              periode={periode}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'absensi' && (
            <AttendanceView
              user={user}
              employees={employees}
              attendance={attendance}
              settings={settings}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'ijin' && (
            <LeaveView
              user={user}
              employees={employees}
              leaves={leaves}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'pegawai' && isAdmin && (
            <EmployeesView
              employees={employees}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'penggajian' && (
            <PayrollView
              user={user}
              employees={employees}
              payroll={payroll}
              settings={settings}
              periode={periode}
              onChangePeriode={(nextPeriod) => {
                setPeriode(nextPeriod);
                loadAllData(nextPeriod);
              }}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'sheets' && (
            <GoogleSheetsView
              user={user}
              employees={employees}
              attendance={attendance}
              payroll={payroll}
              settings={settings}
              periode={periode}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'pengaturan' && isAdmin && (
            <SettingsView
              settings={settings}
              onRefreshData={() => loadAllData()}
            />
          )}

          {activeTab === 'profil' && <ProfileView user={user} />}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Nav (<= 60px height, <15% viewport) */}
      <nav
        aria-label="Navigasi Bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 h-[60px] no-print"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-teal-700 font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
