import { useEffect } from 'react';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { useRouter } from '../../lib/router';
import { AdminArticleEditor, AdminArticleList } from './AdminArticlesModule';
import { AdminDashboardOverview } from './AdminDashboardOverview';
import { AdminLayout } from './AdminLayout';
import { AdminLoginPage } from './AdminLoginPage';
import {
  AdminAccountSecurityPage,
  AdminAuditLogPage,
  AdminAuthorsPage,
  AdminContentPagesEditor,
  AdminMessagesPage,
  AdminSeoRedirectsPage,
  AdminSettingsPage,
  AdminSocialPage,
  AdminStaffPage,
  AdminUsersRbacPage,
} from './AdminSocialAndSiteModules';
import {
  AdminCategoriesPage,
  AdminMediaLibraryPage,
  AdminTagsPage,
} from './AdminTaxonomyAndMedia';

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

  if (pathname === '/admin/tulis') {
    return (
      <AdminLayout pageTitle="Tulis Berita Baru">
        <AdminArticleEditor onDatabaseMutated={onDatabaseMutated} />
      </AdminLayout>
    );
  }

  if (pathname.startsWith('/admin/edit/')) {
    const articleId = pathname.replace('/admin/edit/', '').split('/')[0];
    return (
      <AdminLayout pageTitle="Edit Artikel Berita">
        <AdminArticleEditor articleId={articleId} onDatabaseMutated={onDatabaseMutated} />
      </AdminLayout>
    );
  }

  if (pathname === '/admin/berita') {
    return (
      <AdminLayout pageTitle="Manajemen Berita">
        <AdminArticleList onDatabaseMutated={onDatabaseMutated} />
      </AdminLayout>
    );
  }

  if (pathname === '/admin/kategori') {
    return (
      <AdminLayout pageTitle="Kategori Rubrik">
        {can('manage_categories_tags') ? (
          <AdminCategoriesPage onDatabaseMutated={onDatabaseMutated} />
        ) : (
          <AccessDeniedBox />
        )}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/tag') {
    return (
      <AdminLayout pageTitle="Tag Topik">
        {can('manage_categories_tags') ? (
          <AdminTagsPage onDatabaseMutated={onDatabaseMutated} />
        ) : (
          <AccessDeniedBox />
        )}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/media') {
    return (
      <AdminLayout pageTitle="Media Library">
        <AdminMediaLibraryPage />
      </AdminLayout>
    );
  }

  if (pathname === '/admin/sosial') {
    return (
      <AdminLayout pageTitle="PRABU SAKTI PEDULI">
        {can('manage_social_programs') ? (
          <AdminSocialPage onDatabaseMutated={onDatabaseMutated} />
        ) : (
          <AccessDeniedBox />
        )}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/penulis') {
    return (
      <AdminLayout pageTitle="Daftar Penulis">
        {can('manage_staff_pages') ? <AdminAuthorsPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/redaksi') {
    return (
      <AdminLayout pageTitle="Susunan Redaksi">
        {can('manage_settings') ? <AdminStaffPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/halaman') {
    return (
      <AdminLayout pageTitle="Halaman Statis & Kebijakan">
        {can('manage_staff_pages') ? <AdminContentPagesEditor /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/pesan') {
    return (
      <AdminLayout pageTitle="Pesan & Pengaduan Kontak">
        {can('manage_settings') ? <AdminMessagesPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/pengguna') {
    return (
      <AdminLayout pageTitle="Pengguna & Kontrol Akses (RBAC)">
        {can('manage_users') ? <AdminUsersRbacPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/seo') {
    return (
      <AdminLayout pageTitle="SEO Teknis & Redirect 301">
        {can('manage_redirects') ? <AdminSeoRedirectsPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/pengaturan') {
    return (
      <AdminLayout pageTitle="Pengaturan Portal">
        {can('manage_settings') ? (
          <AdminSettingsPage onDatabaseMutated={onDatabaseMutated} />
        ) : (
          <AccessDeniedBox />
        )}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/audit') {
    return (
      <AdminLayout pageTitle="Audit Log Aktivitas">
        {can('view_audit_logs') ? <AdminAuditLogPage /> : <AccessDeniedBox />}
      </AdminLayout>
    );
  }

  if (pathname === '/admin/akun') {
    return (
      <AdminLayout pageTitle="Akun &amp; Keamanan Password">
        <AdminAccountSecurityPage />
      </AdminLayout>
    );
  }

  return (
    <AdminLayout pageTitle="Ringkasan Redaksi">
      <AdminDashboardOverview onDatabaseMutated={onDatabaseMutated} />
    </AdminLayout>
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
