import type {
  CheckoutRules,
  Employee,
  FoundationSettings,
  Jenjang,
  LocationPoint,
  PayrollComputed,
  PayrollEntry,
} from './types.ts';

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatNumberId(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID').format(safe);
}

export function formatPeriodeLabel(periode: string): string {
  const [yearStr, monthStr] = periode.split('-');
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const m = parseInt(monthStr || '1', 10);
  const monthName = monthNames[m - 1] || monthStr;
  return `${monthName} ${yearStr}`;
}

export function normalizePhoneNumber(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('62')) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('8')) {
    return '0' + digits;
  }
  return digits;
}

export function toInternationalWaPhone(phone: string): string {
  const normalized = normalizePhoneNumber(phone);
  if (normalized.startsWith('0')) {
    return '62' + normalized.slice(1);
  }
  return normalized;
}

export function calculatePayroll(
  entry: PayrollEntry,
  employee: Pick<Employee, 'riceOption'>,
  settings: Pick<FoundationSettings, 'riceKg' | 'ricePricePerKg'>,
): PayrollComputed {
  const kelebihanJamNominal = Math.round(
    (entry.kelebihanJamQty || 0) * (entry.pekanAktif || 0) * (entry.tarifPerJp || 0),
  );
  const jamMenggantiNominal = Math.round(
    (entry.jamMenggantiQty || 0) * (entry.tarifJamMengganti || 0),
  );

  const totalGajiKotor =
    Math.round(entry.gapok || 0) +
    Math.round(entry.tunjanganJabatan || 0) +
    Math.round(entry.tunjanganBthq || 0) +
    Math.round(entry.tunjanganKinerja || 0) +
    kelebihanJamNominal +
    jamMenggantiNominal;

  const riceKg = Number(settings.riceKg) || 0;
  const ricePricePerKg = Number(settings.ricePricePerKg) || 0;
  const nilaiTunjanganBeras = Math.round(riceKg * ricePricePerKg);

  const gajiKotorPlusBeras = totalGajiKotor + nilaiTunjanganBeras;

  const potonganTidakHadir = Math.round(
    (entry.tidakHadirHari || 0) * (entry.tarifTidakHadir || 0),
  );
  const potonganTerlambat = Math.round(
    (entry.terlambatKali || 0) * (entry.tarifTerlambat || 0),
  );
  const potonganSertifikasi = Math.round(
    ((entry.potonganSertifikasiPersen || 0) / 100) * (entry.gapok || 0),
  );
  const potonganJamDitinggalkan = Math.round(
    (entry.jamDitinggalkanQty || 0) * (entry.tarifJamDitinggalkan || 0),
  );

  const totalPotongan =
    potonganTidakHadir +
    potonganTerlambat +
    potonganSertifikasi +
    potonganJamDitinggalkan;

  const gajiDiterima = gajiKotorPlusBeras - totalPotongan;

  const riceOption = employee.riceOption || 'uang';
  const isBerasFisik = riceOption === 'beras';

  const potonganKonversiBeras = isBerasFisik ? nilaiTunjanganBeras : 0;
  const uangTunaiDiterima = isBerasFisik
    ? Math.max(0, gajiDiterima - nilaiTunjanganBeras)
    : gajiDiterima;

  const keteranganBeras = isBerasFisik
    ? `Beras dalam bentuk beras ${riceKg} Kg (Harga Beras ${formatRupiah(nilaiTunjanganBeras)})`
    : `Tunjangan Beras diterima dalam bentuk uang (${riceKg} Kg × ${formatRupiah(ricePricePerKg)} = ${formatRupiah(nilaiTunjanganBeras)})`;

  return {
    kelebihanJamNominal,
    jamMenggantiNominal,
    totalGajiKotor,
    nilaiTunjanganBeras,
    gajiKotorPlusBeras,
    potonganTidakHadir,
    potonganTerlambat,
    potonganSertifikasi,
    potonganJamDitinggalkan,
    totalPotongan,
    gajiDiterima,
    potonganKonversiBeras,
    uangTunaiDiterima,
    riceOption,
    riceKg,
    ricePricePerKg,
    keteranganBeras,
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface GeofenceEvaluation {
  nearestLocation: LocationPoint | null;
  distanceMeters: number;
  inRadius: boolean;
}

export function evaluateGeofence(
  lat: number,
  lon: number,
  locations: LocationPoint[],
): GeofenceEvaluation {
  const active = locations.filter((l) => l.aktif);
  if (active.length === 0) {
    return { nearestLocation: null, distanceMeters: 0, inRadius: true };
  }

  let bestLoc = active[0];
  let bestDist = haversineDistanceMeters(
    lat,
    lon,
    bestLoc.latitude,
    bestLoc.longitude,
  );

  for (let i = 1; i < active.length; i++) {
    const loc = active[i];
    const dist = haversineDistanceMeters(lat, lon, loc.latitude, loc.longitude);
    if (dist < bestDist) {
      bestDist = dist;
      bestLoc = loc;
    }
  }

  return {
    nearestLocation: bestLoc,
    distanceMeters: bestDist,
    inRadius: bestDist <= bestLoc.radiusMeter,
  };
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  const h = parseInt(parts[0] || '0', 10);
  const m = parseInt(parts[1] || '0', 10);
  return h * 60 + m;
}

export function getEarliestCheckoutTime(
  jenjang: Jenjang,
  dayOfWeek: number, // 0=Sunday .. 6=Saturday
  rules: CheckoutRules,
): { earliestTime: string; ruleLabel: string } {
  if (dayOfWeek === 5) {
    return {
      earliestTime: rules.jumat[jenjang] || rules.jumat.Yayasan,
      ruleLabel: `Aturan Hari Jumat (${jenjang})`,
    };
  }
  if (dayOfWeek === 6) {
    return {
      earliestTime: rules.sabtu[jenjang] || rules.sabtu.Yayasan,
      ruleLabel: `Aturan Hari Sabtu (${jenjang})`,
    };
  }
  return {
    earliestTime: rules.seninKamis[jenjang] || rules.seninKamis.Yayasan,
    ruleLabel: `Aturan Senin – Kamis (${jenjang})`,
  };
}

export function isEarlyCheckout(currentHHmm: string, earliestHHmm: string): boolean {
  return timeToMinutes(currentHHmm) < timeToMinutes(earliestHHmm);
}

export function isLateCheckIn(currentHHmm: string, limitHHmm: string): boolean {
  return timeToMinutes(currentHHmm) > timeToMinutes(limitHHmm);
}

export function buildWhatsAppSlipMessage(
  employee: Employee,
  entry: PayrollEntry,
  computed: PayrollComputed,
  settings: Pick<FoundationSettings, 'namaYayasan' | 'namaSit' | 'kotaCetak'>,
): string {
  const periodLabel = formatPeriodeLabel(entry.periode);
  const lines = [
    `*SLIP GAJI PEGAWAI - ${settings.namaSit}*`,
    `${settings.namaYayasan}`,
    `Periode: *${periodLabel}*`,
    ``,
    `Nama: *${employee.namaLengkap}*`,
    `NIY: ${employee.niy} | Jenjang: ${employee.jenjang}`,
    `Jabatan: ${employee.jabatan}`,
    ``,
    `*RINCIAN PENGHASILAN*`,
    `- Gaji Pokok: ${formatRupiah(entry.gapok)}`,
    `- Tunj. Jabatan (${entry.uraianTunjanganJabatan || '-'}): ${formatRupiah(entry.tunjanganJabatan)}`,
    `- Tunj. BTHQ / Al-Qur'an: ${formatRupiah(entry.tunjanganBthq)}`,
    `- Tunj. Kinerja: ${formatRupiah(entry.tunjanganKinerja)}`,
    `- Kelebihan Jam (${entry.kelebihanJamQty} JP × ${entry.pekanAktif} Pkn): ${formatRupiah(computed.kelebihanJamNominal)}`,
    `- Jam Mengganti (${entry.jamMenggantiQty} JP): ${formatRupiah(computed.jamMenggantiNominal)}`,
    `Total Gaji Kotor: ${formatRupiah(computed.totalGajiKotor)}`,
    `Tunjangan Beras (${computed.riceKg} Kg): ${formatRupiah(computed.nilaiTunjanganBeras)}`,
    `*Gaji Kotor + Beras (A): ${formatRupiah(computed.gajiKotorPlusBeras)}*`,
    ``,
    `*RINCIAN POTONGAN*`,
    `- Ketidakhadiran (${entry.tidakHadirHari} hr): ${formatRupiah(computed.potonganTidakHadir)}`,
    `- Keterlambatan (${entry.terlambatKali}x): ${formatRupiah(computed.potonganTerlambat)}`,
    `- Potongan Sertifikasi (${entry.potonganSertifikasiPersen}%): ${formatRupiah(computed.potonganSertifikasi)}`,
    `- Jam Ditinggalkan (${entry.jamDitinggalkanQty} JP): ${formatRupiah(computed.potonganJamDitinggalkan)}`,
    `*Total Potongan (B): ${formatRupiah(computed.totalPotongan)}*`,
    ``,
    `*Gaji Yang Diterima (A - B): ${formatRupiah(computed.gajiDiterima)}*`,
    `Opsi Beras: ${computed.riceOption === 'beras' ? `Terima Beras Fisik (${computed.riceKg} Kg)` : 'Terima Uang Tunai'}`,
    `Harga Beras (Transparansi): ${formatRupiah(computed.nilaiTunjanganBeras)}`,
    `*Total Gaji Diuangkan (Tunai): ${formatRupiah(computed.uangTunaiDiterima)}*`,
    ``,
    `_Jazakumullahu khairan atas dedikasi Anda._`,
    `${settings.kotaCetak}`,
  ];
  return lines.join('\n');
}

export function calculateMasaKerja(tmt: string, referenceDate?: Date): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tmt || '').trim());
  if (!match) return '-';

  const startYear = parseInt(match[1], 10);
  const startMonth = parseInt(match[2], 10);
  const startDay = parseInt(match[3], 10);

  const ref = referenceDate
    ? referenceDate
    : new Date(Date.now() + 8 * 60 * 60 * 1000);
  const refYear = ref.getUTCFullYear();
  const refMonth = ref.getUTCMonth() + 1;
  const refDay = ref.getUTCDate();

  let years = refYear - startYear;
  let months = refMonth - startMonth;

  if (refDay < startDay) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) {
    return '0 Tahun 0 Bulan';
  }

  return `${years} Tahun ${months} Bulan`;
}

