import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { mapFirebaseAuthError, useAuth } from '../../context/AuthContext';
import {
  extractUsernameDisplay,
  formatWibDate,
  normalizeSlug,
  resolveLoginEmail,
} from '../../lib/editorial';
import { createStaffFirebaseAccount } from '../../lib/firebase';
import {
  changePasswordSchema,
  createStaffUserSchema,
  siteSettingSchema,
  socialActivityFormSchema,
  socialProgramFormSchema,
} from '../../lib/validation';
import {
  deleteAuthor,
  deleteRedirectRule,
  deleteRoleAssignment,
  deleteSocialProgram,
  deleteStaffMember,
  fetchAdminSocialActivities,
  fetchAllContentPages,
  fetchAuditLogs,
  fetchAuthors,
  fetchContactMessages,
  fetchRedirects,
  fetchRoleAssignments,
  fetchSiteSettings,
  fetchSocialPrograms,
  fetchStaffMembers,
  saveAuthor,
  saveContentPage,
  saveRedirectRule,
  saveRoleAssignment,
  saveSiteSettings,
  saveSocialActivity,
  saveSocialProgram,
  saveStaffMember,
  softDeleteSocialActivity,
  updateContactMessageStatus,
} from '../../services/firestoreService';
import { TiptapEditor } from './TiptapEditor';
import type {
  AuditLog,
  Author,
  ContactMessage,
  ContentPage,
  RedirectRule,
  RoleAssignment,
  SiteSetting,
  SocialActivity,
  SocialProgram,
  SocialStatus,
  StaffMember,
  StaffRole,
} from '../../types/editorial';

