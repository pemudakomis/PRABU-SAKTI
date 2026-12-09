import React, { useEffect, useMemo, useState } from 'react';
import { Eye, History, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatWibDate,
  normalizeSlug,
  sanitizeArticleHtml,
} from '../../lib/editorial';
import { AppLink, useRouter } from '../../lib/router';
import { articleFormSchema } from '../../lib/validation';
import {
  fetchAdminArticles,
  fetchArticleRevisions,
  fetchAuthors,
  fetchCategories,
  fetchMediaLibrary,
  fetchTags,
  saveArticle,
  softDeleteArticle,
} from '../../services/firestoreService';
import { AccessibleModal } from './AccessibleModal';
import { AdminPaginationBar } from './AdminPaginationBar';
import { TiptapEditor } from './TiptapEditor';
import type {
  Article,
  ArticleRevision,
  ArticleStatus,
  Author,
  Category,
  ContentOrigin,
  MediaItem,
  Tag,
} from '../../types/editorial';

export function AdminArticleList({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role, can } = useAuth();
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [listError, setListError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Article | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  const load = async () => {
    if (!user || !role) return;
    setLoading(true);
    setListError('');
    try {
      const [arts, cats] = await Promise.all([
        fetchAdminArticles(role, user.uid),
        fetchCategories(),
      ]);
      setArticles(arts);
      setCategories(cats.items);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Gagal memuat daftar artikel.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user, role]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, categoryFilter, searchQuery]);

  const filtered = useMemo(() => {
    return articles.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      if (
        searchQuery.trim() &&
        !a.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [articles, statusFilter, categoryFilter, searchQuery]);

  const paged = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  const handleDelete = async (article: Article) => {
    if (!user || !role || deleting) return;
    setDeleting(true);
    setListError('');
    try {
      await softDeleteArticle(article, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setConfirmDelete(null);
      await load();
      onDatabaseMutated();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Gagal menghapus artikel.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {listError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {listError}
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter status artikel"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING_REVIEW">Menunggu Review</option>
            <option value="SCHEDULED">Terjadwal</option>
            <option value="PUBLISHED">Terbit</option>
            <option value="ARCHIVED">Arsip</option>
          </select>

          <select
            aria-label="Filter kategori artikel"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul artikel..."
            aria-label="Cari judul artikel"
            className="px-3 py-2 text-xs border border-slate-300 rounded w-full md:w-64"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        {loading ? (
          <p className="p-6 text-xs text-[#475569]">Memuat daftar berita...</p>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-[#475569]">Tidak ada artikel yang sesuai filter.</p>
            <AppLink
              href="/admin/tulis"
              className="inline-block px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded"
            >
              Tulis Berita Pertama
            </AppLink>
          </div>
        ) : (
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase tracking-wider text-[#475569]">
              <tr>
                <th className="px-4 py-3">Judul</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Diperbarui</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paged.map((art) => (
                <tr key={art.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 max-w-md">
                    <AppLink
                      href={`/admin/edit/${art.id}`}
                      className="font-semibold text-sm text-[#081B3A] hover:text-[#B52335] block truncate"
                    >
                      {art.title}
                    </AppLink>
                    <span className="text-[#475569] font-mono-tabular">
                      /{art.slug} · {art.authorName}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#172033]">{art.categoryName}</td>
                  <td className="px-4 py-3 font-mono-tabular font-semibold text-[#081B3A]">
                    {art.status}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                    {formatWibDate(art.updatedAt, { short: true })}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <AppLink
                      href={`/admin/edit/${art.id}`}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 border border-slate-300 rounded text-[#081B3A] font-semibold hover:bg-slate-100"
                    >
                      Edit
                    </AppLink>
                    {can('publish_article') && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(art)}
                        aria-label={`Hapus ${art.title}`}
                        className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 text-[#B52335] hover:bg-red-50 rounded align-middle"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <AdminPaginationBar
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
        />
      </div>

      <AccessibleModal
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        titleId="confirm-delete-article-title"
      >
        {confirmDelete && (
          <>
            <h2 id="confirm-delete-article-title" className="font-editorial text-lg font-bold text-[#081B3A]">
              Konfirmasi Hapus Berita
            </h2>
            <p className="text-xs text-[#475569]">
              Artikel <strong>{confirmDelete.title}</strong> akan diarsipkan sebagai terhapus (soft delete) dan tidak lagi tampil di portal publik.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 border border-slate-300 text-xs font-semibold rounded disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete(confirmDelete)}
                className="px-4 py-2 bg-[#B52335] text-white text-xs font-semibold rounded disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </>
        )}
      </AccessibleModal>
    </div>
  );
}

export function AdminArticleEditor({
  articleId,
  onDatabaseMutated,
}: {
  articleId?: string;
  onDatabaseMutated: () => void;
}) {
  const { user, role, can } = useAuth();
  const { navigate } = useRouter();
  const canPublish = can('publish_article');

  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [revisions, setRevisions] = useState<ArticleRevision[]>([]);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [subtitle, setSubtitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [contentJson, setContentJson] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedTagSlugs, setSelectedTagSlugs] = useState<string[]>([]);
  const [authorId, setAuthorId] = useState('');
  const [featuredImageUrl, setFeaturedImageUrl] = useState('');
  const [featuredImageAlt, setFeaturedImageAlt] = useState('');
  const [featuredImageCaption, setFeaturedImageCaption] = useState('');
  const [sourceAttribution, setSourceAttribution] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [focusKeyword, setFocusKeyword] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [contentOrigin, setContentOrigin] = useState<ContentOrigin>('NEWSROOM');
  const [status, setStatus] = useState<ArticleStatus>('DRAFT');
  const [isBreaking, setIsBreaking] = useState(false);
  const [breakingUntil, setBreakingUntil] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isHeadline, setIsHeadline] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');

  const [dirty, setDirty] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(Boolean(articleId));
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [inlineInsertHandler, setInlineInsertHandler] = useState<
    ((url: string, alt: string, caption?: string) => void) | null
  >(null);
  const [inlineUrlInput, setInlineUrlInput] = useState('');
  const [inlineAltInput, setInlineAltInput] = useState('');

  useEffect(() => {
    const loadMeta = async () => {
      if (!user || !role) return;
      setNotFound(false);
      setLoadingMeta(Boolean(articleId));
      try {
        const [cats, tgs, auths, media, arts] = await Promise.all([
          fetchCategories(),
          fetchTags(),
          fetchAuthors(),
          fetchMediaLibrary().catch(() => []),
          articleId ? fetchAdminArticles(role, user.uid) : Promise.resolve([]),
        ]);
        setCategories(cats.items);
        setTags(tgs);
        setAuthors(auths);
        setMediaList(media);

        if (articleId) {
          const found = arts.find((a) => a.id === articleId);
          if (!found) {
            setNotFound(true);
            return;
          }
          setTitle(found.title);
          setSlug(found.slug);
          setSlugEdited(true);
          setSubtitle(found.subtitle || '');
          setExcerpt(found.excerpt);
          setContentHtml(found.contentHtml);
          setContentJson(found.contentJson || '');
          setCategoryId(found.categoryId);
          setSelectedTagSlugs(found.tagSlugs);
          setAuthorId(found.authorId);
          setFeaturedImageUrl(found.featuredImageUrl || '');
          setFeaturedImageAlt(found.featuredImageAlt || '');
          setFeaturedImageCaption(found.featuredImageCaption || '');
          setSourceAttribution(found.sourceAttribution || '');
          setSeoTitle(found.seoTitle || '');
          setSeoDescription(found.seoDescription || '');
          setFocusKeyword(found.focusKeyword || '');
          setCanonicalUrl(found.canonicalUrl || '');
          setContentOrigin(found.contentOrigin);
          setStatus(found.status);
          setIsBreaking(found.isBreaking);
          const toLocalInput = (iso?: string | null) => {
            if (!iso) return '';
            const ms = Date.parse(iso);
            if (!Number.isFinite(ms)) return '';
            const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
            return d.toISOString().slice(0, 16);
          };
          setBreakingUntil(toLocalInput(found.breakingUntil));
          setIsFeatured(found.isFeatured);
          setIsHeadline(found.isHeadline);
          setScheduledAt(toLocalInput(found.scheduledAt));
          const revs = await fetchArticleRevisions(found.id);
          setRevisions(revs);
        } else {
          if (cats.items[0]) setCategoryId(cats.items[0].id);
          if (auths[0]) setAuthorId(auths[0].id);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data editor artikel.');
      } finally {
        setLoadingMeta(false);
      }
    };
    void loadMeta();
  }, [articleId, user, role]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    setDirty(true);
    if (!slugEdited) {
      setSlug(normalizeSlug(val));
    }
  };

  const handleSave = async (targetStatus?: ArticleStatus) => {
    if (!user || !role || notFound) return;
    setErrorMsg('');
    setSavedNotice('');

    const effectiveStatus = targetStatus ?? status;
    if (!canPublish && effectiveStatus !== 'DRAFT' && effectiveStatus !== 'PENDING_REVIEW') {
      setErrorMsg('Peran Author hanya dapat menyimpan Draft atau mengirim ke Pending Review.');
      return;
    }

    if (featuredImageUrl.trim() && !featuredImageAlt.trim()) {
      setErrorMsg('Alt text wajib diisi apabila gambar utama dicantumkan.');
      return;
    }

    const parsed = articleFormSchema.safeParse({
      title,
      slug: normalizeSlug(slug),
      subtitle,
      excerpt,
      contentHtml,
      categoryId,
      authorId,
      featuredImageUrl,
      featuredImageAlt,
      featuredImageCaption,
      sourceAttribution,
      seoTitle,
      seoDescription,
      focusKeyword,
      canonicalUrl,
      contentOrigin,
      status: effectiveStatus,
      isBreaking,
      breakingUntil: breakingUntil || null,
      isFeatured,
      isHeadline,
      scheduledAt: scheduledAt || null,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali isian artikel.');
      return;
    }

    const cleanHtmlLen = sanitizeArticleHtml(parsed.data.contentHtml).trim().length;
    if (cleanHtmlLen < 20) {
      setErrorMsg('Isi berita setelah sanitasi minimal 20 karakter. Mohon lengkapi isi artikel.');
      return;
    }
    if (cleanHtmlLen > 200000) {
      setErrorMsg('Isi berita melebihi batas maksimal 200.000 karakter Firestore. Ringkas konten atau hindari menempel gambar langsung di teks.');
      return;
    }

    const cat = categories.find((c) => c.id === categoryId) ?? categories[0];
    const authObj = authors.find((a) => a.id === authorId) ?? authors[0];
    if (!cat || !authObj) {
      setErrorMsg('Kategori dan penulis wajib tersedia.');
      return;
    }

    const tagNames = selectedTagSlugs.map(
      (s) => tags.find((t) => t.slug === s)?.name || s
    );

    setSaving(true);
    try {
      const savedId = await saveArticle({
        articleId,
        input: {
          title: parsed.data.title,
          slug: parsed.data.slug,
          subtitle: parsed.data.subtitle,
          excerpt: parsed.data.excerpt,
          contentHtml: parsed.data.contentHtml,
          contentJson,
          categoryId: cat.id,
          categorySlug: cat.slug,
          categoryName: cat.name,
          tagSlugs: selectedTagSlugs,
          tagNames,
          authorId: authObj.id,
          authorUid:
            role === 'AUTHOR'
              ? user.uid
              : authObj.userUid && authObj.userUid !== 'system-seed'
                ? authObj.userUid
                : user.uid,
          authorName: authObj.name,
          authorSlug: authObj.slug,
          featuredImageUrl: parsed.data.featuredImageUrl,
          featuredImageAlt: parsed.data.featuredImageAlt,
          featuredImageCaption: parsed.data.featuredImageCaption,
          sourceAttribution: parsed.data.sourceAttribution,
          seoTitle: parsed.data.seoTitle,
          seoDescription: parsed.data.seoDescription,
          focusKeyword: parsed.data.focusKeyword,
          canonicalUrl: parsed.data.canonicalUrl,
          contentOrigin: parsed.data.contentOrigin,
          status: parsed.data.status,
          isBreaking: parsed.data.isBreaking,
          breakingUntil:
            parsed.data.breakingUntil && Number.isFinite(Date.parse(parsed.data.breakingUntil))
              ? new Date(parsed.data.breakingUntil).toISOString()
              : null,
          isFeatured: parsed.data.isFeatured,
          isHeadline: parsed.data.isHeadline,
          scheduledAt:
            parsed.data.scheduledAt && Number.isFinite(Date.parse(parsed.data.scheduledAt))
              ? new Date(parsed.data.scheduledAt).toISOString()
              : null,
        },
        actor: {
          uid: user.uid,
          email: user.email ?? '',
          role,
          displayName: user.displayName?.trim() || user.email || 'Editor',
        },
      });
      setStatus(effectiveStatus);
      setDirty(false);
      setSavedNotice('Artikel berhasil disimpan ke Firestore.');
      onDatabaseMutated();
      if (!articleId) {
        navigate(`/admin/edit/${savedId}`, { replace: true });
      } else {
        const revs = await fetchArticleRevisions(savedId);
        setRevisions(revs);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan artikel.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingMeta) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-[#475569]">
        Memuat data artikel...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="bg-white border border-red-200 rounded-md p-8 text-center space-y-3 max-w-lg mx-auto">
        <h2 className="font-editorial text-xl font-bold text-[#081B3A]">
          Artikel Tidak Ditemukan
        </h2>
        <p className="text-xs text-[#475569]">
          Artikel yang ingin Anda sunting tidak tersedia, sudah dihapus, atau Anda tidak memiliki akses untuk menyuntingnya.
        </p>
        <button
          type="button"
          onClick={() => navigate('/admin/berita')}
          className="px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57]"
        >
          Kembali ke Daftar Berita
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}
      {savedNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
          {savedNotice}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#475569]">
          Status: <strong className="font-mono-tabular text-[#081B3A]">{status}</strong>
          {dirty && <span className="ml-2 text-amber-700">· Perubahan belum disimpan</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded inline-flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Pratinjau</span>
          </button>
          {revisions.length > 0 && (
            <button
              type="button"
              onClick={() => setRevisionsOpen(true)}
              className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" />
              <span>Revisi ({revisions.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('DRAFT')}
            className="px-3.5 py-1.5 border border-[#081B3A] text-[#081B3A] text-xs font-semibold rounded hover:bg-slate-50"
          >
            Simpan Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('PENDING_REVIEW')}
            className="px-3.5 py-1.5 bg-amber-600 text-white text-xs font-semibold rounded hover:bg-amber-700"
          >
            Kirim Review
          </button>
          {canPublish && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('PUBLISHED')}
              className="px-4 py-1.5 bg-[#081B3A] text-white text-xs font-semibold rounded inline-flex items-center gap-1.5 hover:bg-[#0f2b57]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Terbitkan</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Editorial Fields */}
        <div className="lg:col-span-8 space-y-5 bg-white border border-slate-200 rounded-md p-5">
          <div>
            <label htmlFor="art-title" className="block text-xs font-semibold text-[#172033] mb-1">
              Judul Berita
            </label>
            <input
              id="art-title"
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Masukkan judul berita utama..."
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded text-base font-semibold focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="art-slug" className="block text-xs font-semibold text-[#172033] mb-1">
                Slug URL
              </label>
              <input
                id="art-slug"
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(normalizeSlug(e.target.value));
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="art-subtitle" className="block text-xs font-semibold text-[#172033] mb-1">
                Subjudul (Opsional)
              </label>
              <input
                id="art-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => {
                  setSubtitle(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
              />
            </div>
          </div>

          <div>
            <label htmlFor="art-excerpt" className="block text-xs font-semibold text-[#172033] mb-1">
              Ringkasan Berita (Lead / Excerpt)
            </label>
            <textarea
              id="art-excerpt"
              rows={2}
              value={excerpt}
              onChange={(e) => {
                setExcerpt(e.target.value);
                setDirty(true);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#172033] mb-1.5">
              Isi Berita (Editor Tiptap)
            </span>
            <TiptapEditor
              valueHtml={contentHtml}
              onChange={(html, jsonStr) => {
                setContentHtml(html);
                setContentJson(jsonStr);
                setDirty(true);
              }}
              onOpenMediaPicker={(insertFn) => {
                setInlineInsertHandler(() => insertFn);
                setInlineUrlInput('');
                setInlineAltInput('');
                setMediaPickerOpen(true);
              }}
            />
          </div>
        </div>

        {/* Metadata, Media, Origin & SEO Sidebar */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
              Klasifikasi &amp; Alur Terbit
            </h2>

            <div>
              <label htmlFor="art-category" className="block text-xs font-semibold mb-1">
                Kategori
              </label>
              <select
                id="art-category"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="art-author" className="block text-xs font-semibold mb-1">
                Penulis
              </label>
              <select
                id="art-author"
                value={authorId}
                onChange={(e) => {
                  setAuthorId(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
              >
                {authors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="art-origin" className="block text-xs font-semibold mb-1">
                Asal Konten (Independensi Redaksi)
              </label>
              <select
                id="art-origin"
                value={contentOrigin}
                onChange={(e) => {
                  setContentOrigin(e.target.value as ContentOrigin);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
              >
                <option value="NEWSROOM">NEWSROOM (Liputan Redaksi)</option>
                <option value="ORGANIZATION">ORGANIZATION (Rilis Organisasi)</option>
                <option value="PARTNER">PARTNER (Konten Mitra)</option>
              </select>
            </div>

            {canPublish && (
              <div>
                <label htmlFor="art-status" className="block text-xs font-semibold mb-1">
                  Status Publikasi
                </label>
                <select
                  id="art-status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as ArticleStatus);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="PENDING_REVIEW">PENDING_REVIEW</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
            )}

            {status === 'SCHEDULED' && (
              <div>
                <label htmlFor="art-sched" className="block text-xs font-semibold mb-1">
                  Jadwal Terbit (WIB)
                </label>
                <input
                  id="art-sched"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => {
                    setScheduledAt(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
                />
              </div>
            )}

            {canPublish && (
              <div className="space-y-2 pt-2 border-t border-slate-200 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isHeadline}
                    onChange={(e) => {
                      setIsHeadline(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  <span>Jadikan Berita Utama (Hero)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => {
                      setIsFeatured(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  <span>Masukkan Berita Pilihan</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isBreaking}
                    onChange={(e) => {
                      setIsBreaking(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  <span>Tandai Breaking News</span>
                </label>
                {isBreaking && (
                  <input
                    type="datetime-local"
                    aria-label="Kedaluwarsa breaking news"
                    value={breakingUntil}
                    onChange={(e) => {
                      setBreakingUntil(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono-tabular"
                  />
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200">
              <span className="block text-xs font-semibold mb-1.5">Tag Topik</span>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => {
                  const selected = selectedTagSlugs.includes(t.slug);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTagSlugs((prev) =>
                          selected ? prev.filter((s) => s !== t.slug) : [...prev, t.slug]
                        );
                        setDirty(true);
                      }}
                      className={`px-2 py-1 text-[11px] rounded border ${
                        selected
                          ? 'bg-[#081B3A] text-white border-[#081B3A]'
                          : 'bg-white text-[#172033] border-slate-300'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Media Utama */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
                Gambar Utama
              </h2>
              {mediaList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMediaPickerOpen(true)}
                  className="text-xs font-semibold text-[#081B3A] underline"
                >
                  Pilih dari Media
                </button>
              )}
            </div>
            <input
              type="text"
              value={featuredImageUrl}
              onChange={(e) => {
                setFeaturedImageUrl(e.target.value);
                setDirty(true);
              }}
              placeholder="URL gambar (https://... atau pilih dari Media Library)"
              aria-label="URL gambar utama"
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
            />
            {featuredImageUrl && (
              <div className="flex items-center gap-3 p-2 bg-[#F4F5F7] border border-slate-200 rounded">
                <img
                  src={featuredImageUrl}
                  alt={featuredImageAlt || 'Pratinjau gambar utama'}
                  className="h-12 w-16 object-cover rounded border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1 text-[11px] text-[#475569]">
                  <p className="font-semibold text-[#081B3A] truncate">
                    {featuredImageUrl.startsWith('data:')
                      ? 'Gambar dari Media Library terpasang'
                      : 'Gambar utama terpasang'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setFeaturedImageUrl('');
                      setDirty(true);
                    }}
                    className="text-[#B52335] hover:underline"
                  >
                    Hapus gambar
                  </button>
                </div>
              </div>
            )}
            <div>
              <div className="flex justify-between text-[11px] text-[#475569] mb-1">
                <label htmlFor="art-featured-alt">Alt Text Gambar</label>
                <span className="font-mono-tabular">{featuredImageAlt.length}/250</span>
              </div>
              <input
                id="art-featured-alt"
                type="text"
                maxLength={250}
                value={featuredImageAlt}
                onChange={(e) => {
                  setFeaturedImageAlt(e.target.value);
                  setDirty(true);
                }}
                placeholder="Alt text wajib (deskripsi foto)"
                aria-label="Alt text gambar utama"
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[#475569] mb-1">
                <label htmlFor="art-featured-caption">Keterangan Foto (Caption)</label>
                <span className="font-mono-tabular">{featuredImageCaption.length}/500</span>
              </div>
              <input
                id="art-featured-caption"
                type="text"
                maxLength={500}
                value={featuredImageCaption}
                onChange={(e) => {
                  setFeaturedImageCaption(e.target.value);
                  setDirty(true);
                }}
                placeholder="Keterangan foto (caption)"
                aria-label="Caption gambar utama"
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
              />
            </div>
            <input
              type="text"
              value={sourceAttribution}
              onChange={(e) => {
                setSourceAttribution(e.target.value);
                setDirty(true);
              }}
              placeholder="Sumber / atribusi berita"
              aria-label="Sumber berita"
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
            />
          </div>

          {/* SEO Panel */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
              Metadata SEO
            </h2>
            <div>
              <div className="flex justify-between text-[11px] text-[#475569] mb-1">
                <label htmlFor="seo-title">SEO Title</label>
                <span className="font-mono-tabular">{seoTitle.length}/60</span>
              </div>
              <input
                id="seo-title"
                type="text"
                value={seoTitle}
                onChange={(e) => {
                  setSeoTitle(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[#475569] mb-1">
                <label htmlFor="seo-desc">Meta Description</label>
                <span className="font-mono-tabular">{seoDescription.length}/160</span>
              </div>
              <textarea
                id="seo-desc"
                rows={3}
                value={seoDescription}
                onChange={(e) => {
                  setSeoDescription(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
              />
            </div>
            <input
              type="text"
              value={focusKeyword}
              onChange={(e) => {
                setFocusKeyword(e.target.value);
                setDirty(true);
              }}
              placeholder="Focus keyword"
              aria-label="Focus keyword"
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
            />
            <div>
              <label htmlFor="seo-canonical" className="block text-[11px] text-[#475569] mb-1">
                Canonical URL Kustom (Opsional)
              </label>
              <input
                id="seo-canonical"
                type="url"
                value={canonicalUrl}
                onChange={(e) => {
                  setCanonicalUrl(e.target.value);
                  setDirty(true);
                }}
                placeholder="https://prabusakti.vercel.app/berita/..."
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      <AccessibleModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        titleId="article-preview-title"
        maxWidthClass="max-w-3xl"
        backdropClassName="bg-black/60"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#B52335]">
            Pratinjau Redaksi ({status})
          </span>
          <button
            type="button"
            onClick={() => setPreviewOpen(false)}
            className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
        <h2 id="article-preview-title" className="font-editorial text-2xl font-bold text-[#081B3A]">
          {title || 'Tanpa Judul'}
        </h2>
        {subtitle && <p className="text-sm text-[#475569]">{subtitle}</p>}
        <div
          className="editorial-prose"
          dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(contentHtml) }}
        />
      </AccessibleModal>

      {/* Revisions Modal */}
      <AccessibleModal
        open={revisionsOpen}
        onClose={() => setRevisionsOpen(false)}
        titleId="article-revisions-title"
        maxWidthClass="max-w-2xl"
        backdropClassName="bg-black/60"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 id="article-revisions-title" className="font-editorial text-lg font-bold text-[#081B3A]">
            Riwayat Revisi Artikel
          </h2>
          <button
            type="button"
            onClick={() => setRevisionsOpen(false)}
            className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
        <div className="divide-y divide-slate-200">
          {revisions.map((rev) => (
            <div key={rev.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#172033]">{rev.title}</p>
                <p className="text-xs text-[#475569] font-mono-tabular">
                  {rev.editorName} · {formatWibDate(rev.createdAt, { includeTime: true })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTitle(rev.title);
                  if (rev.excerpt) setExcerpt(rev.excerpt);
                  setContentHtml(rev.contentHtml);
                  setDirty(true);
                  setRevisionsOpen(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#081B3A] text-xs font-semibold text-[#081B3A] rounded hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Pulihkan</span>
              </button>
            </div>
          ))}
        </div>
      </AccessibleModal>

      {/* Media Picker Modal */}
      <AccessibleModal
        open={mediaPickerOpen}
        onClose={() => {
          setInlineInsertHandler(null);
          setMediaPickerOpen(false);
        }}
        titleId="article-media-picker-title"
        maxWidthClass="max-w-2xl"
        backdropClassName="bg-black/60"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 id="article-media-picker-title" className="font-editorial text-lg font-bold text-[#081B3A]">
            {inlineInsertHandler
              ? 'Sisipkan Gambar ke Isi Artikel'
              : 'Pilih Gambar dari Media Library'}
          </h2>
          <button
            type="button"
            onClick={() => {
              setInlineInsertHandler(null);
              setMediaPickerOpen(false);
            }}
            className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
        {inlineInsertHandler && (
          <div className="p-3 bg-[#F4F5F7] border border-slate-200 rounded space-y-2 text-xs">
            <p className="font-semibold text-[#081B3A]">
              Sisipkan lewat URL atau pilih gambar dari Media Library di bawah:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={inlineUrlInput}
                onChange={(e) => setInlineUrlInput(e.target.value)}
                placeholder="https://... atau /assets/..."
                className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded bg-white"
              />
              <input
                type="text"
                value={inlineAltInput}
                onChange={(e) => setInlineAltInput(e.target.value)}
                placeholder="Alt text gambar"
                className="px-3 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!inlineUrlInput.trim()) return;
                inlineInsertHandler(inlineUrlInput.trim(), inlineAltInput.trim() || 'Foto berita');
                setInlineInsertHandler(null);
                setMediaPickerOpen(false);
              }}
              className="px-3 py-1.5 bg-[#081B3A] text-white font-semibold rounded"
            >
              Sisipkan URL Gambar
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {mediaList
            .filter((m) => m.mimeType !== 'application/pdf')
            .map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (inlineInsertHandler) {
                    inlineInsertHandler(m.url, m.altText, m.caption);
                  } else {
                    setFeaturedImageUrl(m.url);
                    setFeaturedImageAlt(m.altText);
                    if (m.caption) setFeaturedImageCaption(m.caption);
                  }
                  setDirty(true);
                  setInlineInsertHandler(null);
                  setMediaPickerOpen(false);
                }}
                className="border border-slate-200 rounded overflow-hidden text-left hover:border-[#081B3A]"
              >
                <img
                  src={m.url}
                  alt={m.altText}
                  className="w-full h-24 object-cover"
                />
                <p className="p-2 text-[11px] truncate font-medium">{m.filename}</p>
              </button>
            ))}
        </div>
      </AccessibleModal>
    </div>
  );
}
