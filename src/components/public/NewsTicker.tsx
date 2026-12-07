import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { isBreakingActive } from '../../lib/editorialLite';
import { AppLink } from '../../lib/router';
import type { Article } from '../../types/editorial';

export function NewsTicker({ articles }: { articles: Article[] }) {
  const [paused, setPaused] = useState(false);

  if (articles.length === 0) {
    return null;
  }

  const hasBreaking = articles.some((a) => isBreakingActive(a));
  const isSingle = articles.length === 1;

  const renderTrackItems = (duplicate: boolean) => (
    <div
      className="flex items-center shrink-0"
      aria-hidden={duplicate || undefined}
    >
      {articles.map((art) => {
        const activeBreaking = isBreakingActive(art);
        return (
          <div key={`${duplicate ? 'dup' : 'main'}-${art.id}`} className="flex items-center shrink-0">
            <AppLink
              href={`/berita/${art.slug}`}
              tabIndex={duplicate ? -1 : undefined}
              className="inline-flex items-center gap-2 text-sm font-medium text-white hover:underline whitespace-nowrap px-3 py-0.5 rounded focus-visible:outline-2 focus-visible:outline-[#C8A45D]"
            >
              <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#FEF3C7] font-semibold">
                {activeBreaking ? 'Breaking' : art.categoryName}
              </span>
              <span>{art.title}</span>
            </AppLink>
            <span className="text-white/50 px-1 select-none" aria-hidden="true">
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-10 flex items-center gap-3">
        <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider bg-[#081B3A] text-white px-2.5 py-1 rounded shrink-0">
          {hasBreaking ? 'Breaking' : 'Terkini'}
        </span>

        {isSingle ? (
          <div className="flex-1 min-w-0 truncate">
            <AppLink
              href={`/berita/${articles[0].slug}`}
              className="text-sm font-medium text-white hover:underline truncate inline-block max-w-full align-middle"
            >
              {articles[0].title}
            </AppLink>
          </div>
        ) : (
          <div className="prabu-ticker-wrapper flex-1 min-w-0 overflow-hidden">
            <div
              className="prabu-ticker-track"
              data-paused={paused ? 'true' : 'false'}
            >
              {renderTrackItems(false)}
              {renderTrackItems(true)}
            </div>
          </div>
        )}

        {!isSingle && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            aria-label={paused ? 'Putar ticker berita' : 'Jeda ticker berita'}
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-white/25 text-white hover:bg-white/15 transition-colors shrink-0"
          >
            {paused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    </section>
  );
}
