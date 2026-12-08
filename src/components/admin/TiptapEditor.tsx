import { useEffect } from 'react';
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
} from 'lucide-react';
import { isSafeEditorImageUrl, isSafeHttpUrl } from '../../lib/editorial';

export function TiptapEditor({
  valueHtml,
  onChange,
  placeholder = 'Tulis isi berita dengan struktur editorial yang jelas...',
  onOpenMediaPicker,
}: {
  valueHtml: string;
  onChange: (html: string, jsonString: string) => void;
  placeholder?: string;
  onOpenMediaPicker?: (insertImage: (url: string, alt: string, caption?: string) => void) => void;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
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
    if (editor && valueHtml !== editor.getHTML()) {
      editor.commands.setContent(valueHtml || '<p></p>', { emitUpdate: false });
    }
  }, [editor, valueHtml]);

  if (!editor) {
    return (
      <div className="border border-slate-300 rounded-md p-4 min-h-[340px] bg-slate-50 text-xs text-[#64748B]">
        Memuat editor editorial...
      </div>
    );
  }

  const insertSafeImage = (url: string, alt: string, caption?: string) => {
    const trimmed = url.trim();
    if (!isSafeEditorImageUrl(trimmed)) return;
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
  };

  const handleAddLink = () => {
    const raw = window.prompt('Masukkan URL tautan (https://...):');
    if (!raw) return;
    if (!isSafeHttpUrl(raw)) return;
    editor.chain().focus().setLink({ href: raw }).run();
  };

  const handleAddImage = () => {
    if (onOpenMediaPicker) {
      onOpenMediaPicker(insertSafeImage);
      return;
    }
    const url = window.prompt('Masukkan URL gambar (https://..., /assets/..., atau data:image/...):');
    if (!url || !isSafeEditorImageUrl(url)) return;
    const alt = window.prompt('Masukkan teks alternatif (alt text) gambar:') || 'Foto berita';
    const caption = window.prompt('Masukkan keterangan foto (caption, opsional):') || '';
    insertSafeImage(url, alt, caption);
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
          active={editor.isActive('link')}
          onClick={handleAddLink}
          label="Sisipkan Tautan"
        >
          <Link2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={handleAddImage} label="Sisipkan Gambar">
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

      <div className="p-4 editorial-prose max-w-none">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
