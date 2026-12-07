import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import {
  buildTreasurerQrPayload,
  calculateMasaKerja,
  formatPeriodeLabel,
  formatRupiah,
  normalizePhoneNumber,
} from '../shared/payrollLogic';
import type {
  Employee,
  FoundationSettings,
  Jenjang,
  PayrollComputed,
  PayrollEntry,
} from '../shared/types';

export interface ParsedImportRow {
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

export function downloadEmployeeTemplateXlsx(): void {
  const headers = [
    'No Urut',
    'Nama Lengkap & Gelar',
    'NIY',
    'No. HP',
    'Jenjang (TKIT/SDIT/SMPIT/Yayasan)',
    'Jabatan',
    'TMT (YYYY-MM-DD)',
    'Masa Kerja (Otomatis dari TMT)',
    'JP/Pekan',
    'Opsi Beras (uang/beras)',
    'Role (pegawai/admin)',
    'Status (Aktif/Nonaktif)',
    'Password Awal',
  ];

  const sampleRows = [
    [
      9,
      'Ustadz Salman Al-Farisi, S.Pd.',
      '20240701031',
      '081241000099',
      'SDIT',
      'Guru Kelas 3B',
      '2024-07-01',
      '2 Tahun 5 Bulan',
      24,
      'beras',
      'pegawai',
      'Aktif',
      '123456',
    ],
    [
      10,
      'Ustadzah Khadijah, S.Pd.I',
      '20250101032',
      '081241000100',
      'TKIT',
      'Guru Pendamping TKIT A',
      '2025-01-01',
      '1 Tahun 11 Bulan',
      20,
      'uang',
      'pegawai',
      'Aktif',
      '123456',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  ws['!cols'] = [
    { wch: 9 },
    { wch: 30 },
    { wch: 15 },
    { wch: 16 },
    { wch: 28 },
    { wch: 26 },
    { wch: 16 },
    { wch: 18 },
    { wch: 10 },
    { wch: 22 },
    { wch: 20 },
    { wch: 20 },
    { wch: 15 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Pegawai');
  XLSX.writeFile(wb, 'Template_Import_Pegawai_Yayasan.xlsx');
}

function parseTmtDate(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  const str = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizeJenjang(raw: unknown): Jenjang {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'TKIT') return 'TKIT';
  if (s === 'SDIT') return 'SDIT';
  if (s === 'SMPIT') return 'SMPIT';
  if (s === 'YAYASAN') return 'Yayasan';
  return 'SDIT';
}

export async function parseEmployeeImportFile(
  file: File,
  existingPhones: Set<string>,
): Promise<ParsedImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    throw new Error('File tidak memiliki sheet yang dapat dibaca.');
  }
  const sheet = wb.Sheets[firstSheet];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  const seenInFile = new Set<string>();
  return rawObjects.map((obj, index) => {
    const getCol = (candidates: string[]): unknown => {
      for (const key of Object.keys(obj)) {
        const clean = key.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (candidates.some((c) => clean.includes(c))) {
          return obj[key];
        }
      }
      return '';
    };

    const namaLengkap = String(getCol(['namalengkap', 'nama'])).trim();
    const noHp = normalizePhoneNumber(String(getCol(['nohp', 'hp', 'telepon', 'whatsapp'])));
    const niy = String(getCol(['niy', 'nip'])).trim();
    const noUrut = Number(getCol(['nourut', 'no'])) || index + 1;
    const jenjang = normalizeJenjang(getCol(['jenjang', 'unit']));
    const jabatan = String(getCol(['jabatan', 'tugas'])).trim() || 'Guru';
    const tmt = parseTmtDate(getCol(['tmt']));
    const masaKerja = calculateMasaKerja(tmt);
    const jumlahJpPerPekan = Math.max(0, Number(getCol(['jp', 'jam'])) || 0);
    const riceRaw = String(getCol(['beras', 'opsiberas'])).toLowerCase();
    const riceOption: 'uang' | 'beras' = riceRaw.includes('beras') ? 'beras' : 'uang';
    const roleRaw = String(getCol(['role', 'peran'])).toLowerCase();
    const role: 'admin' | 'pegawai' = roleRaw.includes('admin') ? 'admin' : 'pegawai';
    const statusRaw = String(getCol(['status'])).toLowerCase();
    const statusAktif: 'Aktif' | 'Nonaktif' = statusRaw.includes('non')
      ? 'Nonaktif'
      : 'Aktif';
    const password = String(getCol(['password'])).trim();

    let error: string | undefined;
    if (!namaLengkap) {
      error = 'Nama lengkap kosong';
    } else if (!noHp || noHp.length < 9) {
      error = 'No. HP tidak valid';
    } else if (existingPhones.has(noHp)) {
      error = 'No. HP sudah terdaftar di sistem';
    } else if (seenInFile.has(noHp)) {
      error = 'Duplikat No. HP di dalam file import';
    }
    if (noHp) {
      seenInFile.add(noHp);
    }

    return {
      rowNumber: index + 2,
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

export interface PayrollRecapRow {
  employee: Employee;
  entry: PayrollEntry;
  computed: PayrollComputed;
}

export function downloadPayrollRecapXlsx(
  rows: PayrollRecapRow[],
  settings: FoundationSettings,
  periode: string,
): void {
  const periodLabel = formatPeriodeLabel(periode);
  const titleRows = [
    [`REKAPITULASI GAJI PEGAWAI & GURU - ${settings.namaSit}`],
    [`${settings.namaYayasan} | Periode: ${periodLabel}`],
    [
      `Standar Tunjangan Beras: ${settings.riceKg} Kg × ${formatRupiah(
        settings.ricePricePerKg,
      )} = ${formatRupiah(settings.riceKg * settings.ricePricePerKg)}`,
    ],
    [],
  ];

  const headers = [
    'No',
    'NIY',
    'Nama Lengkap & Gelar',
    'Jenjang',
    'Jabatan',
    'JP/Pkn',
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

  const dataRows = rows.map(({ employee, entry, computed }, idx) => [
    employee.noUrut || idx + 1,
    employee.niy,
    employee.namaLengkap,
    employee.jenjang,
    employee.jabatan,
    employee.jumlahJpPerPekan,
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
  ]);

  const totals = rows.reduce(
    (acc, r) => ({
      gapok: acc.gapok + r.entry.gapok,
      jabatan: acc.jabatan + r.entry.tunjanganJabatan,
      bthq: acc.bthq + r.entry.tunjanganBthq,
      kinerja: acc.kinerja + r.entry.tunjanganKinerja,
      lebih: acc.lebih + r.computed.kelebihanJamNominal,
      ganti: acc.ganti + r.computed.jamMenggantiNominal,
      kotor: acc.kotor + r.computed.totalGajiKotor,
      beras: acc.beras + r.computed.nilaiTunjanganBeras,
      kotorPlusBeras: acc.kotorPlusBeras + r.computed.gajiKotorPlusBeras,
      potAbsen: acc.potAbsen + r.computed.potonganTidakHadir,
      potTelat: acc.potTelat + r.computed.potonganTerlambat,
      potSerti: acc.potSerti + r.computed.potonganSertifikasi,
      potJam: acc.potJam + r.computed.potonganJamDitinggalkan,
      totalPot: acc.totalPot + r.computed.totalPotongan,
      diterima: acc.diterima + r.computed.gajiDiterima,
      potBeras: acc.potBeras + r.computed.potonganKonversiBeras,
      tunai: acc.tunai + r.computed.uangTunaiDiterima,
    }),
    {
      gapok: 0,
      jabatan: 0,
      bthq: 0,
      kinerja: 0,
      lebih: 0,
      ganti: 0,
      kotor: 0,
      beras: 0,
      kotorPlusBeras: 0,
      potAbsen: 0,
      potTelat: 0,
      potSerti: 0,
      potJam: 0,
      totalPot: 0,
      diterima: 0,
      potBeras: 0,
      tunai: 0,
    },
  );

  const totalRow = [
    '',
    '',
    'TOTAL KESELURUHAN',
    '',
    '',
    '',
    totals.gapok,
    totals.jabatan,
    '',
    totals.bthq,
    totals.kinerja,
    totals.lebih,
    totals.ganti,
    totals.kotor,
    totals.beras,
    totals.kotorPlusBeras,
    totals.potAbsen,
    totals.potTelat,
    totals.potSerti,
    totals.potJam,
    totals.totalPot,
    totals.diterima,
    '',
    totals.potBeras,
    totals.tunai,
  ];

  const ws = XLSX.utils.aoa_to_sheet([...titleRows, headers, ...dataRows, totalRow]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 3) }));

  // Second sheet: Ringkasan per Jenjang
  const jenjangList: Jenjang[] = ['TKIT', 'SDIT', 'SMPIT', 'Yayasan'];
  const summaryHeader = [
    'Jenjang',
    'Jumlah Pegawai',
    'Total Gaji Kotor',
    'Total Tunj. Beras',
    'Total Potongan',
    'Total Gaji Diterima (A-B)',
    'Penerima Beras Fisik (Orang)',
    'Total Uang Tunai',
  ];
  const summaryRows = jenjangList.map((j) => {
    const sub = rows.filter((r) => r.employee.jenjang === j);
    return [
      j,
      sub.length,
      sub.reduce((s, r) => s + r.computed.totalGajiKotor, 0),
      sub.reduce((s, r) => s + r.computed.nilaiTunjanganBeras, 0),
      sub.reduce((s, r) => s + r.computed.totalPotongan, 0),
      sub.reduce((s, r) => s + r.computed.gajiDiterima, 0),
      sub.filter((r) => r.computed.riceOption === 'beras').length,
      sub.reduce((s, r) => s + r.computed.uangTunaiDiterima, 0),
    ];
  });
  const wsSummary = XLSX.utils.aoa_to_sheet([
    [`RINGKASAN PENGGAJIAN PER JENJANG - ${periodLabel}`],
    [],
    summaryHeader,
    ...summaryRows,
  ]);
  wsSummary['!cols'] = summaryHeader.map((h) => ({ wch: Math.max(18, h.length + 3) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Gaji');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan_Jenjang');
  XLSX.writeFile(wb, `Rekap_Gaji_${settings.namaSit.replace(/\s+/g, '_')}_${periode}.xlsx`);
}

async function loadImageAsPngDataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/png')) return src;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadSlipGajiPdf(
  employee: Employee,
  entry: PayrollEntry,
  computed: PayrollComputed,
  settings: FoundationSettings,
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const periodLabel = formatPeriodeLabel(entry.periode);
  const computedMasaKerja = calculateMasaKerja(employee.tmt);

  // Official Kop Yayasan
  const customKopPng = settings.kopSuratDataUrl
    ? await loadImageAsPngDataUrl(settings.kopSuratDataUrl)
    : null;

  let headerBottomY = 36;

  if (customKopPng) {
    doc.addImage(customKopPng, 'PNG', 14, 9, pageWidth - 28, 25);
    headerBottomY = 36;
  } else {
    const logoPng = await loadImageAsPngDataUrl(settings.logoDataUrl);
    if (logoPng) {
      doc.addImage(logoPng, 'PNG', 15, 10, 21, 21);
    }

    const centerX = logoPng ? (pageWidth + 22) / 2 : pageWidth / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 118, 110);
    doc.text(settings.namaYayasan.toUpperCase(), centerX, 14.5, { align: 'center' });

    doc.setFontSize(13.5);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.namaSit.toUpperCase(), centerX, 20.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.alamatLengkap, centerX, 25.2, {
      align: 'center',
      maxWidth: pageWidth - 56,
    });
    if (settings.kontakYayasan) {
      doc.setFontSize(7.8);
      doc.text(settings.kontakYayasan, centerX, 30.2, {
        align: 'center',
        maxWidth: pageWidth - 56,
      });
    }
    headerBottomY = 34;
  }

  // Double Kop Surat Divider
  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.9);
  doc.line(14, headerBottomY, pageWidth - 14, headerBottomY);
  doc.setLineWidth(0.3);
  doc.line(14, headerBottomY + 1.3, pageWidth - 14, headerBottomY + 1.3);

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('SLIP GAJI PEGAWAI & GURU', pageWidth / 2, headerBottomY + 7.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Periode: ${periodLabel}`, pageWidth / 2, headerBottomY + 12, { align: 'center' });

  // Employee Identity Grid
  autoTable(doc, {
    startY: headerBottomY + 15.5,
    margin: { left: 14, right: 14 },
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: 1.4, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold' },
      1: { cellWidth: 60 },
      2: { cellWidth: 32, fontStyle: 'bold' },
      3: { cellWidth: 58 },
    },
    body: [
      ['No. Urut', String(employee.noUrut), 'Jenjang / Unit', employee.jenjang],
      ['Nama Lengkap', employee.namaLengkap, 'Jabatan', employee.jabatan],
      ['NIY / TMT', `${employee.niy} (${employee.tmt})`, 'Masa Kerja', computedMasaKerja],
      ['No. HP / WA', employee.noHp, 'Jum. JP/Pekan', `${employee.jumlahJpPerPekan} JP`],
    ],
  });

  const afterIdentityY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 76;

  // Earnings & Deductions Table
  autoTable(doc, {
    startY: afterIdentityY + 3,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 96 },
      1: { cellWidth: 46 },
      2: { cellWidth: 40, halign: 'right' },
    },
    head: [['A. RINCIAN PENGHASILAN', 'Keterangan', 'Nominal (Rp)']],
    body: [
      ['1. Gaji Pokok (Gapok)', 'Tetap', formatRupiah(entry.gapok)],
      [
        '2. Tunjangan Jabatan',
        entry.uraianTunjanganJabatan || '-',
        formatRupiah(entry.tunjanganJabatan),
      ],
      ['3. Tunjangan Pengajar Al-Qur\'an / BTHQ', '-', formatRupiah(entry.tunjanganBthq)],
      ['4. Tunjangan Kinerja', 'Kehadiran & Disiplin', formatRupiah(entry.tunjanganKinerja)],
      [
        '5. Kelebihan Jam Mengajar',
        `${entry.kelebihanJamQty} JP × ${entry.pekanAktif} Pkn × ${formatRupiah(entry.tarifPerJp)}`,
        formatRupiah(computed.kelebihanJamNominal),
      ],
      [
        '6. Jam Mengganti',
        `${entry.jamMenggantiQty} JP × ${formatRupiah(entry.tarifJamMengganti)}`,
        formatRupiah(computed.jamMenggantiNominal),
      ],
      [
        { content: 'Total Gaji Kotor', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: '', styles: { fillColor: [241, 245, 249] } },
        {
          content: formatRupiah(computed.totalGajiKotor),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
      ],
      [
        '7. Tunjangan Beras (Konversi Nilai)',
        `${computed.riceKg} Kg × ${formatRupiah(computed.ricePricePerKg)}`,
        formatRupiah(computed.nilaiTunjanganBeras),
      ],
      [
        {
          content: 'GAJI KOTOR + BERAS (A)',
          styles: { fontStyle: 'bold', fillColor: [240, 253, 250], textColor: [15, 118, 110] },
        },
        { content: '', styles: { fillColor: [240, 253, 250] } },
        {
          content: formatRupiah(computed.gajiKotorPlusBeras),
          styles: { fontStyle: 'bold', fillColor: [240, 253, 250], textColor: [15, 118, 110] },
        },
      ],
    ],
  });

  const afterEarningsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;

  autoTable(doc, {
    startY: afterEarningsY + 4,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 96 },
      1: { cellWidth: 46 },
      2: { cellWidth: 40, halign: 'right' },
    },
    head: [['B. RINCIAN POTONGAN', 'Keterangan', 'Nominal (Rp)']],
    body: [
      [
        '1. Potongan Ketidakhadiran',
        `${entry.tidakHadirHari} Hari × ${formatRupiah(entry.tarifTidakHadir)}`,
        formatRupiah(computed.potonganTidakHadir),
      ],
      [
        '2. Potongan Keterlambatan',
        `${entry.terlambatKali} Kali × ${formatRupiah(entry.tarifTerlambat)}`,
        formatRupiah(computed.potonganTerlambat),
      ],
      [
        '3. Potongan Sertifikasi',
        `${entry.potonganSertifikasiPersen}% × Gapok`,
        formatRupiah(computed.potonganSertifikasi),
      ],
      [
        '4. Potongan Jam yang Ditinggalkan',
        `${entry.jamDitinggalkanQty} JP × ${formatRupiah(entry.tarifJamDitinggalkan)}`,
        formatRupiah(computed.potonganJamDitinggalkan),
      ],
      [
        {
          content: 'TOTAL POTONGAN (B)',
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
        { content: '', styles: { fillColor: [241, 245, 249] } },
        {
          content: formatRupiah(computed.totalPotongan),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
      ],
    ],
  });

  const afterDeductionsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 200;

  // Summary & Rice Conversion Box
  autoTable(doc, {
    startY: afterDeductionsY + 4,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.6, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 142, fontStyle: 'bold' },
      1: { cellWidth: 40, halign: 'right', fontStyle: 'bold' },
    },
    body: [
      ['GAJI YANG DITERIMA (A - B)', formatRupiah(computed.gajiDiterima)],
      [
        `Harga Beras / Nilai Konversi (${computed.riceKg} Kg × ${formatRupiah(computed.ricePricePerKg)})`,
        formatRupiah(computed.nilaiTunjanganBeras),
      ],
      [
        computed.riceOption === 'beras'
          ? `Konversi Beras Fisik (${computed.riceKg} Kg diambil dalam bentuk beras)`
          : 'Opsi Konversi Beras (Diterima penuh dalam bentuk uang)',
        computed.riceOption === 'beras'
          ? `- ${formatRupiah(computed.potonganKonversiBeras)}`
          : formatRupiah(0),
      ],
      [
        {
          content: 'TOTAL GAJI YANG DIUANGKAN (UANG TUNAI)',
          styles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontSize: 9.5 },
        },
        {
          content: formatRupiah(computed.uangTunaiDiterima),
          styles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontSize: 9.5 },
        },
      ],
    ],
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 245;

  // Signature block with Scannable Treasurer QR Barcode
  const sigY = Math.min(afterSummaryY + 8, 250);
  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const { qrText, verificationCode } = buildTreasurerQrPayload(
    employee,
    entry,
    computed,
    settings,
  );
  const qrDataUrl = await QRCode.toDataURL(qrText, {
    width: 180,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  const leftColCenterX = 46;
  const rightColCenterX = pageWidth - 46;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Penerima,', leftColCenterX, sigY + 4, { align: 'center' });

  doc.text(`${settings.kotaCetak}, ${todayFormatted}`, rightColCenterX, sigY, { align: 'center' });
  doc.text(settings.jabatanPenandatangan, rightColCenterX, sigY + 4.5, { align: 'center' });

  // Treasurer QR Verification Barcode
  doc.addImage(qrDataUrl, 'PNG', rightColCenterX - 9.5, sigY + 6.5, 19, 19);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`TTD Digital · ${verificationCode}`, rightColCenterX, sigY + 27.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(employee.namaLengkap, leftColCenterX, sigY + 32, { align: 'center' });
  doc.text(settings.namaPenandatangan, rightColCenterX, sigY + 32, { align: 'center' });

  doc.save(`Slip_Gaji_${employee.namaLengkap.replace(/[^a-zA-Z0-9]/g, '_')}_${entry.periode}.pdf`);
}
