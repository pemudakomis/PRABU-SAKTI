export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export type ClippingBlock =
  | { type: 'paragraph'; runs: InlineRun[] }
  | { type: 'blockquote'; runs: InlineRun[]; attribution?: string }
  | { type: 'heading'; text: string }
  | { type: 'listItem'; marker: string; runs: InlineRun[] };

export interface ClippingArticleData {
  title: string;
  slug: string;
  excerpt?: string;
  contentHtml?: string;
  categoryName?: string;
  contentOriginLabel?: string;
  authorName?: string;
  publishedAtLabel?: string;
  footerDateLabel?: string;
  featuredImageUrl?: string;
  featuredImageCaption?: string;
  featuredImageAlt?: string;
  tagNames?: string[];
  siteName?: string;
  siteDomain?: string;
  tagline?: string;
  isBreaking?: boolean;
  isHeadline?: boolean;
  isFeatured?: boolean;
}

export interface WrappedLine {
  runs: InlineRun[];
  width: number;
}

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i;
const CLOUDINARY_TRANSFORM_RE =
  /^(?:[^/]*,[^/]*\/|(?:w|h|c|f|q|g|ar|dpr|e|t|fl|bo|b|co|l|u|o|r|x|y|z|a)_[^/]+\/)/i;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  middot: '·',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&([a-z]+);/gi, (full, name: string) => {
      const mapped = NAMED_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

function normalizeTextChunk(raw: string): string {
  return decodeHtmlEntities(raw).replace(/\s+/g, ' ');
}

function parseInlineRuns(fragment: string, initialBold = false, initialItalic = false): InlineRun[] {
  const runs: InlineRun[] = [];
  let boldDepth = initialBold ? 1 : 0;
  let italicDepth = initialItalic ? 1 : 0;

  const pushText = (raw: string) => {
    const text = normalizeTextChunk(raw);
    if (!text) return;
    const isBold = boldDepth > 0;
    const isItalic = italicDepth > 0;
    const prev = runs[runs.length - 1];
    if (prev && Boolean(prev.bold) === isBold && Boolean(prev.italic) === isItalic) {
      prev.text += text;
    } else {
      runs.push({
        text,
        ...(isBold ? { bold: true } : {}),
        ...(isItalic ? { italic: true } : {}),
      });
    }
  };

  const tokenRe = /<(\/?)(strong|b|em|i|br|u|a|span)\b[^>]*>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(fragment)) !== null) {
    if (match.index > lastIndex) {
      pushText(fragment.slice(lastIndex, match.index));
    }
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    if (tag === 'strong' || tag === 'b') {
      boldDepth = Math.max(0, boldDepth + (isClose ? -1 : 1));
    } else if (tag === 'em' || tag === 'i') {
      italicDepth = Math.max(0, italicDepth + (isClose ? -1 : 1));
    } else if (tag === 'br') {
      pushText(' ');
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < fragment.length) {
    pushText(fragment.slice(lastIndex));
  }

  // Strip any remaining unknown tags cleanly
  const cleaned = runs
    .map((r) => ({ ...r, text: r.text.replace(/<[^>]+>/g, '') }))
    .filter((r) => r.text.length > 0);

  if (cleaned.length > 0) {
    cleaned[0] = { ...cleaned[0], text: cleaned[0].text.replace(/^\s+/, '') };
    const lastIdx = cleaned.length - 1;
    cleaned[lastIdx] = { ...cleaned[lastIdx], text: cleaned[lastIdx].text.replace(/\s+$/, '') };
  }

  return cleaned.filter((r) => r.text.length > 0);
}

