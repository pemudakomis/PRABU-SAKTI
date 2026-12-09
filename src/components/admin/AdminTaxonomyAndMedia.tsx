import React, { useEffect, useState } from 'react';
import { AlertTriangle, FileText, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  computeScaledImageDimensions,
  estimateDataUrlBytes,
  normalizeSlug,
  validateImageMagicBytes,
} from '../../lib/editorial';
import { categoryFormSchema, tagFormSchema } from '../../lib/validation';
import {
  deleteCategoryWithReassignment,
  deleteMediaItem,
  deleteTagById,
  fetchCategories,
  fetchMediaLibrary,
  fetchTags,
  saveCategory,
  saveMediaItem,
  saveTag,
  updateMediaMetadata,
} from '../../services/firestoreService';
import { AccessibleModal } from './AccessibleModal';
import type { Category, MediaItem, Tag } from '../../types/editorial';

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

async function compressImageToCompactDataUrl(
  img: HTMLImageElement,
  file: File,
  maxDataUrlChars: number = 185000
): Promise<{
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const originalDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });

  if (originalDataUrl.length <= maxDataUrlChars) {
    return {
      dataUrl: originalDataUrl,
      mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif',
      width: img.naturalWidth,
      height: img.naturalHeight,
      sizeBytes: file.size,
    };
  }

  const maxEdges = [1200, 960, 760, 600, 440, 320];
  const qualities = [0.82, 0.7, 0.58, 0.45];
  const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];

  for (const maxEdge of maxEdges) {
    const dims = computeScaledImageDimensions(img.naturalWidth, img.naturalHeight, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dims.width, dims.height);
    ctx.drawImage(img, 0, 0, dims.width, dims.height);

    for (const mime of formats) {
      for (const quality of qualities) {
        const candidate = canvas.toDataURL(mime, quality);
        if (
          candidate.startsWith(`data:${mime};base64,`) &&
          candidate.length <= maxDataUrlChars
        ) {
          return {
            dataUrl: candidate,
            mimeType: mime,
            width: dims.width,
            height: dims.height,
            sizeBytes: estimateDataUrlBytes(candidate),
          };
        }
      }
    }
  }

  throw new Error(
    'Gambar tidak dapat dikompresi di bawah batas penyimpanan langsung. Gunakan resolusi lebih kecil atau konfigurasi Cloudinary.'
  );
}

