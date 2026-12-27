import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ImageDown, Loader2, Share2 } from 'lucide-react';
import {
  formatSeoTitle,
  formatWibDate,
  getContentOriginLabel,
  resolveArticleSeoFlags,
  sanitizeArticleHtmlClient,
} from '../../lib/editorialLite';
import { AppLink, useRouter } from '../../lib/router';
import { DEFAULT_OG_IMAGE_PATH, OFFICIAL_LOGO_PATH } from '../../lib/publicDefaults';
import { getSiteOrigin, toAbsoluteUrl, useDocumentSeo } from '../../lib/seo';
import {
  fetchPublicArticleBySlug,
  recordPublicArticleView,
} from '../../services/publicSecondaryApi';
import { SafeImage } from '../shared/SafeImage';
import type { Article, SiteSetting } from '../../types/editorial';

export function ArticleDetailPage({
  slug,
  allPublished,
  siteSettings,
}: {
  slug: string;
  allPublished: Article[];
  siteSettings: SiteSetting;
}) {
  const { navigate } = useRouter();
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [imageState, setImageState] = useState<'idle' | 'generating' | 'done' | 'error'>('idle');
  const [imageError, setImageError] = useState('');

  const allPublishedRef = useRef(allPublished);
  allPublishedRef.current = allPublished;

  const previewArticle = useMemo(
    () => allPublished.find((a) => a.slug === slug) ?? null,
    [allPublished, slug]
  );

  useEffect(() => {
    let active = true;
    let viewTimer: ReturnType<typeof setTimeout> | undefined;
    setArticle(null);
    setLoading(true);
    setFetchFailed(false);
    setImageState('idle');
    setImageError('');
    fetchPublicArticleBySlug(slug)
      .then((res) => {
        if (!active) return;
        if (res.redirectedTo) {
          navigate(`/berita/${res.redirectedTo}`, { replace: true });
          return;
        }
        const resolved =
          res.article ?? allPublishedRef.current.find((a) => a.slug === slug) ?? null;
        setArticle(resolved);
        setLoading(false);
        if (resolved) {
          const articleId = resolved.id;
          viewTimer = setTimeout(() => {
            if (active) {
              void recordPublicArticleView(articleId);
            }
          }, 1200);
        }
      })
      .catch(() => {
        if (!active) return;
        const fallback = allPublishedRef.current.find((a) => a.slug === slug) ?? null;
        setArticle(fallback);
        setFetchFailed(!fallback);
        setLoading(false);
      });
    return () => {
      active = false;
      if (viewTimer !== undefined) {
        clearTimeout(viewTimer);
      }
    };
  }, [slug, navigate, retryKey]);

  const activeArticle = article ?? previewArticle;
  const origin = getSiteOrigin();
  const pageUrl = `${origin}/berita/${activeArticle?.slug || slug}`;

  const customCanonical =
    activeArticle?.canonicalUrl && /^https:\/\/[^\s]+$/i.test(activeArticle.canonicalUrl.trim())
      ? activeArticle.canonicalUrl.trim()
      : '';
  const canonicalForSeo = customCanonical || `/berita/${activeArticle?.slug || slug}`;
  const canonicalAbsUrl = customCanonical || pageUrl;

  const jsonLd = useMemo(() => {
    if (!activeArticle) return undefined;
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Beranda', item: origin },
          {
            '@type': 'ListItem',
            position: 2,
            name: activeArticle.categoryName,
            item: `${origin}/kategori/${activeArticle.categorySlug}`,
          },
          { '@type': 'ListItem', position: 3, name: activeArticle.title, item: canonicalAbsUrl },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: activeArticle.title,
        description: activeArticle.seoDescription || activeArticle.excerpt,
        image: [
          toAbsoluteUrl(activeArticle.ogImageUrl || activeArticle.featuredImageUrl, origin) ||
            toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, origin),
        ],
        datePublished: activeArticle.publishedAt || activeArticle.createdAt,
        dateModified: activeArticle.updatedAt,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalAbsUrl,
        },
        author: {
          '@type': 'Person',
          name: activeArticle.authorName,
          url: `${origin}/penulis/${activeArticle.authorSlug}`,
        },
        publisher: {
          '@type': 'NewsMediaOrganization',
          name: siteSettings.siteName,
          logo: {
            '@type': 'ImageObject',
            url: `${origin}${OFFICIAL_LOGO_PATH}`,
          },
        },
      },
    ];
  }, [activeArticle, canonicalAbsUrl, origin, siteSettings.siteName]);

  const seoFlags = resolveArticleSeoFlags({
    loading,
    hasActiveArticle: Boolean(activeArticle),
    fetchFailed,
  });

  useDocumentSeo({
    title: activeArticle
      ? formatSeoTitle(activeArticle.seoTitle || activeArticle.title, siteSettings.siteName)
      : loading
        ? `Memuat Berita — ${siteSettings.siteName}`
        : `Artikel Tidak Ditemukan — ${siteSettings.siteName}`,
    description:
      activeArticle?.seoDescription || activeArticle?.excerpt || siteSettings.description,
    canonicalPath: canonicalForSeo,
    ogImage: activeArticle?.ogImageUrl || activeArticle?.featuredImageUrl,
    ogType: 'article',
    noindex: seoFlags.noindex,
    jsonLd,
    skipAnalytics: seoFlags.skipAnalytics,
    skipHeadUpdate: seoFlags.skipHeadUpdate,
  });

  if (loading && !activeArticle) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8" aria-busy="true">
        <div className="h-4 w-56 bg-slate-200 rounded animate-pulse mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-5">
            <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
            <div className="h-10 w-full bg-slate-200 rounded animate-pulse" />
            <div className="h-6 w-5/6 bg-slate-200 rounded animate-pulse" />
            <div className="h-12 w-full bg-slate-100 rounded animate-pulse" />
            <div className="aspect-[16/9] w-full bg-slate-200 rounded-md animate-pulse" />
            <div className="space-y-3 pt-2 min-h-[260px]">
              <div className="h-4 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-11/12 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-4/5 bg-slate-200 rounded animate-pulse" />
            </div>
          </div>
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 space-y-4">
              <div className="h-6 w-36 bg-slate-200 rounded animate-pulse" />
              <div className="h-12 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-12 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-12 w-full bg-slate-200 rounded animate-pulse" />
            </div>
          </aside>
        </div>
      </div>
    );
  }

  if (!activeArticle) {
    if (fetchFailed) {
      return (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
          <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#B52335] font-semibold mb-2">
            Gangguan Sementara
          </p>
          <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-3">
            Gagal Memuat Isi Berita
          </h1>
          <p className="text-sm text-[#475569] mb-8">
            Koneksi ke server sedang terganggu. Silakan coba muat ulang artikel ini.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57]"
            >
              Coba Lagi
            </button>
            <AppLink
              href="/"
              className="px-5 py-2.5 border border-slate-300 text-[#172033] text-sm font-semibold rounded hover:border-[#081B3A]"
            >
              Kembali ke Beranda
            </AppLink>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#B52335] font-semibold mb-2">
          404 · Tidak Ditemukan
        </p>
        <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-3">
          Artikel Tidak Tersedia
        </h1>
        <p className="text-sm text-[#475569] mb-8">
          Berita yang Anda cari tidak ditemukan atau belum diterbitkan secara publik.
        </p>
        <AppLink
          href="/"
          className="inline-block px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57]"
        >
          Kembali ke Beranda
        </AppLink>
      </div>
    );
  }

  const displayArticle = activeArticle;
  const isBodyHydrating = loading && !displayArticle.contentHtml;
  const safeBody = displayArticle.contentHtml
    ? sanitizeArticleHtmlClient(displayArticle.contentHtml)
    : '';
  const related = allPublished
    .filter((a) => a.id !== displayArticle.id && a.categorySlug === displayArticle.categorySlug)
    .slice(0, 3);
  const latest = allPublished.filter((a) => a.id !== displayArticle.id).slice(0, 4);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: displayArticle.title,
          text: displayArticle.excerpt,
          url: pageUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    } else {
      await handleCopyLink();
    }
  };

  const handleDownloadClipping = async () => {
    if (imageState === 'generating' || isBodyHydrating) return;
    setImageState('generating');
    setImageError('');
    try {
      const [{ downloadArticleClippingImage }, { formatClippingFooterDate }] = await Promise.all([
        import('../../lib/articleClippingCanvas'),
        import('../../lib/articleClippingLayout'),
      ]);
      const siteDomain =
        origin.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '') ||
        'prabu-sakti.com';
      await downloadArticleClippingImage({
        title: displayArticle.title,
        slug: displayArticle.slug,
        excerpt: displayArticle.excerpt,
        contentHtml: safeBody,
        categoryName: displayArticle.categoryName,
        contentOriginLabel: getContentOriginLabel(displayArticle.contentOrigin),
        authorName: displayArticle.authorName,
        publishedAtLabel: formatWibDate(displayArticle.publishedAt || displayArticle.createdAt, {
          includeTime: true,
        }),
        footerDateLabel: formatClippingFooterDate(
          displayArticle.publishedAt || displayArticle.createdAt
        ),
        featuredImageUrl: displayArticle.featuredImageUrl,
        featuredImageCaption: displayArticle.featuredImageCaption,
        featuredImageAlt: displayArticle.featuredImageAlt,
        tagNames: displayArticle.tagNames,
        siteName: siteSettings.siteName,
        siteDomain,
        tagline: siteSettings.tagline,
        isBreaking: displayArticle.isBreaking,
        isHeadline: displayArticle.isHeadline,
        isFeatured: displayArticle.isFeatured,
      });
      setImageState('done');
      setTimeout(() => setImageState((prev) => (prev === 'done' ? 'idle' : prev)), 2500);
    } catch {
      setImageState('error');
      setImageError('Gagal membuat gambar artikel. Silakan coba lagi.');
    }
  };

  return (
    <article className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-[#475569] mb-6 flex flex-wrap items-center gap-2">
        <AppLink href="/" className="hover:text-[#081B3A]">
          Beranda
        </AppLink>
        <span aria-hidden="true">/</span>
        <AppLink href={`/kategori/${displayArticle.categorySlug}`} className="hover:text-[#081B3A] font-medium">
          {displayArticle.categoryName}
        </AppLink>
        <span aria-hidden="true">/</span>
        <span className="text-[#172033] truncate max-w-xs sm:max-w-md">{displayArticle.title}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8">
          <header className="mb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569] mb-3">
              <AppLink
                href={`/kategori/${displayArticle.categorySlug}`}
                className="font-semibold uppercase tracking-wider text-[#B52335] hover:underline"
              >
                {displayArticle.categoryName}
              </AppLink>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#081B3A]">
                {getContentOriginLabel(displayArticle.contentOrigin)}
              </span>
            </div>

            <h1 className="font-editorial text-3xl sm:text-4xl font-bold leading-tight text-[#081B3A] text-balance mb-3">
              {displayArticle.title}
            </h1>

            {displayArticle.subtitle && (
              <p className="text-lg text-[#475569] leading-relaxed mb-4">
                {displayArticle.subtitle}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-t border-b border-slate-200 text-xs text-[#475569]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Oleh</span>
                <AppLink
                  href={`/penulis/${displayArticle.authorSlug}`}
                  className="font-semibold text-[#081B3A] hover:underline"
                >
                  {displayArticle.authorName}
                </AppLink>
                <span aria-hidden="true">·</span>
                <time className="font-mono-tabular">
                  Terbit: {formatWibDate(displayArticle.publishedAt || displayArticle.createdAt, { includeTime: true })}
                </time>
                <span aria-hidden="true">·</span>
                <span>{displayArticle.readingTimeMinutes} menit baca</span>
              </div>

              {/* Share Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleDownloadClipping}
                  disabled={imageState === 'generating' || isBodyHydrating}
                  aria-busy={imageState === 'generating'}
                  aria-label="Unduh gambar berita format koran"
                  title="Unduh artikel dalam format gambar koran"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 border border-[#081B3A] border-l-[3px] border-l-[#B52335] bg-[#081B3A] text-white font-semibold rounded shadow-sm hover:bg-[#0f2b57] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {imageState === 'generating' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : imageState === 'done' ? (
                    <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <ImageDown className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {imageState === 'generating'
                      ? 'Membuat…'
                      : imageState === 'done'
                        ? 'Tersimpan'
                        : 'Unduh Gambar'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  aria-label="Bagikan artikel"
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A] transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bagikan</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  aria-label="Salin tautan artikel"
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A] transition-colors"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Tersalin' : 'Salin'}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`${displayArticle.title} ${pageUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Bagikan ke WhatsApp"
                  title="Bagikan ke WhatsApp"
                  className="inline-flex items-center justify-center h-8 w-8 border border-slate-300 rounded text-[#16A34A] hover:border-[#16A34A] hover:bg-emerald-50 transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                  </svg>
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(displayArticle.title)}&url=${encodeURIComponent(pageUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Bagikan ke X"
                  title="Bagikan ke X"
                  className="inline-flex items-center justify-center h-8 w-8 border border-slate-300 rounded text-[#0F172A] hover:border-[#081B3A] hover:bg-slate-100 transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>
              </div>
            </div>
            {imageError && (
              <p role="alert" className="mt-2 text-xs text-[#B52335]">
                {imageError}
              </p>
            )}
          </header>

          {displayArticle.featuredImageUrl && (
            <figure className="mb-8">
              <SafeImage
                src={displayArticle.featuredImageUrl}
                alt={displayArticle.featuredImageAlt || displayArticle.title}
                fallbackTitle={displayArticle.title}
                aspectClass="aspect-[16/9]"
                containerClassName="rounded-md border border-slate-200"
                priority
              />
              {displayArticle.featuredImageCaption && (
                <figcaption className="text-xs text-[#475569] italic mt-2">
                  {displayArticle.featuredImageCaption}
                </figcaption>
              )}
            </figure>
          )}

          {/* Sanitized Article Body */}
          {isBodyHydrating ? (
            <div className="space-y-3 py-2 min-h-[260px]" aria-busy="true">
              {displayArticle.excerpt && (
                <p className="text-base text-[#172033] leading-relaxed font-medium mb-4">
                  {displayArticle.excerpt}
                </p>
              )}
              <div className="h-4 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-11/12 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-5/6 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-3/4 bg-slate-200 rounded animate-pulse" />
            </div>
          ) : (
            <div
              className="editorial-prose"
              dangerouslySetInnerHTML={{ __html: safeBody }}
            />
          )}

          {displayArticle.sourceAttribution && (
            <div className="mt-8 pt-4 border-t border-slate-200 text-xs text-[#475569]">
              <span className="font-semibold text-[#172033]">Sumber / Keterangan:</span>{' '}
              {displayArticle.sourceAttribution}
            </div>
          )}

          {displayArticle.tagSlugs.length > 0 && (
            <div className="mt-6 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#081B3A]">Topik Terkait:</span>
              {displayArticle.tagSlugs.map((tagSlug, idx) => (
                <AppLink
                  key={tagSlug}
                  href={`/tag/${tagSlug}`}
                  className="text-[#081B3A] hover:text-[#B52335] underline underline-offset-4"
                >
                  #{displayArticle.tagNames[idx] || tagSlug}
                </AppLink>
              ))}
            </div>
          )}

          {/* Compact Newspaper Clipping Download Bar */}
          <div className="mt-7 p-4 rounded-md bg-[#F4F0E6] border border-[#D8D1C2] border-l-4 border-l-[#B52335] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-editorial text-base font-bold text-[#081B3A] leading-snug">
                Simpan Berita dalam Format Gambar Koran
              </p>
              <p className="text-xs text-[#475569] mt-0.5">
                Siap dibagikan ke WhatsApp, Instagram, atau dicetak.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadClipping}
              disabled={imageState === 'generating' || isBodyHydrating}
              aria-busy={imageState === 'generating'}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 shrink-0 bg-[#081B3A] text-white text-xs sm:text-sm font-semibold rounded shadow-sm hover:bg-[#0f2b57] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {imageState === 'generating' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : imageState === 'done' ? (
                <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              ) : (
                <ImageDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {imageState === 'generating'
                  ? 'Membuat Gambar…'
                  : imageState === 'done'
                    ? 'Gambar Tersimpan'
                    : 'Unduh Gambar Berita'}
              </span>
            </button>
          </div>
          {imageError && (
            <p role="alert" className="mt-2 text-xs text-[#B52335]">
              {imageError}
            </p>
          )}

          {/* Related Articles */}
          {related.length > 0 && (
            <section className="mt-12 pt-8 border-t border-slate-200">
              <h2 className="font-editorial text-2xl font-bold text-[#081B3A] mb-5">
                Berita Terkait
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {related.map((rel) => (
                  <article key={rel.id}>
                    <AppLink href={`/berita/${rel.slug}`} className="block mb-2.5">
                      <SafeImage
                        src={rel.featuredImageUrl}
                        alt={rel.featuredImageAlt || rel.title}
                        fallbackTitle={rel.title}
                        aspectClass="aspect-[4/3]"
                        containerClassName="rounded border border-slate-200"
                      />
                    </AppLink>
                    <h3 className="font-editorial text-base font-bold leading-snug text-[#172033]">
                      <AppLink
                        href={`/berita/${rel.slug}`}
                        className="hover:text-[#B52335]"
                      >
                        {rel.title}
                      </AppLink>
                    </h3>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          {latest.length > 0 ? (
            <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5">
              <h2 className="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-4 border-b border-slate-300">
                Berita Terbaru
              </h2>
              <ul className="divide-y divide-slate-200">
                {latest.map((item) => (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B52335] block mb-1">
                      {item.categoryName}
                    </span>
                    <AppLink
                      href={`/berita/${item.slug}`}
                      className="text-sm font-semibold text-[#172033] hover:text-[#B52335] leading-snug block"
                    >
                      {item.title}
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 space-y-3">
              <h2 className="font-editorial text-lg font-bold text-[#081B3A] pb-2.5 border-b border-slate-300">
                Jelajahi Portal Redaksi
              </h2>
              <p className="text-xs text-[#475569] leading-relaxed">
                Ikuti perkembangan program kemanusiaan dan informasi resmi dari tim PRABU SAKTI.
              </p>
              <ul className="space-y-2 text-sm font-medium text-[#081B3A] pt-1">
                <li>
                  <AppLink href="/sosial" className="hover:text-[#B52335] hover:underline">
                    Program PRABU SAKTI PEDULI →
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/tentang-kami" className="hover:text-[#B52335] hover:underline">
                    Profil &amp; Misi Organisasi →
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/kontak" className="hover:text-[#B52335] hover:underline">
                    Kontak &amp; Hak Jawab Redaksi →
                  </AppLink>
                </li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </article>
  );
}
