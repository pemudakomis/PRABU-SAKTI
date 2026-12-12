import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  detectRedirectLoop,
  extractUsernameDisplay,
  normalizeSlug,
  sanitizeArticleHtml,
} from '../../lib/editorial';
import {
  DEFAULT_SITE_SETTING,
  INITIAL_AUTHORS,
  INITIAL_CATEGORIES,
  INITIAL_CONTENT_PAGES,
  INITIAL_SOCIAL_PROGRAMS,
  INITIAL_STAFF_MEMBERS,
  INITIAL_TAGS,
  SAMPLE_ARTICLES,
  SAMPLE_SOCIAL_ACTIVITIES,
} from '../../lib/seedData';
import type {
  AuditLog,
  ContactMessage,
  ContentPage,
  RedirectRule,
  RoleAssignment,
  SiteSetting,
  StaffMember,
  StaffRole,
} from '../../types/editorial';
import { recordAuditLog, toIso } from './common';

export async function fetchSiteSettings(): Promise<SiteSetting> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'global'));
    if (!snap.exists()) return DEFAULT_SITE_SETTING;
    const d = snap.data();
    return {
      id: snap.id,
      siteName: String(d.siteName ?? DEFAULT_SITE_SETTING.siteName),
      tagline: String(d.tagline ?? DEFAULT_SITE_SETTING.tagline),
      description: String(d.description ?? DEFAULT_SITE_SETTING.description),
      organizationName: d.organizationName ? String(d.organizationName) : undefined,
      contactAddress: d.contactAddress ? String(d.contactAddress) : undefined,
      contactPhone: d.contactPhone ? String(d.contactPhone) : undefined,
      copyrightText: String(d.copyrightText ?? DEFAULT_SITE_SETTING.copyrightText),
      breakingBannerEnabled: Boolean(d.breakingBannerEnabled),
      updatedAt: toIso(d.updatedAt),
    };
  } catch {
    return DEFAULT_SITE_SETTING;
  }
}

export async function saveSiteSettings(
  setting: Omit<SiteSetting, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'siteSettings', 'global'), {
      id: 'global',
      siteName: setting.siteName.trim(),
      tagline: setting.tagline.trim(),
      description: setting.description.trim(),
      organizationName: setting.organizationName?.trim() || null,
      contactAddress: setting.contactAddress?.trim() || null,
      contactPhone: setting.contactPhone?.trim() || null,
      copyrightText: setting.copyrightText.trim(),
      breakingBannerEnabled: setting.breakingBannerEnabled,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SETTINGS_UPDATE',
      targetType: 'siteSettings',
      targetId: 'global',
      summary: 'Pembaruan pengaturan global portal',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteSettings/global');
  }
}

export async function fetchStaffMembers(includeInactive = false): Promise<StaffMember[]> {
  try {
    const q = includeInactive
      ? query(collection(db, 'staffMembers'), orderBy('orderIndex', 'asc'), limit(100))
      : query(
          collection(db, 'staffMembers'),
          where('active', '==', true),
          limit(100)
        );
    const snap = await getDocs(q);
    if (snap.empty && !includeInactive) return INITIAL_STAFF_MEMBERS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          roleTitle: String(data.roleTitle ?? ''),
          division: String(data.division ?? ''),
          orderIndex: Number(data.orderIndex ?? 0),
          active: Boolean(data.active),
          updatedAt: toIso(data.updatedAt),
        };
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch {
    return INITIAL_STAFF_MEMBERS;
  }
}

export async function saveStaffMember(
  member: Omit<StaffMember, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'staffMembers', member.id), {
      ...member,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'STAFF_SAVE',
      targetType: 'staffMember',
      targetId: member.id,
      summary: `Redaksi: ${member.name} (${member.roleTitle})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffMembers/${member.id}`);
  }
}

export async function deleteStaffMember(
  id: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffMembers', id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'STAFF_DELETE',
      targetType: 'staffMember',
      targetId: id,
      summary: `Hapus personel redaksi ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffMembers/${id}`);
  }
}

export async function fetchContentPage(slug: string): Promise<ContentPage | null> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const snap = await getDoc(doc(db, 'contentPages', cleanSlug));
    if (snap.exists()) {
      const d = snap.data();
      return {
        slug: snap.id,
        title: String(d.title ?? ''),
        subtitle: d.subtitle ? String(d.subtitle) : undefined,
        contentHtml: String(d.contentHtml ?? ''),
        seoTitle: d.seoTitle ? String(d.seoTitle) : undefined,
        seoDescription: d.seoDescription ? String(d.seoDescription) : undefined,
        updatedByUid: d.updatedByUid ? String(d.updatedByUid) : undefined,
        updatedAt: toIso(d.updatedAt),
      };
    }
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  } catch {
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  }
}

