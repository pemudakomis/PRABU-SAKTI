import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { HomePage } from './components/public/HomePage';
import { PublicLayout } from './components/public/PublicLayout';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { AppLink, RouterProvider, useRouter } from './lib/router';
import {
  DEFAULT_SITE_SETTING,
  INITIAL_AUTHORS,
  INITIAL_CATEGORIES,
  INITIAL_SOCIAL_PROGRAMS,
  INITIAL_STAFF_MEMBERS,
  INITIAL_TAGS,
} from './lib/seedData';
import { useDocumentSeo } from './lib/seo';
import {
  fetchPublicArticleViewTotals,
  fetchPublicAuthors,
  fetchPublicCategories,
  fetchPublicPublishedArticles,
  fetchPublicSiteSettings,
  fetchPublicSocialActivities,
  fetchPublicSocialPrograms,
  fetchPublicStaffMembers,
  fetchPublicTags,
} from './services/publicApi';
import type {
  Article,
  Author,
  Category,
  SiteSetting,
  SocialActivity,
  SocialProgram,
  StaffMember,
  Tag,
} from './types/editorial';

const AdminRouter = React.lazy(() => import('./components/admin/AdminRouter'));
const ArticleDetailPage = React.lazy(() =>
  import('./components/public/ArticleDetailPage').then((m) => ({ default: m.ArticleDetailPage }))
);
const SocialListPage = React.lazy(() =>
  import('./components/public/SocialPages').then((m) => ({ default: m.SocialListPage }))
);
const SocialDetailPage = React.lazy(() =>
  import('./components/public/SocialPages').then((m) => ({ default: m.SocialDetailPage }))
);
const StaticContentPage = React.lazy(() =>
  import('./components/public/StaticAndContactPages').then((m) => ({ default: m.StaticContentPage }))
);
const ContactPage = React.lazy(() =>
  import('./components/public/StaticAndContactPages').then((m) => ({ default: m.ContactPage }))
);
const TaxonomyArchivePage = React.lazy(() =>
  import('./components/public/TaxonomyPages').then((m) => ({ default: m.TaxonomyArchivePage }))
);
const SearchPage = React.lazy(() =>
  import('./components/public/TaxonomyPages').then((m) => ({ default: m.SearchPage }))
);

const STATIC_PAGE_SLUGS = new Set([
  'tentang-kami',
  'redaksi',
  'kebijakan-privasi',
  'pedoman-pemberitaan',
  'kebijakan-koreksi',
  'disclaimer',
]);

function PublicRouteFallback() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-4" aria-busy="true">
      <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
      <div className="h-10 w-full bg-slate-200 rounded animate-pulse" />
      <div className="aspect-[16/9] w-full bg-slate-200 rounded animate-pulse" />
    </div>
  );
}

function NotFoundPage({ siteSettings }: { siteSettings: SiteSetting }) {
  useDocumentSeo({
    title: `Halaman Tidak Ditemukan — ${siteSettings.siteName}`,
    description: 'Halaman yang Anda cari tidak tersedia di portal PRABU SAKTI.',
    canonicalPath: '/404',
    noindex: true,
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
      <p className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#B52335] mb-2">
        404 · Halaman Tidak Ditemukan
      </p>
      <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] mb-3">
        Tautan Tidak Tersedia
      </h1>
      <p className="text-sm text-[#475569] mb-8 max-w-md mx-auto">
        Halaman yang Anda buka mungkin telah dipindahkan atau belum dipublikasikan oleh redaksi.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <AppLink
          href="/"
          className="px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] transition-colors"
        >
          Kembali ke Beranda
        </AppLink>
        <AppLink
          href="/pencarian"
          className="px-5 py-2.5 border border-slate-300 text-[#172033] text-sm font-semibold rounded hover:border-[#081B3A] transition-colors"
        >
          Cari Berita
        </AppLink>
      </div>
    </div>
  );
}

