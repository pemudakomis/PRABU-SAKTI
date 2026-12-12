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
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeSlug } from '../../lib/editorial';
import { INITIAL_AUTHORS, INITIAL_CATEGORIES, INITIAL_TAGS } from '../../lib/seedData';
import type { Author, Category, MediaItem, StaffRole, Tag } from '../../types/editorial';
import { recordAuditLog, toIso, toNullableIso } from './common';

export async function fetchCategories(): Promise<{ items: Category[]; isFallback: boolean }> {
  try {
    const snap = await getDocs(
      query(collection(db, 'categories'), orderBy('menuOrder', 'asc'), limit(100))
    );
    if (snap.empty) {
      return { items: INITIAL_CATEGORIES, isFallback: true };
    }
    const items: Category[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        slug: String(data.slug ?? ''),
        description: data.description ? String(data.description) : undefined,
        parentId: data.parentId ? String(data.parentId) : undefined,
        menuOrder: Number(data.menuOrder ?? 0),
        inMoreMenu: Boolean(data.inMoreMenu),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    return { items, isFallback: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchTags(): Promise<Tag[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tags'), limit(200)));
    if (snap.empty) return INITIAL_TAGS;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        slug: String(data.slug ?? ''),
        description: data.description ? String(data.description) : undefined,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tags');
  }
}

export async function fetchAuthors(): Promise<Author[]> {
  try {
    const snap = await getDocs(query(collection(db, 'authors'), limit(100)));
    if (snap.empty) return INITIAL_AUTHORS;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        slug: String(data.slug ?? ''),
        name: String(data.name ?? ''),
        roleTitle: String(data.roleTitle ?? ''),
        bio: data.bio ? String(data.bio) : undefined,
        avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
        userUid: data.userUid ? String(data.userUid) : undefined,
        active: Boolean(data.active),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'authors');
  }
}

export async function saveCategory(
  category: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'categories', category.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: category.id,
      name: category.name.trim(),
      slug: normalizeSlug(category.slug),
      description: category.description?.trim() || null,
      parentId: category.parentId || null,
      menuOrder: category.menuOrder,
      inMoreMenu: category.inMoreMenu,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: isNew ? 'CATEGORY_CREATE' : 'CATEGORY_UPDATE',
      targetType: 'category',
      targetId: category.id,
      summary: `Kategori: ${category.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function deleteCategoryWithReassignment(
  categoryId: string,
  targetCategory: Category | null,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const affectedSnap = await getDocs(
      query(collection(db, 'articles'), where('categoryId', '==', categoryId), limit(100))
    );
    if (!affectedSnap.empty && !targetCategory) {
      throw new Error(
        'Kategori masih digunakan oleh artikel. Pilih kategori tujuan pemindahan terlebih dahulu.'
      );
    }

    const batch = writeBatch(db);
    for (const artDoc of affectedSnap.docs) {
      if (targetCategory) {
        batch.update(artDoc.ref, {
          categoryId: targetCategory.id,
          categorySlug: targetCategory.slug,
          categoryName: targetCategory.name,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.delete(doc(db, 'categories', categoryId));
    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CATEGORY_DELETE',
      targetType: 'category',
      targetId: categoryId,
      summary: targetCategory
        ? `Hapus kategori ${categoryId} & pindahkan ${affectedSnap.size} artikel ke ${targetCategory.name}`
        : `Hapus kategori ${categoryId}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Kategori masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function saveTag(
  tag: Omit<Tag, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'tags', tag.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: tag.id,
      name: tag.name.trim(),
      slug: normalizeSlug(tag.slug),
      description: tag.description?.trim() || null,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'TAG_SAVE',
      targetType: 'tag',
      targetId: tag.id,
      summary: `Tag: ${tag.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tags/${tag.id}`);
  }
}

export async function deleteTagById(
  tagId: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const tagRef = doc(db, 'tags', tagId);
    const tagSnap = await getDoc(tagRef);
    const tagSlug = tagSnap.exists() ? String(tagSnap.data()?.slug ?? '') : '';
    if (tagSlug) {
      const usedSnap = await getDocs(
        query(collection(db, 'articles'), where('tagSlugs', 'array-contains', tagSlug), limit(25))
      );
      const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
      if (hasActiveUsage) {
        throw new Error(
          'Tag masih digunakan oleh artikel aktif. Lepaskan tag dari artikel terkait terlebih dahulu.'
        );
      }
    }

    await deleteDoc(tagRef);
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'TAG_DELETE',
      targetType: 'tag',
      targetId: tagId,
      summary: `Hapus tag ${tagId}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `tags/${tagId}`);
  }
}

export async function saveAuthor(
  author: Omit<Author, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'authors', author.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: author.id,
      slug: normalizeSlug(author.slug),
      name: author.name.trim(),
      roleTitle: author.roleTitle.trim(),
      bio: author.bio?.trim() || null,
      avatarUrl: author.avatarUrl?.trim() || null,
      userUid: author.userUid?.trim() || null,
      active: author.active,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'AUTHOR_SAVE',
      targetType: 'author',
      targetId: author.id,
      summary: `Penulis: ${author.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `authors/${author.id}`);
  }
}

