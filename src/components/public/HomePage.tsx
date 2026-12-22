import { useMemo, useState } from 'react';
import { ArrowRight, Calendar, HeartHandshake, MapPin } from 'lucide-react';
import {
  formatWibDate,
  getContentOriginLabel,
  selectTickerArticles,
} from '../../lib/editorialLite';
import { AppLink } from '../../lib/router';
import { OFFICIAL_LOGO_PATH } from '../../lib/publicDefaults';
import { getSiteOrigin, useDocumentSeo } from '../../lib/seo';
import { SafeImage } from '../shared/SafeImage';
import { NewsTicker } from './NewsTicker';
import type {
  Article,
  Category,
  SiteSetting,
  SocialActivity,
} from '../../types/editorial';

export function HomePage({
  articles,
  categories,
  activities,
  viewTotals,
  siteSettings,
  isSampleData,
  loading = false,
}: {
  articles: Article[];
  categories: Category[];
  activities: SocialActivity[];
  viewTotals: Map<string, number>;
  siteSettings: SiteSetting;
  isSampleData: boolean;
  loading?: boolean;
}) {
  const [visibleCount, setVisibleCount] = useState(6);

  const origin = getSiteOrigin();
  const jsonLd = useMemo(
    () => [
      {
        '@context': 'https://schema.org',
        '@type': 'NewsMediaOrganization',
        name: siteSettings.siteName,
        url: origin,
        logo: `${origin}${OFFICIAL_LOGO_PATH}`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteSettings.siteName,
        url: origin,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/pencarian?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
    [origin, siteSettings.siteName]
  );

  useDocumentSeo({
    title: `${siteSettings.siteName} — Portal Berita & Aksi Sosial`,
    description: siteSettings.description,
    canonicalPath: '/',
    jsonLd,
  });

  // Automatic news ticker (active breaking news prioritized, followed by latest published articles)
  const tickerArticles = useMemo(() => {
    if (!siteSettings.breakingBannerEnabled) return [];
    return selectTickerArticles(articles, { maxItems: 8 });
  }, [articles, siteSettings.breakingBannerEnabled]);

  // Editorial independence: ORGANIZATION content cannot become hero headline unless explicitly marked isHeadline
  const heroArticle = useMemo(() => {
    const explicitHeadline = articles.find((a) => a.isHeadline);
    if (explicitHeadline) return explicitHeadline;
    return articles.find((a) => a.contentOrigin !== 'ORGANIZATION') ?? articles[0] ?? null;
  }, [articles]);

  const featuredArticles = useMemo(() => {
    return articles
      .filter((a) => a.id !== heroArticle?.id && a.isFeatured)
      .slice(0, 3);
  }, [articles, heroArticle]);

  const latestArticles = useMemo(() => {
    return [...articles].sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.createdAt).getTime() -
        new Date(a.publishedAt ?? a.createdAt).getTime()
    );
  }, [articles]);

  const visibleLatest = latestArticles.slice(0, visibleCount);

  // Real view ranking without fabricated counts
  const hasRealViews = useMemo(() => {
    for (const a of articles) {
      if ((viewTotals.get(a.id) ?? 0) > 0) return true;
    }
    return false;
  }, [articles, viewTotals]);

  const sidebarArticles = useMemo(() => {
    if (hasRealViews) {
      return [...articles]
        .sort((a, b) => (viewTotals.get(b.id) ?? 0) - (viewTotals.get(a.id) ?? 0))
        .slice(0, 5);
    }
    return articles.filter((a) => a.id !== heroArticle?.id).slice(0, 5);
  }, [articles, hasRealViews, heroArticle, viewTotals]);

  if (loading && articles.length === 0) {
    return (
      <div>
        {siteSettings.breakingBannerEnabled && (
          <div
            className="h-12 bg-[#B52335] border-b border-[#081B3A]/20"
            aria-hidden="true"
          />
        )}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-10 space-y-8" aria-busy="true">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 aspect-[16/9] bg-slate-200 rounded-md animate-pulse" />
            <div className="lg:col-span-5 space-y-4 flex flex-col justify-center">
              <div className="h-4 w-36 bg-slate-200 rounded animate-pulse" />
              <div className="h-9 w-full bg-slate-200 rounded animate-pulse" />
              <div className="h-9 w-4/5 bg-slate-200 rounded animate-pulse" />
              <div className="h-16 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-3">
                <div className="aspect-[4/3] bg-slate-200 rounded-md animate-pulse" />
                <div className="h-5 w-4/5 bg-slate-200 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {isSampleData && (
        <div className="bg-[#F4F5F7] border-b border-slate-200 text-xs text-[#475569]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-4">
            <span>
              Menampilkan katalog pratinjau berlabel [CONTOH]. Masuk ke Dashboard Admin untuk memuat atau menerbitkan berita resmi.
            </span>
            <AppLink
              href="/admin/login"
              className="font-semibold text-[#081B3A] hover:underline whitespace-nowrap shrink-0"
            >
              Masuk Redaksi
            </AppLink>
          </div>
        </div>
      )}

      {/* Automatic News Ticker for Latest & Breaking News */}
      <NewsTicker articles={tickerArticles} />

      {/* Hero Lead Story */}
      {heroArticle ? (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-10 border-b border-slate-200">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-6 border-b border-slate-200">
            <h1 className="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[#081B3A]">
              {siteSettings.siteName} — Portal Berita &amp; Aksi Sosial
            </h1>
            <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#B52335]">
              Edisi Utama
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7">
              <AppLink href={`/berita/${heroArticle.slug}`} className="block group">
                <SafeImage
                  src={heroArticle.featuredImageUrl}
                  alt={heroArticle.featuredImageAlt || heroArticle.title}
                  fallbackTitle={heroArticle.title}
                  aspectClass="aspect-[16/9]"
                  containerClassName="rounded-md border border-slate-200"
                  className="transition-transform duration-300 group-hover:scale-[1.01]"
                  sizes="(min-width: 1280px) 728px, (min-width: 1024px) 58vw, calc(100vw - 2rem)"
                  priority
                />
              </AppLink>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569] mb-3">
                <span className="font-semibold uppercase tracking-wider text-[#B52335]">
                  Berita Utama
                </span>
                <span aria-hidden="true">·</span>
                <AppLink
                  href={`/kategori/${heroArticle.categorySlug}`}
                  className="font-semibold text-[#081B3A] hover:underline"
                >
                  {heroArticle.categoryName}
                </AppLink>
                <span aria-hidden="true">·</span>
                <span>{getContentOriginLabel(heroArticle.contentOrigin)}</span>
              </div>

              <h2 className="font-editorial text-2xl sm:text-3xl lg:text-[2.25rem] font-bold leading-tight text-[#081B3A] text-balance mb-4">
                <AppLink
                  href={`/berita/${heroArticle.slug}`}
                  className="hover:text-[#B52335] transition-colors"
                >
                  {heroArticle.title}
                </AppLink>
              </h2>

              <p className="text-base text-[#172033]/85 leading-relaxed mb-5">
                {heroArticle.excerpt}
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569] pt-4 border-t border-slate-200">
                <AppLink
                  href={`/penulis/${heroArticle.authorSlug}`}
                  className="font-medium text-[#172033] hover:underline"
                >
                  {heroArticle.authorName}
                </AppLink>
                <span aria-hidden="true">·</span>
                <time className="font-mono-tabular">
                  {formatWibDate(heroArticle.publishedAt || heroArticle.createdAt, {
                    includeTime: true,
                  })}
                </time>
                <span aria-hidden="true">·</span>
                <span>{heroArticle.readingTimeMinutes} menit baca</span>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 text-center border-b border-slate-200">
          <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-3">
            Belum Ada Berita Terbit
          </h1>
          <p className="text-sm text-[#475569] max-w-md mx-auto">
            Redaksi belum menerbitkan artikel berita. Silakan kembali lagi nanti atau kelola konten melalui Dashboard Admin.
          </p>
        </section>
      )}

      {/* Berita Pilihan */}
      {featuredArticles.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 border-b border-slate-200">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-editorial text-2xl font-bold text-[#081B3A]">
              Berita Pilihan Redaksi
            </h2>
            <span className="h-px flex-1 bg-slate-200 ml-6 hidden sm:block" />
          </div>

          <div
            className={`grid grid-cols-1 gap-6 ${
              featuredArticles.length === 1
                ? 'md:grid-cols-1 max-w-xl'
                : featuredArticles.length === 2
                  ? 'md:grid-cols-2'
                  : 'md:grid-cols-3'
            }`}
          >
            {featuredArticles.map((art) => (
              <article key={art.id} className="flex flex-col">
                <AppLink href={`/berita/${art.slug}`} className="block group mb-3">
                  <SafeImage
                    src={art.featuredImageUrl}
                    alt={art.featuredImageAlt || art.title}
                    fallbackTitle={art.title}
                    aspectClass="aspect-[4/3]"
                    containerClassName="rounded-md border border-slate-200"
                    className="transition-transform duration-300 group-hover:scale-[1.02]"
                    sizes="(min-width: 1024px) 380px, (min-width: 768px) 46vw, calc(100vw - 2rem)"
                  />
                </AppLink>
                <div className="flex items-center gap-2 text-xs text-[#475569] mb-1.5">
                  <AppLink
                    href={`/kategori/${art.categorySlug}`}
                    className="font-semibold uppercase tracking-wider text-[#081B3A] hover:underline"
                  >
                    {art.categoryName}
                  </AppLink>
                  <span aria-hidden="true">·</span>
                  <span>{getContentOriginLabel(art.contentOrigin)}</span>
                </div>
                <h3 className="font-editorial text-lg font-bold leading-snug text-[#172033] mb-2">
                  <AppLink
                    href={`/berita/${art.slug}`}
                    className="hover:text-[#B52335] transition-colors"
                  >
                    {art.title}
                  </AppLink>
                </h3>
                <p className="text-sm text-[#475569] line-clamp-2 mb-3 flex-1">
                  {art.excerpt}
                </p>
                <div className="text-xs text-[#475569] flex items-center gap-2">
                  <time className="font-mono-tabular">
                    {formatWibDate(art.publishedAt || art.createdAt, { short: true })}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span>{art.readingTimeMinutes} mnt</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Berita Terbaru + Sidebar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Main Column: Berita Terbaru */}
          <div className="lg:col-span-8">
            <div className="flex items-center justify-between pb-3 mb-6 border-b border-[#081B3A]">
              <h2 className="font-editorial text-2xl font-bold text-[#081B3A]">
                Berita Terbaru
              </h2>
              <AppLink
                href="/pencarian"
                className="text-xs font-semibold text-[#081B3A] hover:text-[#B52335] inline-flex items-center gap-1"
              >
                <span>Arsip &amp; Pencarian</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </AppLink>
            </div>

            {visibleLatest.length === 0 ? (
              <div className="space-y-6">
                <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#081B3A]">
                      Edisi Berita Terbaru Sedang Dipersiapkan
                    </p>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Liputan berita lanjutan akan tampil di kolom ini segera setelah diterbitkan oleh meja redaksi.
                    </p>
                  </div>
                  <AppLink
                    href="/kontak"
                    className="inline-flex items-center justify-center px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57] whitespace-nowrap shrink-0"
                  >
                    Kirim Informasi Berita
                  </AppLink>
                </div>

                {activities.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-editorial text-lg font-bold text-[#081B3A]">
                        Dokumentasi PRABU SAKTI PEDULI Terkini
                      </h3>
                      <AppLink
                        href="/sosial"
                        className="text-xs font-semibold text-[#B52335] hover:underline whitespace-nowrap"
                      >
                        Semua Aksi Sosial
                      </AppLink>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {activities.slice(0, 2).map((act) => (
                        <article
                          key={act.id}
                          className="border border-slate-200 rounded-md overflow-hidden bg-white flex flex-col"
                        >
                          <AppLink href={`/sosial/${act.slug}`} className="block group">
                            <SafeImage
                              src={act.coverImageUrl}
                              alt={act.coverImageAlt || act.title}
                              fallbackTitle={act.title}
                              aspectClass="aspect-[16/9]"
                              className="transition-transform duration-300 group-hover:scale-[1.02]"
                              sizes="(min-width: 1024px) 360px, (min-width: 640px) 46vw, calc(100vw - 2rem)"
                            />
                          </AppLink>
                          <div className="p-4 flex-1 flex flex-col justify-between">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B52335] mb-1">
                                {act.assistanceType}
                              </p>
                              <h4 className="font-editorial text-base font-bold text-[#081B3A] leading-snug mb-2">
                                <AppLink href={`/sosial/${act.slug}`} className="hover:text-[#B52335]">
                                  {act.title}
                                </AppLink>
                              </h4>
                            </div>
                            <p className="text-xs text-[#475569] font-mono-tabular">
                              {act.region} · {formatWibDate(act.activityDate, { short: true })}
                            </p>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visibleLatest.map((art) => (
                  <article
                    key={art.id}
                    className="py-5 first:pt-0 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start"
                  >
                    <AppLink
                      href={`/berita/${art.slug}`}
                      className="sm:col-span-4 block group"
                    >
                      <SafeImage
                        src={art.featuredImageUrl}
                        alt={art.featuredImageAlt || art.title}
                        fallbackTitle={art.title}
                        aspectClass="aspect-[4/3]"
                        containerClassName="rounded border border-slate-200"
                        sizes="(min-width: 1024px) 260px, (min-width: 640px) 32vw, calc(100vw - 2rem)"
                      />
                    </AppLink>

                    <div className="sm:col-span-8">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569] mb-1.5">
                        <AppLink
                          href={`/kategori/${art.categorySlug}`}
                          className="font-semibold uppercase tracking-wider text-[#081B3A] hover:underline"
                        >
                          {art.categoryName}
                        </AppLink>
                        <span aria-hidden="true">·</span>
                        <span>{getContentOriginLabel(art.contentOrigin)}</span>
                      </div>

                      <h3 className="font-editorial text-xl font-bold leading-snug text-[#172033] mb-2">
                        <AppLink
                          href={`/berita/${art.slug}`}
                          className="hover:text-[#B52335] transition-colors"
                        >
                          {art.title}
                        </AppLink>
                      </h3>

                      <p className="text-sm text-[#475569] line-clamp-2 mb-3">
                        {art.excerpt}
                      </p>

                      <div className="flex items-center gap-2 text-xs text-[#475569]">
                        <span>{art.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <time className="font-mono-tabular">
                          {formatWibDate(art.publishedAt || art.createdAt, {
                            includeTime: true,
                          })}
                        </time>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {visibleCount < latestArticles.length && (
              <div className="mt-6 pt-4 border-t border-slate-200 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 6)}
                  className="px-6 py-2.5 border border-[#081B3A] text-[#081B3A] text-sm font-semibold rounded hover:bg-[#081B3A] hover:text-white transition-colors"
                >
                  Muat Lebih Banyak Berita
                </button>
              </div>
            )}
          </div>

          {/* Sidebar: Populer (or Honest Fallback) & Kategori */}
          <aside className="lg:col-span-4 space-y-8">
            {sidebarArticles.length > 0 && (
              <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5">
                <h2 className="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-4 border-b border-slate-300">
                  {hasRealViews ? 'Berita Populer' : 'Berita Terbaru Lainnya'}
                </h2>
                <ol className="space-y-4">
                  {sidebarArticles.map((art, idx) => {
                    const views = viewTotals.get(art.id) ?? 0;
                    return (
                      <li key={art.id} className="flex items-start gap-3">
                        <span className="font-mono-tabular text-lg font-bold text-[#7A5612] leading-none pt-0.5 w-6 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <AppLink
                            href={`/berita/${art.slug}`}
                            className="text-sm font-semibold text-[#172033] hover:text-[#B52335] leading-snug block"
                          >
                            {art.title}
                          </AppLink>
                          <div className="mt-1 text-xs text-[#475569] flex items-center gap-2">
                            <span>{art.categoryName}</span>
                            {hasRealViews && views > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular">{views} pembaca</span>
                              </>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <div className="border border-slate-200 rounded-md p-5 bg-white">
              <h2 className="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-3 border-b border-slate-200">
                Rubrik Kategori
              </h2>
              <ul className="divide-y divide-slate-100">
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <AppLink
                      href={`/kategori/${cat.slug}`}
                      className="py-2.5 flex items-center justify-between text-sm font-medium text-[#172033] hover:text-[#B52335] transition-colors"
                    >
                      <span>{cat.name}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </section>

      {/* PRABU SAKTI PEDULI — Visually Distinct Social Impact Section */}
      {activities.length > 0 && (
        <section className="bg-[#F4F5F7] border-t border-b border-slate-200 py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 pb-4 border-b border-slate-300">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#081B3A] mb-1.5">
                  <HeartHandshake className="h-4 w-4 text-[#B52335]" aria-hidden="true" />
                  <span>Rubrik Kegiatan Organisasi · Terpisah dari Berita Redaksi</span>
                </div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#081B3A]">
                  PRABU SAKTI PEDULI
                </h2>
              </div>
              <AppLink
                href="/sosial"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#081B3A] hover:text-[#B52335] whitespace-nowrap shrink-0"
              >
                <span>Lihat Semua Program &amp; Laporan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </AppLink>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {activities.slice(0, 4).map((act) => (
                <article
                  key={act.id}
                  className="bg-white border border-slate-200 rounded-md overflow-hidden grid grid-cols-1 sm:grid-cols-12"
                >
                  <AppLink
                    href={`/sosial/${act.slug}`}
                    className="sm:col-span-5 block"
                  >
                    <SafeImage
                      src={act.coverImageUrl}
                      alt={act.coverImageAlt || act.title}
                      fallbackTitle={act.title}
                      aspectClass="aspect-[4/3] sm:aspect-auto sm:h-full"
                      sizes="(min-width: 1024px) 250px, (min-width: 640px) 42vw, calc(100vw - 2rem)"
                    />
                  </AppLink>
                  <div className="sm:col-span-7 p-5 flex flex-col justify-between">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#B52335] mb-1.5">
                        Aksi Sosial · {act.assistanceType}
                      </div>
                      <h3 className="font-editorial text-lg font-bold text-[#081B3A] leading-snug mb-2">
                        <AppLink
                          href={`/sosial/${act.slug}`}
                          className="hover:text-[#B52335] transition-colors"
                        >
                          {act.title}
                        </AppLink>
                      </h3>
                      <div className="space-y-1 text-xs text-[#475569] mb-3">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{act.region}</span>
                        </p>
                        <p className="flex items-center gap-1.5 font-mono-tabular">
                          <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{formatWibDate(act.activityDate, { short: true })}</span>
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      {act.beneficiaryVerified && typeof act.beneficiaryCount === 'number' ? (
                        <span className="font-mono-tabular font-semibold text-[#081B3A]">
                          {act.beneficiaryCount.toLocaleString('id-ID')} penerima terverifikasi
                        </span>
                      ) : (
                        <span className="text-[#475569]">Laporan kegiatan lapangan</span>
                      )}
                      <AppLink
                        href={`/sosial/${act.slug}`}
                        className="font-semibold text-[#081B3A] hover:underline"
                      >
                        Detail
                      </AppLink>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
