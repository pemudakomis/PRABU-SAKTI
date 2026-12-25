import {
  getOptionalServiceAccountAccessToken,
  queryFirestorePublicStrict,
} from './firebaseRest.js';
import {
  BOOTSTRAP_DEFAULT_CATEGORIES,
  BOOTSTRAP_DEFAULT_SITE_SETTING,
} from './publicBootstrap.js';
import {
  SERVER_DEFAULT_OG_IMAGE_PATH,
  SERVER_OFFICIAL_LOGO_PATH,
} from './seoXml.js';
import {
  STATIC_PAGE_DEFAULTS,
  SeoPageResolution,
  buildNotFoundSeoMeta,
  findActiveRedirectTargetServer,
  formatSeoTitleServer,
  getSiteMetaSummaryServer,
  resolveAbsoluteServerImageUrl,
} from './seoHtml.js';

export async function resolvePublicPageSeo(
  origin: string,
  params: {
    kind?: string;
    slug?: string;
    page?: number;
    path?: string;
    skipRemoteLookup?: boolean;
  }
): Promise<SeoPageResolution> {
  const cleanOrigin = origin.replace(/\/$/, '');
  const kind = (params.kind ?? 'notfound').trim().toLowerCase();
  const cleanSlug = (params.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const pageNum = Number.isFinite(params.page) && (params.page ?? 1) > 1 ? Math.floor(params.page!) : 1;

  if (kind === 'notfound') {
    return {
      kind: 'html',
      status: 404,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=1800',
      meta: buildNotFoundSeoMeta(cleanOrigin, BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
    };
  }

  if (kind === 'search') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=1800',
      meta: {
        title: `Pencarian Berita — ${BOOTSTRAP_DEFAULT_SITE_SETTING.siteName}`,
        description: 'Telusuri arsip berita dan publikasi kegiatan sosial PRABU SAKTI.',
        canonicalUrl: `${cleanOrigin}/pencarian`,
        ogType: 'website',
        ogImage: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: true,
        jsonLd: [],
      },
    };
  }

  const saToken = params.skipRemoteLookup ? null : await getOptionalServiceAccountAccessToken();
  const siteSummary = params.skipRemoteLookup
    ? {
        siteName: BOOTSTRAP_DEFAULT_SITE_SETTING.siteName,
        tagline: BOOTSTRAP_DEFAULT_SITE_SETTING.tagline,
        description: BOOTSTRAP_DEFAULT_SITE_SETTING.description,
      }
    : await getSiteMetaSummaryServer(saToken);
  const defaultOg = `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`;

  if (kind === 'home') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=1800',
      meta: {
        title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
        description: siteSummary.description,
        canonicalUrl: `${cleanOrigin}/`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'NewsMediaOrganization',
            name: siteSummary.siteName,
            url: cleanOrigin,
            logo: `${cleanOrigin}${SERVER_OFFICIAL_LOGO_PATH}`,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: siteSummary.siteName,
            url: cleanOrigin,
            potentialAction: {
              '@type': 'SearchAction',
              target: `${cleanOrigin}/pencarian?q={search_term_string}`,
              'query-input': 'required name=search_term_string',
            },
          },
        ],
      },
    };
  }

  if (kind === 'social-list') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=1800',
      meta: {
        title: `PRABU SAKTI PEDULI — Publikasi Aksi Sosial | ${siteSummary.siteName}`,
        description:
          'Dokumentasi kegiatan sosial, penyaluran bantuan kemanusiaan, dan laporan program PRABU SAKTI PEDULI.',
        canonicalUrl: `${cleanOrigin}/sosial`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Aksi Sosial', item: `${cleanOrigin}/sosial` },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'contact') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=1800, stale-while-revalidate=3600',
      meta: {
        title: `Kontak & Hak Jawab — ${siteSummary.siteName}`,
        description: 'Hubungi redaksi PRABU SAKTI untuk pengiriman informasi, hak jawab, atau kolaborasi aksi sosial.',
        canonicalUrl: `${cleanOrigin}/kontak`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Kontak', item: `${cleanOrigin}/kontak` },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'static') {
    const def = STATIC_PAGE_DEFAULTS[cleanSlug];
    if (!def) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=600, stale-while-revalidate=1800',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'contentPages' }],
            select: {
              fields: ['title', 'subtitle', 'seoTitle', 'seoDescription'].map((fieldPath) => ({
                fieldPath,
              })),
            },
            where: {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: cleanSlug },
              },
            },
            limit: 1,
          },
          2500,
          saToken
        );
    const data = res.ok ? res.docs[0]?.data : undefined;
    const rawTitle = String(data?.seoTitle || data?.title || def.title);
    const pageTitle = formatSeoTitleServer(rawTitle, siteSummary.siteName);
    const pageDesc = String(data?.seoDescription || data?.subtitle || def.description).slice(0, 320);

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=1800, stale-while-revalidate=86400',
      meta: {
        title: pageTitle,
        description: pageDesc,
        canonicalUrl: `${cleanOrigin}/${cleanSlug}`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              {
                '@type': 'ListItem',
                position: 2,
                name: String(data?.title || def.title),
                item: `${cleanOrigin}/${cleanSlug}`,
              },
            ],
          },
        ],
      },
    };
  }

  if (!cleanSlug || cleanSlug.length < 2) {
    return {
      kind: 'html',
      status: 404,
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=1200',
      meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
    };
  }

  if (kind === 'article') {
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'articles' }],
            select: {
              fields: [
                'title',
                'slug',
                'excerpt',
                'seoTitle',
                'seoDescription',
                'ogImageUrl',
                'canonicalUrl',
                'featuredImageUrl',
                'categoryName',
                'categorySlug',
                'authorName',
                'authorSlug',
                'publishedAt',
                'createdAt',
                'updatedAt',
                'deletedAt',
              ].map((fieldPath) => ({ fieldPath })),
            },
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: { fieldPath: 'slug' },
                      op: 'EQUAL',
                      value: { stringValue: cleanSlug },
                    },
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath: 'status' },
                      op: 'EQUAL',
                      value: { stringValue: 'PUBLISHED' },
                    },
                  },
                ],
              },
            },
            limit: 1,
          },
          3500,
          saToken
        );

    if (!res.ok) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/berita/${cleanSlug}`,
          ogType: 'article',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.docs.find((d) => !d.data.deletedAt);
    if (!doc) {
      const toSlug = await findActiveRedirectTargetServer(cleanSlug, saToken);
      if (toSlug) {
        return { kind: 'redirect', status: 301, location: `/berita/${toSlug}` };
      }
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=300, stale-while-revalidate=1200',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const a = doc.data;
    const rawHeadline = String(a.seoTitle || a.title || siteSummary.siteName);
    const title = formatSeoTitleServer(rawHeadline, siteSummary.siteName);
    const description = String(
      a.seoDescription || a.excerpt || siteSummary.description
    ).slice(0, 320);
    const articleSlug = String(a.slug || cleanSlug);
    const rawCanonical = typeof a.canonicalUrl === 'string' ? a.canonicalUrl.trim() : '';
    const canonicalUrl = /^https:\/\/[^\s]+$/i.test(rawCanonical)
      ? rawCanonical
      : `${cleanOrigin}/berita/${articleSlug}`;
    const resolvedImg = resolveAbsoluteServerImageUrl(
      a.ogImageUrl || a.featuredImageUrl,
      cleanOrigin
    );
    const categoryName = String(a.categoryName || 'Berita');
    const categorySlug = String(a.categorySlug || 'nasional');
    const authorName = String(a.authorName || 'Redaksi PRABU SAKTI');
    const authorSlug = String(a.authorSlug || 'redaksi');
    const datePublished = String(a.publishedAt || a.createdAt || new Date().toISOString());
    const dateModified = String(a.updatedAt || datePublished);

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=3600',
      meta: {
        title,
        description,
        canonicalUrl,
        ogType: 'article',
        ogImage: resolvedImg.url,
        ...(resolvedImg.width && resolvedImg.height
          ? { ogImageWidth: resolvedImg.width, ogImageHeight: resolvedImg.height }
          : {}),
        ...(resolvedImg.type ? { ogImageType: resolvedImg.type } : {}),
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              {
                '@type': 'ListItem',
                position: 2,
                name: categoryName,
                item: `${cleanOrigin}/kategori/${categorySlug}`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: String(a.title || rawHeadline),
                item: canonicalUrl,
              },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'NewsArticle',
            headline: String(a.title || rawHeadline),
            description,
            image: [resolvedImg.url],
            datePublished,
            dateModified,
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': canonicalUrl,
            },
            author: {
              '@type': 'Person',
              name: authorName,
              url: `${cleanOrigin}/penulis/${authorSlug}`,
            },
            publisher: {
              '@type': 'NewsMediaOrganization',
              name: siteSummary.siteName,
              logo: {
                '@type': 'ImageObject',
                url: `${cleanOrigin}${SERVER_OFFICIAL_LOGO_PATH}`,
              },
            },
          },
        ],
      },
    };
  }

  if (kind === 'social') {
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'socialActivities' }],
            select: {
              fields: [
                'title',
                'slug',
                'reportSummary',
                'region',
                'coverImageUrl',
                'deletedAt',
              ].map((fieldPath) => ({ fieldPath })),
            },
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: { fieldPath: 'slug' },
                      op: 'EQUAL',
                      value: { stringValue: cleanSlug },
                    },
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath: 'status' },
                      op: 'EQUAL',
                      value: { stringValue: 'PUBLISHED' },
                    },
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath: 'publicationConsentConfirmed' },
                      op: 'EQUAL',
                      value: { booleanValue: true },
                    },
                  },
                ],
              },
            },
            limit: 1,
          },
          3500,
          saToken
        );

    if (!res.ok) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `Aksi Sosial — ${siteSummary.siteName}`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/sosial/${cleanSlug}`,
          ogType: 'website',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.docs.find((d) => !d.data.deletedAt);
    if (!doc) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=300, stale-while-revalidate=1200',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const s = doc.data;
    const rawTitle = String(s.title || 'Aksi Sosial');
    const description = String(
      s.reportSummary || `Laporan aksi sosial ${rawTitle} di ${String(s.region || 'Indonesia')}.`
    ).slice(0, 320);
    const resolvedImg = resolveAbsoluteServerImageUrl(s.coverImageUrl, cleanOrigin);
    const canonicalUrl = `${cleanOrigin}/sosial/${String(s.slug || cleanSlug)}`;

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=3600',
      meta: {
        title: formatSeoTitleServer(rawTitle, 'PRABU SAKTI PEDULI'),
        description,
        canonicalUrl,
        ogType: 'article',
        ogImage: resolvedImg.url,
        ...(resolvedImg.width && resolvedImg.height
          ? { ogImageWidth: resolvedImg.width, ogImageHeight: resolvedImg.height }
          : {}),
        ...(resolvedImg.type ? { ogImageType: resolvedImg.type } : {}),
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Aksi Sosial', item: `${cleanOrigin}/sosial` },
              { '@type': 'ListItem', position: 3, name: rawTitle, item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'category' || kind === 'tag' || kind === 'author') {
    const collectionId =
      kind === 'category' ? 'categories' : kind === 'tag' ? 'tags' : 'authors';
    const baseSegment =
      kind === 'category' ? 'kategori' : kind === 'tag' ? 'tag' : 'penulis';

    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId }],
            select: {
              fields: (
                kind === 'author'
                  ? ['name', 'bio', 'roleTitle']
                  : ['name', 'description']
              ).map((fieldPath) => ({ fieldPath })),
            },
            where: {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: cleanSlug },
              },
            },
            limit: 1,
          },
          3000,
          saToken
        );

    const fallbackCat =
      kind === 'category'
        ? BOOTSTRAP_DEFAULT_CATEGORIES.find((c) => c.slug === cleanSlug)
        : undefined;

    if (!res.ok && !fallbackCat) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/${baseSegment}/${cleanSlug}${pageNum > 1 ? `?page=${pageNum}` : ''}`,
          ogType: 'website',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.ok ? res.docs[0]?.data : undefined;
    if (!doc && !fallbackCat) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=300, stale-while-revalidate=1200',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const entityName = String(doc?.name || fallbackCat?.name || cleanSlug);
    const label = kind === 'tag' ? `Topik: #${entityName}` : entityName;
    const description = String(
      doc?.description ||
        doc?.bio ||
        (kind === 'category'
          ? `Kumpulan berita terbaru, laporan mendalam, dan informasi terkini rubrik ${entityName} di ${siteSummary.siteName}.`
          : kind === 'tag'
            ? `Berita dan laporan dengan topik ${label} di portal ${siteSummary.siteName}.`
            : `Profil penulis dan daftar tulisan lengkap ${entityName} di ${siteSummary.siteName}.`)
    ).slice(0, 320);

    const basePathUrl = `${cleanOrigin}/${baseSegment}/${cleanSlug}`;
    const canonicalUrl = pageNum > 1 ? `${basePathUrl}?page=${pageNum}` : basePathUrl;
    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
          { '@type': 'ListItem', position: 2, name: label, item: basePathUrl },
        ],
      },
    ];
    if (kind === 'author' && doc) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: entityName,
        jobTitle: String(doc.roleTitle || 'Jurnalis'),
        url: basePathUrl,
      });
    }

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=3600',
      meta: {
        title: formatSeoTitleServer(label, siteSummary.siteName),
        description,
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd,
      },
    };
  }

  return {
    kind: 'html',
    status: 404,
    cacheControl: 'public, s-maxage=300, stale-while-revalidate=1200',
    meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
  };
}
