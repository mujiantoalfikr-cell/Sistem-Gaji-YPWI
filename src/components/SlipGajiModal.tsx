import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, ShieldCheck, X } from 'lucide-react';
import QRCode from 'qrcode';
import {
  buildTreasurerQrPayload,
  calculateMasaKerja,
  formatPeriodeLabel,
  formatRupiah,
} from '../shared/payrollLogic';
import { downloadSlipGajiPdf } from '../utils/exportUtils';
import type {
  Employee,
  FoundationSettings,
  PayrollComputed,
  PayrollEntry,
} from '../shared/types';

interface SlipGajiModalProps {
  employee: Employee;
  entry: PayrollEntry;
  computed: PayrollComputed;
  settings: FoundationSettings;
  onClose: () => void;
}

export const SlipGajiModal: React.FC<SlipGajiModalProps> = ({
  employee,
  entry,
  computed,
  settings,
  onClose,
}) => {
  const periodLabel = formatPeriodeLabel(entry.periode);
  const todayLabel = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const computedMasaKerja = calculateMasaKerja(employee.tmt);
  const { qrText, verificationCode } = useMemo(
    () => buildTreasurerQrPayload(employee, entry, computed, settings),
    [employee, entry, computed, settings],
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrText, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrText]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4 sm:py-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Slip Gaji ${employee.namaLengkap}`}
    >
      <div className="bg-white rounded-2xl max-w-3xl w-full p-5 sm:p-7 space-y-4 my-auto shadow-xl">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 no-print">
          <h3 className="text-base font-bold text-slate-900">
            Preview Slip Gaji Resmi · {periodLabel}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => downloadSlipGajiPdf(employee, entry, computed, settings)}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Slip PDF</span>
            </button>
            <button
              type="button"
              aria-label="Tutup Slip Gaji"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Official Kop Surat Yayasan */}
        <div className="pb-4 border-b-4 border-double border-teal-800">
          {settings.kopSuratDataUrl ? (
            <img
              src={settings.kopSuratDataUrl}
              alt={`Kop Surat ${settings.namaYayasan}`}
              referrerPolicy="no-referrer"
              className="w-full max-h-32 object-contain mx-auto"
            />
          ) : (
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg border border-slate-200 p-1 flex items-center justify-center bg-white">
                {settings.logoDataUrl && (
                  <img
                    src={settings.logoDataUrl}
                    alt={`Logo ${settings.namaYayasan}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
              <div className="flex-1 text-center space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-teal-800 uppercase tracking-wider">
                  {settings.namaYayasan}
                </p>
                <h4 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight uppercase">
                  {settings.namaSit}
                </h4>
                <p className="text-xs text-slate-600">{settings.alamatLengkap}</p>
                {settings.kontakYayasan && (
                  <p className="text-[11px] text-slate-500 font-medium">{settings.kontakYayasan}</p>
                )}
              </div>
              <div className="hidden sm:block w-20 shrink-0" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="text-center">
          <h5 className="text-base font-bold text-slate-900 tracking-wide">
            SLIP GAJI PEGAWAI & GURU
          </h5>
          <p className="text-xs text-slate-600">Periode Bulan {periodLabel}</p>
        </div>

        {/* Identity Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
          <div>
            <span className="text-slate-500 block">No. Urut</span>
            <span className="font-mono font-semibold text-slate-900">{employee.noUrut}</span>
          </div>
          <div className="col-span-1 sm:col-span-2">
            <span className="text-slate-500 block">Nama Lengkap</span>
            <span className="font-semibold text-slate-900">{employee.namaLengkap}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Jenjang</span>
            <span className="font-semibold text-teal-800">{employee.jenjang}</span>
          </div>
          <div>
            <span className="text-slate-500 block">NIY</span>
            <span className="font-mono font-semibold text-slate-900">{employee.niy}</span>
          </div>
          <div>
            <span className="text-slate-500 block">TMT &amp; Masa Kerja</span>
            <span className="font-semibold text-slate-900 block">{computedMasaKerja}</span>
            <span className="font-mono text-[11px] text-slate-500">TMT {employee.tmt}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Jum. JP / Pekan</span>
            <span className="font-mono font-semibold text-slate-900">
              {employee.jumlahJpPerPekan} JP
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Jabatan</span>
            <span className="font-medium text-slate-900">{employee.jabatan}</span>
          </div>
        </div>

        {/* Earnings & Deductions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-teal-700 text-white px-4 py-2 font-bold">
              A. RINCIAN PENGHASILAN
            </div>
            <div className="divide-y divide-slate-100 px-4">
              <Row label="Gaji Pokok (Gapok)" value={formatRupiah(entry.gapok)} />
              <Row
                label={`Tunj. Jabatan (${entry.uraianTunjanganJabatan || '-'})`}
                value={formatRupiah(entry.tunjanganJabatan)}
              />
              <Row label="Tunj. Pengajar BTHQ" value={formatRupiah(entry.tunjanganBthq)} />
              <Row label="Tunj. Kinerja" value={formatRupiah(entry.tunjanganKinerja)} />
              <Row
                label={`Kelebihan Jam (${entry.kelebihanJamQty} × ${entry.pekanAktif} Pkn)`}
                value={formatRupiah(computed.kelebihanJamNominal)}
              />
              <Row
                label={`Jam Mengganti (${entry.jamMenggantiQty} JP)`}
                value={formatRupiah(computed.jamMenggantiNominal)}
              />
              <Row
                label="Total Gaji Kotor"
                value={formatRupiah(computed.totalGajiKotor)}
                bold
              />
              <Row
                label={`Tunjangan Beras (${computed.riceKg} Kg)`}
                value={formatRupiah(computed.nilaiTunjanganBeras)}
              />
              <Row
                label="GAJI KOTOR + BERAS (A)"
                value={formatRupiah(computed.gajiKotorPlusBeras)}
                highlight
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-slate-700 text-white px-4 py-2 font-bold">
                B. RINCIAN POTONGAN
              </div>
              <div className="divide-y divide-slate-100 px-4">
                <Row
                  label={`Ketidakhadiran (${entry.tidakHadirHari} hr)`}
                  value={formatRupiah(computed.potonganTidakHadir)}
                />
                <Row
                  label={`Keterlambatan (${entry.terlambatKali} kali)`}
                  value={formatRupiah(computed.potonganTerlambat)}
                />
                <Row
                  label={`Potongan Sertifikasi (${entry.potonganSertifikasiPersen}%)`}
                  value={formatRupiah(computed.potonganSertifikasi)}
                />
                <Row
                  label={`Jam Ditinggalkan (${entry.jamDitinggalkanQty} JP)`}
                  value={formatRupiah(computed.potonganJamDitinggalkan)}
                />
                <Row
                  label="TOTAL POTONGAN (B)"
                  value={formatRupiah(computed.totalPotongan)}
                  bold
                />
              </div>
            </div>

            {/* Summary & Rice Conversion */}
            <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-2">
              <div className="flex justify-between font-bold text-slate-900">
                <span>GAJI YANG DITERIMA (A - B)</span>
                <span className="font-mono tabular-nums">{formatRupiah(computed.gajiDiterima)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>
                  Harga Beras ({computed.riceKg} Kg × {formatRupiah(computed.ricePricePerKg)})
                </span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(computed.nilaiTunjanganBeras)}
                </span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>
                  {computed.riceOption === 'beras'
                    ? `Beras dalam bentuk beras ${computed.riceKg} Kg`
                    : 'Konversi Beras (Diterima Uang)'}
                </span>
                <span className="font-mono tabular-nums text-red-700">
                  {computed.riceOption === 'beras'
                    ? `- ${formatRupiah(computed.potonganKonversiBeras)}`
                    : formatRupiah(0)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-300 flex justify-between text-sm font-bold text-teal-800">
                <span>TOTAL GAJI DIUANGKAN (TUNAI)</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(computed.uangTunaiDiterima)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Signatures with Scannable Treasurer QR Barcode */}
        <div className="grid grid-cols-2 gap-6 pt-4 text-xs text-slate-800 items-end">
          <div className="text-center flex flex-col justify-between h-full min-h-[140px]">
            <p className="pt-4">Penerima,</p>
            <p className="font-bold underline">{employee.namaLengkap}</p>
          </div>
          <div className="text-center flex flex-col items-center justify-between gap-2 min-h-[140px]">
            <div>
              <p>
                {settings.kotaCetak}, {todayLabel}
              </p>
              <p>{settings.jabatanPenandatangan}</p>
            </div>
            <div className="flex flex-col items-center gap-1 my-1">
              {qrDataUrl && (
                <div className="p-1 bg-white border border-slate-200 rounded-lg inline-block">
                  <img
                    src={qrDataUrl}
                    alt={`Barcode Tanda Tangan ${settings.jabatanPenandatangan}`}
                    className="w-20 h-20 object-contain"
                  />
                </div>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500">
                <ShieldCheck className="w-3 h-3 text-teal-700" />
                <span>TTD Digital · {verificationCode}</span>
              </span>
            </div>
            <p className="font-bold underline">{settings.namaPenandatangan}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

function Row({
  label,
  value,
  bold,
  highlight,
}: {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
}) {
  return (
    <div
      className={`py-2 flex items-center justify-between gap-2 ${
        highlight ? 'font-bold text-teal-800' : bold ? 'font-bold text-slate-900' : 'text-slate-700'
      }`}
    >
      <span>{label}</span>
      <span className="font-mono tabular-nums whitespace-nowrap">{value}</span>
    </div>
  );
}
