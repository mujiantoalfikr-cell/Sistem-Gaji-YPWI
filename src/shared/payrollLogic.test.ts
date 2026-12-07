import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTreasurerQrPayload,
  calculateMasaKerja,
  calculatePayroll,
  evaluateGeofence,
  getEarliestCheckoutTime,
  haversineDistanceMeters,
  isEarlyCheckout,
  isLateCheckIn,
  normalizePhoneNumber,
  toInternationalWaPhone,
} from './payrollLogic';
import { INITIAL_EMPLOYEES, INITIAL_SETTINGS } from './seedData';
import type { PayrollEntry } from './types';

const sampleEntry: PayrollEntry = {
  id: 'pay-test-1',
  employeeId: 'emp-4',
  periode: '2026-12',
  gapok: 2000000,
  tunjanganJabatan: 300000,
  uraianTunjanganJabatan: 'Wali Kelas 5A',
  tunjanganBthq: 200000,
  tunjanganKinerja: 300000,
  kelebihanJamQty: 5,
  pekanAktif: 4,
  tarifPerJp: 8000, // 5 * 4 * 8000 = 160000
  jamMenggantiQty: 2,
  tarifJamMengganti: 8000, // 2 * 8000 = 16000
  tidakHadirHari: 1,
  tarifTidakHadir: 25000, // 25000
  terlambatKali: 2,
  tarifTerlambat: 10000, // 20000
  potonganSertifikasiPersen: 5, // 5% * 2000000 = 100000
  jamDitinggalkanQty: 1,
  tarifJamDitinggalkan: 8000, // 8000
};

test('calculatePayroll computes gross, rice conversion, deductions, and cash correctly for riceOption = uang', () => {
  const computed = calculatePayroll(
    sampleEntry,
    { riceOption: 'uang' },
    { riceKg: 10, ricePricePerKg: 14000 },
  );

  assert.equal(computed.kelebihanJamNominal, 160000);
  assert.equal(computed.jamMenggantiNominal, 16000);
  assert.equal(computed.totalGajiKotor, 2976000);
  assert.equal(computed.nilaiTunjanganBeras, 140000);
  assert.equal(computed.gajiKotorPlusBeras, 3116000);
  assert.equal(computed.potonganTidakHadir, 25000);
  assert.equal(computed.potonganTerlambat, 20000);
  assert.equal(computed.potonganSertifikasi, 100000);
  assert.equal(computed.potonganJamDitinggalkan, 8000);
  assert.equal(computed.totalPotongan, 153000);
  assert.equal(computed.gajiDiterima, 2963000);
  assert.equal(computed.potonganKonversiBeras, 0);
  assert.equal(computed.uangTunaiDiterima, 2963000);
});

test('calculatePayroll deducts rice price from cash when riceOption = beras while keeping rice value transparent', () => {
  const computed = calculatePayroll(
    sampleEntry,
    { riceOption: 'beras' },
    { riceKg: 10, ricePricePerKg: 14000 },
  );

  assert.equal(computed.nilaiTunjanganBeras, 140000);
  assert.equal(computed.gajiDiterima, 2963000);
  assert.equal(computed.potonganKonversiBeras, 140000);
  assert.equal(computed.uangTunaiDiterima, 2823000);
  assert.match(computed.keteranganBeras, /10 Kg/);
});

test('geofencing haversine distance and radius evaluation work accurately', () => {
  const samePoint = haversineDistanceMeters(-2.6167, 120.4333, -2.6167, 120.4333);
  assert.equal(samePoint, 0);

  const inside = evaluateGeofence(-2.6168, 120.4334, INITIAL_SETTINGS.locations);
  assert.equal(inside.inRadius, true);
  assert.ok(inside.distanceMeters < 100);

  const outside = evaluateGeofence(-2.625, 120.445, INITIAL_SETTINGS.locations);
  assert.equal(outside.inRadius, false);
  assert.ok(outside.distanceMeters > 500);
});

test('earliest checkout rules respect jenjang and day of week (Mon-Thu, Fri, Sat)', () => {
  const rules = INITIAL_SETTINGS.checkoutRules;

  // Monday (day 1) for TKIT -> 12:30
  const monTkit = getEarliestCheckoutTime('TKIT', 1, rules);
  assert.equal(monTkit.earliestTime, '12:30');
  assert.equal(isEarlyCheckout('12:15', monTkit.earliestTime), true);
  assert.equal(isEarlyCheckout('12:35', monTkit.earliestTime), false);

  // Friday (day 5) for SMPIT -> 11:45
  const friSmpit = getEarliestCheckoutTime('SMPIT', 5, rules);
  assert.equal(friSmpit.earliestTime, '11:45');
  assert.equal(isEarlyCheckout('11:30', friSmpit.earliestTime), true);

  // Saturday (day 6) for SDIT -> 12:30
  const satSdit = getEarliestCheckoutTime('SDIT', 6, rules);
  assert.equal(satSdit.earliestTime, '12:30');

  assert.equal(isLateCheckIn('07:35', rules.jamMasukBatas), true);
  assert.equal(isLateCheckIn('07:25', rules.jamMasukBatas), false);
});

test('phone normalization formats Indonesian phone numbers cleanly', () => {
  assert.equal(normalizePhoneNumber('+62 812-4100-0001'), '081241000001');
  assert.equal(normalizePhoneNumber('81241000001'), '081241000001');
  assert.equal(toInternationalWaPhone('081241000001'), '6281241000001');
});

test('calculateMasaKerja automatically computes years and months from TMT', () => {
  const ref = new Date(Date.UTC(2026, 11, 7)); // 2026-12-07
  assert.equal(calculateMasaKerja('2016-07-01', ref), '10 Tahun 5 Bulan');
  assert.equal(calculateMasaKerja('2024-07-15', ref), '2 Tahun 4 Bulan'); // day 7 < 15 borrows 1 month
  assert.equal(calculateMasaKerja('2028-01-01', ref), '0 Tahun 0 Bulan');
  assert.equal(calculateMasaKerja('', ref), '-');
});

test('buildTreasurerQrPayload generates deterministic verification code and signed slip metadata', () => {
  const emp = INITIAL_EMPLOYEES[3];
  const computed = calculatePayroll(sampleEntry, emp, INITIAL_SETTINGS);
  const res1 = buildTreasurerQrPayload(emp, sampleEntry, computed, INITIAL_SETTINGS);
  const res2 = buildTreasurerQrPayload(emp, sampleEntry, computed, INITIAL_SETTINGS);

  assert.match(res1.verificationCode, /^YPS-[0-9A-F]{8}$/);
  assert.equal(res1.verificationCode, res2.verificationCode);
  assert.match(res1.qrText, /DOKUMEN SAH SLIP GAJI YAYASAN/);
  assert.match(res1.qrText, new RegExp(emp.niy));
  assert.match(res1.qrText, new RegExp(res1.verificationCode));
});
