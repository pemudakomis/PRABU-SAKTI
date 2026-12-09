import React, { useEffect, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import {
  isManagerPlaceholderText,
  sanitizeArticleHtmlClient,
  stripManagerPlaceholderHtml,
} from '../../lib/editorialLite';
import { AppLink } from '../../lib/router';
import { useDocumentSeo } from '../../lib/seo';
import { fetchPublicContentPage } from '../../services/publicSecondaryApi';
import { BrandLogo } from '../shared/BrandLogo';
import type { ContentPage, SiteSetting, StaffMember } from '../../types/editorial';

export function StaticContentPage({
  slug,
  staffMembers,
  siteSettings,
}: {
  slug: string;
  staffMembers: StaffMember[];
  siteSettings: SiteSetting;
}) {
  const [page, setPage] = useState<ContentPage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicContentPage(slug)
      .then((res) => {
        if (!active) return;
        setPage(res);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const rawTitle = page ? page.seoTitle || page.title : siteSettings.siteName;
  const resolvedTitle =
    page && !rawTitle.includes(siteSettings.siteName)
      ? `${rawTitle} — ${siteSettings.siteName}`
      : rawTitle;

  useDocumentSeo({
    title: resolvedTitle,
    description: page?.seoDescription || page?.subtitle || siteSettings.description,
    canonicalPath: `/${slug}`,
  });

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-4">
        <div className="h-9 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="h-40 w-full bg-slate-200 rounded animate-pulse" />
      </div>
    );
  }

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-3">
          Halaman Tidak Ditemukan
        </h1>
        <AppLink href="/" className="text-sm font-semibold text-[#081B3A] underline">
          Kembali ke Beranda
        </AppLink>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#475569] mb-5 flex items-center gap-2">
        <AppLink href="/" className="hover:text-[#081B3A]">
          Beranda
        </AppLink>
        <span aria-hidden="true">/</span>
        <span className="text-[#172033] font-medium">{page.title}</span>
      </nav>

      <header className="pb-6 mb-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] mb-2">
            {page.title}
          </h1>
          {page.subtitle && <p className="text-base text-[#475569]">{page.subtitle}</p>}
        </div>
        {slug === 'tentang-kami' && <BrandLogo variant="full" className="shrink-0" />}
      </header>

      <div
        className="editorial-prose"
        dangerouslySetInnerHTML={{
          __html: stripManagerPlaceholderHtml(sanitizeArticleHtmlClient(page.contentHtml)),
        }}
      />

      {slug === 'redaksi' && (
        <section className="mt-10 pt-8 border-t border-slate-200">
          <h2 className="font-editorial text-2xl font-bold text-[#081B3A] mb-4">
            Daftar Pengelola Redaksi
          </h2>
          {(() => {
            const verifiedStaff = staffMembers.filter(
              (member) =>
                !isManagerPlaceholderText(member.name) &&
                !isManagerPlaceholderText(member.roleTitle) &&
                !isManagerPlaceholderText(member.division)
            );
            if (verifiedStaff.length === 0) {
              return (
                <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-5 text-sm text-[#475569]">
                  Susunan pengelola redaksi resmi sedang diperbarui oleh tim admin. Untuk kebutuhan hak jawab, koreksi, atau konfirmasi redaksi, silakan hubungi kami melalui halaman{' '}
                  <AppLink href="/kontak" className="font-semibold text-[#081B3A] underline">
                    Kontak Resmi
                  </AppLink>
                  .
                </div>
              );
            }
            return (
              <div className="border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead className="bg-[#F4F5F7] border-b border-slate-200 text-xs uppercase tracking-wider text-[#475569]">
                    <tr>
                      <th className="px-4 py-3">Nama</th>
                      <th className="px-4 py-3">Jabatan</th>
                      <th className="px-4 py-3">Divisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {verifiedStaff.map((member) => (
                      <tr key={member.id}>
                        <td className="px-4 py-3 font-medium text-[#172033]">{member.name}</td>
                        <td className="px-4 py-3 text-[#475569]">{member.roleTitle}</td>
                        <td className="px-4 py-3 text-[#475569]">{member.division}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </section>
      )}
    </div>
  );
}

export function ContactPage({ siteSettings }: { siteSettings: SiteSetting }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [sentFeedback, setSentFeedback] = useState('');

  useDocumentSeo({
    title: `Kontak Redaksi — ${siteSettings.siteName}`,
    description: 'Hubungi redaksi PRABU SAKTI untuk hak jawab, koreksi berita, atau informasi kegiatan sosial.',
    canonicalPath: '/kontak',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const { contactMessageSchema } = await import('../../lib/validation');
    const parsed = contactMessageSchema.safeParse({
      name,
      email,
      subject,
      message,
      honeypot,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali isian formulir.');
      return;
    }

    setSubmitting(true);
    try {
      const apiRes = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message, honeypot }),
      });
      const isJson = apiRes.headers.get('content-type')?.includes('application/json');
      const body = isJson
        ? ((await apiRes.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            persistedByServer?: boolean;
            emailNotified?: boolean;
          })
        : {};
      if (!apiRes.ok) {
        throw new Error(body.error || 'Pengiriman pesan ditolak sementara.');
      }
      if (!isJson || !body.ok) {
        throw new Error('Layanan validasi kontak mengembalikan respons tidak terduga.');
      }

      if (!body.persistedByServer) {
        const { submitContactMessage } = await import('../../services/firestoreService');
        await submitContactMessage({ name, email, subject, message });
      }

      setSentFeedback(
        body.emailNotified
          ? 'Pesan Anda telah tersimpan di kotak masuk redaksi dan notifikasi email telah diteruskan ke tim pengelola.'
          : 'Pesan Anda telah tersimpan di kotak masuk redaksi untuk ditinjau oleh tim pengelola.'
      );
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] mb-2">
        Kontak Redaksi &amp; Pengaduan
      </h1>
      <p className="text-sm text-[#475569] mb-8 max-w-2xl">
        Gunakan formulir berikut untuk pengajuan hak jawab, koreksi pemberitaan, atau koordinasi program PRABU SAKTI PEDULI. Alamat email internal pengelola tidak diekspos ke publik.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-7 bg-white border border-slate-200 rounded-md p-6">
          {sent ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto mb-3" />
              <h2 className="font-editorial text-xl font-bold text-[#081B3A] mb-2">
                Pesan Tercatat di Redaksi
              </h2>
              <p className="text-sm text-[#475569] mb-5">
                {sentFeedback}
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="px-4 py-2 border border-[#081B3A] text-xs font-semibold text-[#081B3A] rounded"
              >
                Kirim Pesan Lain
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 text-xs text-[#B52335] rounded"
                >
                  {errorMsg}
                </div>
              )}

              {/* Honeypot anti-spam field */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="contact-name" className="block text-xs font-semibold text-[#172033] mb-1">
                  Nama Lengkap
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                />
              </div>

              <div>
                <label htmlFor="contact-email" className="block text-xs font-semibold text-[#172033] mb-1">
                  Alamat Email Balasan
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                />
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-semibold text-[#172033] mb-1">
                  Subjek / Keperluan
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Permohonan Hak Jawab / Informasi Kegiatan"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-semibold text-[#172033] mb-1">
                  Isi Pesan
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Pesan'}</span>
              </button>
            </form>
          )}
        </div>

        <aside className="md:col-span-5 bg-[#F4F5F7] border border-slate-200 rounded-md p-6 space-y-4 text-sm h-fit">
          <h2 className="font-editorial text-lg font-bold text-[#081B3A]">
            Informasi Pengelola
          </h2>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
              Portal &amp; Penerbit
            </p>
            <p className="text-[#172033] mt-0.5">
              {!isManagerPlaceholderText(siteSettings.organizationName) && siteSettings.organizationName
                ? siteSettings.organizationName
                : siteSettings.siteName}
            </p>
          </div>
          {!isManagerPlaceholderText(siteSettings.contactAddress) && siteSettings.contactAddress && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
                Alamat Kantor
              </p>
              <p className="text-[#172033] mt-0.5">{siteSettings.contactAddress}</p>
            </div>
          )}
          {!isManagerPlaceholderText(siteSettings.contactPhone) && siteSettings.contactPhone && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
                Telepon Resmi
              </p>
              <p className="text-[#172033] mt-0.5 font-mono-tabular">{siteSettings.contactPhone}</p>
            </div>
          )}
          <div className="pt-3 border-t border-slate-200 text-xs text-[#475569] leading-relaxed">
            Seluruh surat pembaca, permohonan hak jawab, dan koordinasi program kemanusiaan ditangani langsung melalui kotak masuk resmi redaksi.
          </div>
        </aside>
      </div>
    </div>
  );
}
