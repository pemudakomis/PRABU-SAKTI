import { useEffect, useState } from 'react';
import { Newspaper } from 'lucide-react';
import { buildResponsiveImageProps } from '../../lib/editorialLite';

export function SafeImage({
  src,
  alt,
  className = '',
  containerClassName = '',
  fallbackTitle,
  aspectClass = 'aspect-[16/9]',
  priority = false,
  sizes,
  widths,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  containerClassName?: string;
  fallbackTitle?: string;
  aspectClass?: string;
  priority?: boolean;
  sizes?: string;
  widths?: number[];
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (!src || errored) {
    return (
      <div
        className={`${aspectClass} ${containerClassName} bg-gradient-to-br from-[#081B3A] via-[#0F2B57] to-[#172033] flex flex-col items-center justify-center p-4 text-center text-white/80 select-none overflow-hidden`}
        role="img"
        aria-label={alt}
      >
        <Newspaper className="h-7 w-7 text-[#C8A45D] mb-2 shrink-0" aria-hidden="true" />
        <span className="text-xs font-medium tracking-wide text-slate-200 line-clamp-2 max-w-[26ch]">
          {fallbackTitle || alt || 'PRABU SAKTI'}
        </span>
      </div>
    );
  }

  const responsive = buildResponsiveImageProps(src, {
    widths: widths ?? (priority ? [480, 640, 768, 960, 1200] : [320, 480, 640]),
    defaultWidth: priority ? 768 : 480,
    sizes:
      sizes ??
      (priority
        ? '(min-width: 1280px) 728px, (min-width: 1024px) 58vw, calc(100vw - 2rem)'
        : '(min-width: 1024px) 380px, (min-width: 640px) 45vw, calc(100vw - 2rem)'),
  });

  const intrinsicDims = aspectClass.startsWith('aspect-[4/3]')
    ? { width: 800, height: 600 }
    : aspectClass.startsWith('aspect-[16/9]')
      ? { width: 1200, height: 675 }
      : {};

  return (
    <div className={`${aspectClass} ${containerClassName} overflow-hidden bg-slate-100`}>
      <img
        src={responsive.src}
        srcSet={responsive.srcSet}
        sizes={responsive.sizes}
        alt={alt}
        {...intrinsicDims}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onError={() => setErrored(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    </div>
  );
}