export async function fetchAllContentPages(): Promise<ContentPage[]> {
  try {
    const snap = await getDocs(query(collection(db, 'contentPages'), limit(50)));
    if (snap.empty) return INITIAL_CONTENT_PAGES;
    const bySlug = new Map<string, ContentPage>();
    for (const p of INITIAL_CONTENT_PAGES) bySlug.set(p.slug, p);
    for (const d of snap.docs) {
      const data = d.data();
      bySlug.set(d.id, {
        slug: d.id,
        title: String(data.title ?? ''),
        subtitle: data.subtitle ? String(data.subtitle) : undefined,
        contentHtml: String(data.contentHtml ?? ''),
        seoTitle: data.seoTitle ? String(data.seoTitle) : undefined,
        seoDescription: data.seoDescription ? String(data.seoDescription) : undefined,
        updatedByUid: data.updatedByUid ? String(data.updatedByUid) : undefined,
        updatedAt: toIso(data.updatedAt),
      });
    }
    return Array.from(bySlug.values());
  } catch {
    return INITIAL_CONTENT_PAGES;
  }
}

export async function saveContentPage(
  page: Omit<ContentPage, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'contentPages', page.slug), {
      slug: page.slug,
      title: page.title.trim(),
      subtitle: page.subtitle?.trim() || null,
      contentHtml: sanitizeArticleHtml(page.contentHtml),
      seoTitle: page.seoTitle?.trim() || null,
      seoDescription: page.seoDescription?.trim() || null,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PAGE_UPDATE',
      targetType: 'contentPage',
      targetId: page.slug,
      summary: `Perbarui halaman: ${page.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `contentPages/${page.slug}`);
  }
}

export async function fetchRedirects(): Promise<RedirectRule[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'redirects'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        fromSlug: String(data.fromSlug ?? ''),
        toSlug: String(data.toSlug ?? ''),
        statusCode: Number(data.statusCode ?? 301),
        active: Boolean(data.active),
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'redirects');
  }
}

export async function saveRedirectRule(
  fromSlug: string,
  toSlug: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const existing = await fetchRedirects();
  if (detectRedirectLoop(existing, fromSlug, toSlug)) {
    throw new Error('Aturan redirect ditolak karena berpotensi menimbulkan loop.');
  }
  const id = `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'redirects', id), {
      id,
      fromSlug: normalizeSlug(fromSlug),
      toSlug: normalizeSlug(toSlug),
      statusCode: 301,
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REDIRECT_CREATE',
      targetType: 'redirect',
      targetId: id,
      summary: `301: /${normalizeSlug(fromSlug)} -> /${normalizeSlug(toSlug)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `redirects/${id}`);
  }
}

export async function deleteRedirectRule(
  id: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'redirects', id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REDIRECT_DELETE',
      targetType: 'redirect',
      targetId: id,
      summary: `Hapus redirect ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `redirects/${id}`);
  }
}

export async function fetchBootstrapStatus(): Promise<{
  claimed: boolean;
  ownerUid?: string;
}> {
  try {
    if (auth.currentUser) {
      const privSnap = await getDoc(doc(db, 'system', 'bootstrap'));
      if (privSnap.exists()) {
        const data = privSnap.data();
        return {
          claimed: Boolean(data.claimed),
          ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
        };
      }
    }
  } catch {
    // Fall through to public flag / API check
  }

  try {
    const pubSnap = await getDoc(doc(db, 'system', 'bootstrapPublic'));
    if (pubSnap.exists() && pubSnap.data().claimed === true) {
      return { claimed: true };
    }
  } catch {
    // Fall through to server endpoint
  }

  try {
    const res = await fetch('/api/auth/setup-status');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const payload = (await res.json()) as { bootstrapClaimed?: boolean };
      if (payload.bootstrapClaimed === true) {
        return { claimed: true };
      }
    }
  } catch {
    // Ignore
  }

  return { claimed: false };
}

