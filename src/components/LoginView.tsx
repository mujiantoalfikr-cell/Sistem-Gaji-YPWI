import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../utils/api';
import type { AuthUser } from '../shared/types';

interface LoginViewProps {
  foundation: {
    namaYayasan: string;
    namaSit: string;
    alamatLengkap: string;
    logoDataUrl: string;
  };
  onLoginSuccess: (user: AuthUser) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ foundation, onLoginSuccess }) => {
  const [noHp, setNoHp] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!noHp.trim() || !password) {
      setError('Nomor HP dan password wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ noHp: noHp.trim(), password }),
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAccount = (phone: string) => {
    setNoHp(phone);
    setPassword('123456');
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Institutional Panel */}
      <div className="lg:w-[46%] bg-teal-900 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-4 mb-10">
            <div className="w-16 h-16 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
              {foundation.logoDataUrl ? (
                <img
                  src={foundation.logoDataUrl}
                  alt={`Logo ${foundation.namaSit}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <ShieldCheck className="w-8 h-8 text-teal-700" />
              )}
            </div>
            <div>
              <p className="text-sm font-medium text-teal-200">{foundation.namaYayasan}</p>
              <h1 className="text-xl font-bold tracking-tight text-white">{foundation.namaSit}</h1>
            </div>
          </div>

          <div className="max-w-md space-y-4">
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
              SIMGAJI & ABSENSI YAYASAN
            </h2>
            <p className="text-teal-100/90 text-base leading-relaxed">
              Sistem terintegrasi absensi pegawai berbasis titik lokasi GPS dan foto selfie,
              pengajuan ijin/sakit, serta penggajian guru dan staf jenjang TKIT, SDIT, dan SMPIT.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-teal-800 space-y-2 text-sm text-teal-100/80">
          <p className="font-medium text-white">Alamat Lembaga</p>
          <p>{foundation.alamatLengkap}</p>
          <p className="text-xs text-teal-200/80 pt-2">
            Jenjang Terintegrasi: TKIT · SDIT · SMPIT · Sekretariat Yayasan
          </p>
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="mb-6">
            <h3 className="text-2xl font-bold text-slate-900">Masuk ke Portal</h3>
            <p className="text-sm text-slate-600 mt-1">
              Gunakan Nomor HP terdaftar sebagai username akun Anda.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-hp" className="block text-sm font-medium text-slate-700 mb-1.5">
                Username (No. HP)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-hp"
                  type="tel"
                  autoComplete="username"
                  value={noHp}
                  onChange={(e) => setNoHp(e.target.value)}
                  placeholder="Contoh: 081241000001"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-md"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? 'Memverifikasi...' : 'Masuk ke Sistem'}
            </button>
          </form>

          {/* Demo Account Quick Fill */}
          <div className="mt-7 pt-6 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-600 mb-3">
              Akun Contoh Awal (Password awal: <span className="font-mono text-slate-900">123456</span> — dapat diganti setelah login):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => fillDemoAccount('081241000001')}
                className="min-h-[44px] px-3 py-2 text-left border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 rounded-lg transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>Admin / Bendahara</span>
                </div>
                <p className="text-xs text-slate-500 font-mono mt-0.5">081241000001</p>
              </button>

              <button
                type="button"
                onClick={() => fillDemoAccount('081241000004')}
                className="min-h-[44px] px-3 py-2 text-left border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 rounded-lg transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>Guru SDIT (Pegawai)</span>
                </div>
                <p className="text-xs text-slate-500 font-mono mt-0.5">081241000004</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
