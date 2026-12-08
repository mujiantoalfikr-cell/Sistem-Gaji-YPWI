import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  buildWhatsAppSlipMessage,
  calculateMasaKerja,
  calculatePayroll,
  evaluateGeofence,
  getEarliestCheckoutTime,
  isEarlyCheckout,
  isLateCheckIn,
  normalizePhoneNumber,
  toInternationalWaPhone,
  validateLiveSelfiePayload,
} from './shared/payrollLogic.ts';
import {
  buildInitialAttendance,
  buildInitialLeaves,
  buildInitialPayroll,
  INITIAL_EMPLOYEES,
  INITIAL_SETTINGS,
} from './shared/seedData.ts';
import type {
  AttendanceRecord,
  AuthUser,
  Employee,
  FoundationSettings,
  LeaveRequest,
  PayrollEntry,
  WhatsAppLogItem,
} from './shared/types.ts';

interface StoredUserAccount extends Employee {
  passwordHash: string;
}

interface DatabaseSchema {
  employees: StoredUserAccount[];
  settings: FoundationSettings;
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  payroll: PayrollEntry[];
  whatsappLogs: WhatsAppLogItem[];
  serverSecrets: {
    waToken: string;
  };
}

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'simgaji-data')
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'simgaji-db.json');

const KV_URL = (
  process.env.KV_REST_API_URL ||
  process.env.UPSTASH_REDIS_REST_URL ||
  ''
).trim();
const KV_TOKEN = (
  process.env.KV_REST_API_TOKEN ||
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  ''
).trim();
const KV_KEY = 'simgaji:db:v1';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

if (IS_VERCEL && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 16)) {
  console.warn(
    '[SIMGAJI] SESSION_SECRET belum diset di Environment Variables Vercel. Set SESSION_SECRET (>= 16 karakter) agar sesi login tetap konsisten antar serverless invocation.',
  );
}

function getTodayWitaDate(): string {
  const now = new Date();
  const wita = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return wita.toISOString().slice(0, 10);
}

function getCurrentWitaTimeParts(): {
  tanggal: string;
  hhmmss: string;
  hhmm: string;
  dayOfWeek: number;
} {
  const now = new Date();
  const wita = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const iso = wita.toISOString();
  return {
    tanggal: iso.slice(0, 10),
    hhmmss: iso.slice(11, 19),
    hhmm: iso.slice(11, 16),
    dayOfWeek: wita.getUTCDay(),
  };
}

function getDefaultPeriod(): string {
  return getTodayWitaDate().slice(0, 7);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload: { id: string; role: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { id: string; role: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      id: string;
      role: string;
      exp: number;
    };
    if (!parsed.id || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function stripPassword(emp: StoredUserAccount): Employee {
  const { passwordHash: _removed, ...rest } = emp;
  return {
    ...rest,
    masaKerja: calculateMasaKerja(rest.tmt),
  };
}

function sanitizeSettingsForClient(db: DatabaseSchema): FoundationSettings {
  const token = db.serverSecrets?.waToken || '';
  return {
    ...db.settings,
    waConfig: {
      ...db.settings.waConfig,
      hasToken: token.length > 0,
      tokenPreview: token.length > 4 ? `••••${token.slice(-4)}` : token ? '••••' : '',
    },
  };
}

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function createInitialDb(): DatabaseSchema {
  const todayStr = getTodayWitaDate();
  const period = todayStr.slice(0, 7);
  const defaultDemoPass = process.env.INITIAL_DEFAULT_PASSWORD || '123456';
  const employees: StoredUserAccount[] = INITIAL_EMPLOYEES.map((emp) => ({
    ...emp,
    noHp: normalizePhoneNumber(emp.noHp),
    passwordHash: hashPassword(defaultDemoPass),
  }));

  return {
    employees,
    settings: INITIAL_SETTINGS,
    attendance: buildInitialAttendance(todayStr),
    leaves: buildInitialLeaves(todayStr),
    payroll: buildInitialPayroll(period),
    whatsappLogs: [],
    serverSecrets: {
      waToken: '',
    },
  };
}

function loadLocalDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = createInitialDb();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    if (!parsed.employees || !parsed.settings) {
      throw new Error('Invalid DB structure');
    }
    parsed.settings = {
      ...INITIAL_SETTINGS,
      ...parsed.settings,
    };
    return parsed;
  } catch {
    const initial = createInitialDb();
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    } catch {
      // Fall back to in-memory seed if filesystem is unavailable
    }
    return initial;
  }
}

function saveLocalDb(db: DatabaseSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch {
    // Ignore filesystem errors if running in constrained read-only environment
  }
}

async function loadFromKv(): Promise<DatabaseSchema | null> {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const resp = await fetch(`${KV_URL.replace(/\/$/, '')}/get/${encodeURIComponent(KV_KEY)}`, {
      headers: { Authorization: `Bearer ${KV_TOKEN}` },
    });
    if (!resp.ok) return null;
    const payload = (await resp.json()) as { result?: string | null };
    if (!payload.result) return null;
    const parsed = JSON.parse(payload.result) as DatabaseSchema;
    if (!parsed.employees || !parsed.settings) return null;
    parsed.settings = {
      ...INITIAL_SETTINGS,
      ...parsed.settings,
    };
    return parsed;
  } catch {
    return null;
  }
}

