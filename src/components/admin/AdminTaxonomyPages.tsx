import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { normalizeSlug } from '../../lib/editorial';
import { categoryFormSchema, tagFormSchema } from '../../lib/validation';
import {
  deleteCategoryWithReassignment,
  deleteTagById,
  fetchCategories,
  fetchTags,
  saveCategory,
  saveTag,
} from '../../services/firestoreService';
import { AccessibleModal } from './AccessibleModal';
import type { Category, Tag } from '../../types/editorial';

export function AdminCategoriesPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [menuOrder, setMenuOrder] = useState(1);
  const [inMoreMenu, setInMoreMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [targetReassignId, setTargetReassignId] = useState('');

  const load = async () => {
    const res = await fetchCategories();
    setCategories(res.items);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');

    const parsed = categoryFormSchema.safeParse({
      name,
      slug: normalizeSlug(slug || name),
      description,
      menuOrder: Number(menuOrder),
      inMoreMenu,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data kategori tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      const id = editingId || `cat-${parsed.data.slug}`;
      await saveCategory(
        {
          id,
          name: parsed.data.name,
          slug: parsed.data.slug,
          description: parsed.data.description,
          menuOrder: parsed.data.menuOrder,
          inMoreMenu: parsed.data.inMoreMenu,
        },
        !editingId,
        { uid: user.uid, email: user.email ?? '', role }
      );

      setEditingId(null);
      setName('');
      setSlug('');
      setDescription('');
      setMenuOrder(categories.length + 1);
      setInMoreMenu(false);
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan kategori.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCat || !user || !role || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const target = categories.find((c) => c.id === targetReassignId) ?? null;
      await deleteCategoryWithReassignment(deletingCat.id, target, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setDeletingCat(null);
      setTargetReassignId('');
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 h-fit">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A] mb-4">
          {editingId ? 'Edit Kategori' : 'Tambah Kategori Baru'}
        </h2>
        {errorMsg && (
          <div className="p-2.5 mb-3 bg-red-50 border border-red-200 text-xs text-[#B52335] rounded">
            {errorMsg}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="cat-name" className="block font-semibold mb-1">
              Nama Kategori
            </label>
            <input
              id="cat-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!editingId) setSlug(normalizeSlug(e.target.value));
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
          </div>
          <div>
            <label htmlFor="cat-slug" className="block font-semibold mb-1">
              Slug URL
            </label>
            <input
              id="cat-slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(normalizeSlug(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
              required
            />
          </div>
          <div>
            <label htmlFor="cat-desc" className="block font-semibold mb-1">
              Deskripsi
            </label>
            <textarea
              id="cat-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label htmlFor="cat-order" className="block font-semibold mb-1">
                Urutan Menu
              </label>
              <input
                id="cat-order"
                type="number"
                value={menuOrder}
                onChange={(e) => setMenuOrder(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
              />
            </div>
            <label className="flex items-center gap-2 sm:pt-4">
              <input
                type="checkbox"
                checked={inMoreMenu}
                onChange={(e) => setInMoreMenu(e.target.checked)}
              />
              <span>Taruh di &ldquo;Lainnya&rdquo;</span>
            </label>
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Kategori' : 'Simpan Kategori'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setSlug('');
                  setDescription('');
                }}
                className="px-3 py-2 border border-slate-300 rounded"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[540px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
            <tr>
              <th className="px-4 py-3">Urutan</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Menu</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {categories.map((cat) => (
              <tr key={cat.id}>
                <td className="px-4 py-3 font-mono-tabular">{cat.menuOrder}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#081B3A]">{cat.name}</p>
                  <p className="text-[#475569] font-mono-tabular">/{cat.slug}</p>
                </td>
                <td className="px-4 py-3">{cat.inMoreMenu ? 'Dropdown Lainnya' : 'Utama'}</td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(cat.id);
                      setName(cat.name);
                      setSlug(cat.slug);
                      setDescription(cat.description || '');
                      setMenuOrder(cat.menuOrder);
                      setInMoreMenu(cat.inMoreMenu);
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingCat(cat);
                      const alt = categories.find((c) => c.id !== cat.id);
                      setTargetReassignId(alt?.id || '');
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline"
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AccessibleModal
        open={Boolean(deletingCat)}
        onClose={() => {
          if (!submitting) setDeletingCat(null);
        }}
        titleId="delete-category-title"
      >
        {deletingCat && (
          <>
            <h3 id="delete-category-title" className="font-editorial text-lg font-bold text-[#081B3A]">
              Hapus Kategori &ldquo;{deletingCat.name}&rdquo;
            </h3>
            <p className="text-xs text-[#475569]">
              Jika ada artikel yang menggunakan kategori ini, seluruh artikel tersebut akan dipindahkan secara atomik ke kategori tujuan berikut:
            </p>
            <select
              aria-label="Pilih kategori tujuan pemindahan artikel"
              value={targetReassignId}
              onChange={(e) => setTargetReassignId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
            >
              <option value="">(Tolak hapus bila masih terpakai)</option>
              {categories
                .filter((c) => c.id !== deletingCat.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    Pindahkan ke: {c.name}
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDeletingCat(null)}
                className="px-4 py-2 border border-slate-300 text-xs rounded disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 bg-[#B52335] text-white text-xs font-semibold rounded disabled:opacity-60"
              >
                {submitting ? 'Menghapus...' : 'Hapus Kategori'}
              </button>
            </div>
          </>
        )}
      </AccessibleModal>
    </div>
  );
}

export function AdminTagsPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role } = useAuth();
  const [tags, setTags] = useState<Tag[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingTagId, setDeletingTagId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => {
    const items = await fetchTags();
    setTags(items);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    const parsed = tagFormSchema.safeParse({
      name,
      slug: normalizeSlug(slug || name),
      description,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data tag tidak valid.');
      return;
    }
    setSubmitting(true);
    try {
      await saveTag(
        {
          id: editingId || `tag-${parsed.data.slug}`,
          name: parsed.data.name,
          slug: parsed.data.slug,
          description: parsed.data.description,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingId(null);
      setName('');
      setSlug('');
      setDescription('');
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan tag.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 h-fit">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A] mb-4">
          {editingId ? 'Edit Tag Topik' : 'Tambah Tag Topik'}
        </h2>
        {errorMsg && (
          <div className="p-2.5 mb-3 bg-red-50 border border-red-200 text-xs text-[#B52335] rounded">
            {errorMsg}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(normalizeSlug(e.target.value));
            }}
            placeholder="Nama tag"
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
          <input
            type="text"
            value={slug}
            onChange={(e) => {
              if (!editingId) setSlug(normalizeSlug(e.target.value));
            }}
            readOnly={Boolean(editingId)}
            placeholder="slug-tag"
            className={`w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular ${
              editingId ? 'bg-slate-50 text-slate-500' : ''
            }`}
            required
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Deskripsi singkat tag"
            className="w-full px-3 py-2 border border-slate-300 rounded"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Tag' : 'Simpan Tag'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setSlug('');
                  setDescription('');
                }}
                className="px-3 py-2 border border-slate-300 rounded"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[460px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
            <tr>
              <th className="px-4 py-3">Tag</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {tags.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-semibold text-[#081B3A]">{t.name}</td>
                <td className="px-4 py-3 font-mono-tabular text-[#475569]">/{t.slug}</td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(t.id);
                      setName(t.name);
                      setSlug(t.slug);
                      setDescription(t.description || '');
                      setErrorMsg('');
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={deletingTagId === t.id}
                    onClick={async () => {
                      if (!user || !role || deletingTagId) return;
                      setErrorMsg('');
                      setDeletingTagId(t.id);
                      try {
                        await deleteTagById(t.id, {
                          uid: user.uid,
                          email: user.email ?? '',
                          role,
                        });
                        if (editingId === t.id) {
                          setEditingId(null);
                          setName('');
                          setSlug('');
                          setDescription('');
                        }
                        await load();
                        onDatabaseMutated();
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus tag.');
                      } finally {
                        setDeletingTagId(null);
                      }
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline disabled:opacity-60"
                  >
                    {deletingTagId === t.id ? 'Menghapus...' : 'Hapus'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
