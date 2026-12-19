import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import {
  formatWibDate,
  getContentOriginLabel,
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
  const [copied, setCopied] = useState(false);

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
    fetchPublicArticleBySlug(slug)
      .then((res) => {
        if (!active) return;
        if (res.redirectedTo) {
          navigate(`/berita/${res.redirectedTo}`, { replace: true });
          return;
        }
        setArticle(res.article);
        setLoading(false);
        if (res.article) {
          const articleId = res.article.id;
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
        setLoading(false);
      });
    return () => {
      active = false;
      if (viewTimer !== undefined) {
        clearTimeout(viewTimer);
      }
    };
  }, [slug, navigate]);

  const activeArticle = article ?? (loading ? previewArticle : null);
  const origin = getSiteOrigin();
  const pageUrl = `${origin}/berita/${activeArticle?.slug || slug}`;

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
          { '@type': 'ListItem', position: 3, name: activeArticle.title, item: pageUrl },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: activeArticle.seoTitle || activeArticle.title,
        description: activeArticle.seoDescription || activeArticle.excerpt,
        image: [
          toAbsoluteUrl(activeArticle.ogImageUrl || activeArticle.featuredImageUrl, origin) ||
            toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, origin),
        ],
        datePublished: activeArticle.publishedAt || activeArticle.createdAt,
        dateModified: activeArticle.updatedAt,
        author: {
          '@type': 'Person',
          name: activeArticle.authorName,
          url: `${origin}/penulis/${activeArticle.authorSlug}`,
        },
        publisher: {
          '@type': 'Organization',
          name: siteSettings.siteName,
          logo: {
            '@type': 'ImageObject',
            url: `${origin}${OFFICIAL_LOGO_PATH}`,
          },
        },
      },
    ];
  }, [activeArticle, origin, pageUrl, siteSettings.siteName]);

  useDocumentSeo({
    title: activeArticle
      ? `${activeArticle.seoTitle || activeArticle.title} — ${siteSettings.siteName}`
      : loading
        ? `Memuat Berita — ${siteSettings.siteName}`
        : `Artikel Tidak Ditemukan — ${siteSettings.siteName}`,
    description:
      activeArticle?.seoDescription || activeArticle?.excerpt || siteSettings.description,
    canonicalPath: `/berita/${activeArticle?.slug || slug}`,
    ogImage: activeArticle?.ogImageUrl || activeArticle?.featuredImageUrl,
    ogType: 'article',
    noindex: !loading && !activeArticle,
    jsonLd,
    skipAnalytics: loading && !activeArticle,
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleNativeShare}
                  aria-label="Bagikan artikel"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A] transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bagikan</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  aria-label="Salin tautan artikel"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A] transition-colors"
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
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A]"
                >
                  WhatsApp
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(displayArticle.title)}&url=${encodeURIComponent(pageUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-[#172033] hover:border-[#081B3A]"
                >
                  X
                </a>
              </div>
            </div>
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
