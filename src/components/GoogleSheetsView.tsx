import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatPeriodeLabel } from '../shared/payrollLogic';
import {
  buildAttendanceSheetRows,
  buildEmployeeSheetRows,
  buildPayrollSheetRows,
  extractSpreadsheetId,
  parseEmployeeRowsFromSheet,
  type ParsedSheetEmployeeRow,
} from '../shared/sheetsTransform';
import type {
  AttendanceRecord,
  AuthUser,
  Employee,
  FoundationSettings,
  PayrollEntry,
} from '../shared/types';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../utils/googleAuth';
import {
  createSpreadsheetWithTabs,
  getSpreadsheetMetadata,
  isSafeHttpsUrl,
  listDriveSpreadsheets,
  readSheetValues,
  trashDriveSpreadsheet,
  writeSheetValues,
  type DriveSpreadsheetFile,
  type SpreadsheetMetadata,
} from '../utils/googleSheetsApi';

interface GoogleSheetsViewProps {
  user: AuthUser;
  employees: Employee[];
  attendance: AttendanceRecord[];
  payroll: PayrollEntry[];
  settings: FoundationSettings;
  periode: string;
  onRefreshData: () => Promise<void>;
}

type SyncDataset = 'payroll' | 'employees' | 'attendance';

interface PendingMutationConfirm {
  kind: 'overwrite_tab' | 'trash_file';
  title: string;
  description: string;
  confirmLabel: string;
  spreadsheetId: string;
  spreadsheetName: string;
  sheetTitle?: string;
  dataset?: SyncDataset;
  rowCount?: number;
}

