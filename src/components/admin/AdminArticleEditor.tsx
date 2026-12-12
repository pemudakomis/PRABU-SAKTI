import React, { useEffect, useState } from 'react';
import { Eye, History, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { normalizeSlug, sanitizeArticleHtml } from '../../lib/editorial';
import { useRouter } from '../../lib/router';
import { articleFormSchema } from '../../lib/validation';
import {
  fetchAdminArticles,
  fetchArticleRevisions,
  fetchAuthors,
  fetchCategories,
  fetchMediaLibrary,
  fetchTags,
  saveArticle,
} from '../../services/firestoreService';
import {
  ArticleMediaPickerModal,
  ArticlePreviewModal,
  ArticleRevisionsModal,
} from './AdminArticleModals';
import { TiptapEditor } from './TiptapEditor';
import type {
  ArticleRevision,
  ArticleStatus,
  Author,
  Category,
  ContentOrigin,
  MediaItem,
  Tag,
} from '../../types/editorial';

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

      <ArticlePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        status={status}
        title={title}
        subtitle={subtitle}
        contentHtml={contentHtml}
      />

      <ArticleRevisionsModal
        open={revisionsOpen}
        onClose={() => setRevisionsOpen(false)}
        revisions={revisions}
        onRestore={(rev) => {
          setTitle(rev.title);
          if (rev.excerpt) setExcerpt(rev.excerpt);
          setContentHtml(rev.contentHtml);
          setDirty(true);
          setRevisionsOpen(false);
        }}
      />

      <ArticleMediaPickerModal
        open={mediaPickerOpen}
        onClose={() => {
          setInlineInsertHandler(null);
          setMediaPickerOpen(false);
        }}
        mediaList={mediaList}
        isInlineInsert={Boolean(inlineInsertHandler)}
        inlineUrlInput={inlineUrlInput}
        inlineAltInput={inlineAltInput}
        onChangeInlineUrl={setInlineUrlInput}
        onChangeInlineAlt={setInlineAltInput}
        onInsertInlineUrl={() => {
          if (!inlineUrlInput.trim() || !inlineInsertHandler) return;
          inlineInsertHandler(inlineUrlInput.trim(), inlineAltInput.trim() || 'Foto berita');
          setInlineInsertHandler(null);
          setMediaPickerOpen(false);
        }}
        onSelectMedia={(m) => {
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
      />
    </div>
  );
}
