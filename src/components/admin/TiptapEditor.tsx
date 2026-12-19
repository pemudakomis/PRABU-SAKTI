import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Heading2,
  Heading3,
  Heading4,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import {
  isSafeHttpUrl,
  isValidImageReferenceClient,
} from '../../lib/editorialLite';

export function TiptapEditor({
  valueHtml,
  onChange,
  placeholder = 'Tulis isi berita dengan struktur editorial yang jelas...',
  onOpenMediaPicker,
}: {
  valueHtml: string;
  onChange: (html: string, jsonString: string) => void;
  placeholder?: string;
  onOpenMediaPicker?: (insertImage: (url: string, alt: string, caption?: string) => boolean) => void;
}) {
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageAltInput, setImageAltInput] = useState('');
  const [imageCaptionInput, setImageCaptionInput] = useState('');
  const [imageError, setImageError] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      Image.configure({
        allowBase64: true,
        HTMLAttributes: {
          class: 'rounded-md my-4',
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: valueHtml || '<p></p>',
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML(), JSON.stringify(ed.getJSON()));
    },
  });

  useEffect(() => {
    if (editor && !editor.isDestroyed && valueHtml !== editor.getHTML()) {
      editor.commands.setContent(valueHtml || '<p></p>', { emitUpdate: false });
    }
  }, [editor, valueHtml]);

  if (!editor) {
    return (
      <div className="border border-slate-300 rounded-md p-4 min-h-[340px] bg-slate-50 text-xs text-[#475569]">
        Memuat editor editorial...
      </div>
    );
  }

  const insertSafeImage = (url: string, alt: string, caption?: string): boolean => {
    const trimmed = url.trim();
    if (!isValidImageReferenceClient(trimmed)) return false;
    const safeAlt = alt.trim() || 'Foto berita';
    editor.chain().focus().setImage({ src: trimmed, alt: safeAlt }).run();
    if (caption?.trim()) {
      const escapedCaption = caption
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      editor.chain().focus().insertContent(`<p><em>${escapedCaption}</em></p>`).run();
    }
    return true;
  };

  const handleOpenLinkDialog = () => {
    const existingHref = String(editor.getAttributes('link').href || '');
    setLinkUrlInput(existingHref);
    setLinkError('');
    setImageDialogOpen(false);
    setLinkDialogOpen((prev) => !prev);
  };

  const handleApplyLink = () => {
    const raw = linkUrlInput.trim();
    if (!raw) {
      editor.chain().focus().unsetLink().run();
      setLinkDialogOpen(false);
      return;
    }
    if (!isSafeHttpUrl(raw)) {
      setLinkError('URL tautan harus diawali https://, http://, atau /.');
      return;
    }
    editor.chain().focus().setLink({ href: raw }).run();
    setLinkDialogOpen(false);
    setLinkUrlInput('');
    setLinkError('');
  };

  const handleAddImage = () => {
    if (onOpenMediaPicker) {
      setLinkDialogOpen(false);
      onOpenMediaPicker(insertSafeImage);
      return;
    }
    setLinkDialogOpen(false);
    setImageUrlInput('');
    setImageAltInput('');
    setImageCaptionInput('');
    setImageError('');
    setImageDialogOpen((prev) => !prev);
  };

  const handleApplyFallbackImage = () => {
    const trimmedUrl = imageUrlInput.trim();
    if (!trimmedUrl || !isValidImageReferenceClient(trimmedUrl)) {
      setImageError('URL gambar harus berupa https://..., path lokal (/...), atau gambar Media Library (maks ~190 KB).');
      return;
    }
    insertSafeImage(trimmedUrl, imageAltInput.trim() || 'Foto berita', imageCaptionInput);
    setImageDialogOpen(false);
    setImageUrlInput('');
    setImageAltInput('');
    setImageCaptionInput('');
    setImageError('');
  };

  const ToolbarButton = ({
    active,
    onClick,
    label,
    children,
  }: {
    active?: boolean;
    onClick: () => void;
    label: string;
    children: React.ReactNode;
  }) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active ? true : undefined}
      title={label}
      className={`h-8 min-w-[32px] px-2 rounded text-xs inline-flex items-center justify-center transition-colors ${
        active
          ? 'bg-[#081B3A] text-white'
          : 'bg-white text-[#172033] hover:bg-slate-100 border border-slate-200'
      }`}
    >
      {children}
    </button>
  );

  return (
    <div className="border border-slate-300 rounded-md overflow-hidden bg-white">
      <div
        role="toolbar"
        aria-label="Pemformatan teks artikel"
        className="bg-[#F4F5F7] border-b border-slate-300 p-2 flex flex-wrap gap-1.5"
      >
        <ToolbarButton
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          label="Heading 2"
        >
          <Heading2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          label="Heading 3"
        >
          <Heading3 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('heading', { level: 4 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 4 }).run()}
          label="Heading 4"
        >
          <Heading4 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          label="Tebal"
        >
          <Bold className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          label="Miring"
        >
          <Italic className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          label="Garis Bawah"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          label="Daftar Bullet"
        >
          <List className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          label="Daftar Bernomor"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          label="Kutipan"
        >
          <Quote className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('link') || linkDialogOpen}
          onClick={handleOpenLinkDialog}
          label="Sisipkan Tautan"
        >
          <Link2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          active={imageDialogOpen}
          onClick={handleAddImage}
          label="Sisipkan Gambar"
        >
          <ImagePlus className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          label="Garis Pemisah"
        >
          <Minus className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().undo().run()}
          label="Undo"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().redo().run()}
          label="Redo"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </ToolbarButton>
      </div>

      {linkDialogOpen && (
        <div
          role="region"
          aria-label="Sisipkan tautan"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setLinkDialogOpen(false);
            }
          }}
          className="bg-slate-50 border-b border-slate-300 p-3 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#081B3A]">Sisipkan atau Sunting Tautan</span>
            <button
              type="button"
              aria-label="Tutup panel tautan"
              onClick={() => setLinkDialogOpen(false)}
              className="p-1 rounded text-[#475569] hover:text-[#081B3A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {linkError && (
            <p role="alert" className="text-[#B52335]">
              {linkError}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={linkUrlInput}
              onChange={(e) => {
                setLinkUrlInput(e.target.value);
                if (linkError) setLinkError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyLink();
                }
              }}
              placeholder="https://... atau /halaman"
              aria-label="URL tautan"
              autoFocus
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleApplyLink}
                className="px-3 py-1.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57]"
              >
                Terapkan
              </button>
              {editor.isActive('link') && (
                <button
                  type="button"
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    setLinkDialogOpen(false);
                  }}
                  className="px-3 py-1.5 border border-red-200 text-[#B52335] bg-white font-semibold rounded hover:bg-red-50"
                >
                  Hapus Tautan
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {imageDialogOpen && (
        <div
          role="region"
          aria-label="Sisipkan gambar"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setImageDialogOpen(false);
            }
          }}
          className="bg-slate-50 border-b border-slate-300 p-3 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#081B3A]">Sisipkan Gambar ke Isi Teks</span>
            <button
              type="button"
              aria-label="Tutup panel gambar"
              onClick={() => setImageDialogOpen(false)}
              className="p-1 rounded text-[#475569] hover:text-[#081B3A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {imageError && (
            <p role="alert" className="text-[#B52335]">
              {imageError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={imageUrlInput}
              onChange={(e) => {
                setImageUrlInput(e.target.value);
                if (imageError) setImageError('');
              }}
              placeholder="URL gambar (https://..., /assets/..., data:image/...)"
              aria-label="URL gambar"
              autoFocus
              className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
            <input
              type="text"
              value={imageAltInput}
              onChange={(e) => setImageAltInput(e.target.value)}
              placeholder="Alt text gambar (wajib)"
              aria-label="Alt text gambar"
              className="px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={imageCaptionInput}
              onChange={(e) => setImageCaptionInput(e.target.value)}
              placeholder="Keterangan foto (caption, opsional)"
              aria-label="Keterangan foto"
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded bg-white"
            />
            <button
              type="button"
              onClick={handleApplyFallbackImage}
              className="px-3 py-1.5 bg-[#081B3A] text-white font-semibold rounded hover:bg-[#0f2b57] whitespace-nowrap"
            >
              Sisipkan Gambar
            </button>
          </div>
        </div>
      )}

      <div className="p-4 editorial-prose max-w-none">
        <EditorContent editor={editor} />
      </div>
      {valueHtml.length >= 150000 && (
        <div
          role={valueHtml.length > 200000 ? 'alert' : 'status'}
          className={`border-t px-4 py-2 text-[11px] font-mono-tabular ${
            valueHtml.length > 200000
              ? 'border-red-200 bg-red-50 text-[#B52335] font-semibold'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          Ukuran HTML isi berita: {valueHtml.length.toLocaleString('id-ID')}/200.000 karakter.
          {valueHtml.length > 200000
            ? ' Melebihi batas Firestore — hapus atau ganti gambar inline dengan URL eksternal.'
            : ' Mendekati batas Firestore — utamakan URL gambar eksternal/Cloudinary.'}
        </div>
      )}
    </div>
  );
}
