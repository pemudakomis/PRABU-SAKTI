import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RefreshCw, UserPlus } from 'lucide-react';
import { mapFirebaseAuthError, useAuth } from '../../context/AuthContext';
import { extractUsernameDisplay, resolveLoginEmail } from '../../lib/editorial';
import { createStaffFirebaseAccount } from '../../lib/firebase';
import { createStaffUserSchema } from '../../lib/validation';
import {
  deleteRoleAssignment,
  fetchRoleAssignments,
  saveRoleAssignment,
} from '../../services/firestoreService';
import { AdminPaginationBar } from './AdminPaginationBar';
import type { RoleAssignment, StaffRole } from '../../types/editorial';

function generateStrongStaffPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pool = letters + digits;
  const pick = (src: string) => src[Math.floor(Math.random() * src.length)];
  const chars = [pick(letters), pick(digits), pick(letters), pick(digits)];
  for (let i = 0; i < 8; i += 1) {
    chars.push(pick(pool));
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

const ROLE_TIER_DESCRIPTIONS: Record<StaffRole, string> = {
  AUTHOR: 'AUTHOR — Menulis draft & ajukan review artikel milik sendiri',
  EDITOR: 'EDITOR — Terbitkan berita, kelola kategori/tag & program sosial',
  PEMIMPIN_REDAKSI: 'PEMIMPIN_REDAKSI — Pimpinan Redaksi (terbit berita, kendali penuh editorial, program sosial & audit log)',
  ADMINISTRATOR: 'ADMINISTRATOR — Kelola pengaturan portal, Pemimpin Redaksi, Editor & Author',
  SUPER_ADMIN: 'SUPER_ADMIN — Kontrol penuh sistem & seluruh tingkatan akun',
};

export function AdminUsersRbacPage() {
  const { user, role, can } = useAuth();
  const [roles, setRoles] = useState<RoleAssignment[]>([]);
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [assignedRole, setAssignedRole] = useState<StaffRole>('AUTHOR');
  const [submitting, setSubmitting] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [usersPage, setUsersPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdNotice, setCreatedNotice] = useState<{
    username: string;
    displayName: string;
    password: string;
    role: StaffRole;
  } | null>(null);

  const load = async () => {
    const next = await fetchRoleAssignments();
    setRoles(next);
    setUsersPage((p) => Math.min(p, Math.max(1, Math.ceil(next.length / 20))));
  };
  useEffect(() => {
    void load();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    setErrorMsg('');
    setCreatedNotice(null);

    const parsed = createStaffUserSchema.safeParse({
      usernameOrEmail,
      displayName,
      password,
      role: assignedRole,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data pengguna baru belum valid.');
      return;
    }

    if (!can('manage_users', { targetRole: parsed.data.role })) {
      setErrorMsg('Peran Anda tidak diizinkan membuat akun dengan tingkatan tersebut.');
      return;
    }

    const loginEmail = resolveLoginEmail(parsed.data.usernameOrEmail);
    const cleanUsername = extractUsernameDisplay(
      loginEmail,
      parsed.data.usernameOrEmail.includes('@') ? undefined : parsed.data.usernameOrEmail
    );

    setSubmitting(true);
    try {
      const account = await createStaffFirebaseAccount(
        loginEmail,
        parsed.data.password,
        parsed.data.displayName
      );

      await saveRoleAssignment(
        {
          uid: account.uid,
          email: account.email,
          username: cleanUsername,
          displayName: parsed.data.displayName,
          role: parsed.data.role,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );

      setCreatedNotice({
        username: cleanUsername,
        displayName: parsed.data.displayName,
        password: parsed.data.password,
        role: parsed.data.role,
      });

      setUsernameOrEmail('');
      setDisplayName('');
      setPassword('');
      setAssignedRole('AUTHOR');
      await load();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeRoleOrStatus = async (
    target: RoleAssignment,
    nextRole: StaffRole,
    nextActive: boolean
  ) => {
    if (!user || !role) return;
    setErrorMsg('');
    if (target.uid === user.uid) {
      setErrorMsg('Anda tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.');
      return;
    }
    if (!can('manage_users', { targetRole: target.role }) || !can('manage_users', { targetRole: nextRole })) {
      setErrorMsg('Peran Anda tidak memiliki izin untuk mengubah tingkatan akun tersebut.');
      return;
    }
    setUpdatingUid(target.uid);
    try {
      await saveRoleAssignment(
        {
          uid: target.uid,
          email: target.email,
          username: target.username,
          displayName: target.displayName,
          role: nextRole,
          active: nextActive,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      await load();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleDeleteUserAccess = async (target: RoleAssignment) => {
    if (!user || !role || role !== 'SUPER_ADMIN' || target.uid === user.uid) return;
    setErrorMsg('');
    setUpdatingUid(target.uid);
    try {
      await deleteRoleAssignment(target.uid, target.displayName, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setConfirmDeleteUid(null);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus akses pengguna.');
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateUser}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3.5 text-xs h-fit"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <UserPlus className="h-4 w-4 text-[#081B3A]" aria-hidden="true" />
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
              Tambah Pengguna &amp; Tingkatan Akses
            </h2>
          </div>

          {errorMsg && (
            <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
              {errorMsg}
            </div>
          )}

          {createdNotice && (
            <div
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded space-y-1"
            >
              <p className="font-bold">Akun Staf Berhasil Dibuat ({createdNotice.role})</p>
              <p>
                Nama: <span className="font-semibold">{createdNotice.displayName}</span>
              </p>
              <p className="font-mono-tabular">
                Username/Login: <strong>{createdNotice.username}</strong>
              </p>
              <p className="font-mono-tabular">
                Password Awal: <strong>{createdNotice.password}</strong>
              </p>
              <p className="text-[11px] text-emerald-700 pt-1">
                Catat kredensial ini sekarang karena password tidak disimpan dalam bentuk teks terbuka di database.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="staff-username" className="block font-semibold text-[#081B3A] mb-1">
              Username atau Email
            </label>
            <input
              id="staff-username"
              type="text"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              placeholder="mis. redaktur.ekonomi atau nama@prabusakti.id"
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
          </div>

          <div>
            <label htmlFor="staff-display-name" className="block font-semibold text-[#081B3A] mb-1">
              Nama Lengkap
            </label>
            <input
              id="staff-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nama pengelola / jurnalis"
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="staff-password" className="font-semibold text-[#081B3A]">
                Password Awal
              </label>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateStrongStaffPassword());
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#081B3A] hover:underline"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Buat Password Acak</span>
              </button>
            </div>
            <div className="relative">
              <input
                id="staff-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 karakter (huruf & angka)"
                className="w-full px-3 py-2 pr-9 border border-slate-300 rounded font-mono-tabular"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute inset-y-0 right-0 px-2.5 text-slate-500 hover:text-[#081B3A]"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="staff-role" className="block font-semibold text-[#081B3A] mb-1">
              Tingkatan Peran (RBAC)
            </label>
            <select
              id="staff-role"
              aria-label="Tingkatan Peran RBAC"
              value={assignedRole}
              onChange={(e) => setAssignedRole(e.target.value as StaffRole)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              <option value="AUTHOR">AUTHOR — Penulis Berita (Draft &amp; Review)</option>
              <option value="EDITOR">EDITOR — Redaktur (Terbit Berita, Rubrik &amp; Sosial)</option>
              <option value="PEMIMPIN_REDAKSI">PEMIMPIN_REDAKSI — Pimpinan Redaksi (Editorial &amp; Audit)</option>
              {role === 'SUPER_ADMIN' && (
                <>
                  <option value="ADMINISTRATOR">ADMINISTRATOR — Pengelola Portal &amp; Staf</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN — Kontrol Penuh Sistem</option>
                </>
              )}
            </select>
            <p className="text-[11px] text-[#475569] mt-1">
              {ROLE_TIER_DESCRIPTIONS[assignedRole]}
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full px-4 py-2.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
          >
            {submitting ? 'Membuat Akun Staf...' : 'Buat Akun & Simpan Peran'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F5F7] flex items-center justify-between">
            <h3 className="font-sans-ui text-xs font-bold uppercase tracking-wider text-[#081B3A]">
              Daftar Pengguna Terdaftar ({roles.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase text-[#475569]">
                <tr>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Tingkatan</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {roles.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-[#475569]">
                      Belum ada pengguna tambahan terdaftar.
                    </td>
                  </tr>
                ) : (
                  roles.slice((usersPage - 1) * 20, usersPage * 20).map((r) => {
                    const isSelf = r.uid === user?.uid;
                    const canManageTarget = !isSelf && can('manage_users', { targetRole: r.role });
                    const loginDisplay = r.username || extractUsernameDisplay(r.email);
                    return (
                      <tr key={r.uid}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#081B3A]">
                            {r.displayName}{' '}
                            {isSelf && (
                              <span className="ml-1 text-[10px] font-mono-tabular px-1.5 py-0.5 bg-[#C8A45D]/20 text-[#081B3A] rounded">
                                Anda
                              </span>
                            )}
                          </p>
                          <p className="text-[#475569] font-mono-tabular">{loginDisplay}</p>
                        </td>
                        <td className="px-4 py-3">
                          {canManageTarget ? (
                            <select
                              aria-label={`Ubah peran ${r.displayName}`}
                              disabled={updatingUid === r.uid}
                              value={r.role}
                              onChange={(e) =>
                                void handleChangeRoleOrStatus(
                                  r,
                                  e.target.value as StaffRole,
                                  r.active
                                )
                              }
                              className="px-2 py-1 border border-slate-300 rounded bg-white font-mono-tabular text-xs"
                            >
                              <option value="AUTHOR">AUTHOR</option>
                              <option value="EDITOR">EDITOR</option>
                              <option value="PEMIMPIN_REDAKSI">PEMIMPIN_REDAKSI</option>
                              {role === 'SUPER_ADMIN' && (
                                <>
                                  <option value="ADMINISTRATOR">ADMINISTRATOR</option>
                                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                                </>
                              )}
                            </select>
                          ) : (
                            <span className="font-mono-tabular font-semibold text-[#081B3A]">
                              {r.role}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManageTarget ? (
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={updatingUid === r.uid}
                                onClick={() =>
                                  void handleChangeRoleOrStatus(r, r.role, !r.active)
                                }
                                className={`min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 rounded text-[11px] font-semibold border transition-colors ${
                                  r.active
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-red-50 hover:text-[#B52335] hover:border-red-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-emerald-50 hover:text-emerald-800'
                                }`}
                              >
                                {r.active ? 'Aktif' : 'Nonaktif'}
                              </button>
                              {role === 'SUPER_ADMIN' &&
                                (confirmDeleteUid === r.uid ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={updatingUid === r.uid}
                                      onClick={() => void handleDeleteUserAccess(r)}
                                      className="min-h-[36px] sm:min-h-0 px-2 py-1 rounded bg-[#B52335] text-white text-[11px] font-semibold disabled:opacity-60"
                                    >
                                      Yakin Hapus
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUid(null)}
                                      className="min-h-[36px] sm:min-h-0 px-2 py-1 border border-slate-300 rounded text-[11px]"
                                    >
                                      Batal
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={updatingUid === r.uid}
                                    onClick={() => setConfirmDeleteUid(r.uid)}
                                    className="min-h-[36px] sm:min-h-0 px-2 py-1 rounded text-[11px] font-semibold text-[#B52335] hover:bg-red-50 hover:underline disabled:opacity-60"
                                  >
                                    Hapus
                                  </button>
                                ))}
                            </div>
                          ) : (
                            <span
                              className={`text-[11px] font-semibold ${
                                r.active ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {r.active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <AdminPaginationBar
            totalItems={roles.length}
            pageSize={20}
            currentPage={usersPage}
            onPageChange={setUsersPage}
          />
        </div>
      </div>
    </div>
  );
}
