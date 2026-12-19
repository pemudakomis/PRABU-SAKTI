import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, History, RotateCcw, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  MAX_ARTICLE_PAYLOAD_BYTES,
  estimateArticlePayloadBytes,
  isValidImageReferenceClient,
  normalizeSlug,
  parseWibDateTimeLocalInput,
  sanitizeArticleHtmlClient,
  toWibDateTimeLocalInput,
} from '../../lib/editorialLite';
import { useRouter } from '../../lib/router';
import { articleFormSchema } from '../../lib/validation';
import {
  checkArticleSlugConflict,
  fetchAdminArticleById,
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
import { AdminArticleSidebar } from './AdminArticleSidebar';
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
  const { navigate, setNavigationGuard } = useRouter();
  const canPublish = can('publish_article');

  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [revisions, setRevisions] = useState<ArticleRevision[]>([]);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugConflictMsg, setSlugConflictMsg] = useState('');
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
  const [ogImageUrl, setOgImageUrl] = useState('');
  const [contentOrigin, setContentOrigin] = useState<ContentOrigin>('NEWSROOM');
  const [status, setStatus] = useState<ArticleStatus>('DRAFT');
  const [isBreaking, setIsBreaking] = useState(false);
  const [breakingUntil, setBreakingUntil] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isHeadline, setIsHeadline] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');

  const [loadedStatus, setLoadedStatus] = useState<ArticleStatus | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [loadingMeta, setLoadingMeta] = useState(Boolean(articleId));
  const [metaLoadError, setMetaLoadError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<'inline' | 'featured' | 'og'>('featured');
  const [inlineInsertHandler, setInlineInsertHandler] = useState<
    ((url: string, alt: string, caption?: string) => boolean) | null
  >(null);
  const [inlineUrlInput, setInlineUrlInput] = useState('');
  const [inlineAltInput, setInlineAltInput] = useState('');
  const [inlineUrlError, setInlineUrlError] = useState('');
  const [mediaLoading, setMediaLoading] = useState(false);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const mediaLoadedRef = useRef(false);
  const revisionsLoadedRef = useRef(false);

  const ensureMediaLoaded = useCallback(async () => {
    if (mediaLoadedRef.current || mediaLoading) return;
    setMediaLoading(true);
    try {
      const media = await fetchMediaLibrary();
      setMediaList(media);
      mediaLoadedRef.current = true;
    } catch {
      // Leave mediaLoadedRef false so user can retry on next open
    } finally {
      setMediaLoading(false);
    }
  }, [mediaLoading]);

  const ensureRevisionsLoaded = useCallback(async () => {
    if (!articleId || revisionsLoadedRef.current || revisionsLoading) return;
    setRevisionsLoading(true);
    try {
      const revs = await fetchArticleRevisions(articleId);
      setRevisions(revs);
      revisionsLoadedRef.current = true;
    } catch {
      // Leave revisionsLoadedRef false so user can retry on next open
    } finally {
      setRevisionsLoading(false);
    }
  }, [articleId, revisionsLoading]);

  const markDirty = useCallback((value: boolean = true) => {
    dirtyRef.current = value;
    setDirty(value);
    if (value) {
      setSavedNotice('');
    }
  }, []);

  const loadMeta = useCallback(async () => {
    if (!user || !role) return;
    setNotFound(false);
    setMetaLoadError('');
    setLoadingMeta(true);
    try {
      const [cats, tgs, auths, found] = await Promise.all([
        fetchCategories(),
        fetchTags(),
        fetchAuthors(),
        articleId ? fetchAdminArticleById(articleId, role, user.uid) : Promise.resolve(null),
      ]);
      setCategories(cats.items);
      setTags(tgs);
      setAuthors(auths);
      revisionsLoadedRef.current = false;
      setRevisions([]);

      if (articleId) {
        if (!found) {
          setNotFound(true);
          return;
        }
        setTitle(found.title);
        setSlug(found.slug);
        setSlugEdited(true);
        setSlugConflictMsg('');
        setSubtitle(found.subtitle || '');
        setExcerpt(found.excerpt);
        setContentHtml(found.contentHtml || '<p></p>');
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
        setOgImageUrl(found.ogImageUrl || '');
        setContentOrigin(found.contentOrigin);
        setStatus(found.status);
        setLoadedStatus(found.status);
        setIsBreaking(found.isBreaking);
        setBreakingUntil(toWibDateTimeLocalInput(found.breakingUntil));
        setIsFeatured(found.isFeatured);
        setIsHeadline(found.isHeadline);
        setScheduledAt(toWibDateTimeLocalInput(found.scheduledAt));
      } else {
        setTitle('');
        setSlug('');
        setSlugEdited(false);
        setSlugConflictMsg('');
        setSubtitle('');
        setExcerpt('');
        setContentHtml('<p></p>');
        setContentJson('');
        setSelectedTagSlugs([]);
        setFeaturedImageUrl('');
        setFeaturedImageAlt('');
        setFeaturedImageCaption('');
        setSourceAttribution('');
        setSeoTitle('');
        setSeoDescription('');
        setFocusKeyword('');
        setCanonicalUrl('');
        setOgImageUrl('');
        setContentOrigin('NEWSROOM');
        setStatus('DRAFT');
        setLoadedStatus(null);
        setIsBreaking(false);
        setBreakingUntil('');
        setIsFeatured(false);
        setIsHeadline(false);
        setScheduledAt('');
        setRevisions([]);
        setErrorMsg('');
        setSavedNotice('');
        if (cats.items[0]) setCategoryId(cats.items[0].id);
        if (auths[0]) setAuthorId(auths[0].id);
      }
      markDirty(false);
    } catch (err) {
      setMetaLoadError(err instanceof Error ? err.message : 'Gagal memuat data editor artikel.');
    } finally {
      setLoadingMeta(false);
    }
  }, [articleId, markDirty, role, user]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    setNavigationGuard(() => dirtyRef.current);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      setNavigationGuard(null);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [setNavigationGuard]);

  const verifySlugAvailability = useCallback(
    async (candidateSlug: string) => {
      if (!user || !role) return;
      const clean = normalizeSlug(candidateSlug);
      if (clean.length < 3) {
        setSlugConflictMsg('');
        return;
      }
      const conflictId = await checkArticleSlugConflict({
        slug: clean,
        excludeArticleId: articleId,
        role,
        uid: user.uid,
      });
      setSlugConflictMsg(
        conflictId
          ? `Slug "/${clean}" sudah dipakai artikel lain. Ubah Slug URL agar unik.`
          : ''
      );
    },
    [articleId, role, user]
  );

  const handleTitleChange = (val: string) => {
    setTitle(val);
    markDirty(true);
    if (!slugEdited) {
      setSlug(normalizeSlug(val));
      setSlugConflictMsg('');
    }
  };

  const handleSave = async (targetStatus?: ArticleStatus) => {
    if (!user || !role || notFound) return;
    setErrorMsg('');
    setSavedNotice('');

    const isAuthorLocked =
      role === 'AUTHOR' &&
      Boolean(articleId) &&
      loadedStatus !== null &&
      loadedStatus !== 'DRAFT' &&
      loadedStatus !== 'PENDING_REVIEW';
    if (isAuthorLocked) {
      setErrorMsg('Artikel ini sudah dijadwalkan, terbit, atau diarsipkan sehingga hanya dapat disunting oleh Editor ke atas.');
      return;
    }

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
      ogImageUrl,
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

    const cleanHtml = sanitizeArticleHtmlClient(parsed.data.contentHtml);
    const cleanHtmlLen = cleanHtml.trim().length;
    if (cleanHtmlLen < 20) {
      setErrorMsg('Isi berita setelah sanitasi minimal 20 karakter. Mohon lengkapi isi artikel.');
      return;
    }
    if (cleanHtmlLen > 200000) {
      setErrorMsg('Isi berita melebihi batas maksimal 200.000 karakter Firestore. Ringkas konten atau hindari menempel gambar langsung di teks.');
      return;
    }

    const estimatedBytes = estimateArticlePayloadBytes({
      title: parsed.data.title,
      slug: parsed.data.slug,
      subtitle: parsed.data.subtitle,
      excerpt: parsed.data.excerpt,
      contentHtml: cleanHtml,
      contentJson: contentJson.length <= 250000 ? contentJson : null,
      featuredImageUrl: parsed.data.featuredImageUrl,
      featuredImageAlt: parsed.data.featuredImageAlt,
      featuredImageCaption: parsed.data.featuredImageCaption,
      sourceAttribution: parsed.data.sourceAttribution,
      seoTitle: parsed.data.seoTitle,
      seoDescription: parsed.data.seoDescription,
      focusKeyword: parsed.data.focusKeyword,
      canonicalUrl: parsed.data.canonicalUrl,
      ogImageUrl: parsed.data.ogImageUrl,
      tagSlugs: selectedTagSlugs,
    });
    if (estimatedBytes > MAX_ARTICLE_PAYLOAD_BYTES) {
      setErrorMsg('Ukuran total artikel mendekati batas 1 MB Firestore. Gunakan URL gambar eksternal/Cloudinary atau kurangi gambar tertanam langsung di isi berita.');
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
          ogImageUrl: parsed.data.ogImageUrl,
          contentOrigin: parsed.data.contentOrigin,
          status: parsed.data.status,
          isBreaking: parsed.data.isBreaking,
          breakingUntil: parseWibDateTimeLocalInput(parsed.data.breakingUntil),
          isFeatured: parsed.data.isFeatured,
          isHeadline: parsed.data.isHeadline,
          scheduledAt: parseWibDateTimeLocalInput(parsed.data.scheduledAt),
        },
        actor: {
          uid: user.uid,
          email: user.email ?? '',
          role,
          displayName: user.displayName?.trim() || user.email || 'Editor',
        },
      });
      setStatus(effectiveStatus);
      setLoadedStatus(effectiveStatus);
      setSlugConflictMsg('');
      markDirty(false);
      setSavedNotice('Artikel berhasil disimpan ke Firestore.');
      onDatabaseMutated();
      revisionsLoadedRef.current = false;
      if (!articleId) {
        navigate(`/admin/edit/${savedId}`, { replace: true, bypassGuard: true });
      } else {
        setRevisions([]);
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

  if (metaLoadError && (categories.length === 0 || authors.length === 0)) {
    return (
      <div className="bg-white border border-red-200 rounded-md p-8 text-center space-y-3 max-w-lg mx-auto">
        <h2 className="font-editorial text-xl font-bold text-[#081B3A]">
          Gagal Memuat Data Editor
        </h2>
        <p className="text-xs text-[#B52335]">{metaLoadError}</p>
        <button
          type="button"
          onClick={() => void loadMeta()}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Muat Ulang</span>
        </button>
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

  const activeCategoryName =
    categories.find((c) => c.id === categoryId)?.name ?? categories[0]?.name;
  const activeAuthorName =
    authors.find((a) => a.id === authorId)?.name ?? authors[0]?.name;

  const isAuthorLocked =
    role === 'AUTHOR' &&
    Boolean(articleId) &&
    loadedStatus !== null &&
    loadedStatus !== 'DRAFT' &&
    loadedStatus !== 'PENDING_REVIEW';

  const primaryActionStatus: ArticleStatus =
    status === 'SCHEDULED'
      ? 'SCHEDULED'
      : status === 'ARCHIVED'
        ? 'ARCHIVED'
        : 'PUBLISHED';
  const primaryActionLabel =
    status === 'SCHEDULED'
      ? 'Jadwalkan Terbit'
      : status === 'ARCHIVED'
        ? 'Simpan Arsip'
        : 'Terbitkan';

  return (
    <div className="space-y-6">
      {isAuthorLocked && (
        <div role="alert" className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
          Artikel ini berstatus <strong>{loadedStatus}</strong>. Peran Author tidak dapat mengubah artikel yang sudah dijadwalkan, terbit, atau diarsipkan — hubungi Editor untuk revisi.
        </div>
      )}
      {metaLoadError && (
        <div role="alert" className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>{metaLoadError}</span>
          <button
            type="button"
            onClick={() => void loadMeta()}
            className="px-2.5 py-1 bg-white border border-amber-300 rounded font-semibold hover:bg-amber-100 shrink-0"
          >
            Muat Ulang
          </button>
        </div>
      )}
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
          {Boolean(articleId) && (
            <button
              type="button"
              onClick={() => {
                setRevisionsOpen(true);
                void ensureRevisionsLoaded();
              }}
              className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" />
              <span>{revisionsLoadedRef.current ? `Revisi (${revisions.length})` : 'Revisi'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || isAuthorLocked}
            onClick={() => void handleSave('DRAFT')}
            className="px-3.5 py-1.5 border border-[#081B3A] text-[#081B3A] text-xs font-semibold rounded hover:bg-slate-50 disabled:opacity-50"
          >
            Simpan Draft
          </button>
          <button
            type="button"
            disabled={saving || isAuthorLocked}
            onClick={() => void handleSave('PENDING_REVIEW')}
            className="px-3.5 py-1.5 bg-amber-600 text-white text-xs font-semibold rounded hover:bg-amber-700 disabled:opacity-50"
          >
            Kirim Review
          </button>
          {canPublish && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(primaryActionStatus)}
              className="px-4 py-1.5 bg-[#081B3A] text-white text-xs font-semibold rounded inline-flex items-center gap-1.5 hover:bg-[#0f2b57] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{primaryActionLabel}</span>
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
              onBlur={() => {
                if (!slugEdited && slug) {
                  void verifySlugAvailability(slug);
                }
              }}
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
                  setSlugConflictMsg('');
                  markDirty(true);
                }}
                onBlur={() => void verifySlugAvailability(slug)}
                className={`w-full px-3 py-2 border rounded text-xs font-mono-tabular ${
                  slugConflictMsg ? 'border-[#B52335] bg-red-50/40' : 'border-slate-300'
                }`}
              />
              {slugConflictMsg && (
                <p role="alert" className="text-[11px] text-[#B52335] mt-1">
                  {slugConflictMsg}
                </p>
              )}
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
                  markDirty(true);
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
                markDirty(true);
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
                markDirty(true);
              }}
              onOpenMediaPicker={(insertFn) => {
                setInlineInsertHandler(() => insertFn);
                setMediaTarget('inline');
                setInlineUrlInput('');
                setInlineAltInput('');
                setInlineUrlError('');
                setMediaPickerOpen(true);
                void ensureMediaLoaded();
              }}
            />
          </div>
        </div>

        <AdminArticleSidebar
          canPublish={canPublish}
          categories={categories}
          authors={authors}
          tags={tags}
          hasMediaLibrary={true}
          categoryId={categoryId}
          onChangeCategoryId={(val) => {
            setCategoryId(val);
            markDirty(true);
          }}
          authorId={authorId}
          onChangeAuthorId={(val) => {
            setAuthorId(val);
            markDirty(true);
          }}
          contentOrigin={contentOrigin}
          onChangeContentOrigin={(val) => {
            setContentOrigin(val);
            markDirty(true);
          }}
          status={status}
          onChangeStatus={(val) => {
            setStatus(val);
            markDirty(true);
          }}
          scheduledAt={scheduledAt}
          onChangeScheduledAt={(val) => {
            setScheduledAt(val);
            markDirty(true);
          }}
          isHeadline={isHeadline}
          onChangeIsHeadline={(val) => {
            setIsHeadline(val);
            markDirty(true);
          }}
          isFeatured={isFeatured}
          onChangeIsFeatured={(val) => {
            setIsFeatured(val);
            markDirty(true);
          }}
          isBreaking={isBreaking}
          onChangeIsBreaking={(val) => {
            setIsBreaking(val);
            markDirty(true);
          }}
          breakingUntil={breakingUntil}
          onChangeBreakingUntil={(val) => {
            setBreakingUntil(val);
            markDirty(true);
          }}
          selectedTagSlugs={selectedTagSlugs}
          onChangeSelectedTagSlugs={(next) => {
            setSelectedTagSlugs(next);
            markDirty(true);
          }}
          featuredImageUrl={featuredImageUrl}
          onChangeFeaturedImageUrl={(val) => {
            setFeaturedImageUrl(val);
            markDirty(true);
          }}
          featuredImageAlt={featuredImageAlt}
          onChangeFeaturedImageAlt={(val) => {
            setFeaturedImageAlt(val);
            markDirty(true);
          }}
          featuredImageCaption={featuredImageCaption}
          onChangeFeaturedImageCaption={(val) => {
            setFeaturedImageCaption(val);
            markDirty(true);
          }}
          sourceAttribution={sourceAttribution}
          onChangeSourceAttribution={(val) => {
            setSourceAttribution(val);
            markDirty(true);
          }}
          seoTitle={seoTitle}
          onChangeSeoTitle={(val) => {
            setSeoTitle(val);
            markDirty(true);
          }}
          seoDescription={seoDescription}
          onChangeSeoDescription={(val) => {
            setSeoDescription(val);
            markDirty(true);
          }}
          focusKeyword={focusKeyword}
          onChangeFocusKeyword={(val) => {
            setFocusKeyword(val);
            markDirty(true);
          }}
          canonicalUrl={canonicalUrl}
          onChangeCanonicalUrl={(val) => {
            setCanonicalUrl(val);
            markDirty(true);
          }}
          ogImageUrl={ogImageUrl}
          onChangeOgImageUrl={(val) => {
            setOgImageUrl(val);
            markDirty(true);
          }}
          onOpenFeaturedMediaPicker={() => {
            setInlineInsertHandler(null);
            setMediaTarget('featured');
            setMediaPickerOpen(true);
            void ensureMediaLoaded();
          }}
          onOpenOgMediaPicker={() => {
            setInlineInsertHandler(null);
            setMediaTarget('og');
            setMediaPickerOpen(true);
            void ensureMediaLoaded();
          }}
        />
      </div>

      <ArticlePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        status={status}
        title={title}
        subtitle={subtitle}
        excerpt={excerpt}
        categoryName={activeCategoryName}
        authorName={activeAuthorName}
        contentOrigin={contentOrigin}
        featuredImageUrl={featuredImageUrl}
        featuredImageAlt={featuredImageAlt}
        featuredImageCaption={featuredImageCaption}
        contentHtml={contentHtml}
      />

      <ArticleRevisionsModal
        open={revisionsOpen}
        onClose={() => setRevisionsOpen(false)}
        revisions={revisions}
        loading={revisionsLoading}
        onRestore={(rev) => {
          setTitle(rev.title);
          if (rev.excerpt) setExcerpt(rev.excerpt);
          setContentHtml(rev.contentHtml);
          markDirty(true);
          setRevisionsOpen(false);
        }}
      />

      <ArticleMediaPickerModal
        open={mediaPickerOpen}
        onClose={() => {
          setInlineInsertHandler(null);
          setInlineUrlError('');
          setMediaPickerOpen(false);
        }}
        mediaList={mediaList}
        loading={mediaLoading}
        pickerMode={mediaTarget}
        inlineUrlInput={inlineUrlInput}
        inlineAltInput={inlineAltInput}
        inlineUrlError={inlineUrlError}
        onChangeInlineUrl={(val) => {
          setInlineUrlInput(val);
          if (inlineUrlError) setInlineUrlError('');
        }}
        onChangeInlineAlt={setInlineAltInput}
        onInsertInlineUrl={() => {
          const trimmed = inlineUrlInput.trim();
          if (!trimmed) {
            setInlineUrlError('Masukkan URL gambar terlebih dahulu.');
            return;
          }
          if (!isValidImageReferenceClient(trimmed)) {
            setInlineUrlError('URL gambar harus diawali https://, path lokal (/...), atau berasal dari Media Library (maks ~190 KB).');
            return;
          }
          if (!inlineInsertHandler) return;
          const ok = inlineInsertHandler(trimmed, inlineAltInput.trim() || 'Foto berita');
          if (!ok) {
            setInlineUrlError('Gagal menyisipkan URL gambar tersebut.');
            return;
          }
          setInlineUrlError('');
          setInlineInsertHandler(null);
          setMediaPickerOpen(false);
        }}
        onSelectMedia={(m) => {
          if (mediaTarget === 'inline' && inlineInsertHandler) {
            const ok = inlineInsertHandler(m.url, m.altText, m.caption);
            if (!ok) {
              setInlineUrlError('Gambar ini tidak valid atau terlalu besar untuk disisipkan di isi berita.');
              return;
            }
          } else if (mediaTarget === 'og') {
            setOgImageUrl(m.url);
          } else {
            setFeaturedImageUrl(m.url);
            setFeaturedImageAlt(m.altText);
            if (m.caption) setFeaturedImageCaption(m.caption);
          }
          markDirty(true);
          setInlineUrlError('');
          setInlineInsertHandler(null);
          setMediaPickerOpen(false);
        }}
      />
    </div>
  );
}
