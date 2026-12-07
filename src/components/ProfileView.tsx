import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { AuthUser } from '../shared/types';

interface ProfileViewProps {
  user: AuthUser;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ user }) => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'Konfirmasi password baru tidak cocok.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage({ type: 'success', text: 'Password akun Anda berhasil diperbarui.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengubah password.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800 font-bold text-lg">
            {user.namaLengkap.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user.namaLengkap}</h2>
            <p className="text-xs text-slate-500">
              {user.jabatan} · {user.jenjang}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 text-sm pt-2">
          <div className="py-2.5 flex justify-between">
            <span className="text-slate-500">Username (No. HP)</span>
            <span className="font-mono font-semibold text-slate-900">{user.noHp}</span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-slate-500">NIY</span>
            <span className="font-mono font-semibold text-slate-900">{user.niy}</span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-slate-500">Peran Sistem</span>
            <span className="font-semibold text-teal-800 flex items-center gap-1">
              <ShieldCheck className="w-4 h-4" />
              {user.role === 'admin' ? 'Admin / Bendahara Yayasan' : 'Pegawai / Guru'}
            </span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-slate-500">Opsi Beras Terdaftar</span>
            <span className="font-semibold text-slate-900">
              {user.riceOption === 'beras' ? 'Terima Beras Fisik' : 'Terima Uang Tunai'}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-teal-700" />
          <h3 className="text-base font-bold text-slate-900">Ganti Password Mandiri</h3>
        </div>
        <p className="text-xs text-slate-500">
          Demi keamanan akun penggajian dan absensi Anda, ubah password awal dengan password pribadi.
        </p>

        {message && (
          <div
            role="alert"
            className={`p-3 rounded-lg border text-xs ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4 text-sm">
          <div>
            <label htmlFor="pw-old" className="block text-xs font-semibold text-slate-700 mb-1">
              Password Lama
            </label>
            <input
              id="pw-old"
              type="password"
              required
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="pw-new" className="block text-xs font-semibold text-slate-700 mb-1">
              Password Baru (Minimal 6 karakter)
            </label>
            <input
              id="pw-new"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="pw-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
              Ulangi Password Baru
            </label>
            <input
              id="pw-confirm"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Perbarui Password'}
          </button>
        </form>
      </div>
    </div>
  );
};
