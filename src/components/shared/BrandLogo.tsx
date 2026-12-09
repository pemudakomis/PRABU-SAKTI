export function BrandLogo({
  variant = 'header',
  className = '',
}: {
  variant?: 'header' | 'full' | 'compact';
  className?: string;
}) {
  if (variant === 'full') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-full bg-[#081B3A] p-1.5 ring-1 ring-[#C8A45D]/50 ${className}`}
      >
        <picture>
          <source
            type="image/webp"
            srcSet="/assets/prabu-logo-96.webp 1x, /assets/prabu-logo-192.webp 2x"
          />
          <img
            src="/assets/prabu-logo-96.png"
            srcSet="/assets/prabu-logo-96.png 1x, /assets/prabu-logo-192.png 2x"
            alt="Logo Resmi Lencana PRABU SAKTI — The Team"
            className="h-24 w-24 rounded-full object-contain bg-[#081B3A]"
            width={96}
            height={96}
            loading="lazy"
            decoding="async"
          />
        </picture>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-full bg-[#081B3A] p-0.5 ring-1 ring-[#C8A45D]/40 shrink-0 ${className}`}
      >
        <picture>
          <source
            type="image/webp"
            srcSet="/assets/prabu-logo-72.webp 1x, /assets/prabu-logo-72.webp 2x"
          />
          <img
            src="/assets/prabu-logo-72.png"
            alt="Lencana PRABU SAKTI"
            className="h-9 w-9 rounded-full object-contain bg-[#081B3A]"
            width={36}
            height={36}
            decoding="async"
          />
        </picture>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#081B3A] ring-1 ring-[#C8A45D]/60 overflow-hidden shrink-0">
        <picture>
          <source
            type="image/webp"
            srcSet="/assets/prabu-logo-72.webp 1x, /assets/prabu-logo-72.webp 2x"
          />
          <img
            src="/assets/prabu-logo-72.png"
            alt="Logo Lencana PRABU SAKTI"
            className="h-9 w-9 rounded-full object-contain bg-[#081B3A]"
            width={36}
            height={36}
            decoding="async"
          />
        </picture>
      </span>
      <span className="font-editorial text-lg sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">
        PRABU SAKTI
      </span>
    </span>
  );
}
