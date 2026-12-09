import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, Search, X } from 'lucide-react';
import { formatWibDate, isManagerPlaceholderText } from '../../lib/editorialLite';
import { AppLink, useRouter } from '../../lib/router';
import { BrandLogo } from '../shared/BrandLogo';
import type { Category, SiteSetting } from '../../types/editorial';

export function PublicLayout({
  children,
  categories,
  siteSettings,
}: {
  children: React.ReactNode;
  categories: Category[];
  siteSettings: SiteSetting;
}) {
  const { pathname, navigate } = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const moreRef = useRef<HTMLDivElement>(null);

  const primaryCategories = categories
    .filter((c) => !c.inMoreMenu)
    .sort((a, b) => a.menuOrder - b.menuOrder)
    .slice(0, 6);
  const overflowCategories = categories
    .filter((c) => c.inMoreMenu || !primaryCategories.some((p) => p.id === c.id))
    .sort((a, b) => a.menuOrder - b.menuOrder);

  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen) return;
    const onScroll = () => {
      if (window.scrollY > 120) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setMobileOpen(false);
        setSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchOpen(false);
    navigate(`/pencarian?q=${encodeURIComponent(q)}`);
  };

  const todayWib = formatWibDate(new Date());

  return (
    <div className="min-h-dvh flex flex-col bg-white text-[#172033]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#081B3A] focus:text-white focus:px-4 focus:py-2 focus:rounded"
      >
        Lewati ke konten utama
      </a>

      {/* Quiet Editorial Top Strip (non-sticky to preserve mobile viewport) */}
      <div className="bg-[#F4F5F7] border-b border-slate-200 text-xs text-[#475569]">
        <div className="max-w-7xl mx-auto prabu-safe-x py-2 flex items-center justify-between gap-4">
          <p className="truncate">{siteSettings.tagline}</p>
          <time className="font-mono-tabular whitespace-nowrap shrink-0 hidden sm:inline">
            {todayWib}
          </time>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 bg-[#081B3A] text-white border-b border-[#C8A45D]/40">
        <div className="max-w-7xl mx-auto prabu-safe-x h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark + Official Badge */}
          <AppLink href="/" ariaLabel="Beranda PRABU SAKTI" className="focus-visible:outline-2 focus-visible:outline-[#C8A45D] rounded">
            <BrandLogo variant="header" />
          </AppLink>

          {/* Zone 2: Single-Line Navigation */}
          <nav
            aria-label="Navigasi rubrik utama"
            className="hidden lg:flex items-center gap-5 text-[13px] font-medium text-slate-100"
          >
            <AppLink
              href="/"
              ariaCurrent={pathname === '/' ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                pathname === '/'
                  ? 'border-[#C8A45D] text-[#C8A45D]'
                  : 'border-transparent hover:text-[#C8A45D]'
              }`}
            >
              Beranda
            </AppLink>

            {primaryCategories.map((cat) => {
              const href = `/kategori/${cat.slug}`;
              const active = pathname === href;
              return (
                <AppLink
                  key={cat.id}
                  href={href}
                  ariaCurrent={active ? 'page' : undefined}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    active
                      ? 'border-[#C8A45D] text-[#C8A45D]'
                      : 'border-transparent hover:text-[#C8A45D]'
                  }`}
                >
                  {cat.name}
                </AppLink>
              );
            })}

            {overflowCategories.length > 0 && (
              <div className="relative" ref={moreRef}>
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  onClick={() => setMoreOpen((v) => !v)}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 text-slate-100 hover:text-[#C8A45D] transition-colors focus-visible:outline-2 focus-visible:outline-[#C8A45D] rounded"
                >
                  <span>Lainnya</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                {moreOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 mt-2 w-52 bg-white text-[#172033] border border-slate-200 rounded-md shadow-lg py-1.5 z-50"
                  >
                    {overflowCategories.map((cat) => (
                      <AppLink
                        key={cat.id}
                        href={`/kategori/${cat.slug}`}
                        className="block px-4 py-2 text-sm hover:bg-[#F4F5F7] hover:text-[#081B3A]"
                      >
                        {cat.name}
                      </AppLink>
                    ))}
                  </div>
                )}
              </div>
            )}

            <AppLink
              href="/sosial"
              ariaCurrent={pathname.startsWith('/sosial') ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                pathname.startsWith('/sosial')
                  ? 'border-[#C8A45D] text-[#C8A45D]'
                  : 'border-transparent text-[#E5C989] hover:text-white'
              }`}
            >
              Peduli
            </AppLink>
          </nav>

          {/* Zone 3: Search & Mobile Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Cari berita"
              aria-expanded={searchOpen}
              className="h-11 w-11 sm:h-10 sm:w-10 inline-flex items-center justify-center rounded border border-white/15 text-slate-100 hover:border-[#C8A45D] hover:text-[#C8A45D] transition-colors"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileOpen}
              className="lg:hidden h-11 w-11 inline-flex items-center justify-center rounded border border-white/15 text-slate-100 hover:border-[#C8A45D]"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Inline Expandable Search Bar */}
        {searchOpen && (
          <div className="border-t border-white/10 bg-[#05132B]">
            <form
              onSubmit={handleSearchSubmit}
              className="max-w-7xl mx-auto prabu-safe-x py-3 flex items-center gap-2"
            >
              <label htmlFor="header-search-input" className="sr-only">
                Kata kunci pencarian berita
              </label>
              <input
                id="header-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari berita, topik, atau wilayah..."
                autoFocus
                className="flex-1 bg-white text-[#172033] text-base sm:text-sm px-3.5 py-2 rounded border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A45D]"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-[#C8A45D] text-[#081B3A] text-sm font-semibold rounded hover:bg-[#d8b874] transition-colors whitespace-nowrap shrink-0"
              >
                Cari
              </button>
            </form>
          </div>
        )}

        {/* Mobile Keyboard-Accessible Navigation Drawer */}
        {mobileOpen && (
          <nav
            aria-label="Navigasi mobile"
            className="lg:hidden border-t border-white/10 bg-[#081B3A] px-4 py-4 max-h-[75vh] overflow-y-auto"
          >
            <div className="grid grid-cols-2 gap-2">
              <AppLink
                href="/"
                className="px-3 py-2.5 rounded text-sm font-medium text-white hover:bg-white/10"
              >
                Beranda
              </AppLink>
              <AppLink
                href="/sosial"
                className="px-3 py-2.5 rounded text-sm font-semibold text-[#E5C989] hover:bg-white/10"
              >
                PRABU SAKTI PEDULI
              </AppLink>
              {categories.map((cat) => (
                <AppLink
                  key={cat.id}
                  href={`/kategori/${cat.slug}`}
                  className="px-3 py-2.5 rounded text-sm text-slate-200 hover:bg-white/10"
                >
                  {cat.name}
                </AppLink>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap gap-4 text-xs text-slate-300">
              <AppLink href="/tentang-kami" className="hover:text-white">
                Tentang Kami
              </AppLink>
              <AppLink href="/redaksi" className="hover:text-white">
                Redaksi
              </AppLink>
              <AppLink href="/kontak" className="hover:text-white">
                Kontak
              </AppLink>
              <AppLink href="/admin/login" className="text-[#C8A45D] hover:underline">
                Masuk Redaksi
              </AppLink>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Institutional Navy Footer */}
      <footer className="bg-[#081B3A] text-slate-200 border-t-2 border-[#C8A45D] mt-16">
        <div className="max-w-7xl mx-auto prabu-safe-x py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-white/10">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-4">
                <BrandLogo variant="full" />
                <div>
                  <p className="font-editorial text-xl font-bold text-white">
                    {siteSettings.siteName}
                  </p>
                  <p className="text-xs text-[#C8A45D] tracking-wider uppercase mt-0.5">
                    The Team · Berita &amp; Aksi Sosial
                  </p>
                </div>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                {siteSettings.description}
              </p>
              {(!isManagerPlaceholderText(siteSettings.organizationName) ||
                !isManagerPlaceholderText(siteSettings.contactAddress)) && (
                <div className="text-xs text-slate-300 space-y-1">
                  {!isManagerPlaceholderText(siteSettings.organizationName) && (
                    <p>{siteSettings.organizationName}</p>
                  )}
                  {!isManagerPlaceholderText(siteSettings.contactAddress) && (
                    <p>{siteSettings.contactAddress}</p>
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <h2 className="font-sans-ui text-xs font-semibold uppercase tracking-wider text-[#C8A45D] mb-3">
                Rubrik Berita
              </h2>
              <ul className="space-y-2 text-sm">
                {categories.slice(0, 6).map((cat) => (
                  <li key={cat.id}>
                    <AppLink href={`/kategori/${cat.slug}`} className="hover:text-white transition-colors">
                      {cat.name}
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>

            <div className="md:col-span-2">
              <h2 className="font-sans-ui text-xs font-semibold uppercase tracking-wider text-[#C8A45D] mb-3">
                Aksi Sosial
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <AppLink href="/sosial" className="hover:text-white transition-colors">
                    PRABU SAKTI PEDULI
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/tentang-kami" className="hover:text-white transition-colors">
                    Tentang Kami
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/redaksi" className="hover:text-white transition-colors">
                    Susunan Redaksi
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/kontak" className="hover:text-white transition-colors">
                    Kontak Redaksi
                  </AppLink>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h2 className="font-sans-ui text-xs font-semibold uppercase tracking-wider text-[#C8A45D] mb-3">
                Pedoman &amp; Kebijakan
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <AppLink href="/pedoman-pemberitaan" className="hover:text-white transition-colors">
                    Pedoman Media Siber
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/kebijakan-koreksi" className="hover:text-white transition-colors">
                    Kebijakan Koreksi &amp; Hak Jawab
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/kebijakan-privasi" className="hover:text-white transition-colors">
                    Kebijakan Privasi
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/disclaimer" className="hover:text-white transition-colors">
                    Disclaimer
                  </AppLink>
                </li>
                <li>
                  <a href="/feed.xml" className="hover:text-white transition-colors">
                    RSS Feed (/feed.xml)
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-300">
            <p>{siteSettings.copyrightText}</p>
            <div className="flex items-center gap-4">
              <a href="/sitemap.xml" className="hover:text-white">
                Sitemap
              </a>
              <AppLink href="/admin/login" className="text-[#C8A45D] hover:underline">
                Portal Redaksi (Admin)
              </AppLink>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