function stripTagsPlain(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseArticleHtmlToBlocks(
  html: string | undefined,
  fallbackExcerpt?: string
): ClippingBlock[] {
  const source = (html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<figure[\s\S]*?<\/figure>/gi, '')
    .replace(/<img\b[^>]*\/?>/gi, '');

  const blocks: ClippingBlock[] = [];
  const blockRe = /<(h2|h3|h4|p|blockquote|ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(source)) !== null) {
    const tag = match[1].toLowerCase();
    const inner = match[2];

    if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const text = stripTagsPlain(inner);
      if (text) blocks.push({ type: 'heading', text });
      continue;
    }

    if (tag === 'p') {
      const runs = parseInlineRuns(inner);
      if (runs.length > 0) blocks.push({ type: 'paragraph', runs });
      continue;
    }

    if (tag === 'blockquote') {
      const plain = stripTagsPlain(inner);
      if (!plain) continue;
      // Split optional trailing attribution separated by em-dash/en-dash line or <cite>/—
      let quoteHtml = inner;
      let attribution: string | undefined;

      const citeMatch = /<cite\b[^>]*>([\s\S]*?)<\/cite>/i.exec(inner);
      if (citeMatch) {
        attribution = stripTagsPlain(citeMatch[1]).replace(/^[-–—]\s*/, '').trim();
        quoteHtml = inner.replace(citeMatch[0], '');
      } else {
        const dashMatch = /(?:<br\s*\/?>|<\/p>\s*<p[^>]*>|\s)(?:—|–|&mdash;|&ndash;)\s*([^<]{2,120})$/i.exec(
          inner.trim()
        );
        if (dashMatch) {
          attribution = decodeHtmlEntities(dashMatch[1]).trim();
          quoteHtml = inner.slice(0, dashMatch.index);
        }
      }

      const runs = parseInlineRuns(quoteHtml, true, true);
      if (runs.length > 0) {
        blocks.push({
          type: 'blockquote',
          runs,
          ...(attribution ? { attribution } : {}),
        });
      }
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const itemRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let itemMatch: RegExpExecArray | null;
      let idx = 1;
      while ((itemMatch = itemRe.exec(inner)) !== null) {
        const runs = parseInlineRuns(itemMatch[1]);
        if (runs.length > 0) {
          blocks.push({
            type: 'listItem',
            marker: tag === 'ol' ? `${idx}.` : '•',
            runs,
          });
          idx += 1;
        }
      }
    }
  }

  if (blocks.length === 0) {
    const plainFallback = stripTagsPlain(source || fallbackExcerpt || '');
    if (plainFallback) {
      blocks.push({ type: 'paragraph', runs: [{ text: plainFallback }] });
    }
  }

  return blocks;
}

interface StyledToken {
  text: string;
  bold?: boolean;
  italic?: boolean;
  isSpace: boolean;
}

function tokenizeRuns(runs: InlineRun[]): StyledToken[] {
  const tokens: StyledToken[] = [];
  for (const run of runs) {
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({
        text: part,
        bold: run.bold,
        italic: run.italic,
        isSpace: /^\s+$/.test(part),
      });
    }
  }
  return tokens;
}

function appendRun(target: InlineRun[], token: StyledToken) {
  const prev = target[target.length - 1];
  if (
    prev &&
    Boolean(prev.bold) === Boolean(token.bold) &&
    Boolean(prev.italic) === Boolean(token.italic)
  ) {
    prev.text += token.text;
  } else {
    target.push({
      text: token.text,
      ...(token.bold ? { bold: true } : {}),
      ...(token.italic ? { italic: true } : {}),
    });
  }
}

export function wrapInlineRuns(
  runs: InlineRun[],
  maxWidth: number,
  measureFn: (text: string, style: { bold?: boolean; italic?: boolean }) => number,
  options?: { maxLines?: number }
): { lines: WrappedLine[]; overflowTokens: StyledToken[] } {
  const safeMaxWidth = Math.max(40, maxWidth);
  const tokens = tokenizeRuns(runs);
  const lines: WrappedLine[] = [];
  let currentRuns: InlineRun[] = [];
  let currentWidth = 0;
  let pendingSpace: StyledToken | null = null;

  const pushLine = () => {
    lines.push({ runs: currentRuns, width: currentWidth });
    currentRuns = [];
    currentWidth = 0;
    pendingSpace = null;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.isSpace) {
      if (currentRuns.length > 0) {
        pendingSpace = { ...token, text: ' ' };
      }
      continue;
    }

    const tokenWidth = measureFn(token.text, token);
    const spaceWidth = pendingSpace ? measureFn(' ', pendingSpace) : 0;

    if (currentRuns.length > 0 && currentWidth + spaceWidth + tokenWidth > safeMaxWidth) {
      pushLine();
      if (options?.maxLines && lines.length >= options.maxLines) {
        return { lines, overflowTokens: tokens.slice(i) };
      }
    }

    if (currentRuns.length > 0 && pendingSpace) {
      appendRun(currentRuns, pendingSpace);
      currentWidth += spaceWidth;
      pendingSpace = null;
    }

    // Break extraordinarily long words cleanly so text never overflows horizontally
    if (tokenWidth > safeMaxWidth && token.text.length > 6) {
      let chunk = '';
      for (const ch of token.text) {
        const nextChunk = chunk + ch;
        if (chunk && measureFn(nextChunk, token) > safeMaxWidth) {
          const piece: StyledToken = { ...token, text: chunk };
          appendRun(currentRuns, piece);
          currentWidth += measureFn(chunk, token);
          pushLine();
          if (options?.maxLines && lines.length >= options.maxLines) {
            const rest = token.text.slice(token.text.indexOf(ch));
            return {
              lines,
              overflowTokens: [{ ...token, text: rest }, ...tokens.slice(i + 1)],
            };
          }
          chunk = ch;
        } else {
          chunk = nextChunk;
        }
      }
      if (chunk) {
        const piece: StyledToken = { ...token, text: chunk };
        appendRun(currentRuns, piece);
        currentWidth += measureFn(chunk, token);
      }
    } else {
      appendRun(currentRuns, token);
      currentWidth += tokenWidth;
    }
  }

  if (currentRuns.length > 0) {
    pushLine();
  }

  return { lines, overflowTokens: [] };
}

