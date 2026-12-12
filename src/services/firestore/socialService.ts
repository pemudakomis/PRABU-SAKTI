import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeSlug, sanitizeArticleHtml } from '../../lib/editorial';
import { INITIAL_SOCIAL_PROGRAMS } from '../../lib/seedData';
import type { SocialActivity, SocialProgram, StaffRole } from '../../types/editorial';
import { mapSocialActivity, recordAuditLog, toIso } from './common';

export async function fetchSocialPrograms(): Promise<{
  items: SocialProgram[];
  isFallback: boolean;
}> {
  try {
    const snap = await getDocs(
      query(collection(db, 'socialPrograms'), where('active', '==', true), limit(50))
    );
    if (snap.empty) return { items: INITIAL_SOCIAL_PROGRAMS, isFallback: true };
    return {
      items: snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title ?? ''),
          slug: String(data.slug ?? ''),
          description: String(data.description ?? ''),
          coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
          coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
          active: Boolean(data.active),
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      }),
      isFallback: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialPrograms');
  }
}

export async function fetchPublishedSocialActivities(): Promise<{
  items: SocialActivity[];
  isFallback: boolean;
}> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'socialActivities'),
        where('status', '==', 'PUBLISHED'),
        where('publicationConsentConfirmed', '==', true),
        limit(100)
      )
    );
    if (snap.empty) return { items: [], isFallback: false };
    const items = snap.docs
      .map((d) => mapSocialActivity(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort((a, b) => b.activityDate.localeCompare(a.activityDate));
    return { items, isFallback: items.some((a) => Boolean(a.isSample)) };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialActivities');
  }
}

export async function fetchAdminSocialActivities(): Promise<SocialActivity[]> {
  try {
    const snap = await getDocs(query(collection(db, 'socialActivities'), limit(150)));
    return snap.docs
      .map((d) => mapSocialActivity(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort((a, b) => b.activityDate.localeCompare(a.activityDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialActivities');
  }
}

export async function fetchSocialActivityBySlug(
  slug: string
): Promise<SocialActivity | null> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const snap = await getDocs(
      query(
        collection(db, 'socialActivities'),
        where('slug', '==', cleanSlug),
        where('status', '==', 'PUBLISHED'),
        where('publicationConsentConfirmed', '==', true),
        limit(1)
      )
    );
    if (!snap.empty) {
      const mapped = mapSocialActivity(snap.docs[0].data(), snap.docs[0].id);
      return mapped.deletedAt ? null : mapped;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `socialActivities/${cleanSlug}`);
  }
}

export async function saveSocialProgram(
  program: Omit<SocialProgram, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'socialPrograms', program.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: program.id,
      title: program.title.trim(),
      slug: normalizeSlug(program.slug),
      description: program.description.trim(),
      coverImageUrl: program.coverImageUrl?.trim() || null,
      coverImageAlt: program.coverImageAlt?.trim() || null,
      active: program.active,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_PROGRAM_SAVE',
      targetType: 'socialProgram',
      targetId: program.id,
      summary: `Program Sosial: ${program.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `socialPrograms/${program.id}`);
  }
}

export async function saveSocialActivity(
  activity: Omit<SocialActivity, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  if (activity.status === 'PUBLISHED' && !activity.publicationConsentConfirmed) {
    throw new Error(
      'Persetujuan publikasi terdokumentasi wajib dicentang sebelum menerbitkan kegiatan sosial.'
    );
  }
  try {
    const ref = doc(db, 'socialActivities', activity.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: activity.id,
      programId: activity.programId,
      programTitle: activity.programTitle,
      title: activity.title.trim(),
      slug: normalizeSlug(activity.slug),
      assistanceType: activity.assistanceType.trim(),
      activityDate: activity.activityDate,
      region: activity.region.trim(),
      descriptionHtml: sanitizeArticleHtml(activity.descriptionHtml),
      reportSummary: activity.reportSummary?.trim() || null,
      reportPdfUrl: activity.reportPdfUrl?.trim() || null,
      beneficiaryCount:
        typeof activity.beneficiaryCount === 'number' ? activity.beneficiaryCount : null,
      beneficiaryVerified: activity.beneficiaryVerified,
      publicationConsentConfirmed: activity.publicationConsentConfirmed,
      coverImageUrl: activity.coverImageUrl?.trim() || null,
      coverImageAlt: activity.coverImageAlt?.trim() || null,
      status: activity.status,
      isSample: false,
      deletedAt: null,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_ACTIVITY_SAVE',
      targetType: 'socialActivity',
      targetId: activity.id,
      summary: `${activity.status}: ${activity.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `socialActivities/${activity.id}`);
  }
}

export async function deleteSocialProgram(
  programId: string,
  title: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const usedSnap = await getDocs(
      query(collection(db, 'socialActivities'), where('programId', '==', programId), limit(25))
    );
    const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
    if (hasActiveUsage) {
      throw new Error(
        'Program sosial masih digunakan oleh kegiatan sosial aktif. Hapus atau pindahkan kegiatan terkait terlebih dahulu.'
      );
    }

    await deleteDoc(doc(db, 'socialPrograms', programId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_PROGRAM_DELETE',
      targetType: 'socialProgram',
      targetId: programId,
      summary: `Hapus program sosial: ${title}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `socialPrograms/${programId}`);
  }
}

export async function softDeleteSocialActivity(
  activity: SocialActivity,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'socialActivities', activity.id), {
      deletedAt: serverTimestamp(),
      status: 'ARCHIVED',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_ACTIVITY_DELETE',
      targetType: 'socialActivity',
      targetId: activity.id,
      summary: `Arsipkan/hapus kegiatan sosial: ${activity.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `socialActivities/${activity.id}`);
  }
}
