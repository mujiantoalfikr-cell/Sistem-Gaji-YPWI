import {
  calculateMasaKerja,
  calculatePayroll,
  formatPeriodeLabel,
  normalizePhoneNumber,
} from './payrollLogic.ts';
import type {
  AttendanceRecord,
  Employee,
  FoundationSettings,
  Jenjang,
  PayrollEntry,
} from './types.ts';

export interface ParsedSheetEmployeeRow {
  rowNumber: number;
  noUrut: number;
  namaLengkap: string;
  niy: string;
  noHp: string;
  jenjang: Jenjang;
  jabatan: string;
  tmt: string;
  masaKerja: string;
  jumlahJpPerPekan: number;
  riceOption: 'uang' | 'beras';
  role: 'admin' | 'pegawai';
  statusAktif: 'Aktif' | 'Nonaktif';
  password?: string;
  error?: string;
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{15,120}$/.test(trimmed)) return trimmed;
  return null;
}

export function buildPayrollSheetRows(
  employees: Employee[],
  payroll: PayrollEntry[],
  settings: FoundationSettings,
  periode: string,
): (string | number)[][] {
  const periodLabel = formatPeriodeLabel(periode);
  const titleRow = [`REKAP GAJI ${settings.namaSit} - ${periodLabel}`];
  const infoRow = [
    `${settings.namaYayasan}`,
    `Standar Beras: ${settings.riceKg} Kg × Rp${settings.ricePricePerKg}`,
  ];
  const header = [
    'No',
    'NIY',
    'Nama Lengkap & Gelar',
    'Jenjang',
    'Jabatan',
    'Masa Kerja',
    'JP/Pekan',
    'Gaji Pokok',
    'Tunj. Jabatan',
    'Uraian Jabatan',
    'Tunj. BTHQ',
    'Tunj. Kinerja',
    'Kelebihan Jam (Rp)',
    'Jam Mengganti (Rp)',
    'Total Gaji Kotor',
    'Tunj. Beras (Rp)',
    'Gaji Kotor + Beras (A)',
    'Pot. Tidak Hadir',
    'Pot. Terlambat',
    'Pot. Sertifikasi',
    'Pot. Jam Ditinggalkan',
    'Total Potongan (B)',
    'Gaji Diterima (A-B)',
    'Opsi Beras',
    'Pot. Beras Fisik',
    'Uang Tunai Diterima',
  ];

  const rows: (string | number)[][] = employees.map((emp, idx) => {
    const entry = payroll.find((p) => p.employeeId === emp.id && p.periode === periode) ?? {
      id: `empty-${emp.id}`,
      employeeId: emp.id,
      periode,
      gapok: 0,
      tunjanganJabatan: 0,
      uraianTunjanganJabatan: emp.jabatan,
      tunjanganBthq: 0,
      tunjanganKinerja: 0,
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
    };
    const computed = calculatePayroll(entry, emp, settings);
    return [
      emp.noUrut || idx + 1,
      emp.niy,
      emp.namaLengkap,
      emp.jenjang,
      emp.jabatan,
      calculateMasaKerja(emp.tmt),
      emp.jumlahJpPerPekan,
      entry.gapok,
      entry.tunjanganJabatan,
      entry.uraianTunjanganJabatan,
      entry.tunjanganBthq,
      entry.tunjanganKinerja,
      computed.kelebihanJamNominal,
      computed.jamMenggantiNominal,
      computed.totalGajiKotor,
      computed.nilaiTunjanganBeras,
      computed.gajiKotorPlusBeras,
      computed.potonganTidakHadir,
      computed.potonganTerlambat,
      computed.potonganSertifikasi,
      computed.potonganJamDitinggalkan,
      computed.totalPotongan,
      computed.gajiDiterima,
      computed.riceOption === 'beras' ? `Beras Fisik (${computed.riceKg} Kg)` : 'Uang',
      computed.potonganKonversiBeras,
      computed.uangTunaiDiterima,
    ];
  });

  return [titleRow, infoRow, [], header, ...rows];
}

export function buildEmployeeSheetRows(employees: Employee[]): (string | number)[][] {
  const header = [
    'No Urut',
    'Nama Lengkap & Gelar',
    'NIY',
    'No. HP',
    'Jenjang',
    'Jabatan',
    'TMT',
    'Masa Kerja',
    'JP/Pekan',
    'Opsi Beras',
    'Role',
    'Status',
  ];

  const rows = employees.map((emp) => [
    emp.noUrut,
    emp.namaLengkap,
    emp.niy,
    emp.noHp,
    emp.jenjang,
    emp.jabatan,
    emp.tmt,
    calculateMasaKerja(emp.tmt),
    emp.jumlahJpPerPekan,
    emp.riceOption,
    emp.role,
    emp.statusAktif,
  ]);

  return [header, ...rows];
}