export function tokensToRuns(tokens: StyledToken[]): InlineRun[] {
  const runs: InlineRun[] = [];
  for (const token of tokens) {
    if (runs.length === 0 && token.isSpace) continue;
    appendRun(runs, token.isSpace ? { ...token, text: ' ' } : token);
  }
  return runs;
}

export function computeClippingBannerWords(_flags?: {
  isBreaking?: boolean;
  isHeadline?: boolean;
  isFeatured?: boolean;
}): [string, string] {
  return ['Breaking', 'News'];
}

export function buildClippingFilename(slug: string): string {
  const cleaned = (slug || 'artikel')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return `prabu-sakti-${cleaned || 'artikel'}.png`;
}

export function resolveClippingPhotoUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || /^data:image\/svg/i.test(trimmed)) return '';
  const match = CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (match && match[2] && !CLOUDINARY_TRANSFORM_RE.test(match[2])) {
    return `${match[1]}c_fill,w_900,h_600,g_auto,q_85,f_jpg/${match[2]}`;
  }
  return trimmed;
}

const INDO_MONTHS_UPPER = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

export function formatClippingFooterDate(isoDate?: string | null): string {
  const parsed = isoDate ? new Date(isoDate) : new Date();
  const safeDate = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  try {
    const parts = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'numeric',
      year: 'numeric',
    }).formatToParts(safeDate);
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    const monthNum = Number.parseInt(parts.find((p) => p.type === 'month')?.value ?? '1', 10);
    const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const monthName = INDO_MONTHS_UPPER[Math.max(0, Math.min(11, monthNum - 1))];
    return `${day} ${monthName} ${year}`;
  } catch {
    return `${String(safeDate.getDate()).padStart(2, '0')} ${INDO_MONTHS_UPPER[safeDate.getMonth()]} ${safeDate.getFullYear()}`;
  }
}

/** Exact half-scale A4 portrait ratio matching the PRABU SAKTI 2480x3508 template */
export const CLIPPING_TEMPLATE_WIDTH = 1240;
export const CLIPPING_TEMPLATE_HEIGHT = 1754;

const ABBR_SUFFIX_RE =
  /(?:\b(?:Rp|No|Dr|Drs|Ir|Prof|H|Hj|Moh|M|S|A|B|C|D|Kec|Kel|Kab|Des|Prov|Jl|dll|dsb|dkk|tsb|Yth|St|Bpk|Ibu)\.?|\d)$/i;

/** Split Indonesian news paragraphs into sentences without breaking abbreviations or numbers. */
export function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    const next = cleaned[i + 1];
    // Must be end-of-string or whitespace (optionally preceded by closing quote)
    const afterQuote = next === '"' || next === '”' || next === '’' || next === "'";
    const boundaryIdx = afterQuote ? i + 2 : i + 1;
    if (boundaryIdx < cleaned.length && !/\s/.test(cleaned[boundaryIdx])) continue;

    const candidate = cleaned.slice(start, boundaryIdx).trim();
    if (ch === '.' && !afterQuote) {
      const beforeDot = cleaned.slice(start, i);
      if (ABBR_SUFFIX_RE.test(beforeDot)) continue;
      // Avoid splitting single-letter initials like "M. Nasiri"
      if (/(?:^|\s)[A-Z]$/.test(beforeDot)) continue;
    }

    if (candidate.length >= 16) {
      sentences.push(candidate);
      start = boundaryIdx;
      i = boundaryIdx - 1;
    }
  }

  const tail = cleaned.slice(start).trim();
  if (tail) {
    if (sentences.length > 0 && tail.length < 16) {
      sentences[sentences.length - 1] += ` ${tail}`;
    } else {
      sentences.push(tail);
    }
  }
  return sentences;
}

