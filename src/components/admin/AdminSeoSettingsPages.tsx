import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { siteSettingSchema } from '../../lib/validation';
import {
  deleteRedirectRule,
  fetchRedirects,
  fetchSiteSettings,
  saveRedirectRule,
  saveSiteSettings,
} from '../../services/firestoreService';
import { AdminPaginationBar } from './AdminPaginationBar';
import type { RedirectRule, SiteSetting } from '../../types/editorial';

export function AdminSeoRedirectsPage() {
  const { user, role } = useAuth();
  const [redirects, setRedirects] = useState<RedirectRule[]>([]);
  const [fromSlug, setFromSlug] = useState('');
  const [toSlug, setToSlug] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [redirectsPage, setRedirectsPage] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => {
    const next = await fetchRedirects();
    setRedirects(next);
    setRedirectsPage((p) => Math.min(p, Math.max(1, Math.ceil(next.length / 20))));
  };
  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      await saveRedirectRule(fromSlug, toSlug, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setFromSlug('');
      setToSlug('');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah redirect.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!user || !role || deletingId) return;
    setErrorMsg('');
    setDeletingId(ruleId);
    try {
      await deleteRedirectRule(ruleId, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus redirect.');
    } finally {
      setDeletingId(null);
    }
  };

  const paginatedRedirects = redirects.slice((redirectsPage - 1) * 20, redirectsPage * 20);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-md p-5 text-xs space-y-2">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Endpoint SEO Teknis Aktif
        </h2>
        <div className="flex flex-wrap gap-4 font-mono-tabular">
          <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /sitemap.xml
          </a>
          <a href="/news-sitemap.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /news-sitemap.xml (48 jam)
          </a>
          <a href="/robots.txt" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /robots.txt
          </a>
          <a href="/feed.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /feed.xml (RSS)
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h3 className="font-sans-ui text-sm font-bold text-[#081B3A]">Tambah Redirect 301</h3>
          {errorMsg && (
            <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
              {errorMsg}
            </div>
          )}
          <input
            type="text"
            aria-label="Slug lama"
            value={fromSlug}
            onChange={(e) => setFromSlug(e.target.value)}
            placeholder="slug-lama"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
            required
          />
          <input
            type="text"
            aria-label="Slug tujuan baru"
            value={toSlug}
            onChange={(e) => setToSlug(e.target.value)}
            placeholder="slug-baru"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
            required
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Redirect 301'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
                <tr>
                  <th className="px-4 py-3">Slug Lama</th>
                  <th className="px-4 py-3">Tujuan</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedRedirects.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-[#475569]">
                      Belum ada aturan redirect terdaftar.
                    </td>
                  </tr>
                ) : (
                  paginatedRedirects.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono-tabular">/berita/{r.fromSlug}</td>
                      <td className="px-4 py-3 font-mono-tabular text-[#081B3A]">/berita/{r.toSlug}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          onClick={() => void handleDelete(r.id)}
                          className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline disabled:opacity-50"
                        >
                          {deletingId === r.id ? 'Menghapus...' : 'Hapus'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <AdminPaginationBar
            totalItems={redirects.length}
            pageSize={20}
            currentPage={redirectsPage}
            onPageChange={setRedirectsPage}
          />
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role } = useAuth();
  const [form, setForm] = useState<SiteSetting | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetchSiteSettings().then((data) => {
      setForm(data);
      setDirty(false);
    });
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  if (!form) return null;

  const updateField = <K extends keyof SiteSetting>(key: K, value: SiteSetting[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
    setSavedMsg('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSavedMsg('');
    const parsed = siteSettingSchema.safeParse(form);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali isian pengaturan situs.');
      return;
    }
    setSubmitting(true);
    try {
      await saveSiteSettings(
        { id: 'global', ...parsed.data },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setDirty(false);
      setSavedMsg('Pengaturan global berhasil disimpan.');
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan situs.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white border border-slate-200 rounded-md p-6 max-w-2xl space-y-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Pengaturan Identitas Situs
        </h2>
        {dirty && (
          <span className="text-[11px] font-medium text-[#B45309]">
            • Perubahan belum disimpan
          </span>
        )}
      </div>
      {errorMsg && (
        <p role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
          {errorMsg}
        </p>
      )}
      {savedMsg && (
        <p role="status" className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded">
          {savedMsg}
        </p>
      )}
      <div>
        <label htmlFor="setting-site-name" className="block font-semibold mb-1">
          Nama Situs
        </label>
        <input
          id="setting-site-name"
          type="text"
          value={form.siteName}
          onChange={(e) => updateField('siteName', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label htmlFor="setting-tagline" className="block font-semibold mb-1">
          Tagline Topbar
        </label>
        <input
          id="setting-tagline"
          type="text"
          value={form.tagline}
          onChange={(e) => updateField('tagline', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label htmlFor="setting-description" className="block font-semibold mb-1">
          Deskripsi Portal
        </label>
        <textarea
          id="setting-description"
          rows={2}
          value={form.description}
          onChange={(e) => updateField('description', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label htmlFor="setting-org-name" className="block font-semibold mb-1">
          Nama Badan Hukum / Organisasi
        </label>
        <input
          id="setting-org-name"
          type="text"
          value={form.organizationName || ''}
          onChange={(e) => updateField('organizationName', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label htmlFor="setting-address" className="block font-semibold mb-1">
          Alamat Kantor
        </label>
        <input
          id="setting-address"
          type="text"
          value={form.contactAddress || ''}
          onChange={(e) => updateField('contactAddress', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label htmlFor="setting-phone" className="block font-semibold mb-1">
          Telepon Resmi
        </label>
        <input
          id="setting-phone"
          type="text"
          value={form.contactPhone || ''}
          onChange={(e) => updateField('contactPhone', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
        />
      </div>
      <div>
        <label htmlFor="setting-copyright" className="block font-semibold mb-1">
          Teks Copyright Footer
        </label>
        <input
          id="setting-copyright"
          type="text"
          value={form.copyrightText}
          onChange={(e) => updateField('copyrightText', e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.breakingBannerEnabled}
          onChange={(e) => updateField('breakingBannerEnabled', e.target.checked)}
        />
        <span>Aktifkan news ticker otomatis berita terbaru &amp; Breaking News</span>
      </label>
      <button
        type="submit"
        disabled={submitting}
        className="px-5 py-2.5 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
      >
        {submitting ? 'Menyimpan...' : 'Simpan Pengaturan'}
      </button>
    </form>
  );
}
