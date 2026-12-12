import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatWibDate, sanitizeArticleHtml } from '../../lib/editorial';
import { AccessibleModal } from './AccessibleModal';
import type { ArticleRevision, ArticleStatus, MediaItem } from '../../types/editorial';

export function ArticlePreviewModal({
  open,
  onClose,
  status,
  title,
  subtitle,
  contentHtml,
}: {
  open: boolean;
  onClose: () => void;
  status: ArticleStatus;
  title: string;
  subtitle: string;
  contentHtml: string;
}) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      titleId="article-preview-title"
      maxWidthClass="max-w-3xl"
      backdropClassName="bg-black/60"
    >
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#B52335]">
          Pratinjau Redaksi ({status})
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
        >
          Tutup
        </button>
      </div>
      <h2 id="article-preview-title" className="font-editorial text-2xl font-bold text-[#081B3A]">
        {title || 'Tanpa Judul'}
      </h2>
      {subtitle && <p className="text-sm text-[#475569]">{subtitle}</p>}
      <div
        className="editorial-prose"
        dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(contentHtml) }}
      />
    </AccessibleModal>
  );
}

export function ArticleRevisionsModal({
  open,
  onClose,
  revisions,
  onRestore,
}: {
  open: boolean;
  onClose: () => void;
  revisions: ArticleRevision[];
  onRestore: (revision: ArticleRevision) => void;
}) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      titleId="article-revisions-title"
      maxWidthClass="max-w-2xl"
      backdropClassName="bg-black/60"
    >
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <h2 id="article-revisions-title" className="font-editorial text-lg font-bold text-[#081B3A]">
          Riwayat Revisi Artikel
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
        >
          Tutup
        </button>
      </div>
      <div className="divide-y divide-slate-200">
        {revisions.map((rev) => (
          <div key={rev.id} className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#172033]">{rev.title}</p>
              <p className="text-xs text-[#475569] font-mono-tabular">
                {rev.editorName} · {formatWibDate(rev.createdAt, { includeTime: true })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRestore(rev)}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#081B3A] text-xs font-semibold text-[#081B3A] rounded hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Pulihkan</span>
            </button>
          </div>
        ))}
      </div>
    </AccessibleModal>
  );
}

export function ArticleMediaPickerModal({
  open,
  onClose,
  mediaList,
  isInlineInsert,
  inlineUrlInput,
  inlineAltInput,
  onChangeInlineUrl,
  onChangeInlineAlt,
  onInsertInlineUrl,
  onSelectMedia,
}: {
  open: boolean;
  onClose: () => void;
  mediaList: MediaItem[];
  isInlineInsert: boolean;
  inlineUrlInput: string;
  inlineAltInput: string;
  onChangeInlineUrl: (val: string) => void;
  onChangeInlineAlt: (val: string) => void;
  onInsertInlineUrl: () => void;
  onSelectMedia: (item: MediaItem) => void;
}) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      titleId="article-media-picker-title"
      maxWidthClass="max-w-2xl"
      backdropClassName="bg-black/60"
    >
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <h2 id="article-media-picker-title" className="font-editorial text-lg font-bold text-[#081B3A]">
          {isInlineInsert ? 'Sisipkan Gambar ke Isi Artikel' : 'Pilih Gambar dari Media Library'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 border border-slate-300 rounded text-xs font-semibold"
        >
          Tutup
        </button>
      </div>
      {isInlineInsert && (
        <div className="p-3 bg-[#F4F5F7] border border-slate-200 rounded space-y-2 text-xs">
          <p className="font-semibold text-[#081B3A]">
            Sisipkan lewat URL atau pilih gambar dari Media Library di bawah:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={inlineUrlInput}
              onChange={(e) => onChangeInlineUrl(e.target.value)}
              placeholder="https://... atau /assets/..."
              className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
            <input
              type="text"
              value={inlineAltInput}
              onChange={(e) => onChangeInlineAlt(e.target.value)}
              placeholder="Alt text gambar"
              className="px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <button
            type="button"
            onClick={onInsertInlineUrl}
            className="px-3 py-1.5 bg-[#081B3A] text-white font-semibold rounded"
          >
            Sisipkan URL Gambar
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {mediaList
          .filter((m) => m.mimeType !== 'application/pdf')
          .map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMedia(m)}
              className="border border-slate-200 rounded overflow-hidden text-left hover:border-[#081B3A]"
            >
              <img
                src={m.url}
                alt={m.altText}
                className="w-full h-24 object-cover"
              />
              <p className="p-2 text-[11px] truncate font-medium">{m.filename}</p>
            </button>
          ))}
      </div>
    </AccessibleModal>
  );
}