function getBlockPlainText(block: ClippingBlock): string {
  if (block.type === 'heading') return block.text;
  return block.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
}

const NUMERIC_FACT_RE = /\b(?:rp\.?\s?\d+|\d+(?:[.,]\d+)?\s*(?:juta|ribu|miliar|persen|%|kk|orang|desa|kecamatan|tahun|unit|paket|anak)?)\b/i;
const LOCATION_DATE_RE =
  /\b(?:20\d{2}|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|senin|selasa|rabu|kamis|jumat|sabtu|minggu|desa|kecamatan|kabupaten|kota|provinsi|surabaya|sampang|ketapang)\b/i;
const KEY_ACTION_RE =
  /\b(?:owner|ketua|pembina|bupati|gubernur|presiden|menteri|direktur|kepala|sekretaris|pengurus|relawan|mengatakan|menjelaskan|menegaskan|menyampaikan|berharap|menyalurkan|menyerahkan|menyelenggarakan|menggelar|bertujuan|melibatkan|berfokus|komitmen|dampak|manfaat|evaluasi|bantuan|program|operasional|ujar|ungkap)\b/i;
const FILLER_BOILERPLATE_RE =
  /\b(?:merupakan praktik penting|masyarakat yang ingin berpartisipasi|dianjurkan memahami|sesuai ketentuan yang relevan|transparansi laporan dari lembaga|hendaknya diikuti pencatatan|dalam jangka panjang)\b/i;

export function scoreClippingBlockImportance(
  block: ClippingBlock,
  index: number,
  total: number,
  isFirstParagraph: boolean,
  quoteRank: number
): number {
  if (block.type === 'heading') return -100;
  if (isFirstParagraph && block.type === 'paragraph') return 1000;
  if (block.type === 'blockquote') return Math.max(820, 920 - quoteRank * 25);

  const text = getBlockPlainText(block);
  let score = 30;

  if (NUMERIC_FACT_RE.test(text)) score += 28;
  if (LOCATION_DATE_RE.test(text)) score += 18;
  if (KEY_ACTION_RE.test(text)) score += 20;

  if (text.length >= 110 && text.length <= 420) score += 12;
  else if (text.length > 560) score -= 10;
  else if (text.length < 70) score -= 8;

  if (FILLER_BOILERPLATE_RE.test(text)) score -= 45;

  // Reward crisp early context paragraphs and non-boilerplate closing wrap-ups
  if (index <= 2) score += 16;
  if (index >= total - 2 && !FILLER_BOILERPLATE_RE.test(text)) score += 12;
  if (block.type === 'listItem') score += 6;

  return score;
}

function buildTrimmedParagraphBlock(block: ClippingBlock, maxSentences: number): ClippingBlock | null {
  if (block.type !== 'paragraph') return null;
  const plain = getBlockPlainText(block);
  const sentences = splitSentences(plain);
  if (sentences.length <= maxSentences) return block;
  const kept = sentences.slice(0, maxSentences).join(' ');
  return { type: 'paragraph', runs: [{ text: kept }] };
}

/**
 * Deterministically condenses overly long article blocks to fit strictly inside 1 fixed A4 template sheet,
 * preserving the lead, verbatim blockquotes, highest-density factual points, and original reading order.
 */