export function AdminSocialPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role, can } = useAuth();
  const [programs, setPrograms] = useState<SocialProgram[]>([]);
  const [programsIsFallback, setProgramsIsFallback] = useState(false);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittingProg, setSubmittingProg] = useState(false);
  const [submittingAct, setSubmittingAct] = useState(false);

  // Program form
  const [editingProgId, setEditingProgId] = useState<string | null>(null);
  const [progTitle, setProgTitle] = useState('');
  const [progSlug, setProgSlug] = useState('');
  const [progDesc, setProgDesc] = useState('');

  // Activity form
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [actProgramId, setActProgramId] = useState('');
  const [actTitle, setActTitle] = useState('');
  const [actSlug, setActSlug] = useState('');
  const [actType, setActType] = useState('');
  const [actDate, setActDate] = useState('2026-12-05');
  const [actRegion, setActRegion] = useState('');
  const [actDescHtml, setActDescHtml] = useState('<p>Laporan kegiatan sosial lapangan.</p>');
  const [actSummary, setActSummary] = useState('');
  const [actReportPdfUrl, setActReportPdfUrl] = useState('');
  const [actBeneficiaries, setActBeneficiaries] = useState('');
  const [actBeneficiaryVerified, setActBeneficiaryVerified] = useState(false);
  const [actConsentConfirmed, setActConsentConfirmed] = useState(false);
  const [actCoverUrl, setActCoverUrl] = useState('');
  const [actCoverAlt, setActCoverAlt] = useState('');
  const [actStatus, setActStatus] = useState<SocialStatus>('DRAFT');

  const load = async () => {
    const [progs, acts] = await Promise.all([
      fetchSocialPrograms(),
      fetchAdminSocialActivities(),
    ]);
    setPrograms(progs.items);
    setProgramsIsFallback(progs.isFallback);
    setActivities(acts);
    if (progs.items[0] && !actProgramId) setActProgramId(progs.items[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submittingProg) return;
    setErrorMsg('');
    const parsed = socialProgramFormSchema.safeParse({
      title: progTitle,
      slug: normalizeSlug(progSlug || progTitle),
      description: progDesc,
      active: true,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data program tidak valid.');
      return;
    }
    setSubmittingProg(true);
    try {
      await saveSocialProgram(
        {
          id: editingProgId || `prog-${parsed.data.slug}`,
          title: parsed.data.title,
          slug: parsed.data.slug,
          description: parsed.data.description,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingProgId(null);
      setProgTitle('');
      setProgSlug('');
      setProgDesc('');
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan program sosial.');
    } finally {
      setSubmittingProg(false);
    }
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submittingAct) return;
    setErrorMsg('');

    if (actStatus === 'PUBLISHED' && !actConsentConfirmed) {
      setErrorMsg(
        'PERINGATAN PRIVASI: Centang konfirmasi persetujuan publikasi terdokumentasi sebelum menerbitkan dokumentasi kegiatan sosial.'
      );
      return;
    }

    const parsed = socialActivityFormSchema.safeParse({
      programId: actProgramId,
      title: actTitle,
      slug: normalizeSlug(actSlug || actTitle),
      assistanceType: actType,
      activityDate: actDate,
      region: actRegion,
      descriptionHtml: actDescHtml,
      reportSummary: actSummary,
      reportPdfUrl: actReportPdfUrl,
      beneficiaryCount: actBeneficiaries ? Number(actBeneficiaries) : null,
      beneficiaryVerified: actBeneficiaryVerified,
      publicationConsentConfirmed: actConsentConfirmed,
      coverImageUrl: actCoverUrl,
      coverImageAlt: actCoverAlt,
      status: actStatus,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data kegiatan sosial tidak valid.');
      return;
    }

    const prog = programs.find((p) => p.id === parsed.data.programId);
    if (!prog) {
      setErrorMsg('Program sosial wajib dipilih dan tersimpan di database.');
      return;
    }

    setSubmittingAct(true);
    try {
      if (programsIsFallback) {
        await saveSocialProgram(
          {
            id: prog.id,
            title: prog.title,
            slug: prog.slug,
            description: prog.description,
            coverImageUrl: prog.coverImageUrl,
            coverImageAlt: prog.coverImageAlt,
            active: prog.active,
          },
          { uid: user.uid, email: user.email ?? '', role }
        );
      }
      await saveSocialActivity(
        {
          id: editingActId || `act-${Date.now()}`,
          programId: prog.id,
          programTitle: prog.title,
          title: parsed.data.title,
          slug: parsed.data.slug,
          assistanceType: parsed.data.assistanceType,
          activityDate: parsed.data.activityDate,
          region: parsed.data.region,
          descriptionHtml: parsed.data.descriptionHtml,
          reportSummary: parsed.data.reportSummary,
          reportPdfUrl: parsed.data.reportPdfUrl,
          beneficiaryCount: parsed.data.beneficiaryCount ?? null,
          beneficiaryVerified: parsed.data.beneficiaryVerified,
          publicationConsentConfirmed: parsed.data.publicationConsentConfirmed,
          coverImageUrl: parsed.data.coverImageUrl,
          coverImageAlt: parsed.data.coverImageAlt,
          status: parsed.data.status,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );

      setEditingActId(null);
      setActTitle('');
      setActSlug('');
      setActType('');
      setActRegion('');
      setActSummary('');
      setActReportPdfUrl('');
      setActCoverUrl('');
      setActCoverAlt('');
      setActBeneficiaries('');
      setActBeneficiaryVerified(false);
      setActConsentConfirmed(false);
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan sosial.');
    } finally {
      setSubmittingAct(false);
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Program Form */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-5 h-fit space-y-4">
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            Tambah Program PRABU SAKTI PEDULI
          </h2>
          <form onSubmit={handleSaveProgram} className="space-y-3 text-xs">
            <input
              type="text"
              value={progTitle}
              onChange={(e) => {
                setProgTitle(e.target.value);
                setProgSlug(normalizeSlug(e.target.value));
              }}
              placeholder="Nama program sosial"
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
            <input
              type="text"
              value={progSlug}
              onChange={(e) => setProgSlug(normalizeSlug(e.target.value))}
              placeholder="slug-program"
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
              required
            />
            <textarea
              rows={3}
              value={progDesc}
              onChange={(e) => setProgDesc(e.target.value)}
              placeholder="Deskripsi program..."
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submittingProg}
                className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
              >
                {submittingProg ? 'Menyimpan...' : editingProgId ? 'Perbarui Program' : 'Simpan Program'}
              </button>
              {editingProgId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProgId(null);
                    setProgTitle('');
                    setProgSlug('');
                    setProgDesc('');
                  }}
                  className="px-3 py-2 border border-slate-300 rounded"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          {programs.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <p className="font-semibold text-xs text-[#081B3A]">Daftar Program ({programs.length})</p>
              <ul className="divide-y divide-slate-200 text-xs">
                {programs.map((p) => (
                  <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#172033] truncate">{p.title}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProgId(p.id);
                          setProgTitle(p.title);
                          setProgSlug(p.slug);
                          setProgDesc(p.description);
                        }}
                        className="text-[#081B3A] font-semibold hover:underline"
                      >
                        Edit
                      </button>
                      {can('manage_settings') && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user || !role) return;
                            setErrorMsg('');
                            try {
                              await deleteSocialProgram(p.id, p.title, {
                                uid: user.uid,
                                email: user.email ?? '',
                                role,
                              });
                              await load();
                              onDatabaseMutated();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Gagal menghapus program sosial.'
                              );
                            }
                          }}
                          className="text-[#B52335] font-semibold hover:underline"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Activity Form */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            Catat &amp; Terbitkan Kegiatan Sosial
          </h2>
          <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Aturan Privasi: Dilarang mempublikasikan nama penerima, alamat rumah rinci, atau wajah anak-anak/penerima tanpa persetujuan terdokumentasi.
            </span>
          </div>

          <form onSubmit={handleSaveActivity} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Program sosial"
                value={actProgramId}
                onChange={(e) => setActProgramId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Tanggal kegiatan"
                value={actDate}
                onChange={(e) => setActDate(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded font-mono-tabular"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={actTitle}
                onChange={(e) => {
                  setActTitle(e.target.value);
                  setActSlug(normalizeSlug(e.target.value));
                }}
                placeholder="Judul kegiatan lapangan"
                className="px-3 py-2 border border-slate-300 rounded"
                required
              />
              <input
                type="text"
                value={actSlug}
                onChange={(e) => setActSlug(normalizeSlug(e.target.value))}
                placeholder="slug-kegiatan"
                className="px-3 py-2 border border-slate-300 rounded font-mono-tabular"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={actType}
                onChange={(e) => setActType(e.target.value)}
                placeholder="Jenis bantuan (mis. Paket Sembako)"
                className="px-3 py-2 border border-slate-300 rounded"
                required
              />
              <input
                type="text"
                value={actRegion}
                onChange={(e) => setActRegion(e.target.value)}
                placeholder="Wilayah (level Kecamatan/Kabupaten)"
                className="px-3 py-2 border border-slate-300 rounded"
                required
              />
            </div>

            <TiptapEditor
              valueHtml={actDescHtml}
              onChange={(html) => setActDescHtml(html)}
              placeholder="Deskripsi pelaksanaan kegiatan sosial..."
            />

            <textarea
              rows={2}
              value={actSummary}
              onChange={(e) => setActSummary(e.target.value)}
              placeholder="Ringkasan laporan kegiatan (opsional)"
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={actCoverUrl}
                onChange={(e) => setActCoverUrl(e.target.value)}
                placeholder="URL foto dokumentasi (opsional)"
                className="px-3 py-2 border border-slate-300 rounded"
              />
              <input
                type="text"
                value={actCoverAlt}
                onChange={(e) => setActCoverAlt(e.target.value)}
                placeholder="Alt text foto dokumentasi"
                className="px-3 py-2 border border-slate-300 rounded"
              />
              <input
                type="url"
                value={actReportPdfUrl}
                onChange={(e) => setActReportPdfUrl(e.target.value)}
                placeholder="URL lampiran laporan PDF (opsional)"
                className="px-3 py-2 border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-2">
              <input
                type="number"
                value={actBeneficiaries}
                onChange={(e) => setActBeneficiaries(e.target.value)}
                placeholder="Jumlah penerima (opsional)"
                className="px-3 py-2 border border-slate-300 rounded font-mono-tabular"
              />
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={actBeneficiaryVerified}
                  onChange={(e) => setActBeneficiaryVerified(e.target.checked)}
                />
                <span>Jumlah penerima terverifikasi</span>
              </label>
              <select
                aria-label="Status kegiatan sosial"
                value={actStatus}
                onChange={(e) => setActStatus(e.target.value as SocialStatus)}
                className="px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>

            <label className="flex items-start gap-2 p-3 bg-[#F4F5F7] border border-slate-200 rounded">
              <input
                type="checkbox"
                checked={actConsentConfirmed}
                onChange={(e) => setActConsentConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[#081B3A]">
                Persetujuan publikasi terdokumentasi telah dikonfirmasi dan tidak ada data sensitif/wajah tanpa izin.
              </span>
            </label>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submittingAct}
                className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
              >
                {submittingAct
                  ? 'Menyimpan...'
                  : editingActId
                    ? 'Perbarui Kegiatan Sosial'
                    : 'Simpan Kegiatan Sosial'}
              </button>
              {editingActId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingActId(null);
                    setActTitle('');
                    setActSlug('');
                    setActType('');
                    setActRegion('');
                    setActSummary('');
                    setActReportPdfUrl('');
                    setActCoverUrl('');
                    setActCoverAlt('');
                    setActBeneficiaries('');
                    setActBeneficiaryVerified(false);
                    setActConsentConfirmed(false);
                  }}
                  className="px-3 py-2 border border-slate-300 rounded"
                >
                  Batal Edit
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Existing Activities Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Kegiatan</th>
              <th className="px-4 py-3">Wilayah</th>
              <th className="px-4 py-3">Persetujuan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {activities.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#081B3A]">{a.title}</p>
                  <p className="text-[#64748B] font-mono-tabular">{a.activityDate}</p>
                </td>
                <td className="px-4 py-3">{a.region}</td>
                <td className="px-4 py-3">
                  {a.publicationConsentConfirmed ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Terkonfirmasi</span>
                    </span>
                  ) : (
                    <span className="text-amber-700">Belum</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono-tabular font-semibold">{a.status}</td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingActId(a.id);
                      setActProgramId(a.programId);
                      setActTitle(a.title);
                      setActSlug(a.slug);
                      setActType(a.assistanceType);
                      setActDate(a.activityDate);
                      setActRegion(a.region);
                      setActDescHtml(a.descriptionHtml);
                      setActSummary(a.reportSummary || '');
                      setActReportPdfUrl(a.reportPdfUrl || '');
                      setActCoverUrl(a.coverImageUrl || '');
                      setActCoverAlt(a.coverImageAlt || '');
                      setActBeneficiaries(
                        typeof a.beneficiaryCount === 'number' ? String(a.beneficiaryCount) : ''
                      );
                      setActBeneficiaryVerified(a.beneficiaryVerified);
                      setActConsentConfirmed(a.publicationConsentConfirmed);
                      setActStatus(a.status);
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user || !role) return;
                      setErrorMsg('');
                      try {
                        await softDeleteSocialActivity(a, {
                          uid: user.uid,
                          email: user.email ?? '',
                          role,
                        });
                        await load();
                        onDatabaseMutated();
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Gagal menghapus kegiatan sosial.'
                        );
                      }
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline"
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAuthorsPage() {
  const { user, role, can } = useAuth();
  const [authors, setAuthors] = useState<Author[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setAuthors(await fetchAuthors());
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    const cleanSlug = normalizeSlug(slug || name);
    setSubmitting(true);
    try {
      await saveAuthor(
        {
          id: editingId || `auth-${cleanSlug}`,
          slug: cleanSlug,
          name,
          roleTitle,
          bio,
          userUid: user.uid,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingId(null);
      setName('');
      setSlug('');
      setRoleTitle('');
      setBio('');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data penulis.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            {editingId ? 'Edit Penulis' : 'Tambah Penulis'}
          </h2>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!editingId) setSlug(normalizeSlug(e.target.value));
          }}
          placeholder="Nama penulis"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <input
          type="text"
          value={slug}
          onChange={(e) => setSlug(normalizeSlug(e.target.value))}
          placeholder="slug-penulis"
          className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
          required
        />
        <input
          type="text"
          value={roleTitle}
          onChange={(e) => setRoleTitle(e.target.value)}
          placeholder="Jabatan (mis. Jurnalis Nasional)"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <textarea
          rows={3}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Biografi singkat penulis"
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
          >
            {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Penulis' : 'Simpan Penulis'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setSlug('');
                setRoleTitle('');
                setBio('');
              }}
              className="px-3 py-2 border border-slate-300 rounded"
            >
              Batal
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">Jabatan</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {authors.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-semibold text-[#081B3A]">{a.name}</td>
                <td className="px-4 py-3">{a.roleTitle}</td>
                <td className="px-4 py-3 font-mono-tabular text-[#64748B]">/{a.slug}</td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(a.id);
                      setName(a.name);
                      setSlug(a.slug);
                      setRoleTitle(a.roleTitle);
                      setBio(a.bio || '');
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                  >
                    Edit
                  </button>
                  {can('manage_settings') && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user || !role) return;
                        setErrorMsg('');
                        try {
                          await deleteAuthor(a.id, a.name, {
                            uid: user.uid,
                            email: user.email ?? '',
                            role,
                          });
                          await load();
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Gagal menghapus penulis.'
                          );
                        }
                      }}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}

export function AdminStaffPage() {
  const { user, role } = useAuth();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [division, setDivision] = useState('Meja Redaksi');
  const [orderIndex, setOrderIndex] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setStaff(await fetchStaffMembers(true));
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      await saveStaffMember(
        {
          id: editingId || `staff-${Date.now()}`,
          name,
          roleTitle,
          division,
          orderIndex: Number(orderIndex),
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setEditingId(null);
      setName('');
      setRoleTitle('');
      setDivision('Meja Redaksi');
      setOrderIndex(staff.length + 1);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan personel redaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#B52335]">
          {errorMsg}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
            {editingId ? 'Edit Personel Redaksi' : 'Tambah Personel Susunan Redaksi'}
          </h2>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nama lengkap"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <input
          type="text"
          value={roleTitle}
          onChange={(e) => setRoleTitle(e.target.value)}
          placeholder="Jabatan di redaksi"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <input
          type="text"
          value={division}
          onChange={(e) => setDivision(e.target.value)}
          placeholder="Divisi"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <input
          type="number"
          value={orderIndex}
          onChange={(e) => setOrderIndex(Number(e.target.value))}
          placeholder="Urutan tampil"
          className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
          >
            {submitting ? 'Menyimpan...' : editingId ? 'Perbarui Personel' : 'Simpan Personel'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setRoleTitle('');
                setDivision('Meja Redaksi');
                setOrderIndex(staff.length + 1);
              }}
              className="px-3 py-2 border border-slate-300 rounded"
            >
              Batal
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">Jabatan</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {staff.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-semibold text-[#081B3A]">{m.name}</td>
                <td className="px-4 py-3">{m.roleTitle} ({m.division})</td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setName(m.name);
                      setRoleTitle(m.roleTitle);
                      setDivision(m.division);
                      setOrderIndex(m.orderIndex);
                      setErrorMsg('');
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#081B3A] font-semibold hover:bg-slate-100 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user || !role) return;
                      setErrorMsg('');
                      try {
                        await deleteStaffMember(m.id, {
                          uid: user.uid,
                          email: user.email ?? '',
                          role,
                        });
                        if (editingId === m.id) {
                          setEditingId(null);
                          setName('');
                          setRoleTitle('');
                          setDivision('Meja Redaksi');
                        }
                        await load();
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Gagal menghapus personel redaksi.'
                        );
                      }
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline"
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}

export function AdminContentPagesEditor() {
  const { user, role } = useAuth();
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('tentang-kami');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [savedMsg, setSavedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetchAllContentPages().then((items) => {
      setPages(items);
      const initial = items.find((p) => p.slug === selectedSlug) ?? items[0];
      if (initial) {
        setSelectedSlug(initial.slug);
        setTitle(initial.title);
        setSubtitle(initial.subtitle || '');
        setContentHtml(initial.contentHtml);
      }
    });
  }, []);

  const handleSelect = (slug: string) => {
    setSelectedSlug(slug);
    setSavedMsg('');
    setErrorMsg('');
    const found = pages.find((p) => p.slug === slug);
    if (found) {
      setTitle(found.title);
      setSubtitle(found.subtitle || '');
      setContentHtml(found.contentHtml);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setSavedMsg('');
    setErrorMsg('');
    setSubmitting(true);
    try {
      await saveContentPage(
        {
          slug: selectedSlug,
          title,
          subtitle,
          contentHtml,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setSavedMsg('Halaman statis berhasil diperbarui.');
      setPages(await fetchAllContentPages());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan perubahan halaman.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
      <div className="flex flex-wrap gap-2 pb-3 border-b border-slate-200">
        {pages.map((p) => (
          <button
            key={p.slug}
            type="button"
            onClick={() => handleSelect(p.slug)}
            className={`px-3 py-1.5 text-xs font-semibold rounded border ${
              selectedSlug === p.slug
                ? 'bg-[#081B3A] text-white border-[#081B3A]'
                : 'bg-white text-[#172033] border-slate-300'
            }`}
          >
            /{p.slug}
          </button>
        ))}
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs text-[#B52335] bg-red-50 border border-red-200 p-2.5 rounded">
          {errorMsg}
        </p>
      )}
      {savedMsg && (
        <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 p-2.5 rounded">
          {savedMsg}
        </p>
      )}

      <form onSubmit={handleSave} className="space-y-4 text-xs">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Judul halaman"
          className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-semibold"
          required
        />
        <input
          type="text"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Subjudul"
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
        <TiptapEditor valueHtml={contentHtml} onChange={(html) => setContentHtml(html)} />
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
        >
          {submitting ? 'Menyimpan...' : 'Simpan Perubahan Halaman'}
        </button>
      </form>
    </div>
  );
}

function generateStrongStaffPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pool = letters + digits;
  const pick = (src: string) => src[Math.floor(Math.random() * src.length)];
  const chars = [pick(letters), pick(digits), pick(letters), pick(digits)];
  for (let i = 0; i < 8; i += 1) {
    chars.push(pick(pool));
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

const ROLE_TIER_DESCRIPTIONS: Record<StaffRole, string> = {
  AUTHOR: 'AUTHOR — Menulis draft & ajukan review artikel milik sendiri',
  EDITOR: 'EDITOR — Terbitkan berita, kelola kategori/tag & program sosial',
  PEMIMPIN_REDAKSI: 'PEMIMPIN_REDAKSI — Pimpinan Redaksi (terbit berita, kendali penuh editorial, program sosial & audit log)',
  ADMINISTRATOR: 'ADMINISTRATOR — Kelola pengaturan portal, Pemimpin Redaksi, Editor & Author',
  SUPER_ADMIN: 'SUPER_ADMIN — Kontrol penuh sistem & seluruh tingkatan akun',
};

export function AdminUsersRbacPage() {
  const { user, role, can } = useAuth();
  const [roles, setRoles] = useState<RoleAssignment[]>([]);
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [assignedRole, setAssignedRole] = useState<StaffRole>('AUTHOR');
  const [submitting, setSubmitting] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdNotice, setCreatedNotice] = useState<{
    username: string;
    displayName: string;
    password: string;
    role: StaffRole;
  } | null>(null);

  const load = async () => setRoles(await fetchRoleAssignments());
  useEffect(() => {
    void load();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    setErrorMsg('');
    setCreatedNotice(null);

    const parsed = createStaffUserSchema.safeParse({
      usernameOrEmail,
      displayName,
      password,
      role: assignedRole,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Data pengguna baru belum valid.');
      return;
    }

    if (!can('manage_users', { targetRole: parsed.data.role })) {
      setErrorMsg('Peran Anda tidak diizinkan membuat akun dengan tingkatan tersebut.');
      return;
    }

    const loginEmail = resolveLoginEmail(parsed.data.usernameOrEmail);
    const cleanUsername = extractUsernameDisplay(
      loginEmail,
      parsed.data.usernameOrEmail.includes('@') ? undefined : parsed.data.usernameOrEmail
    );

    setSubmitting(true);
    try {
      const account = await createStaffFirebaseAccount(
        loginEmail,
        parsed.data.password,
        parsed.data.displayName
      );

      await saveRoleAssignment(
        {
          uid: account.uid,
          email: account.email,
          username: cleanUsername,
          displayName: parsed.data.displayName,
          role: parsed.data.role,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );

      setCreatedNotice({
        username: cleanUsername,
        displayName: parsed.data.displayName,
        password: parsed.data.password,
        role: parsed.data.role,
      });

      setUsernameOrEmail('');
      setDisplayName('');
      setPassword('');
      setAssignedRole('AUTHOR');
      await load();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeRoleOrStatus = async (
    target: RoleAssignment,
    nextRole: StaffRole,
    nextActive: boolean
  ) => {
    if (!user || !role) return;
    setErrorMsg('');
    if (target.uid === user.uid) {
      setErrorMsg('Anda tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.');
      return;
    }
    if (!can('manage_users', { targetRole: target.role }) || !can('manage_users', { targetRole: nextRole })) {
      setErrorMsg('Peran Anda tidak memiliki izin untuk mengubah tingkatan akun tersebut.');
      return;
    }
    setUpdatingUid(target.uid);
    try {
      await saveRoleAssignment(
        {
          uid: target.uid,
          email: target.email,
          username: target.username,
          displayName: target.displayName,
          role: nextRole,
          active: nextActive,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      await load();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleDeleteUserAccess = async (target: RoleAssignment) => {
    if (!user || !role || role !== 'SUPER_ADMIN' || target.uid === user.uid) return;
    setErrorMsg('');
    setUpdatingUid(target.uid);
    try {
      await deleteRoleAssignment(target.uid, target.displayName, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setConfirmDeleteUid(null);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus akses pengguna.');
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateUser}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3.5 text-xs h-fit"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <UserPlus className="h-4 w-4 text-[#081B3A]" aria-hidden="true" />
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
              Tambah Pengguna &amp; Tingkatan Akses
            </h2>
          </div>

          {errorMsg && (
            <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
              {errorMsg}
            </div>
          )}

          {createdNotice && (
            <div
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded space-y-1"
            >
              <p className="font-bold">Akun Staf Berhasil Dibuat ({createdNotice.role})</p>
              <p>
                Nama: <span className="font-semibold">{createdNotice.displayName}</span>
              </p>
              <p className="font-mono-tabular">
                Username/Login: <strong>{createdNotice.username}</strong>
              </p>
              <p className="font-mono-tabular">
                Password Awal: <strong>{createdNotice.password}</strong>
              </p>
              <p className="text-[11px] text-emerald-700 pt-1">
                Catat kredensial ini sekarang karena password tidak disimpan dalam bentuk teks terbuka di database.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="staff-username" className="block font-semibold text-[#081B3A] mb-1">
              Username atau Email
            </label>
            <input
              id="staff-username"
              type="text"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              placeholder="mis. redaktur.ekonomi atau nama@prabusakti.id"
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
          </div>

          <div>
            <label htmlFor="staff-display-name" className="block font-semibold text-[#081B3A] mb-1">
              Nama Lengkap
            </label>
            <input
              id="staff-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nama pengelola / jurnalis"
              className="w-full px-3 py-2 border border-slate-300 rounded"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="staff-password" className="font-semibold text-[#081B3A]">
                Password Awal
              </label>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateStrongStaffPassword());
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#081B3A] hover:underline"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Buat Password Acak</span>
              </button>
            </div>
            <div className="relative">
              <input
                id="staff-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 karakter (huruf & angka)"
                className="w-full px-3 py-2 pr-9 border border-slate-300 rounded font-mono-tabular"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute inset-y-0 right-0 px-2.5 text-slate-500 hover:text-[#081B3A]"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="staff-role" className="block font-semibold text-[#081B3A] mb-1">
              Tingkatan Peran (RBAC)
            </label>
            <select
              id="staff-role"
              aria-label="Tingkatan Peran RBAC"
              value={assignedRole}
              onChange={(e) => setAssignedRole(e.target.value as StaffRole)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              <option value="AUTHOR">AUTHOR — Penulis Berita (Draft &amp; Review)</option>
              <option value="EDITOR">EDITOR — Redaktur (Terbit Berita, Rubrik &amp; Sosial)</option>
              <option value="PEMIMPIN_REDAKSI">PEMIMPIN_REDAKSI — Pimpinan Redaksi (Editorial &amp; Audit)</option>
              {role === 'SUPER_ADMIN' && (
                <>
                  <option value="ADMINISTRATOR">ADMINISTRATOR — Pengelola Portal &amp; Staf</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN — Kontrol Penuh Sistem</option>
                </>
              )}
            </select>
            <p className="text-[11px] text-[#64748B] mt-1">
              {ROLE_TIER_DESCRIPTIONS[assignedRole]}
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full px-4 py-2.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
          >
            {submitting ? 'Membuat Akun Staf...' : 'Buat Akun & Simpan Peran'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F5F7] flex items-center justify-between">
            <h3 className="font-sans-ui text-xs font-bold uppercase tracking-wider text-[#081B3A]">
              Daftar Pengguna Terdaftar ({roles.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Tingkatan</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {roles.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-[#64748B]">
                      Belum ada pengguna tambahan terdaftar.
                    </td>
                  </tr>
                ) : (
                  roles.map((r) => {
                    const isSelf = r.uid === user?.uid;
                    const canManageTarget = !isSelf && can('manage_users', { targetRole: r.role });
                    const loginDisplay = r.username || extractUsernameDisplay(r.email);
                    return (
                      <tr key={r.uid}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#081B3A]">
                            {r.displayName}{' '}
                            {isSelf && (
                              <span className="ml-1 text-[10px] font-mono-tabular px-1.5 py-0.5 bg-[#C8A45D]/20 text-[#081B3A] rounded">
                                Anda
                              </span>
                            )}
                          </p>
                          <p className="text-[#64748B] font-mono-tabular">{loginDisplay}</p>
                        </td>
                        <td className="px-4 py-3">
                          {canManageTarget ? (
                            <select
                              aria-label={`Ubah peran ${r.displayName}`}
                              disabled={updatingUid === r.uid}
                              value={r.role}
                              onChange={(e) =>
                                void handleChangeRoleOrStatus(
                                  r,
                                  e.target.value as StaffRole,
                                  r.active
                                )
                              }
                              className="px-2 py-1 border border-slate-300 rounded bg-white font-mono-tabular text-xs"
                            >
                              <option value="AUTHOR">AUTHOR</option>
                              <option value="EDITOR">EDITOR</option>
                              <option value="PEMIMPIN_REDAKSI">PEMIMPIN_REDAKSI</option>
                              {role === 'SUPER_ADMIN' && (
                                <>
                                  <option value="ADMINISTRATOR">ADMINISTRATOR</option>
                                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                                </>
                              )}
                            </select>
                          ) : (
                            <span className="font-mono-tabular font-semibold text-[#081B3A]">
                              {r.role}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManageTarget ? (
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={updatingUid === r.uid}
                                onClick={() =>
                                  void handleChangeRoleOrStatus(r, r.role, !r.active)
                                }
                                className={`min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 rounded text-[11px] font-semibold border transition-colors ${
                                  r.active
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-red-50 hover:text-[#B52335] hover:border-red-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-emerald-50 hover:text-emerald-800'
                                }`}
                              >
                                {r.active ? 'Aktif' : 'Nonaktif'}
                              </button>
                              {role === 'SUPER_ADMIN' &&
                                (confirmDeleteUid === r.uid ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={updatingUid === r.uid}
                                      onClick={() => void handleDeleteUserAccess(r)}
                                      className="min-h-[36px] sm:min-h-0 px-2 py-1 rounded bg-[#B52335] text-white text-[11px] font-semibold disabled:opacity-60"
                                    >
                                      Yakin Hapus
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUid(null)}
                                      className="min-h-[36px] sm:min-h-0 px-2 py-1 border border-slate-300 rounded text-[11px]"
                                    >
                                      Batal
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={updatingUid === r.uid}
                                    onClick={() => setConfirmDeleteUid(r.uid)}
                                    className="min-h-[36px] sm:min-h-0 px-2 py-1 rounded text-[11px] font-semibold text-[#B52335] hover:bg-red-50 hover:underline disabled:opacity-60"
                                  >
                                    Hapus
                                  </button>
                                ))}
                            </div>
                          ) : (
                            <span
                              className={`text-[11px] font-semibold ${
                                r.active ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {r.active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSeoRedirectsPage() {
  const { user, role } = useAuth();
  const [redirects, setRedirects] = useState<RedirectRule[]>([]);
  const [fromSlug, setFromSlug] = useState('');
  const [toSlug, setToSlug] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setRedirects(await fetchRedirects());
  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      await saveRedirectRule(fromSlug, toSlug, {
        uid: user.uid,
        email: user.email ?? '',
        role,
      });
      setFromSlug('');
      setToSlug('');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah redirect.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-md p-5 text-xs space-y-2">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Endpoint SEO Teknis Aktif
        </h2>
        <div className="flex flex-wrap gap-4 font-mono-tabular">
          <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /sitemap.xml
          </a>
          <a href="/news-sitemap.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /news-sitemap.xml (48 jam)
          </a>
          <a href="/robots.txt" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /robots.txt
          </a>
          <a href="/feed.xml" target="_blank" rel="noreferrer" className="text-[#081B3A] underline">
            /feed.xml (RSS)
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
        >
          <h3 className="font-sans-ui text-sm font-bold text-[#081B3A]">Tambah Redirect 301</h3>
          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
              {errorMsg}
            </div>
          )}
          <input
            type="text"
            value={fromSlug}
            onChange={(e) => setFromSlug(e.target.value)}
            placeholder="slug-lama"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
            required
          />
          <input
            type="text"
            value={toSlug}
            onChange={(e) => setToSlug(e.target.value)}
            placeholder="slug-baru"
            className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
            required
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Redirect 301'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Slug Lama</th>
                <th className="px-4 py-3">Tujuan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {redirects.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono-tabular">/berita/{r.fromSlug}</td>
                  <td className="px-4 py-3 font-mono-tabular text-[#081B3A]">/berita/{r.toSlug}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user || !role) return;
                        await deleteRedirectRule(r.id, {
                          uid: user.uid,
                          email: user.email ?? '',
                          role,
                        });
                        await load();
                      }}
                      className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role } = useAuth();
  const [form, setForm] = useState<SiteSetting | null>(null);
  const [savedMsg, setSavedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetchSiteSettings().then(setForm);
  }, []);

  if (!form) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || submitting) return;
    setErrorMsg('');
    setSavedMsg('');
    const parsed = siteSettingSchema.safeParse(form);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali isian pengaturan situs.');
      return;
    }
    setSubmitting(true);
    try {
      await saveSiteSettings(
        { id: 'global', ...parsed.data },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setSavedMsg('Pengaturan global berhasil disimpan.');
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan situs.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white border border-slate-200 rounded-md p-6 max-w-2xl space-y-4 text-xs"
    >
      <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
        Pengaturan Identitas Situs
      </h2>
      {errorMsg && (
        <p role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
          {errorMsg}
        </p>
      )}
      {savedMsg && (
        <p className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded">
          {savedMsg}
        </p>
      )}
      <div>
        <label className="block font-semibold mb-1">Nama Situs</label>
        <input
          type="text"
          value={form.siteName}
          onChange={(e) => setForm({ ...form, siteName: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Tagline Topbar</label>
        <input
          type="text"
          value={form.tagline}
          onChange={(e) => setForm({ ...form, tagline: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Deskripsi Portal</label>
        <textarea
          rows={2}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Nama Badan Hukum / Organisasi</label>
        <input
          type="text"
          value={form.organizationName || ''}
          onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Alamat Kantor</label>
        <input
          type="text"
          value={form.contactAddress || ''}
          onChange={(e) => setForm({ ...form, contactAddress: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Telepon Resmi</label>
        <input
          type="text"
          value={form.contactPhone || ''}
          onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
        />
      </div>
      <div>
        <label className="block font-semibold mb-1">Teks Copyright Footer</label>
        <input
          type="text"
          value={form.copyrightText}
          onChange={(e) => setForm({ ...form, copyrightText: e.target.value })}
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.breakingBannerEnabled}
          onChange={(e) => setForm({ ...form, breakingBannerEnabled: e.target.checked })}
        />
        <span>Aktifkan news ticker otomatis berita terbaru &amp; Breaking News</span>
      </label>
      <button
        type="submit"
        disabled={submitting}
        className="px-5 py-2.5 bg-[#081B3A] text-white font-semibold rounded disabled:opacity-60"
      >
        {submitting ? 'Menyimpan...' : 'Simpan Pengaturan'}
      </button>
    </form>
  );
}

export function AdminMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const load = async () => setMessages(await fetchContactMessages());
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
          <tr>
            <th className="px-4 py-3">Pengirim</th>
            <th className="px-4 py-3">Subjek &amp; Pesan</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {messages.length === 0 ? (
            <tr>
              <td colSpan={3} className="px-4 py-8 text-center text-[#64748B]">
                Belum ada pesan masuk.
              </td>
            </tr>
          ) : (
            messages.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 align-top">
                  <p className="font-semibold text-[#081B3A]">{m.name}</p>
                  <p className="text-[#64748B] font-mono-tabular">{m.email}</p>
                </td>
                <td className="px-4 py-3 align-top max-w-md">
                  <p className="font-semibold text-[#172033]">{m.subject}</p>
                  <p className="text-[#64748B] mt-1">{m.message}</p>
                </td>
                <td className="px-4 py-3 align-top">
                  <select
                    aria-label="Status pesan"
                    value={m.status}
                    onChange={async (e) => {
                      await updateContactMessageStatus(
                        m.id,
                        e.target.value as ContactMessage['status']
                      );
                      await load();
                    }}
                    className="px-2 py-1 border border-slate-300 rounded bg-white"
                  >
                    <option value="NEW">NEW</option>
                    <option value="READ">READ</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  useEffect(() => {
    fetchAuditLogs().then(setLogs);
  }, []);

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
          <tr>
            <th className="px-4 py-3">Waktu (WIB)</th>
            <th className="px-4 py-3">Aktor</th>
            <th className="px-4 py-3">Aksi</th>
            <th className="px-4 py-3">Ringkasan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {logs.map((log) => (
            <tr key={log.id}>
              <td className="px-4 py-3 font-mono-tabular whitespace-nowrap text-[#64748B]">
                {formatWibDate(log.createdAt, { includeTime: true })}
              </td>
              <td className="px-4 py-3">
                <span className="font-medium text-[#081B3A]">{log.actorEmail}</span>
                <span className="block text-[11px] font-mono-tabular text-[#64748B]">
                  {log.actorRole}
                </span>
              </td>
              <td className="px-4 py-3 font-mono-tabular font-semibold">{log.action}</td>
              <td className="px-4 py-3 text-[#172033]">{log.summary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminAccountSecurityPage() {
  const { user, role, displayLoginIdentifier, changeOwnPassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Periksa kembali formulir password.');
      return;
    }

    setLoading(true);
    try {
      await changeOwnPassword(parsed.data.currentPassword, parsed.data.newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Password akun Anda berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit">
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">Profil Sesi Aktif</h2>
        <div className="space-y-2 pt-1">
          <div>
            <p className="text-[#64748B]">Nama Tampilan</p>
            <p className="font-semibold text-[#081B3A] text-sm">
              {user?.displayName || 'Pengelola Redaksi'}
            </p>
          </div>
          <div>
            <p className="text-[#64748B]">Username / Email Login</p>
            <p className="font-mono-tabular font-semibold text-[#081B3A]">
              {displayLoginIdentifier || user?.email}
            </p>
          </div>
          <div>
            <p className="text-[#64748B]">Tingkatan Peran</p>
            <p className="inline-block mt-0.5 px-2 py-0.5 rounded bg-[#081B3A] text-[#C8A45D] font-mono-tabular font-bold">
              {role}
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-md p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#081B3A]" aria-hidden="true" />
            <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">Ubah Password Akun</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="min-h-[36px] sm:min-h-0 px-2 py-1.5 sm:px-0 sm:py-0 text-xs sm:text-[11px] font-medium text-[#081B3A] hover:underline inline-flex items-center gap-1"
          >
            {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{showPasswords ? 'Sembunyikan' : 'Tampilkan'}</span>
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div role="status" className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded">
            {successMsg}
          </div>
        )}

        <div>
          <label htmlFor="pw-current" className="block font-semibold text-[#081B3A] mb-1">
            Password Saat Ini
          </label>
          <input
            id="pw-current"
            type={showPasswords ? 'text' : 'password'}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <div>
          <label htmlFor="pw-new" className="block font-semibold text-[#081B3A] mb-1">
            Password Baru (min. 8 karakter, huruf &amp; angka)
          </label>
          <input
            id="pw-new"
            type={showPasswords ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <div>
          <label htmlFor="pw-confirm" className="block font-semibold text-[#081B3A] mb-1">
            Konfirmasi Password Baru
          </label>
          <input
            id="pw-confirm"
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            required
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57] disabled:opacity-60"
        >
          {loading ? 'Memperbarui Password...' : 'Simpan Password Baru'}
        </button>
      </form>
    </div>
  );
}