export const GoogleSheetsView: React.FC<GoogleSheetsViewProps> = ({
  user,
  employees,
  attendance,
  payroll,
  settings,
  periode,
  onRefreshData,
}) => {
  const isAdmin = user.role === 'admin';

  // Google Workspace Auth state
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Drive & Spreadsheet Explorer
  const [files, setFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [urlInput, setUrlInput] = useState('');

  // Selected Spreadsheet & Tab Preview
  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [activeSheetTitle, setActiveSheetTitle] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<unknown[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Import from Sheet preview
  const [importPreview, setImportPreview] = useState<ParsedSheetEmployeeRow[] | null>(null);

  // Mandatory explicit confirmation modal for destructive/mutating Workspace calls
  const [pendingConfirm, setPendingConfirm] = useState<PendingMutationConfirm | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const scopedEmployees = useMemo(
    () => (isAdmin ? employees : employees.filter((e) => e.id === user.id)),
    [employees, isAdmin, user.id],
  );
  const scopedAttendance = useMemo(
    () => (isAdmin ? attendance : attendance.filter((a) => a.employeeId === user.id)),
    [attendance, isAdmin, user.id],
  );

  const loadDriveFiles = useCallback(async (tokenOverride?: string, query = '') => {
    const token = tokenOverride || (await getGoogleAccessToken());
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingFiles(true);
    try {
      const list = await listDriveSpreadsheets(token, query);
      setFiles(list);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        clearCachedAccessToken();
        setNeedsAuth(true);
      }
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar Google Sheets.',
      });
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (fbUser, token) => {
        setGoogleUser(fbUser);
        setNeedsAuth(false);
        loadDriveFiles(token);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
      },
    );
    return unsubscribe;
  }, [loadDriveFiles]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setFeedback(null);
    try {
      const res = await googleSignIn();
      setGoogleUser(res.user);
      setNeedsAuth(false);
      await loadDriveFiles(res.accessToken, fileSearch);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal masuk ke akun Google. Pastikan popup diizinkan browser.',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setNeedsAuth(true);
    setFiles([]);
    setSelectedMeta(null);
    setSheetRows([]);
    setImportPreview(null);
  };

  const openSheetTab = useCallback(
    async (spreadsheetId: string, sheetTitle: string, tokenOverride?: string) => {
      const token = tokenOverride || (await getGoogleAccessToken());
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setLoadingSheet(true);
      setImportPreview(null);
      try {
        const values = await readSheetValues(token, spreadsheetId, sheetTitle);
        setActiveSheetTitle(sheetTitle);
        setSheetRows(values);
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 401 || status === 403) {
          clearCachedAccessToken();
          setNeedsAuth(true);
        }
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Gagal membaca isi tab spreadsheet.',
        });
      } finally {
        setLoadingSheet(false);
      }
    },
    [],
  );

  const handleOpenSpreadsheet = async (spreadsheetId: string) => {
    const token = await getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingSheet(true);
    setFeedback(null);
    setImportPreview(null);
    try {
      const meta = await getSpreadsheetMetadata(token, spreadsheetId);
      setSelectedMeta(meta);
      const firstTitle = meta.sheets[0]?.title || '';
      if (firstTitle) {
        await openSheetTab(meta.spreadsheetId, firstTitle, token);
      } else {
        setActiveSheetTitle('');
        setSheetRows([]);
      }
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        clearCachedAccessToken();
        setNeedsAuth(true);
      }
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuka spreadsheet.',
      });
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleOpenByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setFeedback({
        type: 'error',
        text: 'URL atau ID Google Spreadsheet tidak valid.',
      });
      return;
    }
    await handleOpenSpreadsheet(id);
  };

  const getDatasetRows = (dataset: SyncDataset): (string | number)[][] => {
    if (dataset === 'payroll') {
      return buildPayrollSheetRows(scopedEmployees, payroll, settings, periode);
    }
    if (dataset === 'employees') {
      return buildEmployeeSheetRows(scopedEmployees);
    }
    return buildAttendanceSheetRows(scopedEmployees, scopedAttendance, periode);
  };

  const handleCreateFoundationWorkbook = async () => {
    const token = await getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    try {
      const periodLabel = formatPeriodeLabel(periode);
      const title = `${isAdmin ? 'SIMGAJI' : 'Slip_Absensi'} - ${settings.namaSit} (${periodLabel})`;
      const tabs: Array<{ title: string; values: (string | number)[][] }> = [
        {
          title: `Rekap Gaji ${periode}`,
          values: getDatasetRows('payroll'),
        },
        {
          title: `Rekap Absensi ${periode}`,
          values: getDatasetRows('attendance'),
        },
      ];
      if (isAdmin) {
        tabs.splice(1, 0, {
          title: 'Data Pegawai',
          values: getDatasetRows('employees'),
        });
      }

      const created = await createSpreadsheetWithTabs(token, title, tabs);
      setFeedback({
        type: 'success',
        text: `Spreadsheet baru "${title}" berhasil dibuat di Google Drive Anda.`,
      });
      await loadDriveFiles(token, fileSearch);
      await handleOpenSpreadsheet(created.spreadsheetId);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat spreadsheet baru.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const requestOverwriteTab = (dataset: SyncDataset) => {
    if (!selectedMeta || !activeSheetTitle) return;
    const rows = getDatasetRows(dataset);
    const labelMap: Record<SyncDataset, string> = {
      payroll: `Rekap Gaji (${formatPeriodeLabel(periode)})`,
      employees: 'Master Data Pegawai',
      attendance: `Rekap Absensi (${formatPeriodeLabel(periode)})`,
    };
    setPendingConfirm({
      kind: 'overwrite_tab',
      title: `Timpa Isi Tab "${activeSheetTitle}"?`,
      description: `Seluruh data pada tab "${activeSheetTitle}" di spreadsheet "${selectedMeta.title}" akan diganti dengan ${rows.length} baris data ${labelMap[dataset]}. Tindakan ini tidak dapat dibatalkan otomatis.`,
      confirmLabel: 'Ya, Timpa & Sinkronkan',
      spreadsheetId: selectedMeta.spreadsheetId,
      spreadsheetName: selectedMeta.title,
      sheetTitle: activeSheetTitle,
      dataset,
      rowCount: rows.length,
    });
  };

  const requestTrashFile = (file: DriveSpreadsheetFile) => {
    setPendingConfirm({
      kind: 'trash_file',
      title: `Pindahkan "${file.name}" ke Sampah?`,
      description: `File spreadsheet "${file.name}" di Google Drive Anda akan dipindahkan ke folder Sampah (Trash).`,
      confirmLabel: 'Ya, Pindahkan ke Sampah',
      spreadsheetId: file.id,
      spreadsheetName: file.name,
    });
  };

  const handleConfirmMutation = async () => {
    if (!pendingConfirm) return;
    const token = await getGoogleAccessToken();
    if (!token) {
      setPendingConfirm(null);
      setNeedsAuth(true);
      return;
    }

    setBusyAction(true);
    setFeedback(null);
    try {
      if (pendingConfirm.kind === 'overwrite_tab' && pendingConfirm.sheetTitle && pendingConfirm.dataset) {
        const rows = getDatasetRows(pendingConfirm.dataset);
        const result = await writeSheetValues(
          token,
          pendingConfirm.spreadsheetId,
          pendingConfirm.sheetTitle,
          rows,
        );
        setFeedback({
          type: 'success',
          text: `Berhasil menulis ${result.updatedRows} baris ke tab "${pendingConfirm.sheetTitle}".`,
        });
        await openSheetTab(pendingConfirm.spreadsheetId, pendingConfirm.sheetTitle, token);
      } else if (pendingConfirm.kind === 'trash_file') {
        await trashDriveSpreadsheet(token, pendingConfirm.spreadsheetId);
        if (selectedMeta?.spreadsheetId === pendingConfirm.spreadsheetId) {
          setSelectedMeta(null);
          setSheetRows([]);
        }
        setFeedback({
          type: 'success',
          text: `Spreadsheet "${pendingConfirm.spreadsheetName}" dipindahkan ke Sampah Google Drive.`,
        });
        await loadDriveFiles(token, fileSearch);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Operasi Google Sheets gagal.',
      });
    } finally {
      setBusyAction(false);
      setPendingConfirm(null);
    }
  };

  const handleParseImportFromSheet = () => {
    if (!isAdmin || sheetRows.length === 0) return;
    const existingPhones = new Set(employees.map((e) => e.noHp));
    const parsed = parseEmployeeRowsFromSheet(sheetRows, existingPhones);
    setImportPreview(parsed);
  };

  const handleCommitImportFromSheet = async () => {
    if (!isAdmin || !importPreview) return;
    const valid = importPreview.filter((r) => !r.error);
    if (valid.length === 0) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ importedCount: number; skippedCount: number }>(
        '/api/employees/import',
        {
          method: 'POST',
          body: JSON.stringify({ rows: valid }),
        },
      );
      await onRefreshData();
      setImportPreview(null);
      setFeedback({
        type: 'success',
        text: `Berhasil mengimpor ${res.importedCount} pegawai dari Google Sheets (${res.skippedCount} dilewati).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan hasil import pegawai.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Google Auth Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>Integrasi Google Sheets &amp; Drive Yayasan</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAdmin
              ? 'Ekspor rekap gaji, absensi, dan data pegawai langsung ke Google Sheets atau impor pegawai dari spreadsheet Drive.'
              : 'Lihat atau simpan rekap gaji dan absensi pribadi Anda ke Google Sheets pribadi.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {needsAuth ? (
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs flex items-center gap-3 text-sm font-medium text-slate-800 cursor-pointer disabled:opacity-60"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper flex items-center gap-2.5">
                <div className="gsi-material-button-icon w-5 h-5 shrink-0">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
                </span>
                <span className="sr-only">Sign in with Google</span>
              </div>
            </button>
          ) : (
            <>
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                <span className="text-emerald-800 font-semibold block">
                  Terhubung: {googleUser?.displayName || 'Akun Google'}
                </span>
                <span className="text-emerald-700 font-mono">
                  {googleUser?.email || ''}
                </span>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleCreateFoundationWorkbook}
                className="min-h-[42px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Spreadsheet Baru</span>
              </button>
              <button
                type="button"
                onClick={handleGoogleLogout}
                className="min-h-[42px] px-3 py-2 bg-white hover:bg-red-50 border border-slate-300 text-red-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Putuskan</span>
              </button>
            </>
          )}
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

      {needsAuth ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-slate-900">
              Hubungkan Akun Google Anda untuk Membuka Google Sheets
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setelah masuk dengan Google, Anda dapat memilih file Google Sheets dari Google Drive,
              meninjau isi setiap tab, membuat spreadsheet rekap gaji &amp; absensi baru, serta
              mengimpor atau memperbarui data dengan konfirmasi eksplisit.
            </p>
          </div>
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button min-h-[44px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs inline-flex items-center gap-3 text-sm font-medium text-slate-800 cursor-pointer"
            >
              <div className="gsi-material-button-icon w-5 h-5 shrink-0">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left Panel: Drive Spreadsheets + Direct URL */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-teal-700" />
                <span>Spreadsheet di Google Drive</span>
              </h3>
              <button
                type="button"
                onClick={() => loadDriveFiles(undefined, fileSearch)}
                disabled={loadingFiles}
                className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
            </div>

            {/* Open by URL / ID */}
            <form onSubmit={handleOpenByUrl} className="flex gap-2">
              <input
                type="text"
                aria-label="URL atau ID Spreadsheet"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Tempel link / ID Google Sheet..."
                className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="min-h-[38px] px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Buka
              </button>
            </form>

            {/* Filter Drive Files */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari file spreadsheet"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    loadDriveFiles(undefined, fileSearch);
                  }
                }}
                placeholder="Cari nama file di Drive..."
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto border border-slate-200 rounded-lg">
              {loadingFiles ? (
                <p className="p-4 text-xs text-slate-500 text-center">Memuat daftar Drive...</p>
              ) : files.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  Belum ada file Google Sheets yang ditemukan. Klik &quot;Buat Spreadsheet Baru&quot; untuk memulai.
                </p>
              ) : (
                files.map((file) => {
                  const isActive = selectedMeta?.spreadsheetId === file.id;
                  return (
                    <div
                      key={file.id}
                      className={`p-3 flex items-center justify-between gap-2 text-xs ${
                        isActive ? 'bg-teal-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSpreadsheet(file.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="font-semibold text-slate-900 truncate">{file.name}</p>
                        {file.modifiedTime && (
                          <p className="text-[11px] text-slate-500 font-mono">
                            {new Date(file.modifiedTime).toLocaleDateString('id-ID')}
                          </p>
                        )}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {isSafeHttpsUrl(file.webViewLink) && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Buka ${file.name} di Google Sheets`}
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-500 hover:text-teal-700 rounded-md hover:bg-white"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          aria-label={`Hapus ${file.name}`}
                          onClick={() => requestTrashFile(file)}
                          className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Selected Spreadsheet Tabs, Preview & Sync */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {!selectedMeta ? (
              <div className="py-16 text-center space-y-2 text-xs text-slate-500">
                <Table2 className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="font-semibold text-slate-700">
                  Pilih salah satu Google Sheet di sebelah kiri untuk melihat tab &amp; data.
                </p>
                <p>
                  Atau klik &quot;Buat Spreadsheet Baru&quot; untuk langsung mengirim rekap gaji &amp;
                  absensi ke file baru.
                </p>
              </div>
            ) : (
              <>
                {/* Spreadsheet Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {selectedMeta.title}
                    </h3>
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      ID: {selectedMeta.spreadsheetId}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isSafeHttpsUrl(selectedMeta.spreadsheetUrl) && (
                      <a
                        href={selectedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Buka di Google Sheets</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Sheet Tab Selector */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                    {selectedMeta.sheets.map((tab) => (
                      <button
                        key={tab.sheetId}
                        type="button"
                        onClick={() => openSheetTab(selectedMeta.spreadsheetId, tab.title)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                          activeSheetTitle === tab.title
                            ? 'bg-white text-teal-800 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.title}
                      </button>
                    ))}
                  </div>

                  {/* Sync Actions on Active Tab */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction || !activeSheetTitle}
                      onClick={() => requestOverwriteTab('payroll')}
                      className="min-h-[36px] px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Tulis Rekap Gaji</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction || !activeSheetTitle}
                      onClick={() => requestOverwriteTab('attendance')}
                      className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-teal-700" />
                      <span>Tulis Absensi</span>
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction || !activeSheetTitle}
                          onClick={() => requestOverwriteTab('employees')}
                          className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-teal-700" />
                          <span>Tulis Pegawai</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction || sheetRows.length < 2}
                          onClick={handleParseImportFromSheet}
                          className="min-h-[36px] px-3 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Impor Pegawai dari Tab</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Sheet Import Preview */}
                {importPreview && (
                  <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">
                        Preview Impor Pegawai ({importPreview.filter((r) => !r.error).length} valid ·{' '}
                        {importPreview.filter((r) => r.error).length} dilewati)
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setImportPreview(null)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyAction || importPreview.filter((r) => !r.error).length === 0
                          }
                          onClick={handleCommitImportFromSheet}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                        >
                          Simpan {importPreview.filter((r) => !r.error).length} Pegawai Valid
                        </button>
                      </div>
                    </div>
                    <div className="max-h-48 overflow-auto bg-white border border-slate-200 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="p-2">Baris</th>
                            <th className="p-2">Nama</th>
                            <th className="p-2">No. HP</th>
                            <th className="p-2">Jenjang</th>
                            <th className="p-2">TMT / Masa Kerja</th>
                            <th className="p-2">Validasi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {importPreview.map((row) => (
                            <tr key={row.rowNumber}>
                              <td className="p-2 font-mono">{row.rowNumber}</td>
                              <td className="p-2 font-medium">{row.namaLengkap || '-'}</td>
                              <td className="p-2 font-mono">{row.noHp || '-'}</td>
                              <td className="p-2">{row.jenjang}</td>
                              <td className="p-2 font-mono">
                                {row.tmt} ({row.masaKerja})
                              </td>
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
                  </div>
                )}

                {/* Sheet Data Grid Preview */}
                <div className="border border-slate-200 rounded-lg overflow-auto max-h-[440px]">
                  {loadingSheet ? (
                    <p className="p-6 text-xs text-slate-500 text-center">
                      Membaca data tab &quot;{activeSheetTitle}&quot;...
                    </p>
                  ) : sheetRows.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">
                      Tab &quot;{activeSheetTitle}&quot; masih kosong. Gunakan tombol &quot;Tulis ...&quot; di
                      atas untuk mengisi data SIMGAJI ke tab ini.
                    </p>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="px-2.5 py-2 font-mono text-slate-400 w-10">#</th>
                          {sheetRows[0].map((cell, colIdx) => (
                            <th
                              key={colIdx}
                              className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap"
                            >
                              {String(cell ?? '') || `Kolom ${colIdx + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sheetRows.slice(1).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50">
                            <td className="px-2.5 py-2 font-mono text-slate-400">{rIdx + 2}</td>
                            {sheetRows[0].map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[260px] truncate"
                              >
                                {String(row[cIdx] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Dialog for Mutating / Destructive Google Sheets & Drive Operations */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pendingConfirm.title}
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">{pendingConfirm.title}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {pendingConfirm.description}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setPendingConfirm(null)}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleConfirmMutation}
                className={`min-h-[40px] px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                  pendingConfirm.kind === 'trash_file'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                {busyAction ? 'Memproses...' : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