export function buildAttendanceSheetRows(
  employees: Employee[],
  attendance: AttendanceRecord[],
  periode: string,
): (string | number)[][] {
  const header = [
    'Tanggal',
    'NIY',
    'Nama Pegawai',
    'Jenjang',
    'Jam Masuk',
    'Status Masuk',
    'Jam Pulang',
    'Status Pulang',
    'Lokasi Absen',
    'Jarak (m)',
    'Status Radius',
  ];

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const rows = attendance
    .filter((rec) => rec.tanggal.startsWith(periode))
    .map((rec) => {
      const emp = empMap.get(rec.employeeId);
      return [
        rec.tanggal,
        emp?.niy || '-',
        emp?.namaLengkap || rec.employeeId,
        emp?.jenjang || '-',
        rec.checkInTime || '-',
        rec.checkInStatus || '-',
        rec.checkOutTime || '-',
        rec.checkOutStatus || '-',
        rec.checkInLocationName || rec.checkOutLocationName || '-',
        rec.checkInDistanceMeters ?? rec.checkOutDistanceMeters ?? 0,
        rec.checkInGeofenceStatus || rec.checkOutGeofenceStatus || '-',
      ];
    });

  return [header, ...rows];
}

function normalizeJenjangCell(raw: unknown): Jenjang {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'TKIT') return 'TKIT';
  if (s === 'SDIT') return 'SDIT';
  if (s === 'SMPIT') return 'SMPIT';
  if (s === 'YAYASAN') return 'Yayasan';
  return 'SDIT';
}

export function parseEmployeeRowsFromSheet(
  values: unknown[][],
  existingPhones: Set<string>,
): ParsedSheetEmployeeRow[] {
  if (!Array.isArray(values) || values.length < 2) {
    return [];
  }

  // Find header row (first row containing "nama")
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(values.length, 6); i++) {
    const row = values[i] || [];
    const joined = row.map((c) => String(c || '').toLowerCase()).join('|');
    if (joined.includes('nama') && (joined.includes('hp') || joined.includes('niy'))) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = (values[headerRowIdx] || []).map((h) =>
    String(h || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ''),
  );
  const dataRows = values.slice(headerRowIdx + 1);
  const seenInSheet = new Set<string>();

  const findCol = (row: unknown[], candidates: string[]): string => {
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (candidates.some((c) => h.includes(c))) {
        return String(row[i] ?? '').trim();
      }
    }
    return '';
  };

  return dataRows
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row, idx) => {
      const rowNumber = headerRowIdx + idx + 2;
      const namaLengkap = findCol(row, ['namalengkap', 'nama']);
      const noHp = normalizePhoneNumber(findCol(row, ['nohp', 'hp', 'telepon', 'whatsapp']));
      const niy = findCol(row, ['niy', 'nip']);
      const noUrut = Number(findCol(row, ['nourut', 'no'])) || idx + 1;
      const jenjang = normalizeJenjangCell(findCol(row, ['jenjang', 'unit']));
      const jabatan = findCol(row, ['jabatan', 'tugas']) || 'Guru';
      const rawTmt = findCol(row, ['tmt']);
      const tmt = /^\d{4}-\d{2}-\d{2}$/.test(rawTmt)
        ? rawTmt
        : new Date().toISOString().slice(0, 10);
      const masaKerja = calculateMasaKerja(tmt);
      const jumlahJpPerPekan = Math.max(0, Number(findCol(row, ['jp', 'jam'])) || 0);
      const riceRaw = findCol(row, ['beras', 'opsiberas']).toLowerCase();
      const riceOption: 'uang' | 'beras' = riceRaw.includes('beras') ? 'beras' : 'uang';
      const roleRaw = findCol(row, ['role', 'peran']).toLowerCase();
      const role: 'admin' | 'pegawai' = roleRaw.includes('admin') ? 'admin' : 'pegawai';
      const statusRaw = findCol(row, ['status']).toLowerCase();
      const statusAktif: 'Aktif' | 'Nonaktif' = statusRaw.includes('non')
        ? 'Nonaktif'
        : 'Aktif';
      const password = findCol(row, ['password']);

      let error: string | undefined;
      if (!namaLengkap) {
        error = 'Nama lengkap kosong';
      } else if (!noHp || noHp.length < 9) {
        error = 'No. HP tidak valid';
      } else if (existingPhones.has(noHp)) {
        error = 'No. HP sudah terdaftar di sistem';
      } else if (seenInSheet.has(noHp)) {
        error = 'Duplikat No. HP di spreadsheet';
      }
      if (noHp) {
        seenInSheet.add(noHp);
      }

      return {
        rowNumber,
        noUrut,
        namaLengkap,
        niy,
        noHp,
        jenjang,
        jabatan,
        tmt,
        masaKerja,
        jumlahJpPerPekan,
        riceOption,
        role,
        statusAktif,
        password: password || undefined,
        error,
      };
    });
}
