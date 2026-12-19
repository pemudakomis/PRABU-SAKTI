import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, FileText, HeartHandshake, MapPin, ShieldCheck } from 'lucide-react';
import { formatWibDate, sanitizeArticleHtmlClient } from '../../lib/editorialLite';
import { AppLink } from '../../lib/router';
import { useDocumentSeo } from '../../lib/seo';
import { fetchPublicSocialActivityBySlug } from '../../services/publicSecondaryApi';
import { SafeImage } from '../shared/SafeImage';
import type { SiteSetting, SocialActivity, SocialProgram } from '../../types/editorial';

export function SocialListPage({
  programs,
  activities,
  siteSettings,
}: {
  programs: SocialProgram[];
  activities: SocialActivity[];
  siteSettings: SiteSetting;
}) {
  const [selectedProgram, setSelectedProgram] = useState<string>('ALL');
  const [regionFilter, setRegionFilter] = useState<string>('');

  useDocumentSeo({
    title: `PRABU SAKTI PEDULI — Publikasi Aksi Sosial | ${siteSettings.siteName}`,
    description:
      'Dokumentasi kegiatan sosial, penyaluran bantuan kemanusiaan, dan laporan program PRABU SAKTI PEDULI.',
    canonicalPath: '/sosial',
  });

  const filtered = useMemo(() => {
    return activities.filter((act) => {
      if (selectedProgram !== 'ALL' && act.programId !== selectedProgram) return false;
      if (
        regionFilter.trim() &&
        !act.region.toLowerCase().includes(regionFilter.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [activities, selectedProgram, regionFilter]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <header className="pb-8 mb-8 border-b border-slate-200">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B52335] mb-2">
          <HeartHandshake className="h-4 w-4" aria-hidden="true" />
          <span>Publikasi Kegiatan Organisasi · Terpisah dari Berita Redaksi</span>
        </div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] mb-3">
          PRABU SAKTI PEDULI
        </h1>
        <p className="text-base text-[#475569] max-w-3xl leading-relaxed">
          Laporan penyaluran bantuan, kegiatan kemanusiaan, dan dokumentasi lapangan. Seluruh publikasi telah melalui konfirmasi persetujuan dan menjaga privasi wilayah serta penerima manfaat.
        </p>
      </header>

      {/* Programs Overview */}
      {programs.length > 0 && (
        <section className="mb-10">
          <h2 className="font-editorial text-xl font-bold text-[#081B3A] mb-4">
            Daftar Program Sosial
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {programs.map((prog) => (
              <div
                key={prog.id}
                className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 flex flex-col justify-between"
              >
                <div>
                  <h3 className="font-editorial text-lg font-bold text-[#081B3A] mb-2">
                    {prog.title}
                  </h3>
                  <p className="text-sm text-[#172033]/85 leading-relaxed mb-4">
                    {prog.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedProgram((cur) => (cur === prog.id ? 'ALL' : prog.id))
                  }
                  className="self-start text-xs font-semibold text-[#081B3A] underline underline-offset-4 hover:text-[#B52335]"
                >
                  {selectedProgram === prog.id
                    ? 'Tampilkan Semua Program'
                    : 'Saring Kegiatan Program Ini'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 mb-8 items-stretch sm:items-center justify-between bg-white border border-slate-200 rounded-md p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedProgram('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded border ${
              selectedProgram === 'ALL'
                ? 'bg-[#081B3A] text-white border-[#081B3A]'
                : 'bg-white text-[#172033] border-slate-300'
            }`}
          >
            Semua Program
          </button>
          {programs.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedProgram(p.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded border ${
                selectedProgram === p.id
                  ? 'bg-[#081B3A] text-white border-[#081B3A]'
                  : 'bg-white text-[#172033] border-slate-300'
              }`}
            >
              {p.title.replace('PRABU SAKTI PEDULI — ', '')}
            </button>
          ))}
        </div>
        <div className="sm:w-64">
          <label htmlFor="region-filter" className="sr-only">
            Cari wilayah kecamatan/kabupaten
          </label>
          <input
            id="region-filter"
            type="search"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            placeholder="Filter wilayah (kecamatan/kab)..."
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
          />
        </div>
      </div>

      {/* Activities Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-10 text-center text-sm text-[#475569]">
          Belum ada laporan kegiatan sosial yang sesuai dengan filter tersebut.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((act) => (
            <article
              key={act.id}
              className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col"
            >
              <AppLink href={`/sosial/${act.slug}`} className="block">
                <SafeImage
                  src={act.coverImageUrl}
                  alt={act.coverImageAlt || act.title}
                  fallbackTitle={act.title}
                  aspectClass="aspect-[4/3]"
                />
              </AppLink>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#B52335] mb-1.5">
                    {act.assistanceType}
                  </p>
                  <h2 className="font-editorial text-lg font-bold text-[#081B3A] leading-snug mb-3">
                    <AppLink href={`/sosial/${act.slug}`} className="hover:text-[#B52335]">
                      {act.title}
                    </AppLink>
                  </h2>
                  <div className="space-y-1.5 text-xs text-[#475569] mb-4">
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
                    <span className="text-[#475569]">Arsip Lapangan</span>
                  )}
                  <AppLink
                    href={`/sosial/${act.slug}`}
                    className="font-semibold text-[#081B3A] hover:underline"
                  >
                    Baca Laporan
                  </AppLink>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function SocialDetailPage({
  slug,
  allActivities,
  siteSettings,
}: {
  slug: string;
  allActivities: SocialActivity[];
  siteSettings: SiteSetting;
}) {
  const [activity, setActivity] = useState<SocialActivity | null>(null);
  const [loading, setLoading] = useState(true);
  const allActivitiesRef = useRef(allActivities);
  allActivitiesRef.current = allActivities;

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicSocialActivityBySlug(slug)
      .then((res) => {
        if (!active) return;
        setActivity(res);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setActivity(allActivitiesRef.current.find((a) => a.slug === slug) ?? null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useDocumentSeo({
    title: activity
      ? `${activity.title} — PRABU SAKTI PEDULI`
      : `Laporan Sosial Tidak Ditemukan — ${siteSettings.siteName}`,
    description:
      activity?.reportSummary ||
      'Dokumentasi kegiatan sosial PRABU SAKTI PEDULI.',
    canonicalPath: `/sosial/${slug}`,
    ogImage: activity?.coverImageUrl,
    noindex: !activity,
  });

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="h-8 w-3/4 bg-slate-200 rounded animate-pulse mb-4" />
        <div className="aspect-[16/9] bg-slate-200 rounded animate-pulse" />
      </div>
    );
  }

  if (!activity) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-3">
          Laporan Kegiatan Tidak Ditemukan
        </h1>
        <p className="text-sm text-[#475569] mb-6">
          Laporan ini tidak tersedia atau belum memiliki persetujuan publikasi.
        </p>
        <AppLink
          href="/sosial"
          className="inline-block px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded"
        >
          Kembali ke PRABU SAKTI PEDULI
        </AppLink>
      </div>
    );
  }

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#475569] mb-5 flex items-center gap-2">
        <AppLink href="/" className="hover:text-[#081B3A]">
          Beranda
        </AppLink>
        <span aria-hidden="true">/</span>
        <AppLink href="/sosial" className="hover:text-[#081B3A]">
          PRABU SAKTI PEDULI
        </AppLink>
        <span aria-hidden="true">/</span>
        <span className="text-[#172033] truncate">{activity.title}</span>
      </nav>

      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B52335] mb-2">
          Rilis Organisasi · {activity.programTitle}
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] leading-tight mb-4">
          {activity.title}
        </h1>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#F4F5F7] border border-slate-200 rounded-md p-4 text-xs">
          <div>
            <dt className="text-[#475569] mb-0.5">Jenis Bantuan</dt>
            <dd className="font-semibold text-[#081B3A]">{activity.assistanceType}</dd>
          </div>
          <div>
            <dt className="text-[#475569] mb-0.5">Wilayah Pelaksanaan</dt>
            <dd className="font-semibold text-[#081B3A]">{activity.region}</dd>
          </div>
          <div>
            <dt className="text-[#475569] mb-0.5">Tanggal Kegiatan</dt>
            <dd className="font-mono-tabular font-semibold text-[#081B3A]">
              {formatWibDate(activity.activityDate)}
            </dd>
          </div>
        </dl>
      </header>

      {activity.coverImageUrl && (
        <figure className="mb-8">
          <SafeImage
            src={activity.coverImageUrl}
            alt={activity.coverImageAlt || activity.title}
            fallbackTitle={activity.title}
            aspectClass="aspect-[16/9]"
            containerClassName="rounded-md border border-slate-200"
            priority
          />
        </figure>
      )}

      <div
        className="editorial-prose"
        dangerouslySetInnerHTML={{ __html: sanitizeArticleHtmlClient(activity.descriptionHtml) }}
      />

      {activity.reportSummary && (
        <section className="mt-8 bg-[#F4F5F7] border border-slate-200 rounded-md p-5">
          <h2 className="font-editorial text-lg font-bold text-[#081B3A] mb-2">
            Ringkasan Laporan Kegiatan
          </h2>
          <p className="text-sm text-[#172033] leading-relaxed mb-3">
            {activity.reportSummary}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-300 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#081B3A] font-medium">
              <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Persetujuan publikasi terdokumentasi terverifikasi</span>
            </span>
            {activity.beneficiaryVerified && typeof activity.beneficiaryCount === 'number' && (
              <span className="font-mono-tabular font-semibold text-[#081B3A]">
                Jumlah Penerima Terverifikasi: {activity.beneficiaryCount.toLocaleString('id-ID')}
              </span>
            )}
          </div>
          {activity.reportPdfUrl && (
            <a
              href={activity.reportPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#081B3A] underline"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh Lampiran Laporan (PDF)</span>
            </a>
          )}
        </section>
      )}
    </article>
  );
}
