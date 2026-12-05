import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleAuthProvider, testConnection } from '../lib/firebase';
import { canPerformAction, type RbacAction } from '../lib/editorial';
import { recordAuditLog } from '../services/firestoreService';
import type { StaffRole } from '../types/editorial';

const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'maidahermawan5@gmail.com';

interface AuthContextValue {
  user: User | null;
  role: StaffRole | null;
  authReady: boolean;
  isAuthorizedStaff: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  can: (
    action: RbacAction,
    options?: { resourceOwnerUid?: string; targetRole?: StaffRole }
  ) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setRole(null);
        setAuthReady(true);
        return;
      }

      setUser(firebaseUser);
      try {
        // Sync private user PII record
        const userRef = doc(db, 'users', firebaseUser.uid);
        const existingUser = await getDoc(userRef);
        await setDoc(
          userRef,
          {
            uid: firebaseUser.uid,
            email: firebaseUser.email ?? '',
            displayName: firebaseUser.displayName ?? 'Pengguna',
            photoURL: firebaseUser.photoURL ?? null,
            createdAt: existingUser.exists()
              ? existingUser.data().createdAt
              : serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (
          firebaseUser.emailVerified &&
          firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL
        ) {
          setRole('SUPER_ADMIN');
        } else {
          const roleSnap = await getDoc(doc(db, 'roles', firebaseUser.uid));
          if (roleSnap.exists() && roleSnap.data().active === true) {
            setRole(roleSnap.data().role as StaffRole);
          } else {
            setRole(null);
          }
        }
      } catch {
        if (
          firebaseUser.emailVerified &&
          firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL
        ) {
          setRole('SUPER_ADMIN');
        } else {
          setRole(null);
        }
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const signInWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    if (cred.user) {
      const resolvedRole =
        cred.user.emailVerified &&
        cred.user.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL
          ? 'SUPER_ADMIN'
          : 'USER';
      await recordAuditLog({
        actorUid: cred.user.uid,
        actorEmail: cred.user.email ?? '',
        actorRole: resolvedRole,
        action: 'AUTH_LOGIN',
        targetType: 'session',
        targetId: cred.user.uid,
        summary: `Login admin via Google (${cred.user.email ?? 'tanpa email'})`,
      });
    }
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

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        authReady,
        isAuthorizedStaff: Boolean(user && role),
        signInWithGoogle,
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
