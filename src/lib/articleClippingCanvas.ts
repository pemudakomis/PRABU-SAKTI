import {
  buildClippingFilename,
  CLIPPING_TEMPLATE_HEIGHT,
  CLIPPING_TEMPLATE_WIDTH,
  computeClippingBannerWords,
  condenseClippingBlocks,
  formatClippingFooterDate,
  parseArticleHtmlToBlocks,
  resolveClippingPhotoUrl,
  tokensToRuns,
  wrapInlineRuns,
  type ClippingArticleData,
  type ClippingBlock,
  type InlineRun,
  type WrappedLine,
} from './articleClippingLayout';
import { OFFICIAL_LOGO_PATH } from './publicDefaults';

const CANVAS_WIDTH = CLIPPING_TEMPLATE_WIDTH;
const CANVAS_HEIGHT = CLIPPING_TEMPLATE_HEIGHT;
const MARGIN_X = 72;
const CONTENT_WIDTH = CANVAS_WIDTH - MARGIN_X * 2;

const PAPER_BG = '#ECE8DD';
const QUOTE_BG = '#E1DCD0';
const CHIP_BG = '#DBD6C8';
const NAVY = '#0D254C';
const RED = '#B51F2F';
const INK = '#1F242B';
const MUTED = '#475569';
const RULE_LIGHT = '#C4BEB0';

const BANNER_RED = '#C31331';
const BANNER_NAVY = '#142469';

const CLIPPING_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Manufacturing+Consent&family=Oswald:wght@600;700&display=swap';

let fontsLoadPromise: Promise<void> | null = null;

function areDisplayFontsReady(): boolean {
  try {
    return (
      document.fonts.check('400 112px "Manufacturing Consent"') &&
      document.fonts.check('700 64px "Oswald"')
    );
  } catch {
    return false;
  }
}

function ensureClippingFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return Promise.resolve();
  }
  if (fontsLoadPromise && areDisplayFontsReady()) {
    return fontsLoadPromise;
  }

  fontsLoadPromise = new Promise<void>((resolve) => {
    const doneTimer = window.setTimeout(() => {
      if (!areDisplayFontsReady()) {
        fontsLoadPromise = null;
      }
      resolve();
    }, 5000);
    const finish = () => {
      window.clearTimeout(doneTimer);
      if (!areDisplayFontsReady()) {
        fontsLoadPromise = null;
      }
      resolve();
    };

    const startFontLoads = () => {
      const loadTasks = [
        document.fonts.load('700 64px "Oswald"').catch(() => []),
        document.fonts.load('600 40px "Oswald"').catch(() => []),
        document.fonts.load('400 112px "Manufacturing Consent"').catch(() => []),
        document.fonts.load('400 25px "Plus Jakarta Sans"').catch(() => []),
        document.fonts.load('700 25px "Plus Jakarta Sans"').catch(() => []),
        document.fonts.load('italic 700 24px "Plus Jakarta Sans"').catch(() => []),
      ];
      void Promise.all(loadTasks).then(finish, finish);
    };

    const existing = document.querySelector<HTMLLinkElement>(
      `link[data-prabu-clipping-fonts="true"]`
    );
    if (existing) {
      if (existing.sheet) {
        startFontLoads();
      } else {
        existing.addEventListener('load', startFontLoads, { once: true });
        existing.addEventListener('error', finish, { once: true });
      }
      return;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = CLIPPING_FONTS_HREF;
    link.setAttribute('data-prabu-clipping-fonts', 'true');
    link.addEventListener('load', startFontLoads, { once: true });
    link.addEventListener('error', finish, { once: true });
    document.head.appendChild(link);
  });

  return fontsLoadPromise;
}

function getPreferredFont(family: 'oswald' | 'gothic' | 'body'): string {
  if (family === 'oswald') return '"Oswald", "Arial Narrow", "Plus Jakarta Sans", sans-serif';
  if (family === 'gothic') return '"Manufacturing Consent", "Playfair Display", Georgia, serif';
  return '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
}