export async function ensureBootstrapPublicClaimed(): Promise<void> {
  try {
    const pubRef = doc(db, 'system', 'bootstrapPublic');
    const pubSnap = await getDoc(pubRef);
    if (!pubSnap.exists()) {
      await setDoc(pubRef, {
        claimed: true,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking backfill for pre-existing databases
  }
}

export async function claimSuperAdminBootstrap(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'system', 'bootstrap'), {
      claimed: true,
      ownerUid: params.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'system', 'bootstrapPublic'), {
      claimed: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'roles', params.uid), {
      uid: params.uid,
      email: params.email.trim().toLowerCase(),
      username: params.username.trim().toLowerCase(),
      displayName: params.displayName.trim(),
      role: 'SUPER_ADMIN',
      active: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await recordAuditLog({
      actorUid: params.uid,
      actorEmail: params.email.trim().toLowerCase(),
      actorRole: 'SUPER_ADMIN',
      action: 'SUPER_ADMIN_BOOTSTRAP',
      targetType: 'system',
      targetId: params.uid,
      summary: `Aktivasi Super Admin pertama (${params.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system/bootstrap');
  }
}

export async function fetchRoleAssignments(): Promise<RoleAssignment[]> {
  try {
    const snap = await getDocs(query(collection(db, 'roles'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      const email = String(data.email ?? '');
      return {
        uid: d.id,
        email,
        username: data.username
          ? String(data.username)
          : extractUsernameDisplay(email),
        displayName: String(data.displayName ?? ''),
        role: data.role as StaffRole,
        active: Boolean(data.active),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'roles');
  }
}

export async function saveRoleAssignment(
  assignment: Omit<RoleAssignment, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const cleanEmail = assignment.email.trim().toLowerCase();
  const cleanUsername = (
    assignment.username?.trim() || extractUsernameDisplay(cleanEmail)
  ).toLowerCase();
  try {
    await setDoc(doc(db, 'roles', assignment.uid), {
      uid: assignment.uid,
      email: cleanEmail,
      username: cleanUsername,
      displayName: assignment.displayName.trim(),
      role: assignment.role,
      active: assignment.active,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ROLE_ASSIGN',
      targetType: 'role',
      targetId: assignment.uid,
      summary: `Tetapkan peran ${assignment.role} (${assignment.active ? 'Aktif' : 'Nonaktif'}) untuk ${cleanUsername}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roles/${assignment.uid}`);
  }
}

export async function deleteRoleAssignment(
  targetUid: string,
  displayName: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  if (actor.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Super Admin yang dapat menghapus akses pengguna.');
  }
  if (targetUid === actor.uid) {
    throw new Error('Anda tidak dapat menghapus akses akun Anda sendiri.');
  }
  try {
    await deleteDoc(doc(db, 'roles', targetUid));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ROLE_DELETE',
      targetType: 'role',
      targetId: targetUid,
      summary: `Hapus akses pengguna: ${displayName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roles/${targetUid}`);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: String(data.actorUid ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        actorRole: String(data.actorRole ?? ''),
        action: String(data.action ?? ''),
        targetType: String(data.targetType ?? ''),
        targetId: String(data.targetId ?? ''),
        summary: String(data.summary ?? ''),
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function submitContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), {
      id,
      name: input.name.trim(),
      email: input.email.trim(),
      subject: input.subject.trim(),
      message: input.message.trim(),
      status: 'NEW',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactMessages/${id}`);
  }
}

export async function fetchContactMessages(): Promise<ContactMessage[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        subject: String(data.subject ?? ''),
        message: String(data.message ?? ''),
        status: (data.status as ContactMessage['status']) ?? 'NEW',
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'contactMessages');
  }
}

export async function updateContactMessageStatus(
  id: string,
  status: ContactMessage['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contactMessages', id), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contactMessages/${id}`);
  }
}

export async function seedInitialDatabase(
  includeDevSamples: boolean,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<{ seededCount: number }> {
  const batch = writeBatch(db);
  let count = 0;

  for (const cat of INITIAL_CATEGORIES) {
    batch.set(doc(db, 'categories', cat.id), {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description ?? null,
      parentId: null,
      menuOrder: cat.menuOrder,
      inMoreMenu: cat.inMoreMenu,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const tag of INITIAL_TAGS) {
    batch.set(doc(db, 'tags', tag.id), {
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      description: tag.description ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const authItem of INITIAL_AUTHORS) {
    batch.set(doc(db, 'authors', authItem.id), {
      id: authItem.id,
      slug: authItem.slug,
      name: authItem.name,
      roleTitle: authItem.roleTitle,
      bio: authItem.bio ?? null,
      userUid: actor.uid,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const page of INITIAL_CONTENT_PAGES) {
    batch.set(doc(db, 'contentPages', page.slug), {
      slug: page.slug,
      title: page.title,
      subtitle: page.subtitle ?? null,
      contentHtml: page.contentHtml,
      seoTitle: page.seoTitle ?? null,
      seoDescription: page.seoDescription ?? null,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const staff of INITIAL_STAFF_MEMBERS) {
    batch.set(doc(db, 'staffMembers', staff.id), {
      id: staff.id,
      name: staff.name,
      roleTitle: staff.roleTitle,
      division: staff.division,
      orderIndex: staff.orderIndex,
      active: staff.active,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  batch.set(doc(db, 'siteSettings', 'global'), {
    id: 'global',
    siteName: DEFAULT_SITE_SETTING.siteName,
    tagline: DEFAULT_SITE_SETTING.tagline,
    description: DEFAULT_SITE_SETTING.description,
    organizationName: DEFAULT_SITE_SETTING.organizationName ?? null,
    contactAddress: DEFAULT_SITE_SETTING.contactAddress ?? null,
    contactPhone: DEFAULT_SITE_SETTING.contactPhone ?? null,
    copyrightText: DEFAULT_SITE_SETTING.copyrightText,
    breakingBannerEnabled: true,
    updatedAt: serverTimestamp(),
  });
  count++;

  for (const prog of INITIAL_SOCIAL_PROGRAMS) {
    batch.set(doc(db, 'socialPrograms', prog.id), {
      id: prog.id,
      title: prog.title,
      slug: prog.slug,
      description: prog.description,
      coverImageUrl: prog.coverImageUrl ?? null,
      coverImageAlt: prog.coverImageAlt ?? null,
      active: prog.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  if (includeDevSamples) {
    for (const art of SAMPLE_ARTICLES) {
      batch.set(doc(db, 'articles', art.id), {
        id: art.id,
        title: art.title,
        slug: art.slug,
        subtitle: art.subtitle ?? null,
        excerpt: art.excerpt,
        contentHtml: art.contentHtml,
        categoryId: art.categoryId,
        categorySlug: art.categorySlug,
        categoryName: art.categoryName,
        tagSlugs: art.tagSlugs,
        tagNames: art.tagNames,
        authorId: art.authorId,
        authorUid: actor.uid,
        authorName: art.authorName,
        authorSlug: art.authorSlug,
        featuredImageUrl: art.featuredImageUrl ?? null,
        featuredImageAlt: art.featuredImageAlt ?? null,
        featuredImageCaption: art.featuredImageCaption ?? null,
        sourceAttribution: art.sourceAttribution ?? null,
        seoTitle: art.seoTitle ?? null,
        seoDescription: art.seoDescription ?? null,
        focusKeyword: art.focusKeyword ?? null,
        contentOrigin: art.contentOrigin,
        status: art.status,
        isBreaking: art.isBreaking,
        breakingUntil: art.breakingUntil
          ? Timestamp.fromDate(new Date(art.breakingUntil))
          : null,
        isFeatured: art.isFeatured,
        isHeadline: art.isHeadline,
        isSample: true,
        readingTimeMinutes: art.readingTimeMinutes,
        publishedAt: serverTimestamp(),
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }

    for (const act of SAMPLE_SOCIAL_ACTIVITIES) {
      batch.set(doc(db, 'socialActivities', act.id), {
        id: act.id,
        programId: act.programId,
        programTitle: act.programTitle,
        title: act.title,
        slug: act.slug,
        assistanceType: act.assistanceType,
        activityDate: act.activityDate,
        region: act.region,
        descriptionHtml: act.descriptionHtml,
        reportSummary: act.reportSummary ?? null,
        beneficiaryCount: act.beneficiaryCount ?? null,
        beneficiaryVerified: act.beneficiaryVerified,
        publicationConsentConfirmed: act.publicationConsentConfirmed,
        coverImageUrl: act.coverImageUrl ?? null,
        coverImageAlt: act.coverImageAlt ?? null,
        status: act.status,
        isSample: true,
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }
  }

  await batch.commit();

  await recordAuditLog({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATABASE_SEED',
    targetType: 'system',
    targetId: 'global',
    summary: `Inisialisasi database (${count} dokumen, contoh=${includeDevSamples})`,
  });

  return { seededCount: count };
}
