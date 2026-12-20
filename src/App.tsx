import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { HomePage } from './components/public/HomePage';
import { PublicLayout } from './components/public/PublicLayout';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { AppLink, RouterProvider, useRouter } from './lib/router';
import {
  DEFAULT_SITE_SETTING,
  INITIAL_CATEGORIES,
} from './lib/publicDefaults';
import { useDocumentSeo } from './lib/seo';
import {
  fetchFullPublicBootstrapFromEndpoint,
  fetchPublicBootstrap,
} from './services/publicBootstrapClient';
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

const AdminRouter = lazyWithRetry(() => import('./components/admin/AdminRouter'));
const ArticleDetailPage = lazyWithRetry(() =>
  import('./components/public/ArticleDetailPage').then((m) => ({ default: m.ArticleDetailPage }))
);
const SocialListPage = lazyWithRetry(() =>
  import('./components/public/SocialPages').then((m) => ({ default: m.SocialListPage }))
);
const SocialDetailPage = lazyWithRetry(() =>
  import('./components/public/SocialPages').then((m) => ({ default: m.SocialDetailPage }))
);
const StaticContentPage = lazyWithRetry(() =>
  import('./components/public/StaticAndContactPages').then((m) => ({ default: m.StaticContentPage }))
);
const ContactPage = lazyWithRetry(() =>
  import('./components/public/StaticAndContactPages').then((m) => ({ default: m.ContactPage }))
);
const TaxonomyArchivePage = lazyWithRetry(() =>
  import('./components/public/TaxonomyPages').then((m) => ({ default: m.TaxonomyArchivePage }))
);
const SearchPage = lazyWithRetry(() =>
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8" aria-busy="true">
      <div className="h-4 w-56 bg-slate-200 rounded animate-pulse mb-6" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 space-y-5">
          <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-200 rounded animate-pulse" />
          <div className="aspect-[16/9] w-full bg-slate-200 rounded-md animate-pulse" />
          <div className="space-y-3 pt-2 min-h-[260px]">
            <div className="h-4 w-full bg-slate-200 rounded animate-pulse" />
            <div className="h-4 w-5/6 bg-slate-200 rounded animate-pulse" />
          </div>
        </div>
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 space-y-4">
            <div className="h-6 w-36 bg-slate-200 rounded animate-pulse" />
            <div className="h-12 w-full bg-slate-200 rounded animate-pulse" />
            <div className="h-12 w-full bg-slate-200 rounded animate-pulse" />
          </div>
        </aside>
      </div>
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
  const [tags, setTags] = useState<Tag[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [programs, setPrograms] = useState<SocialProgram[]>([]);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [viewTotals, setViewTotals] = useState<Map<string, number>>(new Map());
  const [isSampleData, setIsSampleData] = useState<boolean>(false);
  const [publicLoading, setPublicLoading] = useState<boolean>(true);
  const [publicError, setPublicError] = useState<boolean>(false);
  const [secondaryLoaded, setSecondaryLoaded] = useState<boolean>(false);

  const publicDataLoadedRef = React.useRef(false);
  const publicDataDirtyRef = React.useRef(false);
  const fullArchiveHydratedRef = React.useRef(false);
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  const applyBootstrapPayload = useCallback((boot: {
    siteSettings: SiteSetting;
    categories: Category[];
    articles: Article[];
    socialActivities: SocialActivity[];
    viewTotals?: Record<string, number>;
    isSampleData: boolean;
  }) => {
    setSiteSettings(boot.siteSettings);
    setCategories(boot.categories);
    setArticles(boot.articles);
    setIsSampleData(boot.isSampleData);
    setActivities(boot.socialActivities);
    if (boot.viewTotals) {
      setViewTotals(new Map(Object.entries(boot.viewTotals)));
    }
  }, []);

  const scheduleFullArchiveHydration = useCallback(() => {
    if (fullArchiveHydratedRef.current || typeof window === 'undefined') return;
    fullArchiveHydratedRef.current = true;
    const run = () => {
      void fetchFullPublicBootstrapFromEndpoint().then((full) => {
        if (full && !publicDataDirtyRef.current) {
          applyBootstrapPayload(full);
        }
      });
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(run, { timeout: 2500 });
    } else {
      window.setTimeout(run, 1500);
    }
  }, [applyBootstrapPayload]);

  const loadPublicData = useCallback(async (options?: { bypassBootstrap?: boolean }) => {
    setPublicError(false);
    try {
      const boot = await fetchPublicBootstrap(options);
      applyBootstrapPayload(boot);
      publicDataLoadedRef.current = true;
      publicDataDirtyRef.current = false;
      if (boot.truncated) {
        scheduleFullArchiveHydration();
      } else {
        fullArchiveHydratedRef.current = true;
      }
    } catch {
      setPublicError(true);
    } finally {
      setPublicLoading(false);
    }
  }, [applyBootstrapPayload, scheduleFullArchiveHydration]);

  useEffect(() => {
    if (!isAdminRoute && (!publicDataLoadedRef.current || publicDataDirtyRef.current)) {
      void loadPublicData(publicDataDirtyRef.current ? { bypassBootstrap: true } : undefined);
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
    import('./services/publicSecondaryApi')
      .then((api) =>
        Promise.all([
          api.fetchPublicTags(),
          api.fetchPublicAuthors(),
          api.fetchPublicSocialPrograms(),
          api.fetchPublicStaffMembers(),
        ])
      )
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
            publicDataDirtyRef.current = true;
            fullArchiveHydratedRef.current = false;
            void import('./services/publicSecondaryApi').then((api) =>
              api.invalidatePublicSecondaryCache()
            );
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
