import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface NavigationOptions {
  replace?: boolean;
  bypassGuard?: boolean;
}

interface RouterContextValue {
  pathname: string;
  search: string;
  navigate: (to: string, options?: NavigationOptions) => void;
  setNavigationGuard: (guard: (() => boolean) | null) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [locationState, setLocationState] = useState(() => ({
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  }));
  const guardRef = useRef<(() => boolean) | null>(null);
  const [pendingNavigation, setPendingNavigation] = useState<{
    to: string;
    options?: NavigationOptions;
  } | null>(null);

  const commitNavigation = useCallback((to: string, options?: NavigationOptions) => {
    const url = new URL(to, window.location.origin);
    if (options?.replace) {
      window.history.replaceState({}, '', url.pathname + url.search);
    } else {
      window.history.pushState({}, '', url.pathname + url.search);
    }
    setLocationState({
      pathname: url.pathname,
      search: url.search,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!pendingNavigation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingNavigation(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingNavigation]);

  const setNavigationGuard = useCallback((guard: (() => boolean) | null) => {
    guardRef.current = guard;
  }, []);

  const navigate = useCallback(
    (to: string, options?: NavigationOptions) => {
      if (to.startsWith('http://') || to.startsWith('https://')) {
        window.open(to, '_blank', 'noopener,noreferrer');
        return;
      }
      const targetUrl = new URL(to, window.location.origin);
      const isSameLocation =
        targetUrl.pathname === locationState.pathname &&
        targetUrl.search === locationState.search;
      if (!isSameLocation && !options?.bypassGuard && guardRef.current?.()) {
        setPendingNavigation({ to, options });
        return;
      }
      commitNavigation(to, options);
    },
    [commitNavigation, locationState.pathname, locationState.search]
  );

  return (
    <RouterContext.Provider
      value={{
        pathname: locationState.pathname,
        search: locationState.search,
        navigate,
        setNavigationGuard,
      }}
    >
      {children}
      {pendingNavigation && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPendingNavigation(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-nav-title"
            className="bg-white rounded-md border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h2 id="unsaved-nav-title" className="font-editorial text-lg font-bold text-[#081B3A]">
              Perubahan Belum Disimpan
            </h2>
            <p className="text-xs text-[#475569] leading-relaxed">
              Anda memiliki perubahan pada artikel yang belum disimpan. Jika meninggalkan halaman ini sekarang, perubahan tersebut akan hilang.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingNavigation(null)}
                className="px-4 py-2 border border-slate-300 text-xs font-semibold text-[#172033] rounded hover:bg-slate-50"
              >
                Tetap di Halaman Ini
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingNavigation;
                  setPendingNavigation(null);
                  guardRef.current = null;
                  commitNavigation(target.to, { ...target.options, bypassGuard: true });
                }}
                className="px-4 py-2 bg-[#B52335] text-white text-xs font-semibold rounded hover:bg-[#991b2b]"
              >
                Tinggalkan Halaman
              </button>
            </div>
          </div>
        </div>
      )}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}

export function AppLink({
  href,
  children,
  className,
  onClick,
  ariaLabel,
  ariaCurrent,
  tabIndex,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  ariaLabel?: string;
  ariaCurrent?: 'page' | undefined;
  tabIndex?: number;
}) {
  const { navigate } = useRouter();
  return (
    <a
      href={href}
      className={className}
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
      tabIndex={tabIndex}
      onClick={(e) => {
        if (onClick) onClick(e);
        if (
          e.defaultPrevented ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          href.startsWith('http')
        ) {
          return;
        }
        e.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
