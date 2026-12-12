import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { mapFirebaseAuthError, useAuth } from '../../context/AuthContext';
import { formatWibDate } from '../../lib/editorial';
import { changePasswordSchema } from '../../lib/validation';
import {
  fetchAuditLogs,
  fetchContactMessages,
  updateContactMessageStatus,
} from '../../services/firestoreService';
import { AdminPaginationBar } from './AdminPaginationBar';
import type { AuditLog, ContactMessage } from '../../types/editorial';

export function AdminMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [msgPage, setMsgPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => {
    const next = await fetchContactMessages();
    setMessages(next);
    setMsgPage((p) => Math.min(p, Math.max(1, Math.ceil(next.length / 20))));
  };
  useEffect(() => {
    void load();
  }, []);

  const handleStatusChange = async (
    messageId: string,
    nextStatus: ContactMessage['status']
  ) => {
    if (updatingId) return;
    setErrorMsg('');
    setUpdatingId(messageId);
    try {
      await updateContactMessageStatus(messageId, nextStatus);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status pesan.');
    } finally {
      setUpdatingId(null);
    }
  };

  const paginatedMessages = messages.slice((msgPage - 1) * 20, msgPage * 20);

  return (
    <div className="space-y-3">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-[#B52335] text-xs rounded">
          {errorMsg}
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
              <tr>
                <th className="px-4 py-3">Pengirim</th>
                <th className="px-4 py-3">Subjek &amp; Pesan</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedMessages.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-[#475569]">
                    Belum ada pesan masuk.
                  </td>
                </tr>
              ) : (
                paginatedMessages.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-[#081B3A]">{m.name}</p>
                      <p className="text-[#475569] font-mono-tabular">{m.email}</p>
                    </td>
                    <td className="px-4 py-3 align-top max-w-md">
                      <p className="font-semibold text-[#172033]">{m.subject}</p>
                      <p className="text-[#475569] mt-1">{m.message}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <select
                        aria-label={`Status pesan dari ${m.name}`}
                        disabled={updatingId === m.id}
                        value={m.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            m.id,
                            e.target.value as ContactMessage['status']
                          )
                        }
                        className="px-2 py-1 border border-slate-300 rounded bg-white disabled:opacity-60"
                      >
                        <option value="NEW">NEW</option>
                        <option value="READ">READ</option>
                        <option value="ARCHIVED">ARCHIVED</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationBar
          totalItems={messages.length}
          pageSize={20}
          currentPage={msgPage}
          onPageChange={setMsgPage}
        />
      </div>
    </div>
  );
}

export function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logPage, setLogPage] = useState(1);

  useEffect(() => {
    fetchAuditLogs().then((next) => {
      setLogs(next);
      setLogPage(1);
    });
  }, []);

  const paginatedLogs = logs.slice((logPage - 1) * 20, logPage * 20);

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
            <tr>
              <th className="px-4 py-3">Waktu (WIB)</th>
              <th className="px-4 py-3">Aktor</th>
              <th className="px-4 py-3">Aksi</th>
              <th className="px-4 py-3">Ringkasan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {paginatedLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-[#475569]">
                  Belum ada catatan audit.
                </td>
              </tr>
            ) : (
              paginatedLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono-tabular whitespace-nowrap text-[#475569]">
                    {formatWibDate(log.createdAt, { includeTime: true })}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium text-[#081B3A]">{log.actorEmail}</span>
                    <span className="block text-[11px] font-mono-tabular text-[#475569]">
                      {log.actorRole}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular font-semibold">{log.action}</td>
                  <td className="px-4 py-3 text-[#172033]">{log.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <AdminPaginationBar
        totalItems={logs.length}
        pageSize={20}
        currentPage={logPage}
        onPageChange={setLogPage}
      />
    </div>
  );
}

export function AdminAccountSecurityPage() {
  const { user, role, displayLoginIdentifier, changeOwnPassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali formulir password.');
      return;
    }

    setLoading(true);
    try {
      await changeOwnPassword(parsed.data.currentPassword, parsed.data.newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Password akun Anda berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">Profil Sesi Aktif</h2>
        <div className="space-y-2 pt-1">
          <div>
            <p className="text-[#475569]">Nama Tampilan</p>
            <p className="font-semibold text-[#081B3A] text-sm">
              {user?.displayName || 'Pengelola Redaksi'}
            </p>
          </div>
          <div>
            <p className="text-[#475569]">Username / Email Login</p>
            <p className="font-mono-tabular font-semibold text-[#081B3A]">
              {displayLoginIdentifier || user?.email}
            </p>
          </div>
          <div>
            <p className="text-[#475569]">Tingkatan Peran</p>
            <p className="inline-block mt-0.5 px-2 py-0.5 rounded bg-[#081B3A] text-[#C8A45D] font-mono-tabular font-bold">
              {role}
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-md p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#081B3A]" aria-hidden="true" />
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">Ubah Password Akun</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="min-h-[36px] sm:min-h-0 px-2 py-1.5 sm:px-0 sm:py-0 text-xs sm:text-[11px] font-medium text-[#081B3A] hover:underline inline-flex items-center gap-1"
          >
            {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{showPasswords ? 'Sembunyikan' : 'Tampilkan'}</span>
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div role="status" className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded">
            {successMsg}
          </div>
        )}

        <div>
          <label htmlFor="pw-current" className="block font-semibold text-[#081B3A] mb-1">
            Password Saat Ini
          </label>
          <input
            id="pw-current"
            type={showPasswords ? 'text' : 'password'}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <div>
          <label htmlFor="pw-new" className="block font-semibold text-[#081B3A] mb-1">
            Password Baru (min. 8 karakter, huruf &amp; angka)
          </label>
          <input
            id="pw-new"
            type={showPasswords ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <div>
          <label htmlFor="pw-confirm" className="block font-semibold text-[#081B3A] mb-1">
            Konfirmasi Password Baru
          </label>
          <input
            id="pw-confirm"
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
        >
          {loading ? 'Memperbarui Password...' : 'Simpan Password Baru'}
        </button>
      </form>
    </div>
  );
}