function buildBodyFont(sizePx: number, style?: { bold?: boolean; italic?: boolean }): string {
  const weight = style?.bold ? '700' : '400';
  const italic = style?.italic ? 'italic ' : '';
  return `${italic}${weight} ${sizePx}px ${getPreferredFont('body')}`;
}

function loadImageSafe(src: string, useCors: boolean, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function buildPaperTextureCanvas(): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = 240;
  tile.height = 240;
  const ctx = tile.getContext('2d');
  if (!ctx) return tile;

  ctx.fillStyle = PAPER_BG;
  ctx.fillRect(0, 0, tile.width, tile.height);

  // Deterministic pseudo-random newsprint fiber texture (no external image downloads)
  let seed = 133791;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let i = 0; i < 3200; i += 1) {
    const x = Math.floor(rand() * tile.width);
    const y = Math.floor(rand() * tile.height);
    const shade = rand() > 0.5 ? 'rgba(130,118,96,0.045)' : 'rgba(255,253,246,0.07)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, rand() > 0.85 ? 2 : 1, 1);
  }
  for (let i = 0; i < 120; i += 1) {
    const x = rand() * tile.width;
    const y = rand() * tile.height;
    const len = 3 + rand() * 8;
    ctx.fillStyle = 'rgba(115,102,80,0.03)';
    ctx.fillRect(x, y, len, 1);
  }
  return tile;
}

function drawPaperBackground(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const tile = buildPaperTextureCanvas();
  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = PAPER_BG;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle aged edge vignette matching classic printed newspaper sheet
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.32,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75
  );
  vignette.addColorStop(0, 'rgba(255,255,255,0)');
  vignette.addColorStop(1, 'rgba(120,106,80,0.12)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawLineRuns(
  ctx: CanvasRenderingContext2D,
  line: WrappedLine,
  x: number,
  y: number,
  sizePx: number,
  color: string,
  forceBold = false,
  forceItalic = false
) {
  let cursorX = x;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const run of line.runs) {
    ctx.font = buildBodyFont(sizePx, {
      bold: forceBold || run.bold,
      italic: forceItalic || run.italic,
    });
    ctx.fillText(run.text, cursorX, y);
    cursorX += ctx.measureText(run.text).width;
  }
}