function AppShell() {
  const { pathname } = useRouter();
  const [siteSettings, setSiteSettings] = useState<SiteSetting>(DEFAULT_SITE_SETTING);
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [tags, setTags] = useState<Tag[]>(INITIAL_TAGS);
  const [authors, setAuthors] = useState<Author[]>(INITIAL_AUTHORS);
  const [articles, setArticles] = useState<Article[]>([]);
  const [programs, setPrograms] = useState<SocialProgram[]>(INITIAL_SOCIAL_PROGRAMS);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>(INITIAL_STAFF_MEMBERS);
  const [viewTotals, setViewTotals] = useState<Map<string, number>>(new Map());
  const [isSampleData, setIsSampleData] = useState<boolean>(false);
  const [publicLoading, setPublicLoading] = useState<boolean>(true);
  const [publicError, setPublicError] = useState<boolean>(false);
  const [secondaryLoaded, setSecondaryLoaded] = useState<boolean>(false);

  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  const loadPublicData = useCallback(async () => {
    setPublicError(false);
    try {
      const [settings, cats, arts, acts] = await Promise.all([
        fetchPublicSiteSettings(),
        fetchPublicCategories(),
        fetchPublicPublishedArticles(),
        fetchPublicSocialActivities(),
      ]);
      setSiteSettings(settings);
      setCategories(cats.items);
      setArticles(arts.items);
      setIsSampleData(arts.isFallback);
      setActivities(acts.items);
      void fetchPublicArticleViewTotals()
        .then((views) => setViewTotals(views))
        .catch(() => undefined);
    } catch {
      setPublicError(true);
    } finally {
      setPublicLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdminRoute) {
      void loadPublicData();
    }
  }, [isAdminRoute, loadPublicData]);

  const trimmedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const needsSecondaryMetadata =
    trimmedPath.startsWith('/kategori/') ||
    trimmedPath.startsWith('/tag/') ||
    trimmedPath.startsWith('/penulis/') ||
    trimmedPath === '/sosial' ||
    trimmedPath === '/redaksi';

  useEffect(() => {
    if (!needsSecondaryMetadata || secondaryLoaded) return;
    let active = true;
    Promise.all([
      fetchPublicTags(),
      fetchPublicAuthors(),
      fetchPublicSocialPrograms(),
      fetchPublicStaffMembers(),
    ])
      .then(([tgs, auths, progs, staff]) => {
        if (!active) return;
        setTags(tgs);
        setAuthors(auths);
        setPrograms(progs.items);
        setStaffMembers(staff);
        setSecondaryLoaded(true);
      })
      .catch(() => {
        // Non-blocking fallback to initial arrays
      });
    return () => {
      active = false;
    };
  }, [needsSecondaryMetadata, secondaryLoaded]);

  if (isAdminRoute) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center text-sm text-[#475569]">
            Memuat portal redaksi...
          </div>
        }
      >
        <AdminRouter
          onDatabaseMutated={() => {
            setSecondaryLoaded(false);
            void loadPublicData();
          }}
        />
      </Suspense>
    );
  }

  let content: React.ReactNode;

  if (trimmedPath === '/') {
    content = (
      <HomePage
        articles={articles}
        categories={categories}
        activities={activities}
        viewTotals={viewTotals}
        siteSettings={siteSettings}
        isSampleData={isSampleData}
        loading={publicLoading}
      />
    );
  } else if (trimmedPath.startsWith('/berita/')) {
    const slug = decodeURIComponent(trimmedPath.slice('/berita/'.length));
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <ArticleDetailPage
          slug={slug}
          allPublished={articles}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath.startsWith('/kategori/')) {
    const slug = decodeURIComponent(trimmedPath.slice('/kategori/'.length));
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <TaxonomyArchivePage
          mode="category"
          slug={slug}
          articles={articles}
          categories={categories}
          tags={tags}
          authors={authors}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath.startsWith('/tag/')) {
    const slug = decodeURIComponent(trimmedPath.slice('/tag/'.length));
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <TaxonomyArchivePage
          mode="tag"
          slug={slug}
          articles={articles}
          categories={categories}
          tags={tags}
          authors={authors}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath.startsWith('/penulis/')) {
    const slug = decodeURIComponent(trimmedPath.slice('/penulis/'.length));
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <TaxonomyArchivePage
          mode="author"
          slug={slug}
          articles={articles}
          categories={categories}
          tags={tags}
          authors={authors}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath === '/pencarian') {
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <SearchPage articles={articles} siteSettings={siteSettings} />
      </Suspense>
    );
  } else if (trimmedPath === '/sosial') {
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <SocialListPage
          programs={programs}
          activities={activities}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath.startsWith('/sosial/')) {
    const slug = decodeURIComponent(trimmedPath.slice('/sosial/'.length));
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <SocialDetailPage
          slug={slug}
          allActivities={activities}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else if (trimmedPath === '/kontak') {
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <ContactPage siteSettings={siteSettings} />
      </Suspense>
    );
  } else if (STATIC_PAGE_SLUGS.has(trimmedPath.slice(1))) {
    content = (
      <Suspense fallback={<PublicRouteFallback />}>
        <StaticContentPage
          slug={trimmedPath.slice(1)}
          staffMembers={staffMembers}
          siteSettings={siteSettings}
        />
      </Suspense>
    );
  } else {
    content = <NotFoundPage siteSettings={siteSettings} />;
  }

  return (
    <PublicLayout categories={categories} siteSettings={siteSettings}>
      {publicError && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 text-xs text-[#B52335]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
            <span>
              Gagal memuat data berita terbaru dari server. Periksa koneksi internet Anda lalu coba lagi.
            </span>
            <button
              type="button"
              onClick={() => void loadPublicData()}
              className="px-3 py-1 bg-[#B52335] text-white font-semibold rounded hover:bg-[#991b2b] whitespace-nowrap shrink-0"
            >
              Muat Ulang Data
            </button>
          </div>
        </div>
      )}
      {content}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider>
        <AppShell />
      </RouterProvider>
    </ErrorBoundary>
  );
}
