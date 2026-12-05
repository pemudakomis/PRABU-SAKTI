import { useEffect, useState } from 'react';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppLink, useRouter } from '../../lib/router';
import { useDocumentSeo } from '../../lib/seo';
import { BrandLogo } from '../shared/BrandLogo';

export function AdminLoginPage() {
  const { user, role, authReady, isAuthorizedStaff, signInWithGoogle, signOut } = useAuth();
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useDocumentSeo({
    title: 'Masuk Redaksi — PRABU SAKTI',
    description: 'Halaman autentikasi pengelola redaksi PRABU SAKTI.',
    canonicalPath: '/admin/login',
    noindex: true,
  });

  useEffect(() => {
    if (authReady && isAuthorizedStaff) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [authReady, isAuthorizedStaff, navigate]);

  const handleLogin = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      setErrorMsg('Autentikasi tidak dapat diselesaikan. Pastikan pop-up diizinkan dan gunakan akun resmi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#081B3A] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-md border border-[#C8A45D]/50 shadow-xl overflow-hidden">
        <div className="bg-[#081B3A] px-6 py-8 text-center border-b border-[#C8A45D]/40">
          <BrandLogo variant="full" className="mb-4" />
          <h1 className="font-editorial text-2xl font-bold text-white">
            Portal Redaksi PRABU SAKTI
          </h1>
          <p className="text-xs text-[#C8A45D] uppercase tracking-wider mt-1">
            Sistem Manajemen Berita &amp; Program Sosial
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]"
            >
              {errorMsg}
            </div>
          )}

          {authReady && user && !role ? (
            <div className="space-y-4">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <p className="font-semibold mb-1">Akses Belum Terdaftar</p>
                  <p>
                    Akun yang masuk belum memiliki penetapan peran redaksi. Hubungi Super Admin atau Administrator untuk aktivasi peran.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full py-2.5 px-4 border border-slate-300 text-sm font-semibold text-[#172033] rounded hover:bg-slate-50 inline-flex items-center justify-center gap-2"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Keluar &amp; Ganti Akun</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#64748B] leading-relaxed">
                Akses dashboard redaksi dilindungi verifikasi akun dan kontrol peran berbasis server. Tidak tersedia pendaftaran publik.
              </p>

              <button
                type="button"
                disabled={loading || !authReady}
                onClick={() => void handleLogin()}
                className="w-full py-3 px-4 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 border border-[#C8A45D]/40"
              >
                <Lock className="h-4 w-4 text-[#C8A45D]" aria-hidden="true" />
                <span>{loading ? 'Memverifikasi...' : 'Masuk dengan Akun Google Resmi'}</span>
              </button>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 text-center">
            <AppLink
              href="/"
              className="text-xs font-medium text-[#64748B] hover:text-[#081B3A]"
            >
              ← Kembali ke Situs Publik
            </AppLink>
          </div>
        </div>
      </div>
    </div>
  );
}