function drawJustifiedOrLeftLine(
  ctx: CanvasRenderingContext2D,
  line: WrappedLine,
  x: number,
  y: number,
  maxWidth: number,
  sizePx: number,
  color: string,
  justify: boolean,
  forceBold = false,
  forceItalic = false
) {
  if (!justify || line.width < maxWidth * 0.82) {
    drawLineRuns(ctx, line, x, y, sizePx, color, forceBold, forceItalic);
    return;
  }

  // Collect word segments separated by spaces for clean editorial justification
  const pieces: Array<{ text: string; bold?: boolean; italic?: boolean; isSpace: boolean; w: number }> = [];
  let totalWordsWidth = 0;
  let spaceCount = 0;
  for (const run of line.runs) {
    const style = { bold: forceBold || run.bold, italic: forceItalic || run.italic };
    ctx.font = buildBodyFont(sizePx, style);
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      const isSpace = /^\s+$/.test(part);
      const w = ctx.measureText(part).width;
      pieces.push({ text: part, ...style, isSpace, w });
      if (isSpace) spaceCount += 1;
      else totalWordsWidth += w;
    }
  }

  if (spaceCount === 0) {
    drawLineRuns(ctx, line, x, y, sizePx, color, forceBold, forceItalic);
    return;
  }

  const spaceWidth = (maxWidth - totalWordsWidth) / spaceCount;
  if (spaceWidth > sizePx * 1.15 || spaceWidth < sizePx * 0.14) {
    drawLineRuns(ctx, line, x, y, sizePx, color, forceBold, forceItalic);
    return;
  }

  let cursorX = x;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const piece of pieces) {
    if (piece.isSpace) {
      cursorX += spaceWidth;
    } else {
      ctx.font = buildBodyFont(sizePx, piece);
      ctx.fillText(piece.text, cursorX, y);
      cursorX += piece.w;
    }
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

interface DrawOperation {
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export async function renderArticleClippingCanvas(
  article: ClippingArticleData
): Promise<HTMLCanvasElement> {
  await ensureClippingFontsLoaded();

  const logoSrc = `${window.location.origin}${OFFICIAL_LOGO_PATH}`;
  const photoUrl = resolveClippingPhotoUrl(article.featuredImageUrl);

  const [logoImg, photoImg] = await Promise.all([
    loadImageSafe(logoSrc, true, 4000),
    photoUrl ? loadImageSafe(photoUrl, true, 7000) : Promise.resolve(null),
  ]);

  // Scratch canvas strictly for accurate font measurement during layout pass
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const mctx = measureCanvas.getContext('2d')!;

  const measureBody = (sizePx: number, forceBold = false, forceItalic = false) => {
    return (text: string, style: { bold?: boolean; italic?: boolean }) => {
      mctx.font = buildBodyFont(sizePx, {
        bold: forceBold || style.bold,
        italic: forceItalic || style.italic,
      });
      return mctx.measureText(text).width;
    };
  };

  const ops: DrawOperation[] = [];
  const siteName = (article.siteName || 'PRABU SAKTI').toUpperCase();
  const siteDomain = (article.siteDomain || 'PRABU-SAKTI.COM').toUpperCase();
  const tagline = article.tagline || 'Portal Berita Independen & Aksi Sosial Berkelanjutan';
  const [bannerWord1, bannerWord2] = computeClippingBannerWords({
    isBreaking: article.isBreaking,
    isHeadline: article.isHeadline,
    isFeatured: article.isFeatured,
  });

  // --- 1. TOP MASTHEAD ---
  const headerTextY = 66;
  const mastBoxW = 456;
  const mastBoxH = 104;
  const mastBoxX = (CANVAS_WIDTH - mastBoxW) / 2;
  const mastBoxY = 30;
  const navyRuleY = 82;
  const redRuleY = 98;

  ops.push({
    draw: (ctx) => {
      ctx.fillStyle = MUTED;
      ctx.font = `600 18px ${getPreferredFont('body')}`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillText('PORTAL BERITA', MARGIN_X, headerTextY);
      ctx.textAlign = 'right';
      ctx.fillText(siteDomain, CANVAS_WIDTH - MARGIN_X, headerTextY);

      // Horizontal navy + red double rule spanning full page behind center badge
      ctx.fillStyle = NAVY;
      ctx.fillRect(0, navyRuleY, CANVAS_WIDTH, 4);
      ctx.fillStyle = RED;
      ctx.fillRect(MARGIN_X, redRuleY, CONTENT_WIDTH, 3);

      // Center masthead box
      ctx.fillStyle = PAPER_BG;
      ctx.fillRect(mastBoxX, mastBoxY, mastBoxW, mastBoxH);
      ctx.strokeStyle = NAVY;
      ctx.lineWidth = 4;
      ctx.strokeRect(mastBoxX, mastBoxY, mastBoxW, mastBoxH);

      // Logo circle inside masthead box
      const logoSize = 82;
      const logoX = mastBoxX + 18;
      const logoY = mastBoxY + (mastBoxH - logoSize) / 2;
      if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = NAVY;
        ctx.fillRect(logoX, logoY, logoSize, logoSize);
        ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
        ctx.restore();
      } else {
        ctx.fillStyle = NAVY;
        ctx.beginPath();
        ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold condensed brand wordmark
      ctx.fillStyle = NAVY;
      ctx.font = `700 60px ${getPreferredFont('oswald')}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(siteName, logoX + logoSize + 18, mastBoxY + mastBoxH / 2 + 2, mastBoxW - logoSize - 46);
    },
  });

  // --- 2. BLACKLETTER BANNER ("Breaking News") ---
  let y = 228;
  ops.push({
    draw: (ctx) => {
      const fontSize = 112;
      ctx.font = `400 ${fontSize}px ${getPreferredFont('gothic')}`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      const w1 = ctx.measureText(bannerWord1).width;
      const gap = ctx.measureText(' ').width * 1.15;
      const w2 = ctx.measureText(bannerWord2).width;
      const startX = (CANVAS_WIDTH - (w1 + gap + w2)) / 2;

      ctx.fillStyle = BANNER_RED;
      ctx.fillText(bannerWord1, startX, 224);
      ctx.fillStyle = BANNER_NAVY;
      ctx.fillText(bannerWord2, startX + w1 + gap, 224);
    },
  });

  // --- 3. HEADLINE ---
  y = 306;
  const headlineText = article.title.trim().toUpperCase();
  let headlineFontSize = headlineText.length > 88 ? 50 : headlineText.length > 68 ? 56 : 62;
  mctx.font = `700 ${headlineFontSize}px ${getPreferredFont('oswald')}`;
  const headlineLines = wrapInlineRuns(
    [{ text: headlineText }],
    CONTENT_WIDTH,
    (t) => {
      mctx.font = `700 ${headlineFontSize}px ${getPreferredFont('oswald')}`;
      return mctx.measureText(t).width;
    }
  ).lines;
  const headlineLineHeight = Math.round(headlineFontSize * 1.15);

  const headlineTopY = y;
  ops.push({
    draw: (ctx) => {
      ctx.fillStyle = NAVY;
      ctx.font = `700 ${headlineFontSize}px ${getPreferredFont('oswald')}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      headlineLines.forEach((line, idx) => {
        ctx.fillText(
          line.runs.map((r) => r.text).join(''),
          MARGIN_X,
          headlineTopY + idx * headlineLineHeight
        );
      });
    },
  });

  y += (headlineLines.length - 1) * headlineLineHeight + 28;

  // --- 4. META BAR ---
  const metaBarY = y;
  const authorName = article.authorName || 'Tim Redaksi Prabu Sakti';
  const publishedText = article.publishedAtLabel ? ` · Terbit: ${article.publishedAtLabel}` : '';
  const rightMeta = [article.categoryName, article.contentOriginLabel]
    .filter(Boolean)
    .map((s) => String(s).toUpperCase())
    .join(' · ');

  ops.push({
    draw: (ctx) => {
      ctx.fillStyle = NAVY;
      ctx.fillRect(MARGIN_X, metaBarY, CONTENT_WIDTH, 2);

      const textY = metaBarY + 30;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      let cx = MARGIN_X;
      ctx.font = buildBodyFont(16);
      ctx.fillStyle = MUTED;
      ctx.fillText('Oleh ', cx, textY);
      cx += ctx.measureText('Oleh ').width;
      ctx.font = buildBodyFont(16, { bold: true });
      ctx.fillStyle = NAVY;
      ctx.fillText(authorName, cx, textY);
      cx += ctx.measureText(authorName).width;
      ctx.font = buildBodyFont(16);
      ctx.fillStyle = MUTED;
      ctx.fillText(publishedText, cx, textY, Math.max(80, CONTENT_WIDTH * 0.62 - (cx - MARGIN_X)));

      if (rightMeta) {
        ctx.font = buildBodyFont(15, { bold: true });
        ctx.fillStyle = RED;
        ctx.textAlign = 'right';
        ctx.fillText(rightMeta, CANVAS_WIDTH - MARGIN_X, textY, CONTENT_WIDTH * 0.36);
      }

      ctx.fillStyle = RULE_LIGHT;
      ctx.fillRect(MARGIN_X, metaBarY + 44, CONTENT_WIDTH, 1.5);
    },
  });

  y = metaBarY + 78;

  // --- 5. BODY BLOCKS + RIGHT-FLOATED PHOTO CARD ---
  const blocks: ClippingBlock[] = parseArticleHtmlToBlocks(article.contentHtml, article.excerpt);

  const hasPhotoCard = Boolean(photoImg);
  const photoW = 420;
  const photoH = 278;
  const photoGap = 36;
  const photoX = CANVAS_WIDTH - MARGIN_X - photoW;
  const photoY = y - 8;

  const captionSource = (
    article.featuredImageCaption ||
    article.featuredImageAlt ||
    article.title
  )
    .trim()
    .toUpperCase();
  const captionWrapped = wrapInlineRuns(
    [{ text: captionSource }],
    photoW - 32,
    measureBody(13, true),
    { maxLines: 3 }
  );
  const captionLines = captionWrapped.lines.map((line, idx) => {
    if (captionWrapped.overflowTokens.length > 0 && idx === captionWrapped.lines.length - 1) {
      const joined = line.runs.map((r) => r.text).join('').replace(/\s+\S*$/, '').trim();
      return { ...line, runs: [{ text: `${joined}…`, bold: true }] };
    }
    return line;
  });
  const captionBarH = hasPhotoCard ? Math.max(54, 24 + captionLines.length * 19) : 0;
  const photoBottomY = hasPhotoCard ? photoY + photoH + captionBarH + 26 : 0;

  if (hasPhotoCard && photoImg) {
    ops.push({
      draw: (ctx) => {
        // Photo frame
        ctx.fillStyle = NAVY;
        ctx.fillRect(photoX, photoY, photoW, photoH + captionBarH);
        drawCoverImage(ctx, photoImg, photoX, photoY, photoW, photoH);

        // Navy caption bar
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const capStartY = photoY + photoH + captionBarH / 2 - ((captionLines.length - 1) * 19) / 2;
        captionLines.forEach((line, idx) => {
          ctx.font = buildBodyFont(13, { bold: true });
          ctx.fillText(
            line.runs.map((r) => r.text).join(''),
            photoX + photoW / 2,
            capStartY + idx * 19,
            photoW - 24
          );
        });
      },
    });
  }

  interface TypographyPreset {
    bodySize: number;
    bodyLineH: number;
    paraGap: number;
    quoteSize: number;
    quoteLineH: number;
    quotePadV: number;
    quoteGap: number;
    headingSize: number;
    headingLineH: number;
    headingGap: number;
    listGap: number;
    attrSize: number;
    attrH: number;
  }

  const PRESET_COMFORTABLE: TypographyPreset = {
    bodySize: 24,
    bodyLineH: 38,
    paraGap: 18,
    quoteSize: 23,
    quoteLineH: 35,
    quotePadV: 24,
    quoteGap: 24,
    headingSize: 25,
    headingLineH: 33,
    headingGap: 10,
    listGap: 10,
    attrSize: 15,
    attrH: 40,
  };

  const PRESET_COMPACT: TypographyPreset = {
    bodySize: 22,
    bodyLineH: 33,
    paraGap: 14,
    quoteSize: 21,
    quoteLineH: 30,
    quotePadV: 18,
    quoteGap: 18,
    headingSize: 23,
    headingLineH: 29,
    headingGap: 8,
    listGap: 8,
    attrSize: 14,
    attrH: 34,
  };

  const cleanTags = (article.tagNames ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 3);
  const footerLineY = CANVAS_HEIGHT - 78;
  const tagReserveH = cleanTags.length > 0 ? 74 : 24;
  const fullBodyLimitY = footerLineY - tagReserveH - 12;
  const condensedNoteH = 34;
  const condensedBodyLimitY = fullBodyLimitY - condensedNoteH;
  const bodyStartY = y;

  const getAvailWidth = (curY: number) =>
    hasPhotoCard && curY < photoBottomY ? CONTENT_WIDTH - photoW - photoGap : CONTENT_WIDTH;

  const layoutBodyBlocks = (
    candidateBlocks: ClippingBlock[],
    preset: TypographyPreset,
    collectOps: boolean
  ): { ops: DrawOperation[]; endY: number } => {
    const localOps: DrawOperation[] = [];
    let cy = bodyStartY;
    const mBody = measureBody(preset.bodySize);
    const mHeading = measureBody(preset.headingSize, true);
    const mQuote = measureBody(preset.quoteSize, true, true);

    for (let bIdx = 0; bIdx < candidateBlocks.length; bIdx += 1) {
      const block = candidateBlocks[bIdx];

      if (block.type === 'heading') {
        const avail = getAvailWidth(cy);
        const headingWrapped = wrapInlineRuns(
          [{ text: block.text, bold: true }],
          avail,
          mHeading
        ).lines;
        const startY = cy + preset.headingSize * 0.45;
        if (collectOps) {
          localOps.push({
            draw: (ctx) => {
              headingWrapped.forEach((line, idx) => {
                drawLineRuns(
                  ctx,
                  line,
                  MARGIN_X,
                  startY + idx * preset.headingLineH,
                  preset.headingSize,
                  NAVY,
                  true,
                  false
                );
              });
            },
          });
        }
        cy = startY + headingWrapped.length * preset.headingLineH + preset.headingGap;
        continue;
      }

      if (block.type === 'paragraph') {
        let remainingRuns: InlineRun[] = block.runs;
        while (remainingRuns.length > 0) {
          const avail = getAvailWidth(cy);
          const isNarrow = hasPhotoCard && cy < photoBottomY;
          if (isNarrow) {
            const linesLeft = Math.max(1, Math.floor((photoBottomY - cy) / preset.bodyLineH));
            const wrapped = wrapInlineRuns(remainingRuns, avail, mBody, { maxLines: linesLeft });
            const startY = cy + Math.round(preset.bodySize * 0.78);
            if (collectOps) {
              wrapped.lines.forEach((line, idx) => {
                const isLastLineOfParagraph =
                  wrapped.overflowTokens.length === 0 && idx === wrapped.lines.length - 1;
                const lineY = startY + idx * preset.bodyLineH;
                localOps.push({
                  draw: (ctx) => {
                    drawJustifiedOrLeftLine(
                      ctx,
                      line,
                      MARGIN_X,
                      lineY,
                      avail,
                      preset.bodySize,
                      INK,
                      !isLastLineOfParagraph
                    );
                  },
                });
              });
            }
            cy += wrapped.lines.length * preset.bodyLineH;
            if (wrapped.overflowTokens.length > 0) {
              // Add clear gap below navy caption bar before resuming full-width lines
              cy = Math.max(cy, photoBottomY + 6);
              remainingRuns = tokensToRuns(wrapped.overflowTokens);
            } else {
              remainingRuns = [];
            }
          } else {
            const wrapped = wrapInlineRuns(remainingRuns, avail, mBody);
            const startY = cy + Math.round(preset.bodySize * 0.78);
            if (collectOps) {
              wrapped.lines.forEach((line, idx) => {
                const isLastLineOfParagraph = idx === wrapped.lines.length - 1;
                const lineY = startY + idx * preset.bodyLineH;
                localOps.push({
                  draw: (ctx) => {
                    drawJustifiedOrLeftLine(
                      ctx,
                      line,
                      MARGIN_X,
                      lineY,
                      avail,
                      preset.bodySize,
                      INK,
                      !isLastLineOfParagraph
                    );
                  },
                });
              });
            }
            cy += wrapped.lines.length * preset.bodyLineH;
            remainingRuns = [];
          }
        }
        cy += preset.paraGap;
        continue;
      }

      if (block.type === 'listItem') {
        const avail = getAvailWidth(cy) - 34;
        const wrapped = wrapInlineRuns(block.runs, avail, mBody);
        const startY = cy + Math.round(preset.bodySize * 0.78);
        const marker = block.marker;
        if (collectOps) {
          localOps.push({
            draw: (ctx) => {
              ctx.fillStyle = RED;
              ctx.font = buildBodyFont(preset.bodySize, { bold: true });
              ctx.textAlign = 'left';
              ctx.textBaseline = 'alphabetic';
              ctx.fillText(marker, MARGIN_X + 6, startY);
              wrapped.lines.forEach((line, idx) => {
                drawLineRuns(
                  ctx,
                  line,
                  MARGIN_X + 34,
                  startY + idx * preset.bodyLineH,
                  preset.bodySize,
                  INK
                );
              });
            },
          });
        }
        cy += wrapped.lines.length * preset.bodyLineH + preset.listGap;
        continue;
      }

      if (block.type === 'blockquote') {
        if (hasPhotoCard && cy < photoBottomY + 6) {
          cy = photoBottomY + 6;
        }
        const fullQuoteText = block.runs.map((r) => r.text).join('');
        const hasOpeningQuote = /^[“"']/.test(fullQuoteText.trim());
        const hasClosingQuote = /[”"]/.test(fullQuoteText);
        const rawQuoteRuns = block.runs.map((r, i) => {
          let text = r.text;
          if (i === 0 && !hasOpeningQuote) text = `“${text}`;
          if (i === block.runs.length - 1 && !hasClosingQuote) text = `${text}”`;
          return { ...r, text, bold: true, italic: true };
        });
        const qInnerW = CONTENT_WIDTH - 80;
        const qLines = wrapInlineRuns(rawQuoteRuns, qInnerW, mQuote).lines;
        const attrH = block.attribution ? preset.attrH : 0;
        const boxH = preset.quotePadV * 2 + qLines.length * preset.quoteLineH + attrH;
        const boxTop = cy + 2;
        const attrText = block.attribution ? `— ${block.attribution.toUpperCase()}` : '';
        if (collectOps) {
          localOps.push({
            draw: (ctx) => {
              ctx.fillStyle = QUOTE_BG;
              ctx.fillRect(MARGIN_X, boxTop, CONTENT_WIDTH, boxH);
              ctx.fillStyle = RED;
              ctx.fillRect(MARGIN_X, boxTop, 8, boxH);

              const textStartY = boxTop + preset.quotePadV + Math.round(preset.quoteSize * 0.85);
              qLines.forEach((line, idx) => {
                drawLineRuns(
                  ctx,
                  line,
                  MARGIN_X + 40,
                  textStartY + idx * preset.quoteLineH,
                  preset.quoteSize,
                  NAVY,
                  true,
                  true
                );
              });

              if (attrText) {
                ctx.fillStyle = RED;
                ctx.font = buildBodyFont(preset.attrSize, { bold: true });
                ctx.textAlign = 'left';
                ctx.textBaseline = 'alphabetic';
                ctx.fillText(
                  attrText,
                  MARGIN_X + 40,
                  textStartY + qLines.length * preset.quoteLineH + 10
                );
              }
            },
          });
        }
        cy = boxTop + boxH + preset.quoteGap;
      }
    }

    if (hasPhotoCard && cy < photoBottomY + 10) {
      cy = photoBottomY + 10;
    }

    return { ops: localOps, endY: cy };
  };

  // Pick best preset that fits strictly inside 1 fixed A4 template sheet (1240x1754)
  let chosenPreset = PRESET_COMFORTABLE;
  let chosenBlocks = blocks;
  let wasCondensed = false;

  if (layoutBodyBlocks(blocks, PRESET_COMFORTABLE, false).endY <= fullBodyLimitY) {
    chosenPreset = PRESET_COMFORTABLE;
  } else if (layoutBodyBlocks(blocks, PRESET_COMPACT, false).endY <= fullBodyLimitY) {
    chosenPreset = PRESET_COMPACT;
  } else {
    chosenPreset = PRESET_COMPACT;
    const condensed = condenseClippingBlocks(
      blocks,
      (candidate) => layoutBodyBlocks(candidate, PRESET_COMPACT, false).endY,
      condensedBodyLimitY
    );
    chosenBlocks = condensed.blocks;
    wasCondensed = condensed.wasCondensed;
  }

  const finalBodyLayout = layoutBodyBlocks(chosenBlocks, chosenPreset, true);
  ops.push(...finalBodyLayout.ops);
  y = finalBodyLayout.endY;

  if (wasCondensed) {
    const noticeY = Math.min(footerLineY - (cleanTags.length > 0 ? 64 : 18), y + 10);
    ops.push({
      draw: (ctx) => {
        ctx.fillStyle = MUTED;
        ctx.font = buildBodyFont(16, { italic: true });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(
          `Ringkasan redaksi dari berita lengkap — selengkapnya di ${siteDomain.toLowerCase()}`,
          MARGIN_X,
          noticeY,
          CONTENT_WIDTH
        );
      },
    });
  }

  // --- 6. TAG CHIP (always cleanly anchored above fixed A4 footer) ---
  if (cleanTags.length > 0) {
    const chipText = `Topik Terkait: ${cleanTags.map((t) => `#${t}`).join(' · ')}`;
    const chipH = 38;
    const chipY = footerLineY - chipH - 20;
    ops.push({
      draw: (ctx) => {
        ctx.font = buildBodyFont(16, { bold: true });
        const chipW = Math.min(CONTENT_WIDTH, ctx.measureText(chipText).width + 32);
        ctx.fillStyle = CHIP_BG;
        ctx.fillRect(MARGIN_X, chipY, chipW, chipH);
        ctx.fillStyle = NAVY;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(chipText, MARGIN_X + 16, chipY + chipH / 2 + 1, CONTENT_WIDTH - 32);
      },
    });
  }

  // --- 7. FIXED A4 TEMPLATE FOOTER ---
  const footerDate = article.footerDateLabel || formatClippingFooterDate();

  ops.push({
    draw: (ctx) => {
      ctx.fillStyle = NAVY;
      ctx.fillRect(MARGIN_X, footerLineY, CONTENT_WIDTH, 4);

      const textY = footerLineY + 34;
      ctx.textBaseline = 'alphabetic';

      ctx.font = buildBodyFont(17, { bold: true });
      ctx.fillStyle = NAVY;
      ctx.textAlign = 'left';
      ctx.fillText(footerDate, MARGIN_X, textY);

      ctx.font = buildBodyFont(16);
      ctx.fillStyle = MUTED;
      ctx.textAlign = 'center';
      ctx.fillText(tagline, CANVAS_WIDTH / 2, textY, CONTENT_WIDTH - 420);

      ctx.font = buildBodyFont(17, { bold: true });
      ctx.fillStyle = RED;
      ctx.textAlign = 'right';
      ctx.fillText('HALAMAN 01', CANVAS_WIDTH - MARGIN_X, textY);
    },
  });

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Peramban tidak mendukung pembuatan gambar kanvas.');
  }

  drawPaperBackground(ctx, CANVAS_WIDTH, CANVAS_HEIGHT);
  for (const op of ops) {
    op.draw(ctx);
  }

  return canvas;
}

export async function downloadArticleClippingImage(
  article: ClippingArticleData
): Promise<{ filename: string }> {
  const canvas = await renderArticleClippingCanvas(article);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Gagal mengekspor gambar artikel.'));
      },
      'image/png',
      1
    );
  });

  const filename = buildClippingFilename(article.slug);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

  return { filename };
}
