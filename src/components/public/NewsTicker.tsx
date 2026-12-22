import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  buildTickerTrackItems,
  computeTickerDurationSeconds,
  isBreakingActive,
} from '../../lib/editorialLite';
import { AppLink } from '../../lib/router';
import type { Article } from '../../types/editorial';

export function NewsTicker({ articles }: { articles: Article[] }) {
  const [paused, setPaused] = useState(false);
  const firstTrackRef = useRef<HTMLDivElement | null>(null);
  const trackOuterRef = useRef<HTMLDivElement | null>(null);

  const trackItems = useMemo(() => buildTickerTrackItems(articles, 4), [articles]);
  const trackSignature = useMemo(
    () => trackItems.map((a) => `${a.id}:${a.title}:${a.categoryName}`).join('|'),
    [trackItems]
  );

  useEffect(() => {
    const firstEl = firstTrackRef.current;
    const outerEl = trackOuterRef.current;
    if (!firstEl || !outerEl || typeof window === 'undefined') return;

    const applyDuration = () => {
      const widthPx = firstEl.getBoundingClientRect().width || firstEl.scrollWidth;
      const durationSec = computeTickerDurationSeconds(widthPx, window.innerWidth);
      outerEl.style.setProperty('--prabu-ticker-duration', `${durationSec}s`);
    };

    applyDuration();

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(applyDuration) : null;
    if (resizeObserver) {
      resizeObserver.observe(firstEl);
    }
    window.addEventListener('resize', applyDuration, { passive: true });
    if (document.fonts?.ready) {
      void document.fonts.ready.then(applyDuration);
    }

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', applyDuration);
    };
  }, [trackSignature]);

  if (articles.length === 0) {
    return null;
  }

  const hasBreaking = articles.some((a) => isBreakingActive(a));

  const renderTrackItems = (duplicate: boolean) => (
    <div
      ref={duplicate ? undefined : firstTrackRef}
      className={`flex items-center shrink-0${duplicate ? ' prabu-ticker-dup' : ''}`}
      aria-hidden={duplicate || undefined}
    >
      {trackItems.map((art, idx) => {
        const activeBreaking = isBreakingActive(art);
        const isFirstAppearance = !duplicate && idx < articles.length;
        return (
          <div
            key={`${duplicate ? 'dup' : 'main'}-${art.id}-${idx}`}
            className="flex items-center shrink-0"
          >
            <AppLink
              href={`/berita/${art.slug}`}
              tabIndex={isFirstAppearance ? undefined : -1}
              aria-hidden={isFirstAppearance ? undefined : true}
              className="inline-flex items-center gap-2 text-[13px] sm:text-sm font-medium text-white hover:underline whitespace-nowrap px-3 sm:px-4 py-2 min-h-[44px] rounded focus-visible:outline-2 focus-visible:outline-[#C8A45D]"
            >
              <span className="text-[10px] sm:text-[11px] font-mono-tabular uppercase tracking-wider text-[#FEF3C7] font-semibold">
                {activeBreaking ? 'Breaking' : art.categoryName}
              </span>
              <span>{art.title}</span>
            </AppLink>
            <span className="text-white/50 px-1.5 sm:px-2 select-none" aria-hidden="true">
              •
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label="Ticker berita terbaru"
      className="bg-[#B52335] text-white border-b border-[#081B3A]/20"
    >
      <div className="max-w-7xl mx-auto prabu-safe-x min-h-[48px] h-12 flex items-center gap-2 sm:gap-3">
        <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider bg-[#081B3A] text-white px-2 sm:px-2.5 py-1 rounded shrink-0">
          {hasBreaking ? 'Breaking' : 'Terkini'}
        </span>

        <div className="prabu-ticker-wrapper flex-1 min-w-0 overflow-hidden">
          <div
            ref={trackOuterRef}
            className="prabu-ticker-track"
            data-paused={paused ? 'true' : 'false'}
          >
            {renderTrackItems(false)}
            {renderTrackItems(true)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? 'Putar ticker berita' : 'Jeda ticker berita'}
          className="h-11 w-11 sm:h-10 sm:w-10 inline-flex items-center justify-center rounded border border-white/30 text-white hover:bg-white/15 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#FEF3C7]"
        >
          {paused ? (
            <Play className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Pause className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </section>
  );
}
