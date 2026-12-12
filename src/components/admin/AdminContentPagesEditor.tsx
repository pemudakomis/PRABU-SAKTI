import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fetchAllContentPages, saveContentPage } from '../../services/firestoreService';
import { TiptapEditor } from './TiptapEditor';
import type { ContentPage } from '../../types/editorial';

export function AdminContentPagesEditor() {
  const { user, role } = useAuth();
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('tentang-kami');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [savedMsg, setSavedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);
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

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const handleSelect = (slug: string) => {
    setSelectedSlug(slug);
    setSavedMsg('');
    setErrorMsg('');
    setDirty(false);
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
      setDirty(false);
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
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap gap-2">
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
        {dirty && (
          <span className="text-xs text-amber-700 font-medium">Perubahan belum disimpan</span>
        )}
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
          onChange={(e) => {
            setTitle(e.target.value);
            setDirty(true);
          }}
          placeholder="Judul halaman"
          className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-semibold"
          required
        />
        <input
          type="text"
          value={subtitle}
          onChange={(e) => {
            setSubtitle(e.target.value);
            setDirty(true);
          }}
          placeholder="Subjudul"
          className="w-full px-3 py-2 border border-slate-300 rounded"
        />
        <TiptapEditor
          valueHtml={contentHtml}
          onChange={(html) => {
            setContentHtml(html);
            setDirty(true);
          }}
        />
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