export async function deleteAuthor(
  authorId: string,
  name: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const usedSnap = await getDocs(
      query(collection(db, 'articles'), where('authorId', '==', authorId), limit(25))
    );
    const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
    if (hasActiveUsage) {
      throw new Error(
        'Penulis masih digunakan oleh artikel aktif. Pindahkan penulis pada artikel terkait terlebih dahulu.'
      );
    }

    await deleteDoc(doc(db, 'authors', authorId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'AUTHOR_DELETE',
      targetType: 'author',
      targetId: authorId,
      summary: `Hapus penulis: ${name}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `authors/${authorId}`);
  }
}

export async function fetchMediaLibrary(): Promise<MediaItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'media'), orderBy('createdAt', 'desc'), limit(150))
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          filename: String(data.filename ?? ''),
          url: String(data.url ?? ''),
          mimeType: data.mimeType as MediaItem['mimeType'],
          sizeBytes: Number(data.sizeBytes ?? 0),
          width: typeof data.width === 'number' ? data.width : undefined,
          height: typeof data.height === 'number' ? data.height : undefined,
          altText: String(data.altText ?? ''),
          caption: data.caption ? String(data.caption) : undefined,
          uploadedByUid: String(data.uploadedByUid ?? ''),
          deletedAt: toNullableIso(data.deletedAt),
          createdAt: toIso(data.createdAt),
        };
      })
      .filter((m) => !m.deletedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'media');
  }
}

export async function saveMediaItem(
  item: Omit<MediaItem, 'createdAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'media', item.id), {
      id: item.id,
      filename: item.filename,
      url: item.url,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      width: item.width ?? 0,
      height: item.height ?? 0,
      altText: item.altText.trim(),
      caption: item.caption?.trim() || null,
      uploadedByUid: actor.uid,
      deletedAt: null,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_UPLOAD',
      targetType: 'media',
      targetId: item.id,
      summary: `Unggah media: ${item.filename}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `media/${item.id}`);
  }
}

export async function updateMediaMetadata(
  itemId: string,
  input: { altText: string; caption?: string },
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const cleanAlt = input.altText.trim();
  const cleanCaption = input.caption?.trim() || null;
  if (!cleanAlt || cleanAlt.length > 250) {
    throw new Error('Alt text wajib diisi (1–250 karakter).');
  }
  if (cleanCaption && cleanCaption.length > 300) {
    throw new Error('Caption foto maksimal 300 karakter.');
  }
  try {
    await updateDoc(doc(db, 'media', itemId), {
      altText: cleanAlt,
      caption: cleanCaption,
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_METADATA_UPDATE',
      targetType: 'media',
      targetId: itemId,
      summary: `Perbarui metadata media ${itemId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `media/${itemId}`);
  }
}

export async function deleteMediaItem(
  item: MediaItem,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    if (item.url.startsWith('https://res.cloudinary.com/') && auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        await fetch('/api/validate-media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'destroy', url: item.url }),
        });
      } catch {
        // Non-blocking remote cleanup; proceed with Firestore media catalog delete
      }
    }
    await deleteDoc(doc(db, 'media', item.id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_DELETE',
      targetType: 'media',
      targetId: item.id,
      summary: `Hapus media: ${item.filename}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `media/${item.id}`);
  }
}
