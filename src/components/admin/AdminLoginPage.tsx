import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogOut, ShieldAlert, ShieldCheck, UserPlus } from 'lucide-react';
import { mapFirebaseAuthError, useAuth } from '../../context/AuthContext';
import { AppLink, useRouter } from '../../lib/router';
import { useDocumentSeo } from '../../lib/seo';
import { staffLoginSchema, staffSetupSchema } from '../../lib/validation';
import { BrandLogo } from '../shared/BrandLogo';

export function AdminLoginPage() {
  const {
    user,
    role,
    authReady,
    bootstrapClaimed,
    setupCodeRequired,
    isAuthorizedStaff,
    setupSuperAdmin,
    signInWithCredentials,
    sendPasswordReset,
    signOut,
  } = useAuth();
  const { navigate } = useRouter();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // First-run Super Admin setup form state
  const [setupIdentifier, setSetupIdentifier] = useState('');
  const [setupDisplayName, setSetupDisplayName] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [showSetupPw, setShowSetupPw] = useState(false);

  // Reset password state
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [manualLoginMode, setManualLoginMode] = useState(false);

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

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const parsed = staffLoginSchema.safeParse({
      usernameOrEmail: loginIdentifier,
      password: loginPassword,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali username dan password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithCredentials(parsed.data.usernameOrEmail, parsed.data.password);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const parsed = staffSetupSchema.safeParse({
      usernameOrEmail: setupIdentifier,
      displayName: setupDisplayName,
      password: setupPassword,
      confirmPassword: setupConfirmPassword,
      setupCode: setupCodeRequired ? setupCode : undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali formulir aktivasi Super Admin.');
      return;
    }

    setLoading(true);
    try {
      await setupSuperAdmin({
        usernameOrEmail: parsed.data.usernameOrEmail,
        displayName: parsed.data.displayName,
        password: parsed.data.password,
        setupCode: parsed.data.setupCode,
      });
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!resetEmail.trim()) {
      setErrorMsg('Masukkan alamat email akun yang terdaftar.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(resetEmail);
      setInfoMsg('Tautan pengaturan ulang password telah dikirim ke alamat email tersebut.');
      setShowResetBox(false);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const isCheckingStatus = !authReady || bootstrapClaimed === null;

  return (
    <div className="min-h-screen bg-[#081B3A] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-md border border-[#C8A45D]/50 shadow-xl overflow-hidden">
        <div className="bg-[#081B3A] px-6 py-7 text-center border-b border-[#C8A45D]/40">
          <BrandLogo variant="full" className="mb-3" />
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
              className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800 leading-relaxed"
            >
              {infoMsg}
            </div>
          )}

          {isCheckingStatus ? (
            <div className="py-8 text-center text-xs text-[#64748B]">
              Memeriksa status autentikasi redaksi...
            </div>
          ) : authReady && user && !role && !loading ? (
            <div className="space-y-4">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <p className="font-semibold mb-1">Akses Belum Aktif atau Nonaktif</p>
                  <p>
                    Akun yang masuk belum memiliki penetapan peran redaksi aktif. Hubungi Super Admin atau Administrator untuk aktivasi peran.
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
          ) : bootstrapClaimed === false && !manualLoginMode ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4" noValidate>
              <div className="p-3.5 bg-[#F4F5F7] border border-[#C8A45D]/40 rounded text-xs text-[#172033] flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#081B3A]" />
                <div>
                  <p className="font-bold text-[#081B3A]">Aktivasi Akun Super Admin Pertama</p>
                  <p className="text-[#64748B] mt-0.5 leading-relaxed">
                    Belum ada Super Admin terdaftar. Tentukan username (atau email) dan password Super Admin Anda sendiri. Pengaturan ini hanya dilakukan satu kali.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-username"
                  className="block text-xs font-semibold text-[#081B3A] mb-1"
                >
                  Username atau Email Super Admin
                </label>
                <input
                  id="setup-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  value={setupIdentifier}
                  onChange={(e) => {
                    setErrorMsg('');
                    setSetupIdentifier(e.target.value);
                  }}
                  placeholder="mis. superadmin atau admin@prabusakti.id"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="setup-name"
                  className="block text-xs font-semibold text-[#081B3A] mb-1"
                >
                  Nama Lengkap
                </label>
                <input
                  id="setup-name"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  value={setupDisplayName}
                  onChange={(e) => {
                    setErrorMsg('');
                    setSetupDisplayName(e.target.value);
                  }}
                  placeholder="Pemimpin Redaksi / Super Admin"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-semibold text-[#081B3A] mb-1"
                >
                  Password (min. 8 karakter, huruf &amp; angka)
                </label>
                <div className="relative">
                  <input
                    id="setup-password"
                    name="password"
                    type={showSetupPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={setupPassword}
                    onChange={(e) => {
                      setErrorMsg('');
                      setSetupPassword(e.target.value);
                    }}
                    placeholder="Minimal 8 karakter"
                    className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPw((v) => !v)}
                    aria-label={showSetupPw ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-[#081B3A]"
                  >
                    {showSetupPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-confirm-password"
                  className="block text-xs font-semibold text-[#081B3A] mb-1"
                >
                  Konfirmasi Password
                </label>
                <input
                  id="setup-confirm-password"
                  name="confirmPassword"
                  type={showSetupPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={setupConfirmPassword}
                  onChange={(e) => {
                    setErrorMsg('');
                    setSetupConfirmPassword(e.target.value);
                  }}
                  placeholder="Ulangi password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                  required
                />
              </div>

              {setupCodeRequired && (
                <div>
                  <label
                    htmlFor="setup-code"
                    className="block text-xs font-semibold text-[#081B3A] mb-1"
                  >
                    Kode Aktivasi Server
                  </label>
                  <input
                    id="setup-code"
                    name="setupCode"
                    type="password"
                    value={setupCode}
                    onChange={(e) => setSetupCode(e.target.value)}
                    placeholder="Masukkan ADMIN_SETUP_CODE"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                    required
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 border border-[#C8A45D]/40"
              >
                <UserPlus className="h-4 w-4 text-[#C8A45D]" aria-hidden="true" />
                <span>{loading ? 'Menyimpan Akun Super Admin...' : 'Buat Akun Super Admin & Masuk'}</span>
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg('');
                    setManualLoginMode(true);
                  }}
                  className="text-xs font-medium text-[#081B3A] hover:underline"
                >
                  Sudah memiliki akun redaksi? Masuk dengan username/email
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {bootstrapClaimed === false && (
                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setInfoMsg('');
                      setManualLoginMode(false);
                    }}
                    className="text-xs font-medium text-[#081B3A] hover:underline"
                  >
                    ← Kembali ke Aktivasi Super Admin Pertama
                  </button>
                </div>
              )}
              <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Masuk menggunakan username atau email dan password akun redaksi yang terdaftar.
                </p>

                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-semibold text-[#081B3A] mb-1"
                  >
                    Username atau Email
                  </label>
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setErrorMsg('');
                      setLoginIdentifier(e.target.value);
                    }}
                    placeholder="superadmin atau email@domain.id"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-[#081B3A] mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showLoginPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => {
                        setErrorMsg('');
                        setLoginPassword(e.target.value);
                      }}
                      placeholder="Masukkan password"
                      className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label={showLoginPw ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-[#081B3A]"
                    >
                      {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 border border-[#C8A45D]/40"
                >
                  <Lock className="h-4 w-4 text-[#C8A45D]" aria-hidden="true" />
                  <span>{loading ? 'Memverifikasi...' : 'Masuk Dashboard Redaksi'}</span>
                </button>
              </form>

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setShowResetBox((v) => !v)}
                  className="text-xs font-medium text-[#081B3A] hover:underline inline-flex items-center gap-1"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lupa password akun email?</span>
                </button>
              </div>

              {showResetBox && (
                <form
                  onSubmit={handlePasswordReset}
                  className="p-3 bg-[#F4F5F7] border border-slate-200 rounded space-y-2.5 text-xs"
                >
                  <label htmlFor="reset-email" className="block font-semibold text-[#081B3A]">
                    Kirim tautan reset ke email terdaftar
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="nama@domain.id"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-3 py-1.5 bg-[#081B3A] text-white font-semibold rounded"
                  >
                    Kirim Tautan Reset
                  </button>
                </form>
              )}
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

