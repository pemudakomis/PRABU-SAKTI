import { OFFICIAL_LOGO_PATH } from '../../lib/seedData';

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
        <img
          src={OFFICIAL_LOGO_PATH}
          alt="Logo Resmi Lencana PRABU SAKTI — The Team"
          className="h-24 w-24 rounded-full object-contain bg-black"
          width={96}
          height={96}
        />
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-full bg-[#081B3A] p-0.5 ring-1 ring-[#C8A45D]/40 shrink-0 ${className}`}
      >
        <img
          src={OFFICIAL_LOGO_PATH}
          alt="Lencana PRABU SAKTI"
          className="h-9 w-9 rounded-full object-contain bg-black"
          width={36}
          height={36}
        />
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#081B3A] ring-1 ring-[#C8A45D]/60 overflow-hidden shrink-0">
        <img
          src={OFFICIAL_LOGO_PATH}
          alt="Logo Lencana PRABU SAKTI"
          className="h-9 w-9 rounded-full object-contain bg-black"
          width={36}
          height={36}
        />
      </span>
      <span className="font-editorial text-lg sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">
        PRABU SAKTI
      </span>
    </span>
  );
}
