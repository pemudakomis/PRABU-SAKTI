import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatWibDate, normalizeSlug } from '../../lib/editorial';
import {
  siteSettingSchema,
  socialActivityFormSchema,
  socialProgramFormSchema,
} from '../../lib/validation';
import {
  deleteRedirectRule,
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
  const { user, role } = useAuth();
  const [programs, setPrograms] = useState<SocialProgram[]>([]);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  // Program form
  const [progTitle, setProgTitle] = useState('');
  const [progSlug, setProgSlug] = useState('');
  const [progDesc, setProgDesc] = useState('');

  // Activity form
  const [actProgramId, setActProgramId] = useState('');
  const [actTitle, setActTitle] = useState('');
  const [actSlug, setActSlug] = useState('');
  const [actType, setActType] = useState('');
  const [actDate, setActDate] = useState('2026-12-05');
  const [actRegion, setActRegion] = useState('');
  const [actDescHtml, setActDescHtml] = useState('<p>Laporan kegiatan sosial lapangan.</p>');
  const [actSummary, setActSummary] = useState('');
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
    setActivities(acts);
    if (progs.items[0] && !actProgramId) setActProgramId(progs.items[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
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
    await saveSocialProgram(
      {
        id: `prog-${parsed.data.slug}`,
        title: parsed.data.title,
        slug: parsed.data.slug,
        description: parsed.data.description,
        active: true,
      },
      { uid: user.uid, email: user.email ?? '', role }
    );
    setProgTitle('');
    setProgSlug('');
    setProgDesc('');
    await load();
    onDatabaseMutated();
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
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

    try {
      await saveSocialActivity(
        {
          id: `act-${Date.now()}`,
          programId: prog.id,
          programTitle: prog.title,
          title: parsed.data.title,
          slug: parsed.data.slug,
          assistanceType: parsed.data.assistanceType,
          activityDate: parsed.data.activityDate,
          region: parsed.data.region,
          descriptionHtml: parsed.data.descriptionHtml,
          reportSummary: parsed.data.reportSummary,
          beneficiaryCount: parsed.data.beneficiaryCount ?? null,
          beneficiaryVerified: parsed.data.beneficiaryVerified,
          publicationConsentConfirmed: parsed.data.publicationConsentConfirmed,
          coverImageUrl: parsed.data.coverImageUrl,
          coverImageAlt: parsed.data.coverImageAlt,
          status: parsed.data.status,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );

      setActTitle('');
      setActSlug('');
      setActType('');
      setActRegion('');
      setActSummary('');
      setActBeneficiaries('');
      setActBeneficiaryVerified(false);
      setActConsentConfirmed(false);
      await load();
      onDatabaseMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan sosial.');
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
            <button
              type="submit"
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded"
            >
              Simpan Program
            </button>
          </form>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

            <button
              type="submit"
              className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded"
            >
              Simpan Kegiatan Sosial
            </button>
          </form>
        </div>
      </div>

      {/* Existing Activities Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Kegiatan</th>
              <th className="px-4 py-3">Wilayah</th>
              <th className="px-4 py-3">Persetujuan</th>
              <th className="px-4 py-3">Status</th>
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAuthorsPage() {
  const { user, role } = useAuth();
  const [authors, setAuthors] = useState<Author[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [bio, setBio] = useState('');

  const load = async () => setAuthors(await fetchAuthors());
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    const cleanSlug = normalizeSlug(slug || name);
    await saveAuthor(
      {
        id: `auth-${cleanSlug}`,
        slug: cleanSlug,
        name,
        roleTitle,
        bio,
        userUid: user.uid,
        active: true,
      },
      { uid: user.uid, email: user.email ?? '', role }
    );
    setName('');
    setSlug('');
    setRoleTitle('');
    setBio('');
    await load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
      >
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">Tambah Penulis</h2>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSlug(normalizeSlug(e.target.value));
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
        <button type="submit" className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded">
          Simpan Penulis
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">Jabatan</th>
              <th className="px-4 py-3">Slug</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {authors.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-semibold text-[#081B3A]">{a.name}</td>
                <td className="px-4 py-3">{a.roleTitle}</td>
                <td className="px-4 py-3 font-mono-tabular text-[#64748B]">/{a.slug}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminStaffPage() {
  const { user, role } = useAuth();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [division, setDivision] = useState('Meja Redaksi');
  const [orderIndex, setOrderIndex] = useState(1);

  const load = async () => setStaff(await fetchStaffMembers(true));
  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    await saveStaffMember(
      {
        id: `staff-${Date.now()}`,
        name,
        roleTitle,
        division,
        orderIndex: Number(orderIndex),
        active: true,
      },
      { uid: user.uid, email: user.email ?? '', role }
    );
    setName('');
    setRoleTitle('');
    await load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
      >
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Tambah Personel Susunan Redaksi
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
        <button type="submit" className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded">
          Simpan Personel
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
        <table className="w-full text-left text-xs">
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
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user || !role) return;
                      await deleteStaffMember(m.id, {
                        uid: user.uid,
                        email: user.email ?? '',
                        role,
                      });
                      await load();
                    }}
                    className="text-[#B52335] font-semibold hover:underline"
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

export function AdminContentPagesEditor() {
  const { user, role } = useAuth();
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('tentang-kami');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [savedMsg, setSavedMsg] = useState('');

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
    const found = pages.find((p) => p.slug === slug);
    if (found) {
      setTitle(found.title);
      setSubtitle(found.subtitle || '');
      setContentHtml(found.contentHtml);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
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
        <button type="submit" className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded">
          Simpan Perubahan Halaman
        </button>
      </form>
    </div>
  );
}

export function AdminUsersRbacPage() {
  const { user, role, can } = useAuth();
  const [roles, setRoles] = useState<RoleAssignment[]>([]);
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [assignedRole, setAssignedRole] = useState<StaffRole>('AUTHOR');
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setRoles(await fetchRoleAssignments());
  useEffect(() => {
    void load();
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    setErrorMsg('');
    if (!can('manage_users', { targetRole: assignedRole })) {
      setErrorMsg('Peran Anda tidak diizinkan menetapkan role setingkat atau di atas Anda.');
      return;
    }
    try {
      await saveRoleAssignment(
        {
          uid: uid.trim(),
          email: email.trim(),
          displayName: displayName.trim(),
          role: assignedRole,
          active: true,
        },
        { uid: user.uid, email: user.email ?? '', role }
      );
      setUid('');
      setEmail('');
      setDisplayName('');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan role pengguna.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleAssign}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3 text-xs h-fit"
      >
        <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
          Tetapkan Peran Staf (RBAC)
        </h2>
        {errorMsg && (
          <div className="p-2.5 bg-red-50 border border-red-200 text-[#B52335] rounded">
            {errorMsg}
          </div>
        )}
        <input
          type="text"
          value={uid}
          onChange={(e) => setUid(e.target.value)}
          placeholder="Firebase Auth UID"
          className="w-full px-3 py-2 border border-slate-300 rounded font-mono-tabular"
          required
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Google pengguna"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Nama tampilan"
          className="w-full px-3 py-2 border border-slate-300 rounded"
          required
        />
        <select
          aria-label="Peran RBAC"
          value={assignedRole}
          onChange={(e) => setAssignedRole(e.target.value as StaffRole)}
          className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="AUTHOR">AUTHOR (Draft &amp; Review milik sendiri)</option>
          <option value="EDITOR">EDITOR (Terbit &amp; Kelola Rubrik)</option>
          {role === 'SUPER_ADMIN' && (
            <>
              <option value="ADMINISTRATOR">ADMINISTRATOR</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </>
          )}
        </select>
        <button type="submit" className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded">
          Simpan Peran
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F4F5F7] border-b border-slate-200 uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Pengguna</th>
              <th className="px-4 py-3">Peran</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {roles.map((r) => (
              <tr key={r.uid}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#081B3A]">{r.displayName}</p>
                  <p className="text-[#64748B] font-mono-tabular">{r.email}</p>
                </td>
                <td className="px-4 py-3 font-mono-tabular font-semibold">{r.role}</td>
                <td className="px-4 py-3">{r.active ? 'Aktif' : 'Nonaktif'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminSeoRedirectsPage() {
  const { user, role } = useAuth();
  const [redirects, setRedirects] = useState<RedirectRule[]>([]);
  const [fromSlug, setFromSlug] = useState('');
  const [toSlug, setToSlug] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => setRedirects(await fetchRedirects());
  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    setErrorMsg('');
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
          <button type="submit" className="px-4 py-2 bg-[#081B3A] text-white font-semibold rounded">
            Simpan Redirect 301
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <table className="w-full text-left text-xs">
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
                      className="text-[#B52335] font-semibold hover:underline"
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

  useEffect(() => {
    fetchSiteSettings().then(setForm);
  }, []);

  if (!form) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role) return;
    const parsed = siteSettingSchema.safeParse(form);
    if (!parsed.success) return;
    await saveSiteSettings(
      { id: 'global', ...parsed.data },
      { uid: user.uid, email: user.email ?? '', role }
    );
    setSavedMsg('Pengaturan global berhasil disimpan.');
    onDatabaseMutated();
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white border border-slate-200 rounded-md p-6 max-w-2xl space-y-4 text-xs"
    >
      <h2 className="font-sans-ui text-sm font-bold text-[#081B3A]">
        Pengaturan Identitas Situs
      </h2>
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
        <span>Aktifkan strip Breaking News jika ada artikel aktif</span>
      </label>
      <button type="submit" className="px-5 py-2.5 bg-[#081B3A] text-white font-semibold rounded">
        Simpan Pengaturan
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
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      <table className="w-full text-left text-xs">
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
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      <table className="w-full text-left text-xs">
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
