import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, testConnection } from '../lib/firebase';
import {
  canPerformAction,
  extractUsernameDisplay,
  isInternalUsernameEmail,
  resolveLoginEmail,
  type RbacAction,
} from '../lib/editorial';
import {
  claimSuperAdminBootstrap,
  ensureBootstrapPublicClaimed,
  fetchBootstrapStatus,
  recordAuditLog,
} from '../services/firestoreService';
import type { StaffRole } from '../types/editorial';

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'Metode login Email/Password belum diaktifkan di Firebase Console. Buka Firebase Console → Authentication → Sign-in method lalu aktifkan Email/Password.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Username/email atau password tidak cocok.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Username atau email tersebut sudah digunakan oleh akun lain.';
  }
  if (code === 'auth/weak-password') {
    return 'Password terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan gagal. Tunggu beberapa menit sebelum mencoba lagi.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain aplikasi belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'Sesi terlalu lama. Silakan masukkan password saat ini atau login ulang terlebih dahulu.';
  }
  if (msg && !msg.startsWith('Firebase:')) {
    return msg;
  }
  return 'Terjadi kendala autentikasi. Periksa kembali kredensial dan koneksi Anda.';
}

interface AuthContextValue {
  user: User | null;
  role: StaffRole | null;
  authReady: boolean;
  bootstrapClaimed: boolean | null;
  setupCodeRequired: boolean;
  isAuthorizedStaff: boolean;
  displayLoginIdentifier: string;
  refreshBootstrapStatus: () => Promise<void>;
  setupSuperAdmin: (input: {
    usernameOrEmail: string;
    displayName: string;
    password: string;
    setupCode?: string;
  }) => Promise<void>;
  signInWithCredentials: (usernameOrEmail: string, password: string) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  sendPasswordReset: (usernameOrEmail: string) => Promise<void>;
  signOut: () => Promise<void>;
  can: (
    action: RbacAction,
    options?: { resourceOwnerUid?: string; targetRole?: StaffRole }
  ) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
let bootstrapPublicEnsured = false;

async function resolveUserStaffRole(uid: string): Promise<StaffRole | null> {
  const bootstrapSnap = await getDoc(doc(db, 'system', 'bootstrap'));
  if (
    bootstrapSnap.exists() &&
    bootstrapSnap.data().claimed === true &&
    bootstrapSnap.data().ownerUid === uid
  ) {
    return 'SUPER_ADMIN';
  }

  const roleSnap = await getDoc(doc(db, 'roles', uid));
  if (roleSnap.exists() && roleSnap.data().active === true) {
    return roleSnap.data().role as StaffRole;
  }

  return null;
}

async function syncUserProfileSafe(firebaseUser: User, displayNameOverride?: string): Promise<void> {
  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const existingUser = await getDoc(userRef);
    const nextDisplayName =
      displayNameOverride?.trim() ||
      firebaseUser.displayName?.trim() ||
      (existingUser.exists() ? String(existingUser.data().displayName ?? '').trim() : '') ||
      'Pengguna';

    if (existingUser.exists()) {
      await updateDoc(userRef, {
        email: firebaseUser.email ?? '',
        displayName: nextDisplayName,
        photoURL: firebaseUser.photoURL ?? null,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        uid: firebaseUser.uid,
        email: firebaseUser.email ?? '',
        displayName: nextDisplayName,
        photoURL: firebaseUser.photoURL ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Non-blocking profile sync skipped:', err);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootstrapClaimed, setBootstrapClaimed] = useState<boolean | null>(null);
  const [setupCodeRequired, setSetupCodeRequired] = useState(false);

  const refreshBootstrapStatus = useCallback(async () => {
    let serverClaimed = false;
    try {
      const res = await fetch('/api/auth/setup-status');
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const payload = (await res.json()) as {
          setupCodeRequired?: boolean;
          bootstrapClaimed?: boolean;
        };
        setSetupCodeRequired(Boolean(payload.setupCodeRequired));
        serverClaimed = Boolean(payload.bootstrapClaimed);
      } else {
        setSetupCodeRequired(false);
      }
    } catch {
      setSetupCodeRequired(false);
    }

    if (serverClaimed) {
      setBootstrapClaimed(true);
      return;
    }

    try {
      const status = await fetchBootstrapStatus();
      setBootstrapClaimed(status.claimed);
    } catch {
      setBootstrapClaimed(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      void testConnection();
    }
    void refreshBootstrapStatus();

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setRole(null);
        setAuthReady(true);
        return;
      }

      setUser(firebaseUser);
      try {
        const resolvedRole = await resolveUserStaffRole(firebaseUser.uid);
        setRole(resolvedRole);
        if (resolvedRole === 'SUPER_ADMIN') {
          setBootstrapClaimed(true);
          if (!bootstrapPublicEnsured) {
            bootstrapPublicEnsured = true;
            void ensureBootstrapPublicClaimed();
          }
        }
      } catch {
        setRole(null);
      } finally {
        setAuthReady(true);
      }

      void syncUserProfileSafe(firebaseUser);
    });

    return () => unsub();
  }, [refreshBootstrapStatus]);

  const setupSuperAdmin = async (input: {
    usernameOrEmail: string;
    displayName: string;
    password: string;
    setupCode?: string;
  }) => {
    const status = await fetchBootstrapStatus();
    if (status.claimed) {
      setBootstrapClaimed(true);
      throw new Error('Akun Super Admin sudah dikonfigurasi. Silakan masuk dengan kredensial yang ada.');
    }

    if (setupCodeRequired) {
      const verifyRes = await fetch('/api/auth/verify-setup-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: input.setupCode ?? '' }),
      });
      const verifyData = (await verifyRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || 'Kode aktivasi Super Admin tidak valid.');
      }
    }

