export type UserRole = 'admin' | 'pegawai';

export type Jenjang = 'TKIT' | 'SDIT' | 'SMPIT' | 'Yayasan';

export type RiceOption = 'uang' | 'beras';

export type EmploymentStatus = 'Aktif' | 'Nonaktif';

export interface Employee {
  id: string;
  noUrut: number;
  namaLengkap: string;
  niy: string;
  noHp: string;
  role: UserRole;
  jenjang: Jenjang;
  jabatan: string;
  tmt: string; // YYYY-MM-DD
  masaKerja: string;
  jumlahJpPerPekan: number;
  riceOption: RiceOption;
  statusAktif: EmploymentStatus;
}

export interface LocationPoint {
  id: string;
  nama: string;
  latitude: number;
  longitude: number;
  radiusMeter: number;
  aktif: boolean;
}

export interface JenjangCheckoutTimes {
  TKIT: string; // HH:mm
  SDIT: string;
  SMPIT: string;
  Yayasan: string;
}

export interface CheckoutRules {
  jamMasukBatas: string; // e.g. "07:30"
  seninKamis: JenjangCheckoutTimes;
  jumat: JenjangCheckoutTimes;
  sabtu: JenjangCheckoutTimes;
}

export interface FoundationSettings {
  namaYayasan: string;
  namaSit: string;
  alamatLengkap: string;
  kontakYayasan?: string;
  kotaCetak: string;
  namaPenandatangan: string;
  jabatanPenandatangan: string;
  logoDataUrl: string; // URL or base64 data URI
  kopSuratDataUrl?: string; // Optional custom Kop Yayasan banner image
  riceKg: number;
  ricePricePerKg: number;
  outsideRadiusPolicy: 'flag' | 'block';
  earlyCheckoutPolicy: 'warn' | 'block';
  locations: LocationPoint[];
  checkoutRules: CheckoutRules;
  waConfig: {
    provider: 'cloud_api' | 'webhook' | 'wa_web';
    phoneNumberId: string;
    webhookUrl: string;
    hasToken: boolean; // masked on client; actual token stays server-side
    tokenPreview?: string;
  };
}

export type AttendanceCheckStatus = 'Tepat Waktu' | 'Terlambat';
export type GeofenceStatus = 'Dalam Radius' | 'Di Luar Radius';
export type CheckoutStatus = 'Normal' | 'Pulang Cepat';

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  tanggal: string; // YYYY-MM-DD
  checkInTime?: string; // HH:mm:ss
  checkInTimestamp?: string; // ISO
  checkInStatus?: AttendanceCheckStatus;
  checkInLocationName?: string;
  checkInDistanceMeters?: number;
  checkInGeofenceStatus?: GeofenceStatus;
  checkInLat?: number;
  checkInLng?: number;
  checkInSelfieUrl?: string;
  checkOutTime?: string; // HH:mm:ss
  checkOutTimestamp?: string; // ISO
  checkOutStatus?: CheckoutStatus;
  checkOutEarliestAllowed?: string; // HH:mm
  checkOutLocationName?: string;
  checkOutDistanceMeters?: number;
  checkOutGeofenceStatus?: GeofenceStatus;
  checkOutLat?: number;
  checkOutLng?: number;
  checkOutSelfieUrl?: string;
  verificationNote?: string;
  verifiedByAdmin?: boolean;
}

export type LeaveType = 'Ijin' | 'Sakit';
export type LeaveStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  jenis: LeaveType;
  tanggalMulai: string; // YYYY-MM-DD
  tanggalSelesai: string; // YYYY-MM-DD
  alasan: string;
  buktiDataUrl?: string;
  status: LeaveStatus;
  catatanAdmin?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface PayrollEntry {
  id: string;
  employeeId: string;
  periode: string; // YYYY-MM
  gapok: number;
  tunjanganJabatan: number;
  uraianTunjanganJabatan: string;
  tunjanganBthq: number;
  tunjanganKinerja: number;
  kelebihanJamQty: number;
  pekanAktif: number;
  tarifPerJp: number;
  jamMenggantiQty: number;
  tarifJamMengganti: number;
  tidakHadirHari: number;
  tarifTidakHadir: number;
  terlambatKali: number;
  tarifTerlambat: number;
  potonganSertifikasiPersen: number;
  jamDitinggalkanQty: number;
  tarifJamDitinggalkan: number;
  catatan?: string;
}

export interface PayrollComputed {
  kelebihanJamNominal: number;
  jamMenggantiNominal: number;
  totalGajiKotor: number;
  nilaiTunjanganBeras: number;
  gajiKotorPlusBeras: number; // (A)
  potonganTidakHadir: number;
  potonganTerlambat: number;
  potonganSertifikasi: number;
  potonganJamDitinggalkan: number;
  totalPotongan: number; // (B)
  gajiDiterima: number; // (A - B)
  potonganKonversiBeras: number;
  uangTunaiDiterima: number;
  riceOption: RiceOption;
  riceKg: number;
  ricePricePerKg: number;
  keteranganBeras: string;
}

export interface WhatsAppLogItem {
  id: string;
  employeeId: string;
  namaLengkap: string;
  noHp: string;
  periode: string;
  status: 'Terkirim' | 'Gagal' | 'Menunggu' | 'Dibuka via WA Web';
  method: 'cloud_api' | 'webhook' | 'wa_web';
  messagePreview: string;
  detail?: string;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  noHp: string;
  namaLengkap: string;
  niy: string;
  role: UserRole;
  jenjang: Jenjang;
  jabatan: string;
  riceOption: RiceOption;
}
