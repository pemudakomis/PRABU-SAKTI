import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkServerHealth } from '../../api/_lib/seoHtml';
import { isExternalThirdPartyImageUrl } from './editorialLite';
import { classifyWebVitalRating, formatErrorReport } from './observability';

test('checkServerHealth supports shallow mode without touching Firestore and deep mode with bounded status', async () => {
  const shallow = await checkServerHealth({
    shallow: true,
    probeFn: async () => {
      throw new Error('Must not be called in shallow mode');
    },
  });
  assert.equal(shallow.status, 200);
  assert.equal(shallow.body.ok, true);
  assert.equal(shallow.body.mode, 'shallow');

  const deepOk = await checkServerHealth({ probeFn: async () => true });
  assert.equal(deepOk.status, 200);
  assert.equal(deepOk.body.ok, true);
  assert.equal(deepOk.body.mode, 'deep');
  assert.deepEqual(deepOk.body.checks, { firestore: 'ok' });
  assert.equal(typeof deepOk.body.latencyMs, 'number');

  const deepFail = await checkServerHealth({ probeFn: async () => false });
  assert.equal(deepFail.status, 503);
  assert.equal(deepFail.body.ok, false);
  assert.deepEqual(deepFail.body.checks, { firestore: 'unavailable' });

  const deepThrow = await checkServerHealth({
    probeFn: async () => {
      throw new Error('network timeout');
    },
  });
  assert.equal(deepThrow.status, 503);
  assert.equal(deepThrow.body.ok, false);
});

test('classifyWebVitalRating applies official Core Web Vitals thresholds accurately', () => {
  assert.equal(classifyWebVitalRating('LCP', 2000), 'good');
  assert.equal(classifyWebVitalRating('LCP', 2500), 'good');
  assert.equal(classifyWebVitalRating('LCP', 3200), 'needs-improvement');
  assert.equal(classifyWebVitalRating('LCP', 4200), 'poor');

  assert.equal(classifyWebVitalRating('CLS', 0.05), 'good');
  assert.equal(classifyWebVitalRating('CLS', 0.15), 'needs-improvement');
  assert.equal(classifyWebVitalRating('CLS', 0.3), 'poor');

  assert.equal(classifyWebVitalRating('INP', 120), 'good');
  assert.equal(classifyWebVitalRating('INP', 350), 'needs-improvement');
  assert.equal(classifyWebVitalRating('INP', 600), 'poor');

  assert.equal(classifyWebVitalRating('FCP', 1200), 'good');
  assert.equal(classifyWebVitalRating('FCP', 2400), 'needs-improvement');
  assert.equal(classifyWebVitalRating('FCP', 3500), 'poor');

  assert.equal(classifyWebVitalRating('TTFB', 500), 'good');
  assert.equal(classifyWebVitalRating('TTFB', 1200), 'needs-improvement');
  assert.equal(classifyWebVitalRating('TTFB', 2000), 'poor');

  assert.equal(classifyWebVitalRating('LCP', Number.NaN), 'poor');
  assert.equal(classifyWebVitalRating('CLS', -1), 'poor');
});

test('formatErrorReport sanitizes source and truncates oversized error messages', () => {
  const err = new Error(`Boom ${'x'.repeat(300)}`);
  const report = formatErrorReport(err, 'ErrorBoundary<script>', true);
  assert.equal(report.source, 'ErrorBoundaryscript');
  assert.equal(report.fatal, true);
  assert.equal(report.description.length <= 150, true);
  assert.equal(report.description.startsWith('Error: Boom '), true);

  const fallback = formatErrorReport(null, '', false);
  assert.equal(fallback.source, 'runtime');
  assert.equal(fallback.description, 'Unknown runtime error');
});

test('isExternalThirdPartyImageUrl distinguishes Cloudinary/own assets from external hotlinks', () => {
  assert.equal(isExternalThirdPartyImageUrl('https://cloud.jpnn.com/photo/abc.jpg'), true);
  assert.equal(isExternalThirdPartyImageUrl('http://cdn.example.org/img.png'), true);

  assert.equal(
    isExternalThirdPartyImageUrl('https://res.cloudinary.com/gurizvn2/image/upload/v1/sample.jpg'),
    false
  );
  assert.equal(isExternalThirdPartyImageUrl('https://www.prabu-sakti.com/assets/prabu-og-default.jpg'), false);
  assert.equal(isExternalThirdPartyImageUrl('https://prabu-sakti.com/assets/prabu-logo-192.webp'), false);
  assert.equal(isExternalThirdPartyImageUrl('/assets/prabu-og-default.jpg'), false);
  assert.equal(isExternalThirdPartyImageUrl('data:image/webp;base64,AAAA'), false);
  assert.equal(isExternalThirdPartyImageUrl(''), false);
  assert.equal(isExternalThirdPartyImageUrl('not-a-valid-url'), false);
});

test('vercel.json keeps /admin noindex headers, security headers, and XML feed rewrites', () => {
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    rewrites: Array<{ source: string; destination: string }>;
  };

  for (const adminPath of ['/admin', '/admin/(.*)']) {
    const entry = vercel.headers.find((h) => h.source === adminPath);
    assert.ok(entry, `Expected headers entry for ${adminPath}`);
    assert.ok(
      entry.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')),
      `Expected X-Robots-Tag noindex on ${adminPath}`
    );
  }

  for (const [source, destination] of [
    ['/sitemap.xml', '/api/seo?type=sitemap'],
    ['/news-sitemap.xml', '/api/seo?type=news-sitemap'],
    ['/feed.xml', '/api/seo?type=feed'],
  ]) {
    assert.equal(
      vercel.rewrites.some((r) => r.source === source && r.destination === destination),
      true,
      `Expected rewrite ${source} -> ${destination}`
    );
  }
});

test('public/assets/aistudio contains no leftover debug artifacts and publicBootstrap keeps read caps', () => {
  if (fs.existsSync('public/assets/aistudio')) {
    const files = fs.readdirSync('public/assets/aistudio').filter((f) => !f.startsWith('.'));
    assert.deepEqual(files, []);
  }

  const bootstrapSrc = fs.readFileSync('api/_lib/publicBootstrap.ts', 'utf8');
  assert.equal(bootstrapSrc.includes('BOOTSTRAP_CACHE_TTL_MS = 300_000'), true);
  assert.equal(bootstrapSrc.includes('VIEW_TOTALS_CACHE_TTL_MS = 900_000'), true);
  assert.equal(bootstrapSrc.includes('ARTICLE_VIEW_DAILY_SCAN_LIMIT = 120'), true);
});
