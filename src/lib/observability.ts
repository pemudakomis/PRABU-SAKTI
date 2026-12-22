export type WebVitalName = 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB';
export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';

export interface FormattedErrorReport {
  source: string;
  description: string;
  fatal: boolean;
}

const WEB_VITAL_THRESHOLDS: Record<WebVitalName, readonly [number, number]> = {
  LCP: [2500, 4000],
  CLS: [0.1, 0.25],
  INP: [200, 500],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
};

export function classifyWebVitalRating(name: WebVitalName, value: number): WebVitalRating {
  if (!Number.isFinite(value) || value < 0) return 'poor';
  const [goodMax, poorMin] = WEB_VITAL_THRESHOLDS[name];
  if (value <= goodMax) return 'good';
  if (value <= poorMin) return 'needs-improvement';
  return 'poor';
}

export function formatErrorReport(
  error: unknown,
  source: string,
  fatal: boolean = false
): FormattedErrorReport {
  const safeSource = (source || 'runtime').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 48) || 'runtime';
  let rawMessage = 'Unknown runtime error';
  if (error instanceof Error) {
    rawMessage = `${error.name || 'Error'}: ${error.message || 'Unknown error'}`;
  } else if (typeof error === 'string') {
    rawMessage = error;
  } else if (error && typeof error === 'object' && 'message' in error) {
    rawMessage = String((error as { message?: unknown }).message ?? rawMessage);
  }
  const normalized = rawMessage.replace(/\s+/g, ' ').trim().slice(0, 150);
  return {
    source: safeSource,
    description: normalized || 'Unknown runtime error',
    fatal,
  };
}

function sendGtagEvent(eventName: string, params: Record<string, unknown>): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, params);
  } catch {
    // Ignore analytics errors
  }
}

export function reportRuntimeError(
  error: unknown,
  source: string,
  fatal: boolean = false
): void {
  const report = formatErrorReport(error, source, fatal);
  sendGtagEvent('exception', {
    description: `[${report.source}] ${report.description}`.slice(0, 150),
    fatal: report.fatal,
  });
}

let monitoringInitialized = false;

export function initWebVitalsAndErrorMonitoring(): void {
  if (monitoringInitialized || typeof window === 'undefined') return;
  monitoringInitialized = true;

  window.addEventListener('error', (event) => {
    const err = event.error ?? event.message ?? 'Uncaught window error';
    reportRuntimeError(err, 'window.error', false);
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportRuntimeError(event.reason, 'unhandledrejection', false);
  });

  if (window.location.pathname.startsWith('/admin')) return;
  if (typeof PerformanceObserver !== 'function') return;

  const reported = new Set<WebVitalName>();
  const latestValues: Partial<Record<WebVitalName, number>> = {};

  const recordMetric = (name: WebVitalName, value: number) => {
    if (!Number.isFinite(value) || value < 0) return;
    latestValues[name] = value;
  };

  const flushMetric = (name: WebVitalName) => {
    if (reported.has(name)) return;
    const rawValue = latestValues[name];
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) return;
    reported.add(name);

    const roundedValue =
      name === 'CLS' ? Math.round(rawValue * 1000) : Math.round(rawValue);
    const metricRating = classifyWebVitalRating(name, rawValue);
    sendGtagEvent('web_vital', {
      event_category: 'Web Vitals',
      event_label: window.location.pathname,
      metric_name: name,
      metric_value: rawValue,
      metric_rating: metricRating,
      value: roundedValue,
      non_interaction: true,
    });
  };

  const flushAll = () => {
    (['LCP', 'CLS', 'INP', 'FCP', 'TTFB'] as const).forEach(flushMetric);
  };

  const safeObserve = (
    type: string,
    handler: (entries: PerformanceEntryList) => void,
    options?: PerformanceObserverInit
  ) => {
    try {
      const supported = PerformanceObserver.supportedEntryTypes;
      if (Array.isArray(supported) && !supported.includes(type)) return;
      const observer = new PerformanceObserver((list) => {
        handler(list.getEntries());
      });
      observer.observe({ type, buffered: true, ...options });
    } catch {
      // Browser does not support this entry type
    }
  };

  safeObserve('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1];
    if (last) recordMetric('LCP', last.startTime);
  });

  safeObserve('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') {
        recordMetric('FCP', entry.startTime);
      }
    }
  });

  let clsAccumulated = 0;
  safeObserve('layout-shift', (entries) => {
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
      if (!shift.hadRecentInput && typeof shift.value === 'number') {
        clsAccumulated += shift.value;
        recordMetric('CLS', clsAccumulated);
      }
    }
  });

  let maxInp = 0;
  safeObserve(
    'event',
    (entries) => {
      for (const entry of entries) {
        const evt = entry as PerformanceEntry & { interactionId?: number };
        if (evt.interactionId && evt.duration > maxInp) {
          maxInp = evt.duration;
          recordMetric('INP', maxInp);
        }
      }
    },
    { durationThreshold: 40 } as PerformanceObserverInit
  );

  try {
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (nav && nav.responseStart > 0) {
      recordMetric('TTFB', nav.responseStart);
    }
  } catch {
    // Ignore navigation timing access issues
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
  window.addEventListener('pagehide', flushAll, { once: true });
}
