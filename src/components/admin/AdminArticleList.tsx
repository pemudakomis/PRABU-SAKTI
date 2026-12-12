import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatWibDate } from '../../lib/editorial';
import { AppLink } from '../../lib/router';
import {
  fetchAdminArticles,
  fetchCategories,
  softDeleteArticle,
} from '../../services/firestoreService';
import { AccessibleModal } from './AccessibleModal';
import { AdminPaginationBar } from './AdminPaginationBar';
import type { Article, Category } from '../../types/editorial';

export function AdminArticleList({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role, can } = useAuth();
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [listError, setListError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Article | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  const load = async () => {
    if (!user || !role) return;
    setLoading(true);
    setListError('');
    try {
      const [arts, cats] = await Promise.all([
        fetchAdminArticles(role, user.uid),
        fetchCategories(),
      ]);
      setArticles(arts);
      setCategories(cats.items);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Gagal memuat daftar artikel.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user, role]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, categoryFilter, searchQuery]);

  const filtered = useMemo(() => {
    return articles.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      if (
        searchQuery.trim() &&
        !a.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [articles, statusFilter, categoryFilter, searchQuery]);

  const paged = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  const handleDelete = async (article: Article) => {
    if (!user || !role || deleting) return;
    setDeleting(true);
    setListError('');
    try {
      await softDeleteArticle(article, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setConfirmDelete(null);
      await load();
      onDatabaseMutated();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Gagal menghapus artikel.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {listError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {listError}
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter status artikel"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING_REVIEW">Menunggu Review</option>
            <option value="SCHEDULED">Terjadwal</option>
            <option value="PUBLISHED">Terbit</option>
            <option value="ARCHIVED">Arsip</option>
          </select>

          <select
            aria-label="Filter kategori artikel"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul artikel..."
            aria-label="Cari judul artikel"
            className="px-3 py-2 text-xs border border-slate-300 rounded w-full md:w-64"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        {loading ? (
          <p className="p-6 text-xs text-[#475569]">Memuat daftar berita...</p>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-[#475569]">Tidak ada artikel yang sesuai filter.</p>
            <AppLink
              href="/admin/tulis"
              className="inline-block px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded"
            >
              Tulis Berita Pertama
            </AppLink>
          </div>
        ) : (
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase tracking-wider text-[#475569]">
              <tr>
                <th className="px-4 py-3">Judul</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Diperbarui</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paged.map((art) => (
                <tr key={art.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 max-w-md">
                    <AppLink
                      href={`/admin/edit/${art.id}`}
                      className="font-semibold text-sm text-[#081B3A] hover:text-[#B52335] block truncate"
                    >
                      {art.title}
                    </AppLink>
                    <span className="text-[#475569] font-mono-tabular">
                      /{art.slug} · {art.authorName}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#172033]">{art.categoryName}</td>
                  <td className="px-4 py-3 font-mono-tabular font-semibold text-[#081B3A]">
                    {art.status}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                    {formatWibDate(art.updatedAt, { short: true })}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <AppLink
                      href={`/admin/edit/${art.id}`}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 border border-slate-300 rounded text-[#081B3A] font-semibold hover:bg-slate-100"
                    >
                      Edit
                    </AppLink>
                    {can('publish_article') && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(art)}
                        aria-label={`Hapus ${art.title}`}
                        className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 text-[#B52335] hover:bg-red-50 rounded align-middle"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <AdminPaginationBar
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
        />
      </div>

      <AccessibleModal
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        titleId="confirm-delete-article-title"
      >
        {confirmDelete && (
          <>
            <h2 id="confirm-delete-article-title" className="font-editorial text-lg font-bold text-[#081B3A]">
              Konfirmasi Hapus Berita
            </h2>
            <p className="text-xs text-[#475569]">
              Artikel <strong>{confirmDelete.title}</strong> akan diarsipkan sebagai terhapus (soft delete) dan tidak lagi tampil di portal publik.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 border border-slate-300 text-xs font-semibold rounded disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete(confirmDelete)}
                className="px-4 py-2 bg-[#B52335] text-white text-xs font-semibold rounded disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </>
        )}
      </AccessibleModal>
    </div>
  );
}