    const loginEmail = resolveLoginEmail(input.usernameOrEmail);
    if (!loginEmail) {
      throw new Error('Username atau email tidak valid.');
    }

    const displayUsername = extractUsernameDisplay(
      loginEmail,
      input.usernameOrEmail.includes('@') ? undefined : input.usernameOrEmail
    );

    let activeUser: User;
    try {
      const cred = await createUserWithEmailAndPassword(auth, loginEmail, input.password);
      activeUser = cred.user;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code ?? '')
          : '';
      if (code === 'auth/email-already-in-use') {
        // Recover cleanly if a previous partial attempt created Auth user before bootstrap finished
        const existingCred = await signInWithEmailAndPassword(auth, loginEmail, input.password);
        activeUser = existingCred.user;
      } else {
        throw err;
      }
    }

    await updateProfile(activeUser, { displayName: input.displayName.trim() });

    await claimSuperAdminBootstrap({
      uid: activeUser.uid,
      email: loginEmail,
      username: displayUsername,
      displayName: input.displayName.trim(),
    });

    await syncUserProfileSafe(activeUser, input.displayName.trim());

    setUser(activeUser);
    setRole('SUPER_ADMIN');
    setBootstrapClaimed(true);
  };

  const signInWithCredentials = async (usernameOrEmail: string, password: string) => {
    const loginEmail = resolveLoginEmail(usernameOrEmail);
    if (!loginEmail) {
      throw new Error('Masukkan username atau email yang valid.');
    }

    const cred = await signInWithEmailAndPassword(auth, loginEmail, password);
    const resolvedRole = await resolveUserStaffRole(cred.user.uid);
    if (!resolvedRole) {
      await firebaseSignOut(auth);
      setUser(null);
      setRole(null);
      throw new Error(
        'Akun ini nonaktif atau belum memiliki peran redaksi. Hubungi Super Admin atau Administrator.'
      );
    }

    setUser(cred.user);
    setRole(resolvedRole);
    if (resolvedRole === 'SUPER_ADMIN') {
      setBootstrapClaimed(true);
      if (!bootstrapPublicEnsured) {
        bootstrapPublicEnsured = true;
        void ensureBootstrapPublicClaimed();
      }
    }
    void syncUserProfileSafe(cred.user);

    await recordAuditLog({
      actorUid: cred.user.uid,
      actorEmail: cred.user.email ?? loginEmail,
      actorRole: resolvedRole,
      action: 'AUTH_LOGIN',
      targetType: 'session',
      targetId: cred.user.uid,
      summary: `Login redaksi (${extractUsernameDisplay(cred.user.email ?? loginEmail)})`,
    });
  };

  const changeOwnPassword = async (currentPassword: string, newPassword: string) => {
    if (!auth.currentUser || !auth.currentUser.email) {
      throw new Error('Sesi pengguna tidak ditemukan. Silakan masuk ulang.');
    }
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
    await reauthenticateWithCredential(auth.currentUser, credential);
    await updatePassword(auth.currentUser, newPassword);

    await recordAuditLog({
      actorUid: auth.currentUser.uid,
      actorEmail: auth.currentUser.email,
      actorRole: role ?? 'STAFF',
      action: 'AUTH_PASSWORD_CHANGE',
      targetType: 'user',
      targetId: auth.currentUser.uid,
      summary: `Pembaruan password akun (${extractUsernameDisplay(auth.currentUser.email)})`,
    });
  };

  const sendPasswordReset = async (usernameOrEmail: string) => {
    const resolved = resolveLoginEmail(usernameOrEmail);
    if (!resolved || isInternalUsernameEmail(resolved)) {
      throw new Error(
        'Reset email otomatis hanya berlaku untuk akun yang menggunakan alamat email asli. Untuk akun username internal, hubungi Super Admin untuk membuat akun/kredensial baru.'
      );
    }
    await sendPasswordResetEmail(auth, resolved);
  };

  const signOut = async () => {
    if (user) {
      await recordAuditLog({
        actorUid: user.uid,
        actorEmail: user.email ?? '',
        actorRole: role ?? 'NONE',
        action: 'AUTH_LOGOUT',
        targetType: 'session',
        targetId: user.uid,
        summary: 'Logout dari dashboard admin',
      });
    }
    await firebaseSignOut(auth);
  };

  const can = (
    action: RbacAction,
    options?: { resourceOwnerUid?: string; targetRole?: StaffRole }
  ) => {
    return canPerformAction(role, action, {
      ...options,
      actorUid: user?.uid,
    });
  };

  const displayLoginIdentifier = user?.email ? extractUsernameDisplay(user.email) : '';

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        authReady,
        bootstrapClaimed,
        setupCodeRequired,
        isAuthorizedStaff: Boolean(user && role),
        displayLoginIdentifier,
        refreshBootstrapStatus,
        setupSuperAdmin,
        signInWithCredentials,
        changeOwnPassword,
        sendPasswordReset,
        signOut,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