export function AdminMediaLibraryPage() {
  const { user, role, can } = useAuth();
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [search, setSearch] = useState('');
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [editAltText, setEditAltText] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [cloudinarySigned, setCloudinarySigned] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const load = async () => {
    const items = await fetchMediaLibrary();
    setMedia(items);
  };

  useEffect(() => {
    void load();
    void fetch('/api/auth/setup-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cloudinarySigned?: boolean } | null) => {
        if (data?.cloudinarySigned) {
          setCloudinarySigned(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const handleSaveMediaEdit = async (e: React.FormEvent, item: MediaItem) => {
    e.preventDefault();
    if (!user || !role || savingEdit) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSavingEdit(true);
    try {
      await updateMediaMetadata(
        item.id,
        { altText: editAltText, caption: editCaption },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingMediaId(null);
      setSuccessMsg(`Metadata "${item.filename}" berhasil diperbarui.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui metadata media.');
    } finally {
      setSavingEdit(false);
    }
  };

  const processFile = async (file: File) => {
    if (!user || !role) return;
    setErrorMsg('');
    setSuccessMsg('');

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setErrorMsg('Hanya format JPEG, PNG, WebP, AVIF, dan PDF yang diizinkan.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Ukuran berkas melebihi batas maksimal 8 MB.');
      return;
    }

    const isPdf = file.type === 'application/pdf';
    setUploading(true);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const localCheck = validateImageMagicBytes(bytes, file.type);
      if (!localCheck.valid) {
        throw new Error(localCheck.reason || 'Berkas gagal melewati pemeriksaan magic bytes.');
      }

      // Verify complete image decodability before upload (skip for PDF)
      let decoded: { img: HTMLImageElement; width: number; height: number } | null = null;
      if (!isPdf) {
        const objectUrl = URL.createObjectURL(file);
        decoded = await new Promise<{ img: HTMLImageElement; width: number; height: number }>(
          (resolve, reject) => {
            const img = new Image();
            img.onload = () => {
              URL.revokeObjectURL(objectUrl);
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                resolve({ img, width: img.naturalWidth, height: img.naturalHeight });
              } else {
                reject(new Error('Dimensi gambar tidak valid.'));
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
              reject(new Error('Berkas bukan gambar utuh yang dapat didekode oleh browser.'));
            };
            img.src = objectUrl;
          }
        );
      }

      // Server-side authenticated magic bytes + MIME consistency check
      const idToken = await user.getIdToken();
      const headerSlice = bytes.slice(0, 16);
      const headerBase64 = btoa(String.fromCharCode(...headerSlice));
      const serverCheck = await fetch('/api/validate-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          headerBase64,
        }),
      });
      const isJson = serverCheck.headers.get('content-type')?.includes('application/json');
      const serverJson = isJson
        ? ((await serverCheck.json().catch(() => ({}))) as {
            valid?: boolean;
            error?: string;
            signedUpload?: {
              cloudName: string;
              apiKey: string;
              timestamp: number;
              folder: string;
              signature: string;
            };
          })
        : {};
      if (!serverCheck.ok || !serverJson.valid) {
        throw new Error(serverJson.error || 'Validasi berkas di server gagal.');
      }

      const cloudName = String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? '').trim();
      const uploadPreset = String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET ?? '').trim();

      let finalUrl = '';
      let finalMime: MediaItem['mimeType'] = file.type as MediaItem['mimeType'];
      let finalSizeBytes = file.size;
      let width = decoded?.width ?? 0;
      let height = decoded?.height ?? 0;

      if (serverJson.signedUpload) {
        const signed = serverJson.signedUpload;
        const formData = new FormData();
        formData.append('file', file);
        formData.append('api_key', signed.apiKey);
        formData.append('timestamp', String(signed.timestamp));
        formData.append('folder', signed.folder);
        formData.append('signature', signed.signature);
        const resourceType = isPdf ? 'raw' : 'image';
        const cloudRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${resourceType}/upload`,
          {
            method: 'POST',
            body: formData,
          }
        );
        const cloudJson = (await cloudRes.json().catch(() => ({}))) as {
          secure_url?: string;
          width?: number;
          height?: number;
          error?: { message?: string };
        };
        if (!cloudRes.ok || !cloudJson.secure_url || !cloudJson.secure_url.startsWith('https://')) {
          throw new Error(
            cloudJson.error?.message || 'Gagal mengunggah berkas bertanda tangan ke Cloudinary.'
          );
        }
        finalUrl = cloudJson.secure_url;
        width = Number(cloudJson.width ?? width);
        height = Number(cloudJson.height ?? height);
      } else if (cloudName && uploadPreset) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', uploadPreset);
        const resourceType = isPdf ? 'raw' : 'image';
        const cloudRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`,
          {
            method: 'POST',
            body: formData,
          }
        );
        const cloudJson = (await cloudRes.json().catch(() => ({}))) as {
          secure_url?: string;
          width?: number;
          height?: number;
          error?: { message?: string };
        };
        if (!cloudRes.ok || !cloudJson.secure_url || !cloudJson.secure_url.startsWith('https://')) {
          throw new Error(
            cloudJson.error?.message || 'Gagal mengunggah berkas ke Cloudinary.'
          );
        }
        finalUrl = cloudJson.secure_url;
        width = Number(cloudJson.width ?? width);
        height = Number(cloudJson.height ?? height);
      } else {
        if (isPdf) {
          throw new Error(
            'Unggahan dokumen PDF memerlukan konfigurasi Cloudinary (signed server atau VITE_CLOUDINARY_CLOUD_NAME dan VITE_CLOUDINARY_UPLOAD_PRESET).'
          );
        }
        if (!decoded) {
          throw new Error('Gagal mendekode gambar.');
        }
        // Automatic client-side WebP/JPEG compression so images up to 8 MB store safely without Cloudinary
        const compact = await compressImageToCompactDataUrl(decoded.img, file);
        finalUrl = compact.dataUrl;
        finalMime = compact.mimeType;
        finalSizeBytes = compact.sizeBytes;
        width = compact.width;
        height = compact.height;
      }

      const extMap: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/avif': 'avif',
        'application/pdf': 'pdf',
      };
      const ext = extMap[finalMime] || file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const generatedName = `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;

      await saveMediaItem(
        {
          id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          filename: generatedName,
          url: finalUrl,
          mimeType: finalMime,
          sizeBytes: finalSizeBytes,
          width,
          height,
          altText: altText.trim() || file.name.replace(/\.[^/.]+$/, ''),
          caption: caption.trim() || undefined,
          uploadedByUid: user.uid,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );

      setAltText('');
      setCaption('');
      setSuccessMsg(
        isPdf
          ? `Dokumen PDF "${generatedName}" (${Math.max(1, Math.round(finalSizeBytes / 1024))} KB) berhasil disimpan.`
          : `Gambar "${generatedName}" (${Math.max(1, Math.round(finalSizeBytes / 1024))} KB, ${width}×${height}) berhasil disimpan.`
      );
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah media.');
    } finally {
      setUploading(false);
    }
  };

  const filtered = media.filter((m) =>
    `${m.filename} ${m.altText}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Unggah Media Tervalidasi (JPEG / PNG / WebP / AVIF / PDF · Maks 8 MB)
        </h2>
        {!cloudinarySigned && (!import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || !import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET) && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Mode penyimpanan langsung aktif (Cloudinary opsional): unggahan gambar hingga 8 MB otomatis dikompresi ke WebP/JPEG ringkas agar dapat langsung dipasang di artikel, sedangkan unggahan dokumen PDF memerlukan konfigurasi Cloudinary (signed server atau preset publik).
            </span>
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
            {successMsg}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="Alt text deskripsi gambar (wajib untuk aksesibilitas)"
            className="px-3 py-2 border border-slate-300 rounded"
          />
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Caption foto (opsional)"
            className="px-3 py-2 border border-slate-300 rounded"
          />
        </div>
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file) void processFile(file);
          }}
          className="border-2 border-dashed border-slate-300 rounded-md p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#081B3A] bg-[#F4F5F7]"
        >
          <Upload className="h-6 w-6 text-[#081B3A] mb-2" />
          <span className="text-xs font-semibold text-[#081B3A]">
            {uploading ? 'Mengoptimalkan & mengunggah gambar...' : 'Klik atau seret berkas gambar ke sini'}
          </span>
          <span className="text-[11px] text-[#475569] mt-1">
            Gambar besar otomatis dioptimalkan ke WebP/JPEG agar ringan dimuat.
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,application/pdf"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void processFile(file);
            }}
          />
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <h3 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            Koleksi Media ({filtered.length})
          </h3>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari media..."
            className="px-3 py-1.5 border border-slate-300 rounded text-xs w-full sm:w-56"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-[#475569] py-8 text-center">
            Belum ada berkas media tersimpan.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filtered.map((item) => (
              <div key={item.id} className="border border-slate-200 rounded overflow-hidden flex flex-col">
                {item.mimeType === 'application/pdf' ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-32 bg-[#F4F5F7] flex flex-col items-center justify-center text-[#081B3A] hover:bg-slate-200 transition-colors"
                  >
                    <FileText className="h-8 w-8 text-[#B52335] mb-1" />
                    <span className="text-[11px] font-mono-tabular font-semibold">PDF Dokumen</span>
                  </a>
                ) : (
                  <img
                    src={item.url}
                    alt={item.altText}
                    className="w-full h-32 object-cover bg-slate-100"
                  />
                )}
                  <div className="p-3 text-xs space-y-1 flex-1">
                  {editingMediaId === item.id ? (
                    <form onSubmit={(e) => void handleSaveMediaEdit(e, item)} className="space-y-2">
                      <input
                        type="text"
                        value={editAltText}
                        onChange={(e) => setEditAltText(e.target.value)}
                        placeholder="Alt text wajib"
                        maxLength={250}
                        required
                        className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                      <input
                        type="text"
                        value={editCaption}
                        onChange={(e) => setEditCaption(e.target.value)}
                        placeholder="Caption (opsional)"
                        maxLength={300}
                        className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="px-2.5 py-1 bg-[#081B3A] text-white rounded text-[11px] font-semibold disabled:opacity-60"
                        >
                          {savingEdit ? 'Menyimpan...' : 'Simpan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMediaId(null)}
                          className="px-2 py-1 border border-slate-300 rounded text-[11px]"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <p className="font-semibold text-[#081B3A] truncate">{item.altText}</p>
                      {item.caption && (
                        <p className="text-[11px] text-[#475569] truncate">{item.caption}</p>
                      )}
                      <p className="text-[#475569] font-mono-tabular">
                        {item.width || '?'}×{item.height || '?'} · {Math.round(item.sizeBytes / 1024)} KB
                      </p>
                    </>
                  )}
                </div>
                {(can('publish_article') || item.uploadedByUid === user?.uid) && (
                  <div className="px-3 py-2 border-t border-slate-100 flex items-center justify-end gap-3">
                    {editingMediaId !== item.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMediaId(item.id);
                          setEditAltText(item.altText);
                          setEditCaption(item.caption || '');
                          setErrorMsg('');
                        }}
                        className="min-h-[36px] sm:min-h-0 px-2 py-1.5 sm:px-0 sm:py-0 text-xs text-[#081B3A] font-semibold hover:underline"
                      >
                        Edit
                      </button>
                    )}
                    {can('publish_article') && (
                      <button
                        type="button"
                        disabled={deletingMediaId === item.id}
                        onClick={async () => {
                          if (!user || !role || deletingMediaId) return;
                          setErrorMsg('');
                          setDeletingMediaId(item.id);
                          try {
                            await deleteMediaItem(item, {
                              uid: user.uid,
                              email: user.email ?? '',
                              role,
                            });
                            await load();
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Gagal menghapus berkas media.'
                            );
                          } finally {
                            setDeletingMediaId(null);
                          }
                        }}
                        className="min-h-[36px] sm:min-h-0 px-2 py-1.5 sm:px-0 sm:py-0 text-xs text-[#B52335] inline-flex items-center gap-1 hover:underline disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{deletingMediaId === item.id ? 'Menghapus...' : 'Hapus'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
