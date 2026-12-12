import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { normalizeSlug } from '../../lib/editorial';
import {
  deleteAuthor,
  deleteStaffMember,
  fetchAuthors,
  fetchStaffMembers,
  saveAuthor,
  saveStaffMember,
} from '../../services/firestoreService';
import type { Author, StaffMember } from '../../types/editorial';

export function AdminAuthorsPage() {
  const { user, role, can } = useAuth();
  const [authors, setAuthors] = useState<Author[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setAuthors(await fetchAuthors());
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    const cleanSlug = normalizeSlug(slug || name);
    setSubmitting(true);
    try {
      await saveAuthor(
        {
          id: editingId || `auth-${cleanSlug}`,
          slug: cleanSlug,
          name,
          roleTitle,
          bio,
          userUid: user.uid,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingId(null);
      setName('');
      setSlug('');
      setRoleTitle('');
      setBio('');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data penulis.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            {editingId ? 'Edit Penulis' : 'Tambah Penulis'}
          </h2>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(normalizeSlug(e.target.value));
            }}
            placeholder="Nama penulis"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(normalizeSlug(e.target.value))}
            placeholder="slug-penulis"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
            required
          />
          <input
            type="text"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="Jabatan (mis. Jurnalis Nasional)"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Biografi singkat penulis"
            className="w-full px-3 py-2 border border-slate-300 rounded"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Penulis' : 'Simpan Penulis'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setSlug('');
                  setRoleTitle('');
                  setBio('');
                }}
                className="px-3 py-2 border border-slate-300 rounded"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
              <tr>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Jabatan</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {authors.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-semibold text-[#081B3A]">{a.name}</td>
                  <td className="px-4 py-3">{a.roleTitle}</td>
                  <td className="px-4 py-3 font-mono-tabular text-[#475569]">/{a.slug}</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(a.id);
                        setName(a.name);
                        setSlug(a.slug);
                        setRoleTitle(a.roleTitle);
                        setBio(a.bio || '');
                      }}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                    >
                      Edit
                    </button>
                    {can('manage_settings') && (
                      <button
                        type="button"
                        disabled={deletingId === a.id}
                        onClick={async () => {
                          if (!user || !role || deletingId) return;
                          setErrorMsg('');
                          setDeletingId(a.id);
                          try {
                            await deleteAuthor(a.id, a.name, {
                              uid: user.uid,
                              email: user.email ?? '',
                              role,
                            });
                            await load();
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Gagal menghapus penulis.'
                            );
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline disabled:opacity-60"
                      >
                        {deletingId === a.id ? 'Menghapus...' : 'Hapus'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminStaffPage() {
  const { user, role } = useAuth();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [division, setDivision] = useState('Meja Redaksi');
  const [orderIndex, setOrderIndex] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setStaff(await fetchStaffMembers(true));
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      await saveStaffMember(
        {
          id: editingId || `staff-${Date.now()}`,
          name,
          roleTitle,
          division,
          orderIndex: Number(orderIndex),
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingId(null);
      setName('');
      setRoleTitle('');
      setDivision('Meja Redaksi');
      setOrderIndex(staff.length + 1);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan personel redaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            {editingId ? 'Edit Personel Redaksi' : 'Tambah Personel Susunan Redaksi'}
          </h2>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama lengkap"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <input
            type="text"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="Jabatan di redaksi"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <input
            type="text"
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            placeholder="Divisi"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <input
            type="number"
            value={orderIndex}
            onChange={(e) => setOrderIndex(Number(e.target.value))}
            placeholder="Urutan tampil"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Personel' : 'Simpan Personel'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setRoleTitle('');
                  setDivision('Meja Redaksi');
                  setOrderIndex(staff.length + 1);
                }}
                className="px-3 py-2 border border-slate-300 rounded"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
              <tr>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Jabatan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staff.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-semibold text-[#081B3A]">{m.name}</td>
                  <td className="px-4 py-3">{m.roleTitle} ({m.division})</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(m.id);
                        setName(m.name);
                        setRoleTitle(m.roleTitle);
                        setDivision(m.division);
                        setOrderIndex(m.orderIndex);
                        setErrorMsg('');
                      }}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === m.id}
                      onClick={async () => {
                        if (!user || !role || deletingId) return;
                        setErrorMsg('');
                        setDeletingId(m.id);
                        try {
                          await deleteStaffMember(m.id, {
                            uid: user.uid,
                            email: user.email ?? '',
                            role,
                          });
                          if (editingId === m.id) {
                            setEditingId(null);
                            setName('');
                            setRoleTitle('');
                            setDivision('Meja Redaksi');
                          }
                          await load();
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Gagal menghapus personel redaksi.'
                          );
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline disabled:opacity-60"
                    >
                      {deletingId === m.id ? 'Menghapus...' : 'Hapus'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