export function condenseClippingBlocks(
  blocks: ClippingBlock[],
  measureHeight: (candidate: ClippingBlock[]) => number,
  maxHeight: number
): { blocks: ClippingBlock[]; wasCondensed: boolean } {
  if (blocks.length === 0) return { blocks, wasCondensed: false };
  if (measureHeight(blocks) <= maxHeight) {
    return { blocks, wasCondensed: false };
  }

  const firstParaIdx = blocks.findIndex((b) => b.type === 'paragraph');
  let quoteRank = 0;

  const ranked = blocks
    .map((block, index) => {
      const isQuote = block.type === 'blockquote';
      const rank = isQuote ? quoteRank : -1;
      if (isQuote) quoteRank += 1;
      return {
        index,
        block,
        isLead: index === firstParaIdx,
        isQuote,
        score: scoreClippingBlockImportance(block, index, blocks.length, index === firstParaIdx, rank),
      };
    })
    .filter((entry) => entry.block.type !== 'heading');

  const selectedMap = new Map<number, ClippingBlock>();
  const assembleOrdered = () =>
    Array.from(selectedMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, block]) => block);

  // 1. Seed with Lead paragraph
  const leadEntry = ranked.find((r) => r.isLead);
  if (leadEntry) {
    selectedMap.set(leadEntry.index, leadEntry.block);
    if (measureHeight(assembleOrdered()) > maxHeight) {
      const trimmed2 = buildTrimmedParagraphBlock(leadEntry.block, 2);
      if (trimmed2) selectedMap.set(leadEntry.index, trimmed2);
      if (measureHeight(assembleOrdered()) > maxHeight) {
        const trimmed1 = buildTrimmedParagraphBlock(leadEntry.block, 1);
        if (trimmed1) selectedMap.set(leadEntry.index, trimmed1);
      }
    }
  }

  // 2. Preserve verbatim blockquotes intact (highest priority after lead)
  const quoteEntries = ranked.filter((r) => r.isQuote).sort((a, b) => b.score - a.score);
  for (const qe of quoteEntries) {
    if (selectedMap.has(qe.index)) continue;
    selectedMap.set(qe.index, qe.block);
    if (measureHeight(assembleOrdered()) > maxHeight) {
      selectedMap.delete(qe.index);
    }
  }

  // 3. Add highest-scoring substantive paragraphs/list items while within 1-sheet budget
  const bodyEntries = ranked
    .filter((r) => !selectedMap.has(r.index) && !r.isQuote)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const skippedEntries: typeof bodyEntries = [];
  for (const entry of bodyEntries) {
    selectedMap.set(entry.index, entry.block);
    if (measureHeight(assembleOrdered()) > maxHeight) {
      selectedMap.delete(entry.index);
      skippedEntries.push(entry);
    }
  }

  // 4. Fill remaining comfortable gap with leading verbatim sentence(s) of the best skipped paragraph
  const currentHeight = measureHeight(assembleOrdered());
  if (maxHeight - currentHeight >= 95 && skippedEntries.length > 0) {
    for (const entry of skippedEntries) {
      if (entry.block.type !== 'paragraph') continue;
      for (const sc of [2, 1]) {
        const trimmed = buildTrimmedParagraphBlock(entry.block, sc);
        if (!trimmed || trimmed === entry.block) continue;
        selectedMap.set(entry.index, trimmed);
        if (measureHeight(assembleOrdered()) <= maxHeight) {
          break;
        }
        selectedMap.delete(entry.index);
      }
      if (selectedMap.has(entry.index)) break;
    }
  }

  // 5. Fallback guard: if even lead + quotes somehow overflowed, keep at least the top-scoring quote or first paragraph
  if (selectedMap.size === 0) {
    const firstValid = leadEntry ?? quoteEntries[0] ?? ranked[0];
    if (firstValid) {
      selectedMap.set(
        firstValid.index,
        buildTrimmedParagraphBlock(firstValid.block, 2) ?? firstValid.block
      );
    }
  }

  // 6. Keep clean non-orphan subheadings only if directly preceding a kept body block and room allows
  const headingCandidates: number[] = [];
  for (let i = 0; i < blocks.length - 1; i += 1) {
    if (blocks[i].type !== 'heading') continue;
    if (blocks[i + 1].type === 'heading') continue; // avoid stacked headings
    if (selectedMap.has(i + 1)) {
      headingCandidates.push(i);
    }
  }
  for (const hIdx of headingCandidates) {
    // Only add if the sheet still has comfortable room so we prioritize facts/quotes over headings
    selectedMap.set(hIdx, blocks[hIdx]);
    if (measureHeight(assembleOrdered()) > maxHeight) {
      selectedMap.delete(hIdx);
    }
  }

  const finalBlocks = assembleOrdered();
  return { blocks: finalBlocks, wasCondensed: finalBlocks.length < blocks.length || selectedMap.size !== blocks.length || finalBlocks.some((b, i) => b !== blocks[i]) };
}

