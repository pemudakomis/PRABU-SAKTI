import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatWibDate, getContentOriginLabel } from '../../lib/editorialLite';
import { AppLink, useRouter } from '../../lib/router';
import { getSiteOrigin, useDocumentSeo } from '../../lib/seo';
import { SafeImage } from '../shared/SafeImage';
import type { Article, Author, Category, SiteSetting, Tag } from '../../types/editorial';

const PAGE_SIZE = 8;

export function TaxonomyArchivePage({
  mode,
  slug,
  articles,
  categories,
  tags,
  authors,
  siteSettings,
}: {
  mode: 'category' | 'tag' | 'author';
  slug: string;
  articles: Article[];
  categories: Category[];
  tags: Tag[];
  authors: Author[];
  siteSettings: SiteSetting;
}) {
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const currentPage = Math.max(1, Number(params.get('page') || '1') || 1);

  const category = mode === 'category' ? categories.find((c) => c.slug === slug) : undefined;
  const tag = mode === 'tag' ? tags.find((t) => t.slug === slug) : undefined;
  const author = mode === 'author' ? authors.find((a) => a.slug === slug) : undefined;
  const entityMissing =
    mode === 'category' ? !category : mode === 'tag' ? !tag : !author;

  const filtered = useMemo(() => {
    if (mode === 'category') return articles.filter((a) => a.categorySlug === slug);
    if (mode === 'tag') return articles.filter((a) => a.tagSlugs.includes(slug));
    return articles.filter((a) => a.authorSlug === slug);
  }, [articles, mode, slug]);

  const title =
    mode === 'category'
      ? category?.name || slug
      : mode === 'tag'
        ? `Topik: #${tag?.name || slug}`
        : author?.name || slug;

  const description =
    mode === 'category'
      ? category?.description || `Kumpulan berita rubrik ${title}.`
      : mode === 'tag'
        ? tag?.description || `Berita dan laporan dengan topik ${title}.`
        : author?.bio || `Profil penulis dan daftar tulisan ${title}.`;

  const basePath =
    mode === 'category'
      ? `/kategori/${slug}`
      : mode === 'tag'
        ? `/tag/${slug}`
        : `/penulis/${slug}`;

  const origin = getSiteOrigin();
  const jsonLd = useMemo(
    () => [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Beranda', item: origin },
          { '@type': 'ListItem', position: 2, name: title, item: `${origin}${basePath}` },
        ],
      },
      ...(mode === 'author' && author
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'Person',
              name: author.name,
              jobTitle: author.roleTitle,
              url: `${origin}/penulis/${author.slug}`,
            },
          ]
        : []),
    ],
    [author, basePath, mode, origin, title]
  );

  useDocumentSeo({
    title: `${title} — ${siteSettings.siteName}`,
    description,
    canonicalPath: currentPage > 1 ? `${basePath}?page=${currentPage}` : basePath,
    noindex: entityMissing,
    jsonLd,
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <nav aria-label="Breadcrumb" className="text-xs text-[#475569] mb-5 flex items-center gap-2">
        <AppLink href="/" className="hover:text-[#081B3A]">
          Beranda
        </AppLink>
        <span aria-hidden="true">/</span>
        <span className="text-[#172033] font-medium">{title}</span>
      </nav>

      <header className="pb-6 mb-8 border-b border-slate-200">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B52335] mb-1">
          {mode === 'category' ? 'Rubrik Berita' : mode === 'tag' ? 'Topik Tag' : 'Profil Penulis'}
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#081B3A] mb-2">
          {title}
        </h1>
        {mode === 'author' && author?.roleTitle && (
          <p className="text-sm font-semibold text-[#081B3A] mb-2">{author.roleTitle}</p>
        )}
        <p className="text-sm text-[#475569] max-w-2xl">{description}</p>
      </header>

      {paged.length === 0 ? (
        <div className="py-12 text-center bg-[#F4F5F7] border border-slate-200 rounded-md space-y-2">
          <p className="text-sm text-[#475569]">
            {entityMissing
              ? 'Arsip atau halaman yang Anda cari tidak ditemukan.'
              : 'Belum ada berita terbit pada arsip ini.'}
          </p>
          {entityMissing && (
            <AppLink href="/" className="inline-block text-xs font-semibold text-[#081B3A] underline">
              Kembali ke Beranda
            </AppLink>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {paged.map((art) => (
            <article key={art.id} className="flex flex-col">
              <AppLink href={`/berita/${art.slug}`} className="block mb-3">
                <SafeImage
                  src={art.featuredImageUrl}
                  alt={art.featuredImageAlt || art.title}
                  fallbackTitle={art.title}
                  aspectClass="aspect-[4/3]"
                  containerClassName="rounded border border-slate-200"
                />
              </AppLink>
              <div className="text-xs text-[#475569] mb-1 flex items-center gap-2">
                <span className="font-semibold text-[#081B3A]">{art.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span>{getContentOriginLabel(art.contentOrigin)}</span>
              </div>
              <h2 className="font-editorial text-lg font-bold leading-snug text-[#172033] mb-2">
                <AppLink href={`/berita/${art.slug}`} className="hover:text-[#B52335]">
                  {art.title}
                </AppLink>
              </h2>
              <p className="text-xs text-[#475569] line-clamp-2 mb-3 flex-1">{art.excerpt}</p>
              <time className="font-mono-tabular text-xs text-[#475569]">
                {formatWibDate(art.publishedAt || art.createdAt, { short: true })}
              </time>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-10 pt-6 border-t border-slate-200 flex items-center justify-center gap-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => navigate(p === 1 ? basePath : `${basePath}?page=${p}`)}
              className={`px-3.5 py-1.5 text-xs font-mono-tabular font-semibold rounded border ${
                p === currentPage
                  ? 'bg-[#081B3A] text-white border-[#081B3A]'
                  : 'bg-white text-[#172033] border-slate-300 hover:border-[#081B3A]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SearchPage({
  articles,
  siteSettings,
}: {
  articles: Article[];
  siteSettings: SiteSetting;
}) {
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const initialQuery = params.get('q') || '';
  const [queryInput, setQueryInput] = useState(initialQuery);

  useDocumentSeo({
    title: initialQuery
      ? `Hasil Pencarian "${initialQuery}" — ${siteSettings.siteName}`
      : `Pencarian Berita — ${siteSettings.siteName}`,
    description: 'Cari berita terbit di portal PRABU SAKTI.',
    canonicalPath: '/pencarian',
    noindex: true,
  });

  const normalizedTerm = initialQuery.trim().toLowerCase();
  const results = useMemo(() => {
    if (!normalizedTerm) return [];
    return articles.filter((a) => {
      const hay = `${a.title} ${a.subtitle ?? ''} ${a.excerpt} ${a.categoryName} ${a.tagNames.join(' ')} ${a.authorName}`.toLowerCase();
      return hay.includes(normalizedTerm);
    });
  }, [articles, normalizedTerm]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/pencarian?q=${encodeURIComponent(queryInput.trim())}`);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="font-editorial text-3xl font-bold text-[#081B3A] mb-4">
        Pencarian Berita
      </h1>
      <form onSubmit={handleSubmit} className="flex gap-2 mb-8">
        <label htmlFor="search-page-input" className="sr-only">
          Kata kunci pencarian
        </label>
        <input
          id="search-page-input"
          type="search"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="Ketik judul, kategori, atau topik berita..."
          className="flex-1 px-4 py-2.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-[#081B3A]"
        />
        <button
          type="submit"
          className="px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded inline-flex items-center gap-2 hover:bg-[#0f2b57]"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Cari</span>
        </button>
      </form>

      {!normalizedTerm ? (
        <p className="text-sm text-[#475569]">
          Masukkan kata kunci untuk mencari artikel yang telah diterbitkan.
        </p>
      ) : results.length === 0 ? (
        <div className="bg-[#F4F5F7] border border-slate-200 rounded-md p-8 text-center">
          <p className="text-sm font-medium text-[#172033] mb-1">
            Tidak ada artikel yang cocok dengan &ldquo;{initialQuery}&rdquo;.
          </p>
          <p className="text-xs text-[#475569]">
            Coba gunakan kata kunci yang lebih umum atau telusuri rubrik kategori di menu utama.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          <p className="text-xs text-[#475569] pb-4 font-mono-tabular">
            Menampilkan {results.length} hasil untuk &ldquo;{initialQuery}&rdquo;
          </p>
          {results.map((art) => (
            <article key={art.id} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-5">
              <AppLink href={`/berita/${art.slug}`} className="sm:col-span-4 block">
                <SafeImage
                  src={art.featuredImageUrl}
                  alt={art.featuredImageAlt || art.title}
                  fallbackTitle={art.title}
                  aspectClass="aspect-[4/3]"
                  containerClassName="rounded border border-slate-200"
                />
              </AppLink>
              <div className="sm:col-span-8">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#081B3A]">
                  {art.categoryName}
                </span>
                <h2 className="font-editorial text-xl font-bold text-[#172033] mt-1 mb-2">
                  <AppLink href={`/berita/${art.slug}`} className="hover:text-[#B52335]">
                    {art.title}
                  </AppLink>
                </h2>
                <p className="text-sm text-[#475569] line-clamp-2 mb-2">{art.excerpt}</p>
                <time className="font-mono-tabular text-xs text-[#475569]">
                  {formatWibDate(art.publishedAt || art.createdAt, { includeTime: true })}
                </time>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
