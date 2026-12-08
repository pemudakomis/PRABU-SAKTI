import { useEffect, useState } from 'react';
import { Clock, Database, ExternalLink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatWibDate, isArticleDueForPublish } from '../../lib/editorial';
import { AppLink } from '../../lib/router';
import {
  fetchAdminArticles,
  fetchAdminSocialActivities,
  fetchArticleViewTotals,
  fetchAuditLogs,
  publishDueScheduledArticles,
  seedInitialDatabase,
} from '../../services/firestoreService';
import type { Article, AuditLog, SocialActivity } from '../../types/editorial';

export function AdminDashboardOverview({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role, can } = useAuth();
  const [articles, setArticles] = useState<Article[]>([]);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [viewTotalCount, setViewTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');
  const [publishingDue, setPublishingDue] = useState(false);
  const [dueMessage, setDueMessage] = useState('');

  const loadData = async () => {
    if (!user || !role) return;
    setLoading(true);
    try {
      const [arts, acts, views, audit] = await Promise.all([
        fetchAdminArticles(role, user.uid),
        can('manage_social_programs') ? fetchAdminSocialActivities() : Promise.resolve([]),
        fetchArticleViewTotals(),
        can('view_audit_logs') ? fetchAuditLogs() : Promise.resolve([]),
      ]);
      setArticles(arts);
      setActivities(acts);
      setLogs(audit.slice(0, 8));
      let sum = 0;
      views.forEach((v) => {
        sum += v;
      });
      setViewTotalCount(sum);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user, role]);

  const handleSeed = async (includeSamples: boolean) => {
    if (!user || !role) return;
    setSeeding(true);
    setSeedMessage('');
    try {
      const res = await seedInitialDatabase(includeSamples, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setSeedMessage(`Berhasil memuat ${res.seededCount} dokumen awal ke Firestore.`);
      await loadData();
      onDatabaseMutated();
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Gagal inisialisasi database.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePublishDue = async () => {
    if (!user || !role) return;
    setPublishingDue(true);
    setDueMessage('');
    try {
      const res = await publishDueScheduledArticles({
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setDueMessage(
        res.publishedCount > 0
          ? `Berhasil menerbitkan ${res.publishedCount} artikel terjadwal yang jatuh tempo.`
          : 'Tidak ada artikel terjadwal yang jatuh tempo saat ini.'
      );
      await loadData();
      onDatabaseMutated();
    } catch (err) {
      setDueMessage(err instanceof Error ? err.message : 'Gagal menerbitkan artikel terjadwal.');
    } finally {
      setPublishingDue(false);
    }
  };

  const publishedCount = articles.filter((a) => a.status === 'PUBLISHED').length;
  const draftCount = articles.filter((a) => a.status === 'DRAFT').length;
  const pendingCount = articles.filter((a) => a.status === 'PENDING_REVIEW').length;
  const scheduledCount = articles.filter((a) => a.status === 'SCHEDULED').length;
  const dueScheduledArticles = articles.filter((a) => isArticleDueForPublish(a));

  const gaConfigured = Boolean(import.meta.env.VITE_GA_ID);
  const gscConfigured = Boolean(import.meta.env.VITE_GOOGLE_SITE_VERIFICATION);

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Berita', value: articles.length },
          { label: 'Terbit', value: publishedCount },
          { label: 'Draft', value: draftCount },
          { label: 'Menunggu Review', value: pendingCount },
          { label: 'Terjadwal', value: scheduledCount },
          { label: 'Aksi Sosial', value: activities.length },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white border border-slate-200 rounded-md p-4"
          >
            <p className="text-xs text-[#64748B] mb-1">{stat.label}</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#081B3A]">
              {loading ? '—' : stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Scheduled Publishing Action Banner */}
      {can('publish_article') && (dueScheduledArticles.length > 0 || dueMessage) && (
        <div className="bg-amber-50 border border-amber-300 rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 text-xs">
              {dueScheduledArticles.length > 0 && (
                <p className="font-semibold text-amber-950">
                  {dueScheduledArticles.length} artikel terjadwal sudah melewati waktu tayang.
                </p>
              )}
              {dueMessage && <p className="font-medium text-emerald-800">{dueMessage}</p>}
            </div>
          </div>
          {dueScheduledArticles.length > 0 && (
            <button
              type="button"
              disabled={publishingDue}
              onClick={() => void handlePublishDue()}
              className="px-4 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {publishingDue ? 'Menerbitkan...' : 'Terbitkan Jatuh Tempo Sekarang'}
            </button>
          )}
        </div>
      )}

      {/* Analytics & Database Initialization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            Statistik Kunjungan &amp; Integrasi SEO
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 bg-[#F4F5F7] rounded border border-slate-200">
              <p className="text-[#64748B] mb-1">Pembacaan Tercatat (ArticleView)</p>
              <p className="font-mono-tabular text-lg font-bold text-[#081B3A]">
                {viewTotalCount > 0 ? viewTotalCount.toLocaleString('id-ID') : 'Data belum tersedia'}
              </p>
            </div>
            <div className="p-3 bg-[#F4F5F7] rounded border border-slate-200 space-y-1">
              <p className="text-[#64748B]">Integrasi Analitik</p>
              <p className="font-medium text-[#172033]">
                GA4: {gaConfigured ? 'Terhubung' : 'Belum diisi (VITE_GA_ID)'}
              </p>
              <p className="font-medium text-[#172033]">
                GSC: {gscConfigured ? 'Terverifikasi' : 'Belum diisi'}
              </p>
            </div>
          </div>
        </div>

        {can('manage_settings') && (
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#081B3A]" aria-hidden="true" />
              <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
                Inisialisasi Database Firestore (Seed)
              </h2>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Muat kategori awal, tag, halaman kebijakan standar, dan program sosial ke Firestore. Pilih opsi contoh hanya untuk pengujian tampilan awal.
            </p>
            {seedMessage && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
                {seedMessage}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeed(false)}
                className="px-3.5 py-2 bg-[#081B3A] text-white text-xs font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
              >
                {seeding ? 'Memproses...' : 'Muat Struktur Produksi'}
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeed(true)}
                className="px-3.5 py-2 border border-[#081B3A] text-[#081B3A] text-xs font-semibold rounded hover:bg-slate-50 disabled:opacity-60"
              >
                Muat + Konten [CONTOH]
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent Articles & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
              Artikel Terbaru di CMS
            </h2>
            <AppLink href="/admin/berita" className="text-xs font-semibold text-[#081B3A] hover:underline">
              Kelola Semua
            </AppLink>
          </div>
          {articles.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">
              Belum ada artikel tersimpan di Firestore. Klik &ldquo;+ Tulis Berita&rdquo; atau muat data awal di atas.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {articles.slice(0, 6).map((art) => (
                <div key={art.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <AppLink
                      href={`/admin/edit/${art.id}`}
                      className="text-sm font-semibold text-[#172033] hover:text-[#B52335] truncate block"
                    >
                      {art.title}
                    </AppLink>
                    <p className="text-xs text-[#64748B] font-mono-tabular">
                      {art.status} · {art.categoryName} · {formatWibDate(art.updatedAt, { short: true })}
                    </p>
                  </div>
                  {art.status === 'PUBLISHED' && (
                    <AppLink
                      href={`/berita/${art.slug}`}
                      className="text-xs text-[#081B3A] hover:underline shrink-0 inline-flex items-center gap-1"
                    >
                      <span>Buka</span>
                      <ExternalLink className="h-3 w-3" />
                    </AppLink>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
              Aktivitas Admin Terbaru
            </h2>
            {can('view_audit_logs') && (
              <AppLink href="/admin/audit" className="text-xs font-semibold text-[#081B3A] hover:underline">
                Audit Log
              </AppLink>
            )}
          </div>
          {logs.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">
              Belum ada catatan audit.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 text-xs">
              {logs.map((log) => (
                <li key={log.id} className="py-2.5">
                  <p className="font-semibold text-[#172033]">{log.summary}</p>
                  <p className="text-[#64748B] font-mono-tabular mt-0.5">
                    {log.action} · {log.actorEmail}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