async function saveToKv(db: DatabaseSchema): Promise<void> {
  if (!KV_URL || !KV_TOKEN) return;
  try {
    const resp = await fetch(`${KV_URL.replace(/\/$/, '')}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KV_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', KV_KEY, JSON.stringify(db)]),
    });
    if (!resp.ok) {
      console.error(`[SIMGAJI] KV SET HTTP ${resp.status}`);
    }
  } catch (err) {
    console.error('[SIMGAJI] Gagal menyimpan state ke KV:', err);
  }
}

export function createApiApp(): Express {
  let db = loadLocalDb();
  let kvHydrated = !(KV_URL && KV_TOKEN);
  let kvHydratePromise: Promise<void> | null = null;

  const ensureDbReady = async (): Promise<void> => {
    if (kvHydrated) return;
    if (!kvHydratePromise) {
      kvHydratePromise = (async () => {
        try {
          const remote = await loadFromKv();
          if (remote) {
            db = remote;
          } else {
            await saveToKv(db);
          }
        } catch (err) {
          console.error('[SIMGAJI] Gagal hidrasi KV saat cold start:', err);
        } finally {
          kvHydrated = true;
        }
      })();
    }
    await kvHydratePromise;
  };

  const persistDb = async (data: DatabaseSchema): Promise<void> => {
    saveLocalDb(data);
    if (KV_URL && KV_TOKEN) {
      await saveToKv(data);
    }
  };

  function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk kembali.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Token sesi tidak valid atau telah kedaluwarsa.' });
      return;
    }
    const account = db.employees.find((e) => e.id === payload.id);
    if (!account || account.statusAktif !== 'Aktif') {
      res.status(401).json({ error: 'Akun pegawai tidak aktif atau tidak ditemukan.' });
      return;
    }
    req.user = {
      id: account.id,
      noHp: account.noHp,
      namaLengkap: account.namaLengkap,
      niy: account.niy,
      role: account.role,
      jenjang: account.jenjang,
      jabatan: account.jabatan,
      riceOption: account.riceOption,
    };
    next();
  }

  function requireAdmin(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void {
    if (!req.user || req.user.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Khusus Admin / Bendahara Yayasan.' });
      return;
    }
    next();
  }

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', async (_req, _res, next) => {
    await ensureDbReady();
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-server',
      persistentKv: Boolean(KV_URL && KV_TOKEN),
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/public/foundation', (_req, res) => {
    res.json({
      namaYayasan: db.settings.namaYayasan,
      namaSit: db.settings.namaSit,
      alamatLengkap: db.settings.alamatLengkap,
      kontakYayasan: db.settings.kontakYayasan || '',
      logoDataUrl: db.settings.logoDataUrl,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { noHp, password } = req.body as { noHp?: string; password?: string };
    const normalizedPhone = normalizePhoneNumber(String(noHp || ''));
    if (!normalizedPhone || !password) {
      res.status(400).json({ error: 'Nomor HP dan password wajib diisi.' });
      return;
    }
    const account = db.employees.find((e) => e.noHp === normalizedPhone);
    if (!account || !verifyPassword(String(password), account.passwordHash)) {
      res.status(401).json({ error: 'Nomor HP atau password salah.' });
      return;
    }
    if (account.statusAktif !== 'Aktif') {
      res.status(403).json({ error: 'Akun Anda sedang berstatus Nonaktif. Hubungi Admin.' });
      return;
    }
    const token = signToken({
      id: account.id,
      role: account.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    const user: AuthUser = {
      id: account.id,
      noHp: account.noHp,
      namaLengkap: account.namaLengkap,
      niy: account.niy,
      role: account.role,
      jenjang: account.jenjang,
      jabatan: account.jabatan,
      riceOption: account.riceOption,
    };
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { oldPassword, newPassword } = req.body as {
      oldPassword?: string;
      newPassword?: string;
    };
    if (!oldPassword || !newPassword || newPassword.length < 6) {
      res.status(400).json({
        error: 'Password lama wajib diisi dan password baru minimal 6 karakter.',
      });
      return;
    }
    const idx = db.employees.findIndex((e) => e.id === req.user!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    if (!verifyPassword(String(oldPassword), db.employees[idx].passwordHash)) {
      res.status(400).json({ error: 'Password lama tidak sesuai.' });
      return;
    }
    db.employees[idx].passwordHash = hashPassword(String(newPassword));
    await persistDb(db);
    res.json({ ok: true, message: 'Password berhasil diperbarui.' });
  });

  // Settings
  app.get('/api/settings', requireAuth, (_req, res) => {
    res.json({ settings: sanitizeSettingsForClient(db) });
  });

  app.put('/api/settings', requireAuth, requireAdmin, async (req, res) => {
    const incoming = req.body as Partial<FoundationSettings> & {
      waTokenInput?: string;
    };

    const nextSettings: FoundationSettings = {
      ...db.settings,
      namaYayasan:
        typeof incoming.namaYayasan === 'string' && incoming.namaYayasan.trim()
          ? incoming.namaYayasan.trim()
          : db.settings.namaYayasan,
      namaSit:
        typeof incoming.namaSit === 'string' && incoming.namaSit.trim()
          ? incoming.namaSit.trim()
          : db.settings.namaSit,
      alamatLengkap:
        typeof incoming.alamatLengkap === 'string'
          ? incoming.alamatLengkap.trim()
          : db.settings.alamatLengkap,
      kontakYayasan:
        typeof incoming.kontakYayasan === 'string'
          ? incoming.kontakYayasan.trim()
          : db.settings.kontakYayasan,
      kotaCetak:
        typeof incoming.kotaCetak === 'string' && incoming.kotaCetak.trim()
          ? incoming.kotaCetak.trim()
          : db.settings.kotaCetak,
      namaPenandatangan:
        typeof incoming.namaPenandatangan === 'string' && incoming.namaPenandatangan.trim()
          ? incoming.namaPenandatangan.trim()
          : db.settings.namaPenandatangan,
      jabatanPenandatangan:
        typeof incoming.jabatanPenandatangan === 'string' &&
        incoming.jabatanPenandatangan.trim()
          ? incoming.jabatanPenandatangan.trim()
          : db.settings.jabatanPenandatangan,
      logoDataUrl:
        typeof incoming.logoDataUrl === 'string' && incoming.logoDataUrl.trim()
          ? incoming.logoDataUrl.trim()
          : db.settings.logoDataUrl,
      kopSuratDataUrl:
        typeof incoming.kopSuratDataUrl === 'string'
          ? incoming.kopSuratDataUrl.trim()
          : db.settings.kopSuratDataUrl,
      riceKg:
        typeof incoming.riceKg === 'number' && incoming.riceKg >= 0
          ? incoming.riceKg
          : db.settings.riceKg,
      ricePricePerKg:
        typeof incoming.ricePricePerKg === 'number' && incoming.ricePricePerKg >= 0
          ? incoming.ricePricePerKg
          : db.settings.ricePricePerKg,
      outsideRadiusPolicy:
        incoming.outsideRadiusPolicy === 'block' || incoming.outsideRadiusPolicy === 'flag'
          ? incoming.outsideRadiusPolicy
          : db.settings.outsideRadiusPolicy,
      earlyCheckoutPolicy:
        incoming.earlyCheckoutPolicy === 'block' || incoming.earlyCheckoutPolicy === 'warn'
          ? incoming.earlyCheckoutPolicy
          : db.settings.earlyCheckoutPolicy,
      locations: Array.isArray(incoming.locations)
        ? incoming.locations.map((loc, i) => ({
            id: loc.id || `loc-${Date.now()}-${i}`,
            nama: String(loc.nama || 'Lokasi Yayasan').trim(),
            latitude: Number(loc.latitude) || 0,
            longitude: Number(loc.longitude) || 0,
            radiusMeter: Math.max(10, Number(loc.radiusMeter) || 100),
            aktif: Boolean(loc.aktif),
          }))
        : db.settings.locations,
      checkoutRules: incoming.checkoutRules
        ? {
            jamMasukBatas:
              incoming.checkoutRules.jamMasukBatas || db.settings.checkoutRules.jamMasukBatas,
            seninKamis:
              incoming.checkoutRules.seninKamis || db.settings.checkoutRules.seninKamis,
            jumat: incoming.checkoutRules.jumat || db.settings.checkoutRules.jumat,
            sabtu: incoming.checkoutRules.sabtu || db.settings.checkoutRules.sabtu,
          }
        : db.settings.checkoutRules,
      waConfig: incoming.waConfig
        ? {
            ...db.settings.waConfig,
            provider: incoming.waConfig.provider || db.settings.waConfig.provider,
            phoneNumberId: String(incoming.waConfig.phoneNumberId || '').trim(),
            webhookUrl: String(incoming.waConfig.webhookUrl || '').trim(),
            hasToken: db.settings.waConfig.hasToken,
          }
        : db.settings.waConfig,
    };

    if (typeof incoming.waTokenInput === 'string' && incoming.waTokenInput.trim().length > 0) {
      db.serverSecrets.waToken = incoming.waTokenInput.trim();
    }

    db.settings = nextSettings;
    await persistDb(db);
    res.json({ settings: sanitizeSettingsForClient(db) });
  });

  // Employees
  app.get('/api/employees', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user!.role === 'admin') {
      res.json({
        employees: db.employees
          .map(stripPassword)
          .sort((a, b) => a.noUrut - b.noUrut),
      });
      return;
    }
    const self = db.employees.find((e) => e.id === req.user!.id);
    res.json({ employees: self ? [stripPassword(self)] : [] });
  });

  app.post('/api/employees', requireAuth, requireAdmin, async (req, res) => {
    const body = req.body as Partial<Employee> & { password?: string };
    const noHp = normalizePhoneNumber(String(body.noHp || ''));
    if (!body.namaLengkap || !noHp || noHp.length < 9) {
      res.status(400).json({ error: 'Nama lengkap dan No. HP valid wajib diisi.' });
      return;
    }
    if (db.employees.some((e) => e.noHp === noHp)) {
      res.status(409).json({ error: `No. HP ${noHp} sudah terdaftar.` });
      return;
    }
    const maxUrut = db.employees.reduce((max, e) => Math.max(max, e.noUrut), 0);
    const rawPassword =
      body.password && body.password.trim().length >= 6
        ? body.password.trim()
        : crypto.randomBytes(4).toString('hex');

    const newEmp: StoredUserAccount = {
      id: `emp-${Date.now()}-${crypto.randomInt(100, 999)}`,
      noUrut: Number(body.noUrut) || maxUrut + 1,
      namaLengkap: String(body.namaLengkap).trim(),
      niy: String(body.niy || '').trim() || `NIY-${Date.now().toString().slice(-6)}`,
      noHp,
      role: body.role === 'admin' ? 'admin' : 'pegawai',
      jenjang:
        body.jenjang === 'TKIT' ||
        body.jenjang === 'SDIT' ||
        body.jenjang === 'SMPIT' ||
        body.jenjang === 'Yayasan'
          ? body.jenjang
          : 'SDIT',
      jabatan: String(body.jabatan || 'Guru').trim(),
      tmt: String(body.tmt || getTodayWitaDate()),
      masaKerja: calculateMasaKerja(String(body.tmt || getTodayWitaDate())),
      jumlahJpPerPekan: Math.max(0, Number(body.jumlahJpPerPekan) || 0),
      riceOption: body.riceOption === 'beras' ? 'beras' : 'uang',
      statusAktif: body.statusAktif === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      passwordHash: hashPassword(rawPassword),
    };

    db.employees.push(newEmp);
    await persistDb(db);
    res.status(201).json({
      employee: stripPassword(newEmp),
      generatedPassword: rawPassword,
    });
  });

  app.put('/api/employees/:id', requireAuth, requireAdmin, async (req, res) => {
    const idx = db.employees.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<Employee> & { resetPassword?: string };
    const nextPhone = body.noHp
      ? normalizePhoneNumber(String(body.noHp))
      : db.employees[idx].noHp;

    if (
      nextPhone !== db.employees[idx].noHp &&
      db.employees.some((e, i) => i !== idx && e.noHp === nextPhone)
    ) {
      res.status(409).json({ error: `No. HP ${nextPhone} sudah digunakan pegawai lain.` });
      return;
    }

    const updated: StoredUserAccount = {
      ...db.employees[idx],
      noUrut: body.noUrut !== undefined ? Number(body.noUrut) : db.employees[idx].noUrut,
      namaLengkap: body.namaLengkap
        ? String(body.namaLengkap).trim()
        : db.employees[idx].namaLengkap,
      niy: body.niy !== undefined ? String(body.niy).trim() : db.employees[idx].niy,
      noHp: nextPhone,
      role: body.role === 'admin' || body.role === 'pegawai' ? body.role : db.employees[idx].role,
      jenjang:
        body.jenjang === 'TKIT' ||
        body.jenjang === 'SDIT' ||
        body.jenjang === 'SMPIT' ||
        body.jenjang === 'Yayasan'
          ? body.jenjang
          : db.employees[idx].jenjang,
      jabatan: body.jabatan !== undefined ? String(body.jabatan).trim() : db.employees[idx].jabatan,
      tmt: body.tmt !== undefined ? String(body.tmt) : db.employees[idx].tmt,
      masaKerja: calculateMasaKerja(
        body.tmt !== undefined ? String(body.tmt) : db.employees[idx].tmt,
      ),
      jumlahJpPerPekan:
        body.jumlahJpPerPekan !== undefined
          ? Math.max(0, Number(body.jumlahJpPerPekan) || 0)
          : db.employees[idx].jumlahJpPerPekan,
      riceOption:
        body.riceOption === 'beras' || body.riceOption === 'uang'
          ? body.riceOption
          : db.employees[idx].riceOption,
      statusAktif:
        body.statusAktif === 'Aktif' || body.statusAktif === 'Nonaktif'
          ? body.statusAktif
          : db.employees[idx].statusAktif,
    };

    if (body.resetPassword && body.resetPassword.trim().length >= 6) {
      updated.passwordHash = hashPassword(body.resetPassword.trim());
    }

    db.employees[idx] = updated;
    await persistDb(db);
    res.json({ employee: stripPassword(updated) });
  });

  app.delete('/api/employees/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    if (req.params.id === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
      return;
    }
    const prevLen = db.employees.length;
    db.employees = db.employees.filter((e) => e.id !== req.params.id);
    if (db.employees.length === prevLen) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    await persistDb(db);
    res.json({ ok: true });
  });

  app.post('/api/employees/import', requireAuth, requireAdmin, async (req, res) => {
    const { rows } = req.body as {
      rows?: Array<Partial<Employee> & { password?: string }>;
    };
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada data pegawai valid untuk diimpor.' });
      return;
    }

    let maxUrut = db.employees.reduce((max, e) => Math.max(max, e.noUrut), 0);
    const created: Array<{ employee: Employee; initialPassword: string }> = [];
    const skipped: Array<{ noHp: string; reason: string }> = [];

    for (const row of rows) {
      const noHp = normalizePhoneNumber(String(row.noHp || ''));
      if (!row.namaLengkap || !noHp || noHp.length < 9) {
        skipped.push({
          noHp: noHp || '(kosong)',
          reason: 'Nama lengkap atau No. HP tidak valid',
        });
        continue;
      }
      if (db.employees.some((e) => e.noHp === noHp)) {
        skipped.push({ noHp, reason: 'Duplikat No. HP sudah terdaftar' });
        continue;
      }

      maxUrut += 1;
      const initialPassword =
        row.password && String(row.password).trim().length >= 6
          ? String(row.password).trim()
          : crypto.randomBytes(4).toString('hex');

      const emp: StoredUserAccount = {
        id: `emp-${Date.now()}-${crypto.randomInt(1000, 9999)}`,
        noUrut: Number(row.noUrut) || maxUrut,
        namaLengkap: String(row.namaLengkap).trim(),
        niy: String(row.niy || '').trim() || `NIY-${maxUrut}`,
        noHp,
        role: row.role === 'admin' ? 'admin' : 'pegawai',
        jenjang:
          row.jenjang === 'TKIT' ||
          row.jenjang === 'SDIT' ||
          row.jenjang === 'SMPIT' ||
          row.jenjang === 'Yayasan'
            ? row.jenjang
            : 'SDIT',
        jabatan: String(row.jabatan || 'Guru').trim(),
        tmt: String(row.tmt || getTodayWitaDate()),
        masaKerja: calculateMasaKerja(String(row.tmt || getTodayWitaDate())),
        jumlahJpPerPekan: Math.max(0, Number(row.jumlahJpPerPekan) || 0),
        riceOption: row.riceOption === 'beras' ? 'beras' : 'uang',
        statusAktif: row.statusAktif === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
        passwordHash: hashPassword(initialPassword),
      };
      db.employees.push(emp);
      created.push({ employee: stripPassword(emp), initialPassword });
    }

    await persistDb(db);
    res.json({
      importedCount: created.length,
      skippedCount: skipped.length,
      created,
      skipped,
    });
  });

  // Attendance
  app.get('/api/attendance', requireAuth, (req: AuthenticatedRequest, res) => {
    const tanggal = typeof req.query.tanggal === 'string' ? req.query.tanggal : '';
    let list = db.attendance;
    if (req.user!.role !== 'admin') {
      list = list.filter((a) => a.employeeId === req.user!.id);
    }
    if (tanggal) {
      list = list.filter((a) => a.tanggal === tanggal);
    }
    res.json({ attendance: list });
  });

  app.post('/api/attendance/check-in', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { latitude, longitude, selfieDataUrl, captureSource, capturedAt } = req.body as {
      latitude?: number;
      longitude?: number;
      selfieDataUrl?: string;
      captureSource?: string;
      capturedAt?: string;
    };
    const selfieCheck = validateLiveSelfiePayload({
      selfieDataUrl,
      captureSource,
      capturedAt,
    });
    if (!selfieCheck.valid || !selfieDataUrl) {
      res.status(400).json({ error: selfieCheck.error || 'Foto selfie kamera wajib diambil.' });
      return;
    }
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      res.status(400).json({ error: 'Koordinat lokasi GPS wajib terbaca.' });
      return;
    }

    const now = getCurrentWitaTimeParts();
    const existing = db.attendance.find(
      (a) => a.employeeId === req.user!.id && a.tanggal === now.tanggal,
    );
    if (existing?.checkInTime) {
      res.status(409).json({ error: 'Anda sudah melakukan absensi masuk hari ini.' });
      return;
    }

    const geo = evaluateGeofence(latitude, longitude, db.settings.locations);
    if (!geo.inRadius && db.settings.outsideRadiusPolicy === 'block') {
      res.status(403).json({
        error: `Absensi ditolak: Anda berada di luar radius lokasi (${geo.distanceMeters}m dari ${geo.nearestLocation?.nama || 'lokasi yayasan'}).`,
      });
      return;
    }

    const late = isLateCheckIn(now.hhmm, db.settings.checkoutRules.jamMasukBatas);
    const record: AttendanceRecord = existing || {
      id: `att-${Date.now()}-${crypto.randomInt(100, 999)}`,
      employeeId: req.user!.id,
      tanggal: now.tanggal,
    };

    record.checkInTime = now.hhmmss;
    record.checkInTimestamp = new Date().toISOString();
    record.checkInStatus = late ? 'Terlambat' : 'Tepat Waktu';
    record.checkInLocationName = geo.nearestLocation?.nama || 'Lokasi Yayasan';
    record.checkInDistanceMeters = geo.distanceMeters;
    record.checkInGeofenceStatus = geo.inRadius ? 'Dalam Radius' : 'Di Luar Radius';
    record.checkInLat = latitude;
    record.checkInLng = longitude;
    record.checkInSelfieUrl = selfieDataUrl;

    if (!geo.inRadius) {
      record.verificationNote = `Absen masuk di luar radius (${geo.distanceMeters}m). Perlu verifikasi admin.`;
      record.verifiedByAdmin = false;
    }

    if (!existing) {
      db.attendance.unshift(record);
    }
    await persistDb(db);
    res.status(201).json({ record });
  });

  app.post('/api/attendance/check-out', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { latitude, longitude, selfieDataUrl, captureSource, capturedAt } = req.body as {
      latitude?: number;
      longitude?: number;
      selfieDataUrl?: string;
      captureSource?: string;
      capturedAt?: string;
    };
    const selfieCheck = validateLiveSelfiePayload({
      selfieDataUrl,
      captureSource,
      capturedAt,
    });
    if (!selfieCheck.valid || !selfieDataUrl) {
      res.status(400).json({ error: selfieCheck.error || 'Foto selfie kamera wajib diambil.' });
      return;
    }
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      res.status(400).json({ error: 'Koordinat lokasi GPS wajib terbaca.' });
      return;
    }

    const now = getCurrentWitaTimeParts();
    const record = db.attendance.find(
      (a) => a.employeeId === req.user!.id && a.tanggal === now.tanggal,
    );
    if (!record || !record.checkInTime) {
      res.status(400).json({ error: 'Anda belum melakukan absen masuk hari ini.' });
      return;
    }
    if (record.checkOutTime) {
      res.status(409).json({ error: 'Anda sudah melakukan absensi pulang hari ini.' });
      return;
    }

    const geo = evaluateGeofence(latitude, longitude, db.settings.locations);
    if (!geo.inRadius && db.settings.outsideRadiusPolicy === 'block') {
      res.status(403).json({
        error: `Absen pulang ditolak: posisi Anda di luar radius (${geo.distanceMeters}m).`,
      });
      return;
    }

    const rule = getEarliestCheckoutTime(
      req.user!.jenjang,
      now.dayOfWeek,
      db.settings.checkoutRules,
    );
    const early = isEarlyCheckout(now.hhmm, rule.earliestTime);
    if (early && db.settings.earlyCheckoutPolicy === 'block') {
      res.status(403).json({
        error: `Belum masuk jam pulang. Batas pulang paling cepat (${rule.ruleLabel}): pukul ${rule.earliestTime}.`,
      });
      return;
    }

    record.checkOutTime = now.hhmmss;
    record.checkOutTimestamp = new Date().toISOString();
    record.checkOutStatus = early ? 'Pulang Cepat' : 'Normal';
    record.checkOutEarliestAllowed = rule.earliestTime;
    record.checkOutLocationName = geo.nearestLocation?.nama || 'Lokasi Yayasan';
    record.checkOutDistanceMeters = geo.distanceMeters;
    record.checkOutGeofenceStatus = geo.inRadius ? 'Dalam Radius' : 'Di Luar Radius';
    record.checkOutLat = latitude;
    record.checkOutLng = longitude;
    record.checkOutSelfieUrl = selfieDataUrl;

    if (early) {
      record.verificationNote = [
        record.verificationNote,
        `Pulang cepat pukul ${now.hhmm} (batas ${rule.earliestTime}).`,
      ]
        .filter(Boolean)
        .join(' ');
    }

    await persistDb(db);
    res.json({ record });
  });

  app.post('/api/attendance/:id/verify', requireAuth, requireAdmin, async (req, res) => {
    const rec = db.attendance.find((a) => a.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Data absensi tidak ditemukan.' });
      return;
    }
    rec.verifiedByAdmin = true;
    rec.verificationNote =
      (req.body?.note ? String(req.body.note) : '') || 'Diverifikasi oleh Admin Yayasan.';
    await persistDb(db);
    res.json({ record: rec });
  });

  // Leave / Ijin / Sakit
  app.get('/api/leaves', requireAuth, (req: AuthenticatedRequest, res) => {
    const list =
      req.user!.role === 'admin'
        ? db.leaves
        : db.leaves.filter((l) => l.employeeId === req.user!.id);
    res.json({ leaves: list });
  });

  app.post('/api/leaves', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { jenis, tanggalMulai, tanggalSelesai, alasan, buktiDataUrl } = req.body as {
      jenis?: 'Ijin' | 'Sakit';
      tanggalMulai?: string;
      tanggalSelesai?: string;
      alasan?: string;
      buktiDataUrl?: string;
    };
    if (!jenis || !tanggalMulai || !tanggalSelesai || !alasan?.trim()) {
      res.status(400).json({ error: 'Jenis, rentang tanggal, dan alasan wajib diisi.' });
      return;
    }
    const item: LeaveRequest = {
      id: `leave-${Date.now()}-${crypto.randomInt(100, 999)}`,
      employeeId: req.user!.id,
      jenis: jenis === 'Sakit' ? 'Sakit' : 'Ijin',
      tanggalMulai,
      tanggalSelesai,
      alasan: alasan.trim(),
      buktiDataUrl:
        buktiDataUrl && String(buktiDataUrl).startsWith('data:')
          ? buktiDataUrl
          : undefined,
      status: 'Menunggu',
      createdAt: new Date().toISOString(),
    };
    db.leaves.unshift(item);
    await persistDb(db);
    res.status(201).json({ leave: item });
  });

  app.post('/api/leaves/:id/review', requireAuth, requireAdmin, async (req, res) => {
    const item = db.leaves.find((l) => l.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Pengajuan ijin/sakit tidak ditemukan.' });
      return;
    }
    const { status, catatanAdmin } = req.body as {
      status?: 'Disetujui' | 'Ditolak';
      catatanAdmin?: string;
    };
    if (status !== 'Disetujui' && status !== 'Ditolak') {
      res.status(400).json({ error: 'Status review harus Disetujui atau Ditolak.' });
      return;
    }
    item.status = status;
    item.catatanAdmin = catatanAdmin ? String(catatanAdmin).trim() : '';
    item.reviewedAt = new Date().toISOString();
    await persistDb(db);
    res.json({ leave: item });
  });

  // Payroll
  app.get('/api/payroll', requireAuth, async (req: AuthenticatedRequest, res) => {
    const periode =
      typeof req.query.periode === 'string' && req.query.periode
        ? req.query.periode
        : getDefaultPeriod();

    let entries = db.payroll.filter((p) => p.periode === periode);
    const existingEmpIds = new Set(entries.map((e) => e.employeeId));
    const missingEmployees = db.employees.filter((emp) => !existingEmpIds.has(emp.id));

    if (missingEmployees.length > 0) {
      const generated = missingEmployees.map((emp) => ({
        id: `pay-${periode}-${emp.id}`,
        employeeId: emp.id,
        periode,
        gapok: 1800000,
        tunjanganJabatan: 250000,
        uraianTunjanganJabatan: emp.jabatan,
        tunjanganBthq: 150000,
        tunjanganKinerja: 300000,
        kelebihanJamQty: 0,
        pekanAktif: 4,
        tarifPerJp: 8000,
        jamMenggantiQty: 0,
        tarifJamMengganti: 8000,
        tidakHadirHari: 0,
        tarifTidakHadir: 25000,
        terlambatKali: 0,
        tarifTerlambat: 10000,
        potonganSertifikasiPersen: 0,
        jamDitinggalkanQty: 0,
        tarifJamDitinggalkan: 8000,
      }));
      db.payroll.push(...generated);
      await persistDb(db);
      entries = [...entries, ...generated];
    }

    if (req.user!.role !== 'admin') {
      entries = entries.filter((p) => p.employeeId === req.user!.id);
    }

    res.json({ periode, payroll: entries });
  });

  app.put('/api/payroll/:id', requireAuth, requireAdmin, async (req, res) => {
    const idx = db.payroll.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data gaji tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<PayrollEntry>;
    const cur = db.payroll[idx];
    db.payroll[idx] = {
      ...cur,
      gapok: body.gapok !== undefined ? Math.max(0, Number(body.gapok) || 0) : cur.gapok,
      tunjanganJabatan:
        body.tunjanganJabatan !== undefined
          ? Math.max(0, Number(body.tunjanganJabatan) || 0)
          : cur.tunjanganJabatan,
      uraianTunjanganJabatan:
        body.uraianTunjanganJabatan !== undefined
          ? String(body.uraianTunjanganJabatan)
          : cur.uraianTunjanganJabatan,
      tunjanganBthq:
        body.tunjanganBthq !== undefined
          ? Math.max(0, Number(body.tunjanganBthq) || 0)
          : cur.tunjanganBthq,
      tunjanganKinerja:
        body.tunjanganKinerja !== undefined
          ? Math.max(0, Number(body.tunjanganKinerja) || 0)
          : cur.tunjanganKinerja,
      kelebihanJamQty:
        body.kelebihanJamQty !== undefined
          ? Math.max(0, Number(body.kelebihanJamQty) || 0)
          : cur.kelebihanJamQty,
      pekanAktif:
        body.pekanAktif !== undefined
          ? Math.max(0, Number(body.pekanAktif) || 0)
          : cur.pekanAktif,
      tarifPerJp:
        body.tarifPerJp !== undefined
          ? Math.max(0, Number(body.tarifPerJp) || 0)
          : cur.tarifPerJp,
      jamMenggantiQty:
        body.jamMenggantiQty !== undefined
          ? Math.max(0, Number(body.jamMenggantiQty) || 0)
          : cur.jamMenggantiQty,
      tarifJamMengganti:
        body.tarifJamMengganti !== undefined
          ? Math.max(0, Number(body.tarifJamMengganti) || 0)
          : cur.tarifJamMengganti,
      tidakHadirHari:
        body.tidakHadirHari !== undefined
          ? Math.max(0, Number(body.tidakHadirHari) || 0)
          : cur.tidakHadirHari,
      tarifTidakHadir:
        body.tarifTidakHadir !== undefined
          ? Math.max(0, Number(body.tarifTidakHadir) || 0)
          : cur.tarifTidakHadir,
      terlambatKali:
        body.terlambatKali !== undefined
          ? Math.max(0, Number(body.terlambatKali) || 0)
          : cur.terlambatKali,
      tarifTerlambat:
        body.tarifTerlambat !== undefined
          ? Math.max(0, Number(body.tarifTerlambat) || 0)
          : cur.tarifTerlambat,
      potonganSertifikasiPersen:
        body.potonganSertifikasiPersen !== undefined
          ? Math.max(0, Math.min(100, Number(body.potonganSertifikasiPersen) || 0))
          : cur.potonganSertifikasiPersen,
      jamDitinggalkanQty:
        body.jamDitinggalkanQty !== undefined
          ? Math.max(0, Number(body.jamDitinggalkanQty) || 0)
          : cur.jamDitinggalkanQty,
      tarifJamDitinggalkan:
        body.tarifJamDitinggalkan !== undefined
          ? Math.max(0, Number(body.tarifJamDitinggalkan) || 0)
          : cur.tarifJamDitinggalkan,
      catatan: body.catatan !== undefined ? String(body.catatan) : cur.catatan,
    };
    await persistDb(db);
    res.json({ entry: db.payroll[idx] });
  });

  app.post('/api/payroll/sync-attendance', requireAuth, requireAdmin, async (req, res) => {
    const { periode } = req.body as { periode?: string };
    const targetPeriod = periode || getDefaultPeriod();

    let updatedCount = 0;
    for (const entry of db.payroll) {
      if (entry.periode !== targetPeriod) continue;
      const empAttendance = db.attendance.filter(
        (a) => a.employeeId === entry.employeeId && a.tanggal.startsWith(targetPeriod),
      );
      const lateCount = empAttendance.filter(
        (a) => a.checkInStatus === 'Terlambat',
      ).length;
      const approvedLeaves = db.leaves.filter(
        (l) =>
          l.employeeId === entry.employeeId &&
          l.status === 'Disetujui' &&
          l.tanggalMulai.startsWith(targetPeriod),
      );
      let ijinDays = 0;
      for (const lv of approvedLeaves) {
        if (lv.jenis === 'Ijin') {
          const d1 = new Date(lv.tanggalMulai).getTime();
          const d2 = new Date(lv.tanggalSelesai).getTime();
          const days = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
          ijinDays += days;
        }
      }
      entry.terlambatKali = Math.max(entry.terlambatKali, lateCount);
      if (ijinDays > 0) {
        entry.tidakHadirHari = Math.max(entry.tidakHadirHari, ijinDays);
      }
      updatedCount += 1;
    }

    await persistDb(db);
    res.json({
      ok: true,
      updatedCount,
      payroll: db.payroll.filter((p) => p.periode === targetPeriod),
    });
  });

  // WhatsApp Integration
  app.get('/api/whatsapp/logs', requireAuth, requireAdmin, (_req, res) => {
    res.json({ logs: db.whatsappLogs.slice(0, 100) });
  });

  app.post('/api/whatsapp/send', requireAuth, requireAdmin, async (req, res) => {
    const { employeeIds, periode } = req.body as {
      employeeIds?: string[];
      periode?: string;
    };
    const targetPeriod = periode || getDefaultPeriod();
    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu pegawai untuk pengiriman WhatsApp.' });
      return;
    }

    const results: Array<WhatsAppLogItem & { waUrl?: string }> = [];
    const provider = db.settings.waConfig.provider;
    const token = db.serverSecrets.waToken;

    for (const empId of employeeIds) {
      const emp = db.employees.find((e) => e.id === empId);
      const entry = db.payroll.find(
        (p) => p.employeeId === empId && p.periode === targetPeriod,
      );
      if (!emp || !entry) continue;

      const computed = calculatePayroll(entry, emp, db.settings);
      const message = buildWhatsAppSlipMessage(emp, entry, computed, db.settings);
      const intlPhone = toInternationalWaPhone(emp.noHp);

      let status: WhatsAppLogItem['status'] = 'Dibuka via WA Web';
      let detail = 'Fallback WhatsApp Web (wa.me) siap dikirim.';
      let waUrl: string | undefined = `https://wa.me/${intlPhone}?text=${encodeURIComponent(message)}`;

      if (provider === 'cloud_api') {
        if (!token || !db.settings.waConfig.phoneNumberId) {
          status = 'Gagal';
          detail = 'Token atau Phone Number ID WhatsApp Cloud API belum dikonfigurasi.';
        } else {
          try {
            const apiUrl = `https://graph.facebook.com/v20.0/${encodeURIComponent(
              db.settings.waConfig.phoneNumberId,
            )}/messages`;
            const resp = await fetch(apiUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: intlPhone,
                type: 'text',
                text: { body: message },
              }),
            });
            if (resp.ok) {
              status = 'Terkirim';
              detail = 'Terkirim via Meta WhatsApp Cloud API.';
              waUrl = undefined;
            } else {
              const errText = await resp.text();
              status = 'Gagal';
              detail = `Cloud API HTTP ${resp.status}: ${errText.slice(0, 120)}`;
            }
          } catch (err) {
            status = 'Gagal';
            detail = err instanceof Error ? err.message : 'Gagal menghubungi Cloud API.';
          }
        }
      } else if (provider === 'webhook') {
        const webhookUrl = db.settings.waConfig.webhookUrl;
        if (!isSafeExternalHttpsUrl(webhookUrl)) {
          status = 'Gagal';
          detail = 'URL Webhook tidak valid atau harus menggunakan HTTPS publik.';
        } else {
          try {
            const resp = await fetch(webhookUrl, {
              method: 'POST',
              redirect: 'error',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                phone: intlPhone,
                employeeName: emp.namaLengkap,
                periode: targetPeriod,
                message,
              }),
            });
            if (resp.ok) {
              status = 'Terkirim';
              detail = 'Terkirim melalui Webhook Gateway.';
              waUrl = undefined;
            } else {
              status = 'Gagal';
              detail = `Webhook HTTP ${resp.status}`;
            }
          } catch (err) {
            status = 'Gagal';
            detail = err instanceof Error ? err.message : 'Gagal menghubungi Webhook.';
          }
        }
      }

      const logItem: WhatsAppLogItem = {
        id: `wa-${Date.now()}-${crypto.randomInt(100, 999)}`,
        employeeId: emp.id,
        namaLengkap: emp.namaLengkap,
        noHp: emp.noHp,
        periode: targetPeriod,
        status,
        method: provider,
        messagePreview: message.split('\n').slice(0, 4).join(' · '),
        detail,
        timestamp: new Date().toISOString(),
      };

      db.whatsappLogs.unshift(logItem);
      results.push({ ...logItem, waUrl });
    }

    db.whatsappLogs = db.whatsappLogs.slice(0, 200);
    await persistDb(db);
    res.json({ results });
  });

  return app;
}
