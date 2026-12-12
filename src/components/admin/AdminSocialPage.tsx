import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getWibDateKey, normalizeSlug } from '../../lib/editorial';
import { socialActivityFormSchema, socialProgramFormSchema } from '../../lib/validation';
import {
  deleteSocialProgram,
  fetchAdminSocialActivities,
  fetchSocialPrograms,
  saveSocialActivity,
  saveSocialProgram,
  softDeleteSocialActivity,
} from '../../services/firestoreService';
import { AdminPaginationBar } from './AdminPaginationBar';
import { TiptapEditor } from './TiptapEditor';
import type { SocialActivity, SocialProgram, SocialStatus } from '../../types/editorial';

export function AdminSocialPage({ onDatabaseMutated }: { onDatabaseMutated: () => void }) {
  const { user, role, can } = useAuth();
  const [programs, setPrograms] = useState<SocialProgram[]>([]);
  const [programsIsFallback, setProgramsIsFallback] = useState(false);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittingProg, setSubmittingProg] = useState(false);
  const [submittingAct, setSubmittingAct] = useState(false);
  const [deletingProgId, setDeletingProgId] = useState<string | null>(null);
  const [deletingActId, setDeletingActId] = useState<string | null>(null);
  const [actPage, setActPage] = useState(1);

  const [editingProgId, setEditingProgId] = useState<string | null>(null);
  const [progTitle, setProgTitle] = useState('');
  const [progSlug, setProgSlug] = useState('');
  const [progDesc, setProgDesc] = useState('');

  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [actProgramId, setActProgramId] = useState('');
  const [actTitle, setActTitle] = useState('');
  const [actSlug, setActSlug] = useState('');
  const [actType, setActType] = useState('');
  const [actDate, setActDate] = useState(() => getWibDateKey());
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
      setActDate(getWibDateKey());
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
                          disabled={deletingProgId === p.id}
                          onClick={async () => {
                            if (!user || !role || deletingProgId) return;
                            setErrorMsg('');
                            setDeletingProgId(p.id);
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
                            } finally {
                              setDeletingProgId(null);
                            }
                          }}
                          className="text-[#B52335] font-semibold hover:underline disabled:opacity-60"
                        >
                          {deletingProgId === p.id ? 'Menghapus...' : 'Hapus'}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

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
                    setActDate(getWibDateKey());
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

      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#475569]">
            <tr>
              <th className="px-4 py-3">Kegiatan</th>
              <th className="px-4 py-3">Wilayah</th>
              <th className="px-4 py-3">Persetujuan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {activities.slice((actPage - 1) * 20, actPage * 20).map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#081B3A]">{a.title}</p>
                  <p className="text-[#475569] font-mono-tabular">{a.activityDate}</p>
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
                    disabled={deletingActId === a.id}
                    onClick={async () => {
                      if (!user || !role || deletingActId) return;
                      setErrorMsg('');
                      setDeletingActId(a.id);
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
                      } finally {
                        setDeletingActId(null);
                      }
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-1.5 sm:py-0.5 rounded text-[#B52335] font-semibold hover:bg-red-50 hover:underline disabled:opacity-60"
                  >
                    {deletingActId === a.id ? 'Menghapus...' : 'Hapus'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <AdminPaginationBar
          totalItems={activities.length}
          pageSize={20}
          currentPage={actPage}
          onPageChange={setActPage}
        />
      </div>
    </div>
  );
}
