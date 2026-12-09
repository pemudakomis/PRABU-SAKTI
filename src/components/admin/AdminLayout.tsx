import React, { useEffect, useState } from 'react';
import {
  Activity,
  ExternalLink,
  FileEdit,
  FileText,
  FolderTree,
  Globe,
  HeartHandshake,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  PenTool,
  Settings,
  Shield,
  Tags,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppLink, useRouter } from '../../lib/router';
import { useDocumentSeo } from '../../lib/seo';
import { BrandLogo } from '../shared/BrandLogo';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

export function AdminLayout({
  children,
  pageTitle,
}: {
  children: React.ReactNode;
  pageTitle: string;
}) {
  const { user, role, authReady, isAuthorizedStaff, displayLoginIdentifier, signOut, can } = useAuth();
  const { pathname, navigate } = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useDocumentSeo({
    title: `${pageTitle} — CMS PRABU SAKTI`,
    description: 'Panel redaksi PRABU SAKTI.',
    canonicalPath: pathname,
    noindex: true,
  });

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  useEffect(() => {
    if (authReady && !isAuthorizedStaff) {
      navigate('/admin/login', { replace: true });
    }
  }, [authReady, isAuthorizedStaff, navigate]);

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F4F5F7] flex items-center justify-center text-sm text-[#64748B]">
        Memeriksa sesi autentikasi...
      </div>
    );
  }

  if (!isAuthorizedStaff) {
    return null;
  }

  const navItems: NavItem[] = [
    { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    { href: '/admin/berita', label: 'Berita', icon: Newspaper, visible: true },
    { href: '/admin/tulis', label: 'Tulis Berita', icon: PenTool, visible: true },
    {
      href: '/admin/kategori',
      label: 'Kategori',
      icon: FolderTree,
      visible: can('manage_categories_tags'),
    },
    {
      href: '/admin/tag',
      label: 'Tag',
      icon: Tags,
      visible: can('manage_categories_tags'),
    },
    { href: '/admin/media', label: 'Media Library', icon: ImageIcon, visible: true },
    {
      href: '/admin/sosial',
      label: 'Program Sosial',
      icon: HeartHandshake,
      visible: can('manage_social_programs'),
    },
    {
      href: '/admin/penulis',
      label: 'Penulis',
      icon: Users,
      visible: can('manage_staff_pages'),
    },
    {
      href: '/admin/redaksi',
      label: 'Redaksi',
      icon: Shield,
      visible: can('manage_settings'),
    },
    {
      href: '/admin/halaman',
      label: 'Halaman',
      icon: FileText,
      visible: can('manage_staff_pages'),
    },
    {
      href: '/admin/pesan',
      label: 'Pesan Kontak',
      icon: Mail,
      visible: can('manage_settings'),
    },
    {
      href: '/admin/pengguna',
      label: 'Pengguna & RBAC',
      icon: FileEdit,
      visible: can('manage_users'),
    },
    {
      href: '/admin/seo',
      label: 'SEO & Redirect',
      icon: Globe,
      visible: can('manage_redirects'),
    },
    {
      href: '/admin/pengaturan',
      label: 'Pengaturan',
      icon: Settings,
      visible: can('manage_settings'),
    },
    {
      href: '/admin/audit',
      label: 'Audit Log',
      icon: Activity,
      visible: can('view_audit_logs'),
    },
    {
      href: '/admin/akun',
      label: 'Akun & Password',
      icon: KeyRound,
      visible: true,
    },
  ].filter((item) => item.visible);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#081B3A] text-slate-200">
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
        <AppLink href="/admin/dashboard" className="flex items-center gap-2.5">
          <BrandLogo variant="compact" />
          <div>
            <p className="font-editorial text-sm font-bold text-white leading-none">
              PRABU SAKTI
            </p>
            <p className="text-[11px] text-[#C8A45D] mt-0.5 font-mono-tabular">
              {role}
            </p>
          </div>
        </AppLink>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Tutup menu admin"
          className="lg:hidden h-11 w-11 inline-flex items-center justify-center rounded text-slate-300 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Menu dashboard admin" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href === '/admin/berita' && pathname.startsWith('/admin/edit/'));
          return (
            <AppLink
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#C8A45D] text-[#081B3A] font-semibold'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </AppLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2">
        <div className="px-2 py-1 text-xs text-slate-300 truncate">
          {displayLoginIdentifier || user?.email}
        </div>
        <AppLink
          href="/"
          className="flex items-center gap-2 px-3 py-2 rounded text-xs font-medium text-slate-200 hover:bg-white/10"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Lihat Situs Publik</span>
        </AppLink>
        <button
          type="button"
          onClick={() => void signOut().then(() => navigate('/admin/login'))}
          className="w-full flex items-center gap-2 px-3 py-2 rounded text-xs font-semibold text-red-200 hover:bg-red-900/40 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F4F5F7] flex">
      {/* Desktop Sidebar */}
      <aside data-dark-surface="true" className="hidden lg:block w-64 shrink-0 sticky top-0 h-dvh">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-dark-surface="true"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi admin"
            className="relative w-64 max-w-[85vw] h-full z-10"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka navigasi admin"
              className="lg:hidden h-11 w-11 -ml-2 inline-flex items-center justify-center rounded text-[#081B3A] hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-sans-ui text-base sm:text-lg font-bold text-[#081B3A] truncate">
              {pageTitle}
            </h1>
          </div>
          <AppLink
            href="/admin/tulis"
            className="px-3.5 py-1.5 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57] whitespace-nowrap shrink-0"
          >
            + Tulis Berita
          </AppLink>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
