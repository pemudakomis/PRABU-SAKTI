import React from 'react';
import {
  MAX_ARTICLE_TAGS,
  canToggleArticleTag,
  getSeoLengthTone,
  isExternalThirdPartyImageUrl,
} from '../../lib/editorialLite';
import type {
  ArticleStatus,
  Author,
  Category,
  ContentOrigin,
  Tag,
} from '../../types/editorial';

export function AdminArticleSidebar({
  canPublish,
  categories,
  authors,
  tags,
  hasMediaLibrary,
  categoryId,
  onChangeCategoryId,
  authorId,
  onChangeAuthorId,
  contentOrigin,
  onChangeContentOrigin,
  status,
  onChangeStatus,
  scheduledAt,
  onChangeScheduledAt,
  isHeadline,
  onChangeIsHeadline,
  isFeatured,
  onChangeIsFeatured,
  isBreaking,
  onChangeIsBreaking,
  breakingUntil,
  onChangeBreakingUntil,
  selectedTagSlugs,
  onChangeSelectedTagSlugs,
  featuredImageUrl,
  onChangeFeaturedImageUrl,
  featuredImageAlt,
  onChangeFeaturedImageAlt,
  featuredImageCaption,
  onChangeFeaturedImageCaption,
  sourceAttribution,
  onChangeSourceAttribution,
  seoTitle,
  onChangeSeoTitle,
  seoDescription,
  onChangeSeoDescription,
  focusKeyword,
  onChangeFocusKeyword,
  canonicalUrl,
  onChangeCanonicalUrl,
  ogImageUrl,
  onChangeOgImageUrl,
  onOpenFeaturedMediaPicker,
  onOpenOgMediaPicker,
}: {
  canPublish: boolean;
  categories: Category[];
  authors: Author[];
  tags: Tag[];
  hasMediaLibrary: boolean;
  categoryId: string;
  onChangeCategoryId: (val: string) => void;
  authorId: string;
  onChangeAuthorId: (val: string) => void;
  contentOrigin: ContentOrigin;
  onChangeContentOrigin: (val: ContentOrigin) => void;
  status: ArticleStatus;
  onChangeStatus: (val: ArticleStatus) => void;
  scheduledAt: string;
  onChangeScheduledAt: (val: string) => void;
  isHeadline: boolean;
  onChangeIsHeadline: (val: boolean) => void;
  isFeatured: boolean;
  onChangeIsFeatured: (val: boolean) => void;
  isBreaking: boolean;
  onChangeIsBreaking: (val: boolean) => void;
  breakingUntil: string;
  onChangeBreakingUntil: (val: string) => void;
  selectedTagSlugs: string[];
  onChangeSelectedTagSlugs: (next: string[]) => void;
  featuredImageUrl: string;
  onChangeFeaturedImageUrl: (val: string) => void;
  featuredImageAlt: string;
  onChangeFeaturedImageAlt: (val: string) => void;
  featuredImageCaption: string;
  onChangeFeaturedImageCaption: (val: string) => void;
  sourceAttribution: string;
  onChangeSourceAttribution: (val: string) => void;
  seoTitle: string;
  onChangeSeoTitle: (val: string) => void;
  seoDescription: string;
  onChangeSeoDescription: (val: string) => void;
  focusKeyword: string;
  onChangeFocusKeyword: (val: string) => void;
  canonicalUrl: string;
  onChangeCanonicalUrl: (val: string) => void;
  ogImageUrl: string;
  onChangeOgImageUrl: (val: string) => void;
  onOpenFeaturedMediaPicker: () => void;
  onOpenOgMediaPicker: () => void;
}) {
  const seoTitleTone = getSeoLengthTone(seoTitle.length, 60, 120);
  const seoDescTone = getSeoLengthTone(seoDescription.length, 160, 320);
  const atTagLimit = selectedTagSlugs.length >= MAX_ARTICLE_TAGS;

  return (
    <div className="lg:col-span-4 space-y-5">
      <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
          Klasifikasi &amp; Alur Terbit
        </h2>

        <div>
          <label htmlFor="art-category" className="block text-xs font-semibold mb-1">
            Kategori
          </label>
          <select
            id="art-category"
            value={categoryId}
            onChange={(e) => onChangeCategoryId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="art-author" className="block text-xs font-semibold mb-1">
            Penulis
          </label>
          <select
            id="art-author"
            value={authorId}
            onChange={(e) => onChangeAuthorId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
          >
            {authors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="art-origin" className="block text-xs font-semibold mb-1">
            Asal Konten (Independensi Redaksi)
          </label>
          <select
            id="art-origin"
            value={contentOrigin}
            onChange={(e) => onChangeContentOrigin(e.target.value as ContentOrigin)}
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
          >
            <option value="NEWSROOM">NEWSROOM (Liputan Redaksi)</option>
            <option value="ORGANIZATION">ORGANIZATION (Rilis Organisasi)</option>
            <option value="PARTNER">PARTNER (Konten Mitra)</option>
          </select>
        </div>

        {canPublish && (
          <div>
            <label htmlFor="art-status" className="block text-xs font-semibold mb-1">
              Status Publikasi
            </label>
            <select
              id="art-status"
              value={status}
              onChange={(e) => onChangeStatus(e.target.value as ArticleStatus)}
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
            >
              <option value="DRAFT">DRAFT</option>
              <option value="PENDING_REVIEW">PENDING_REVIEW</option>
              <option value="SCHEDULED">SCHEDULED</option>
              <option value="PUBLISHED">PUBLISHED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
          </div>
        )}

        {status === 'SCHEDULED' && (
          <div>
            <label htmlFor="art-sched" className="block text-xs font-semibold mb-1">
              Jadwal Terbit (WIB) <span className="text-[#B52335]">*</span>
            </label>
            <input
              id="art-sched"
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => onChangeScheduledAt(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
            />
            <p className="text-[11px] text-[#475569] mt-1">
              Wajib diisi dengan waktu mendatang agar dapat dipublikasikan oleh jadwal otomatis.
            </p>
          </div>
        )}

        {canPublish && (
          <div className="space-y-2 pt-2 border-t border-slate-200 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isHeadline}
                onChange={(e) => onChangeIsHeadline(e.target.checked)}
              />
              <span>Jadikan Berita Utama (Hero)</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => onChangeIsFeatured(e.target.checked)}
              />
              <span>Masukkan Berita Pilihan</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isBreaking}
                onChange={(e) => onChangeIsBreaking(e.target.checked)}
              />
              <span>Tandai Breaking News</span>
            </label>
            {isBreaking && (
              <div>
                <label htmlFor="art-breaking-until" className="block text-[11px] text-[#475569] mb-1">
                  Kedaluwarsa breaking news (WIB)
                </label>
                <input
                  id="art-breaking-until"
                  type="datetime-local"
                  aria-label="Kedaluwarsa breaking news (WIB)"
                  value={breakingUntil}
                  onChange={(e) => onChangeBreakingUntil(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono-tabular"
                />
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold">Tag Topik</span>
            <span
              className={`text-[11px] font-mono-tabular ${
                atTagLimit ? 'text-amber-700 font-semibold' : 'text-[#475569]'
              }`}
            >
              {selectedTagSlugs.length}/{MAX_ARTICLE_TAGS}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const selected = selectedTagSlugs.includes(t.slug);
              const disabled = !selected && atTagLimit;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    const { nextSlugs, blocked } = canToggleArticleTag(
                      selectedTagSlugs,
                      t.slug
                    );
                    if (!blocked) {
                      onChangeSelectedTagSlugs(nextSlugs);
                    }
                  }}
                  className={`px-2 py-1 text-[11px] rounded border ${
                    selected
                      ? 'bg-[#081B3A] text-white border-[#081B3A]'
                      : disabled
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-[#172033] border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
          {atTagLimit && (
            <p className="text-[11px] text-amber-700 mt-1.5">
              Batas maksimal {MAX_ARTICLE_TAGS} tag topik per artikel tercapai.
            </p>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
            Gambar Utama
          </h2>
          {hasMediaLibrary && (
            <button
              type="button"
              onClick={onOpenFeaturedMediaPicker}
              className="text-xs font-semibold text-[#081B3A] underline"
            >
              Pilih dari Media
            </button>
          )}
        </div>
        <input
          type="text"
          value={featuredImageUrl}
          onChange={(e) => onChangeFeaturedImageUrl(e.target.value)}
          placeholder="URL gambar (https://... atau pilih dari Media Library)"
          aria-label="URL gambar utama"
          className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
        />
        {featuredImageUrl && (
          <div className="space-y-2">
            <div className="flex items-center gap-3 p-2 bg-[#F4F5F7] border border-slate-200 rounded">
              <img
                src={featuredImageUrl}
                alt={featuredImageAlt || 'Pratinjau gambar utama'}
                className="h-12 w-16 object-cover rounded border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1 text-[11px] text-[#475569]">
                <p className="font-semibold text-[#081B3A] truncate">
                  {featuredImageUrl.startsWith('data:')
                    ? 'Gambar dari Media Library terpasang'
                    : 'Gambar utama terpasang'}
                </p>
                <button
                  type="button"
                  onClick={() => onChangeFeaturedImageUrl('')}
                  className="text-[#B52335] hover:underline"
                >
                  Hapus gambar
                </button>
              </div>
            </div>
            {isExternalThirdPartyImageUrl(featuredImageUrl) && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 leading-snug">
                Disarankan unggah gambar ke Media Library (Cloudinary) agar kecepatan muat dan cache lebih stabil.
              </p>
            )}
          </div>
        )}
        <div>
          <div className="flex justify-between text-[11px] text-[#475569] mb-1">
            <label htmlFor="art-featured-alt">Alt Text Gambar</label>
            <span className="font-mono-tabular">{featuredImageAlt.length}/250</span>
          </div>
          <input
            id="art-featured-alt"
            type="text"
            maxLength={250}
            value={featuredImageAlt}
            onChange={(e) => onChangeFeaturedImageAlt(e.target.value)}
            placeholder="Alt text wajib (deskripsi foto)"
            aria-label="Alt text gambar utama"
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
          />
        </div>
        <div>
          <div className="flex justify-between text-[11px] text-[#475569] mb-1">
            <label htmlFor="art-featured-caption">Keterangan Foto (Caption)</label>
            <span className="font-mono-tabular">{featuredImageCaption.length}/500</span>
          </div>
          <input
            id="art-featured-caption"
            type="text"
            maxLength={500}
            value={featuredImageCaption}
            onChange={(e) => onChangeFeaturedImageCaption(e.target.value)}
            placeholder="Keterangan foto (caption)"
            aria-label="Caption gambar utama"
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
          />
        </div>
        <input
          type="text"
          value={sourceAttribution}
          onChange={(e) => onChangeSourceAttribution(e.target.value)}
          placeholder="Sumber / atribusi berita"
          aria-label="Sumber berita"
          className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#081B3A]">
          Metadata SEO
        </h2>
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <label htmlFor="seo-title" className="text-[#475569]">
              SEO Title
            </label>
            <span
              className={`font-mono-tabular ${
                seoTitleTone === 'error'
                  ? 'text-[#B52335] font-semibold'
                  : seoTitleTone === 'warn'
                    ? 'text-amber-700 font-semibold'
                    : 'text-[#475569]'
              }`}
            >
              {seoTitle.length}/60 (maks 120)
            </span>
          </div>
          <input
            id="seo-title"
            type="text"
            value={seoTitle}
            onChange={(e) => onChangeSeoTitle(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
          />
          {seoTitleTone !== 'normal' && (
            <p
              className={`text-[11px] mt-1 ${
                seoTitleTone === 'error' ? 'text-[#B52335]' : 'text-amber-700'
              }`}
            >
              {seoTitleTone === 'error'
                ? 'Melebihi batas maksimal 120 karakter dan tidak dapat disimpan.'
                : 'Melebihi panjang ideal 60 karakter — berisiko terpotong di Google Search.'}
            </p>
          )}
        </div>
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <label htmlFor="seo-desc" className="text-[#475569]">
              Meta Description
            </label>
            <span
              className={`font-mono-tabular ${
                seoDescTone === 'error'
                  ? 'text-[#B52335] font-semibold'
                  : seoDescTone === 'warn'
                    ? 'text-amber-700 font-semibold'
                    : 'text-[#475569]'
              }`}
            >
              {seoDescription.length}/160 (maks 320)
            </span>
          </div>
          <textarea
            id="seo-desc"
            rows={3}
            value={seoDescription}
            onChange={(e) => onChangeSeoDescription(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
          />
          {seoDescTone !== 'normal' && (
            <p
              className={`text-[11px] mt-1 ${
                seoDescTone === 'error' ? 'text-[#B52335]' : 'text-amber-700'
              }`}
            >
              {seoDescTone === 'error'
                ? 'Melebihi batas maksimal 320 karakter dan tidak dapat disimpan.'
                : 'Melebihi panjang ideal 160 karakter — berisiko terpotong di hasil pencarian.'}
            </p>
          )}
        </div>
        <input
          type="text"
          value={focusKeyword}
          onChange={(e) => onChangeFocusKeyword(e.target.value)}
          placeholder="Focus keyword"
          aria-label="Focus keyword"
          className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
        />
        <div>
          <label htmlFor="seo-canonical" className="block text-[11px] text-[#475569] mb-1">
            Canonical URL Kustom (Opsional)
          </label>
          <input
            id="seo-canonical"
            type="url"
            maxLength={500}
            value={canonicalUrl}
            onChange={(e) => onChangeCanonicalUrl(e.target.value)}
            placeholder="https://prabusakti.vercel.app/berita/..."
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="seo-og-image" className="block text-[11px] text-[#475569]">
              OG Image Khusus Media Sosial (Opsional)
            </label>
            {hasMediaLibrary && (
              <button
                type="button"
                onClick={onOpenOgMediaPicker}
                className="text-[11px] font-semibold text-[#081B3A] underline"
              >
                Pilih dari Media
              </button>
            )}
          </div>
          <input
            id="seo-og-image"
            type="text"
            value={ogImageUrl}
            onChange={(e) => onChangeOgImageUrl(e.target.value)}
            placeholder="https://... (kosongkan untuk memakai Gambar Utama)"
            className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-mono-tabular"
          />
          {ogImageUrl && (
            <div className="flex items-center gap-2 mt-2 p-2 bg-[#F4F5F7] border border-slate-200 rounded">
              <img
                src={ogImageUrl}
                alt="Pratinjau OG image"
                className="h-10 w-16 object-cover rounded border border-slate-200 shrink-0"
              />
              <button
                type="button"
                onClick={() => onChangeOgImageUrl('')}
                className="text-[11px] text-[#B52335] hover:underline"
              >
                Hapus OG Image
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