export function computeVerificationCode(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `YPS-${hex}`;
}

export function buildTreasurerQrPayload(
  employee: Employee,
  entry: PayrollEntry,
  computed: PayrollComputed,
  settings: Pick<
    FoundationSettings,
    'namaYayasan' | 'namaSit' | 'namaPenandatangan' | 'jabatanPenandatangan'
  >,
): { qrText: string; verificationCode: string } {
  const verificationCode = computeVerificationCode(
    `${settings.namaYayasan}|${entry.periode}|${employee.niy}|${computed.uangTunaiDiterima}|${settings.namaPenandatangan}`,
  );
  const qrText = [
    'DOKUMEN SAH SLIP GAJI YAYASAN',
    `Lembaga: ${settings.namaYayasan} - ${settings.namaSit}`,
    `Periode: ${formatPeriodeLabel(entry.periode)}`,
    `Pegawai: ${employee.namaLengkap} (NIY ${employee.niy})`,
    `Gaji Diuangkan: ${formatRupiah(computed.uangTunaiDiterima)}`,
    `Ditandatangani: ${settings.namaPenandatangan} (${settings.jabatanPenandatangan})`,
    `Kode Verifikasi: ${verificationCode}`,
  ].join('\n');
  return { qrText, verificationCode };
}

export function validateLiveSelfiePayload(
  payload: {
    selfieDataUrl?: unknown;
    captureSource?: unknown;
    capturedAt?: unknown;
  },
  nowMs: number = Date.now(),
): { valid: boolean; error?: string } {
  const dataUrl = typeof payload.selfieDataUrl === 'string' ? payload.selfieDataUrl.trim() : '';
  if (!dataUrl || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUrl)) {
    return {
      valid: false,
      error: 'Foto selfie wajib diambil langsung dari kamera sebelum menyimpan absensi.',
    };
  }
  if (payload.captureSource !== 'live_camera') {
    return {
      valid: false,
      error: 'Absensi hanya menerima foto selfie langsung dari kamera perangkat (tidak menerima unggah foto).',
    };
  }
  const capturedMs =
    typeof payload.capturedAt === 'string' ? Date.parse(payload.capturedAt) : Number.NaN;
  if (!Number.isFinite(capturedMs)) {
    return {
      valid: false,
      error: 'Waktu pengambilan foto selfie tidak valid. Silakan ambil ulang foto kamera.',
    };
  }
  const ageMs = nowMs - capturedMs;
  if (ageMs > 5 * 60 * 1000 || ageMs < -60 * 1000) {
    return {
      valid: false,
      error: 'Foto selfie sudah kedaluwarsa (> 5 menit). Silakan ambil ulang foto selfie langsung dari kamera.',
    };
  }
  return { valid: true };
}

