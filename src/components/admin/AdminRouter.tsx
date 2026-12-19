import React, { Suspense, useEffect } from 'react';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
import { useRouter } from '../../lib/router';
import { ErrorBoundary } from '../shared/ErrorBoundary';
import { AdminLoginPage } from './AdminLoginPage';

const AdminLayout = lazyWithRetry(() =>
  import('./AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AdminDashboardOverview = lazyWithRetry(() =>
  import('./AdminDashboardOverview').then((m) => ({ default: m.AdminDashboardOverview }))
);
const AdminArticleList = lazyWithRetry(() =>
  import('./AdminArticleList').then((m) => ({ default: m.AdminArticleList }))
);
const AdminArticleEditor = lazyWithRetry(() =>
  import('./AdminArticleEditor').then((m) => ({ default: m.AdminArticleEditor }))
);
const AdminCategoriesPage = lazyWithRetry(() =>
  import('./AdminTaxonomyPages').then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminTagsPage = lazyWithRetry(() =>
  import('./AdminTaxonomyPages').then((m) => ({ default: m.AdminTagsPage }))
);
const AdminMediaLibraryPage = lazyWithRetry(() =>
  import('./AdminMediaLibraryPage').then((m) => ({ default: m.AdminMediaLibraryPage }))
);
const AdminSocialPage = lazyWithRetry(() =>
  import('./AdminSocialPage').then((m) => ({ default: m.AdminSocialPage }))
);
const AdminAuthorsPage = lazyWithRetry(() =>
  import('./AdminAuthorsStaffPages').then((m) => ({ default: m.AdminAuthorsPage }))
);
const AdminStaffPage = lazyWithRetry(() =>
  import('./AdminAuthorsStaffPages').then((m) => ({ default: m.AdminStaffPage }))
);
const AdminContentPagesEditor = lazyWithRetry(() =>
  import('./AdminContentPagesEditor').then((m) => ({ default: m.AdminContentPagesEditor }))
);
const AdminUsersRbacPage = lazyWithRetry(() =>
  import('./AdminUsersRbacPage').then((m) => ({ default: m.AdminUsersRbacPage }))
);
const AdminSeoRedirectsPage = lazyWithRetry(() =>
  import('./AdminSeoSettingsPages').then((m) => ({ default: m.AdminSeoRedirectsPage }))
);
const AdminSettingsPage = lazyWithRetry(() =>
  import('./AdminSeoSettingsPages').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminMessagesPage = lazyWithRetry(() =>
  import('./AdminLogsMessagesSecurityPages').then((m) => ({ default: m.AdminMessagesPage }))
);
const AdminAuditLogPage = lazyWithRetry(() =>
  import('./AdminLogsMessagesSecurityPages').then((m) => ({ default: m.AdminAuditLogPage }))
);
const AdminAccountSecurityPage = lazyWithRetry(() =>
  import('./AdminLogsMessagesSecurityPages').then((m) => ({ default: m.AdminAccountSecurityPage }))
);

function AdminModuleFallback() {
  return (
    <div className="min-h-[260px] flex items-center justify-center text-sm text-[#475569]">
      Memuat modul redaksi...
    </div>
  );
}

function AccessDeniedBox() {
  return (
    <div className="bg-white border border-slate-200 rounded-md p-8 text-center">
      <h2 className="font-editorial text-xl font-bold text-[#081B3A] mb-2">
        Akses Tidak Tersedia untuk Peran Anda
      </h2>
      <p className="text-xs text-[#64748B]">
        Modul ini memerlukan hak akses yang lebih tinggi. Hubungi Super Admin atau Administrator apabila Anda membutuhkan akses ini.
      </p>
    </div>
  );
}

function AdminRouterInner({
  onDatabaseMutated,
}: {
  onDatabaseMutated: () => void;
}) {
  const { pathname, navigate } = useRouter();
  const { can } = useAuth();

  useEffect(() => {
    if (pathname === '/admin' || pathname === '/admin/') {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [pathname, navigate]);

  if (pathname === '/admin/login') {
    return <AdminLoginPage />;
  }

  let pageTitle = 'Ringkasan Redaksi';
  let body: React.ReactNode = <AdminDashboardOverview onDatabaseMutated={onDatabaseMutated} />;

  if (pathname === '/admin/tulis') {
    pageTitle = 'Tulis Berita Baru';
    body = <AdminArticleEditor key="article-new" onDatabaseMutated={onDatabaseMutated} />;
  } else if (pathname.startsWith('/admin/edit/')) {
    const articleId = pathname.replace('/admin/edit/', '').split('/')[0];
    pageTitle = 'Edit Artikel Berita';
    body = (
      <AdminArticleEditor
        key={`article-edit-${articleId}`}
        articleId={articleId}
        onDatabaseMutated={onDatabaseMutated}
      />
    );
  } else if (pathname === '/admin/berita') {
    pageTitle = 'Manajemen Berita';
    body = <AdminArticleList onDatabaseMutated={onDatabaseMutated} />;
  } else if (pathname === '/admin/kategori') {
    pageTitle = 'Kategori Rubrik';
    body = can('manage_categories_tags') ? (
      <AdminCategoriesPage onDatabaseMutated={onDatabaseMutated} />
    ) : (
      <AccessDeniedBox />
    );
  } else if (pathname === '/admin/tag') {
    pageTitle = 'Tag Topik';
    body = can('manage_categories_tags') ? (
      <AdminTagsPage onDatabaseMutated={onDatabaseMutated} />
    ) : (
      <AccessDeniedBox />
    );
  } else if (pathname === '/admin/media') {
    pageTitle = 'Media Library';
    body = <AdminMediaLibraryPage />;
  } else if (pathname === '/admin/sosial') {
    pageTitle = 'PRABU SAKTI PEDULI';
    body = can('manage_social_programs') ? (
      <AdminSocialPage onDatabaseMutated={onDatabaseMutated} />
    ) : (
      <AccessDeniedBox />
    );
  } else if (pathname === '/admin/penulis') {
    pageTitle = 'Daftar Penulis';
    body = can('manage_staff_pages') ? <AdminAuthorsPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/redaksi') {
    pageTitle = 'Susunan Redaksi';
    body = can('manage_settings') ? <AdminStaffPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/halaman') {
    pageTitle = 'Halaman Statis & Kebijakan';
    body = can('manage_staff_pages') ? <AdminContentPagesEditor /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/pesan') {
    pageTitle = 'Pesan & Pengaduan Kontak';
    body = can('manage_settings') ? <AdminMessagesPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/pengguna') {
    pageTitle = 'Pengguna & Kontrol Akses (RBAC)';
    body = can('manage_users') ? <AdminUsersRbacPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/seo') {
    pageTitle = 'SEO Teknis & Redirect 301';
    body = can('manage_redirects') ? <AdminSeoRedirectsPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/pengaturan') {
    pageTitle = 'Pengaturan Portal';
    body = can('manage_settings') ? (
      <AdminSettingsPage onDatabaseMutated={onDatabaseMutated} />
    ) : (
      <AccessDeniedBox />
    );
  } else if (pathname === '/admin/audit') {
    pageTitle = 'Audit Log Aktivitas';
    body = can('view_audit_logs') ? <AdminAuditLogPage /> : <AccessDeniedBox />;
  } else if (pathname === '/admin/akun') {
    pageTitle = 'Akun & Keamanan Password';
    body = <AdminAccountSecurityPage />;
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center text-sm text-[#475569]">
          Memuat portal redaksi...
        </div>
      }
    >
      <AdminLayout pageTitle={pageTitle}>
        <ErrorBoundary compact resetKey={pathname}>
          <Suspense fallback={<AdminModuleFallback />}>{body}</Suspense>
        </ErrorBoundary>
      </AdminLayout>
    </Suspense>
  );
}

export default function AdminRouter({
  onDatabaseMutated,
}: {
  onDatabaseMutated: () => void;
}) {
  return (
    <AuthProvider>
      <AdminRouterInner onDatabaseMutated={onDatabaseMutated} />
    </AuthProvider>
  );
}
