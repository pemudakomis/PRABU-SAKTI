import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPerformAction,
  detectRedirectLoop,
  estimateReadingTimeMinutes,
  extractUsernameDisplay,
  formatWibDate,
  isBreakingActive,
  isInternalUsernameEmail,
  isSafeHttpUrl,
  normalizeSlug,
  resolveLoginEmail,
  sanitizeArticleHtml,
  validateImageMagicBytes,
} from './editorial';

test('normalizeSlug normalizes Indonesian titles and strips unsafe characters', () => {
  assert.equal(normalizeSlug('  Ekonomi Maritim & Pelabuhan Nusantara! 2026  '), 'ekonomi-maritim-pelabuhan-nusantara-2026');
  assert.equal(normalizeSlug('Café & Pendidikan Daerah---Baru'), 'cafe-pendidikan-daerah-baru');
});

test('estimateReadingTimeMinutes calculates reading minutes from HTML', () => {
  const words = Array.from({ length: 420 }, () => 'berita').join(' ');
  assert.equal(estimateReadingTimeMinutes(`<p>${words}</p>`), 3);
  assert.equal(estimateReadingTimeMinutes(''), 1);
});

test('sanitizeArticleHtml strips XSS payloads and enforces safe external links', () => {
  const dirty =
    '<h1>Heading Satu</h1><p>Teks aman <script>alert(1)</script><img src="https://example.com/a.jpg" onerror="alert(2)" alt="Foto" /></p><p><a href="javascript:alert(3)">Klik</a> <a href="https://dewanpers.or.id">Dewan Pers</a></p>';
  const clean = sanitizeArticleHtml(dirty);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('<h1>'), false);
  assert.equal(clean.includes('<h2>Heading Satu</h2>'), true);
  assert.equal(clean.includes('rel="noopener noreferrer"'), true);
});

test('canPerformAction enforces RBAC hierarchy and Author ownership', () => {
  assert.equal(canPerformAction('AUTHOR', 'publish_article'), false);
  assert.equal(canPerformAction('EDITOR', 'publish_article'), true);
  assert.equal(canPerformAction('EDITOR', 'manage_users'), false);
  assert.equal(
    canPerformAction('ADMINISTRATOR', 'manage_users', { targetRole: 'SUPER_ADMIN' }),
    false
  );
  assert.equal(
    canPerformAction('ADMINISTRATOR', 'manage_users', { targetRole: 'EDITOR' }),
    true
  );
  assert.equal(
    canPerformAction('SUPER_ADMIN', 'manage_users', { targetRole: 'ADMINISTRATOR' }),
    true
  );
  assert.equal(
    canPerformAction('AUTHOR', 'create_edit_own_article', {
      resourceOwnerUid: 'uid-1',
      actorUid: 'uid-2',
    }),
    false
  );
  assert.equal(
    canPerformAction('AUTHOR', 'create_edit_own_article', {
      resourceOwnerUid: 'uid-1',
      actorUid: 'uid-1',
    }),
    true
  );
});

test('isBreakingActive respects expiry timestamp', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  assert.equal(
    isBreakingActive({ isBreaking: true, breakingUntil: '2026-12-05T12:00:00Z' }, now),
    true
  );
  assert.equal(
    isBreakingActive({ isBreaking: true, breakingUntil: '2026-12-05T08:00:00Z' }, now),
    false
  );
  assert.equal(isBreakingActive({ isBreaking: false, breakingUntil: null }, now), false);
});

test('detectRedirectLoop prevents direct self-loops and multi-hop cycles', () => {
  const existing = [
    { fromSlug: 'berita-lama', toSlug: 'berita-baru', active: true },
    { fromSlug: 'berita-baru', toSlug: 'berita-terbaru', active: true },
  ];
  assert.equal(detectRedirectLoop(existing, 'sama', 'sama'), true);
  assert.equal(detectRedirectLoop(existing, 'berita-terbaru', 'berita-lama'), true);
  assert.equal(detectRedirectLoop(existing, 'berita-arsip', 'berita-terbaru'), false);
});

test('validateImageMagicBytes accepts genuine headers and rejects spoofed executables', () => {
  const fakeExeAsJpg = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
  assert.equal(validateImageMagicBytes(fakeExeAsJpg, 'image/jpeg').valid, false);

  const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  assert.equal(validateImageMagicBytes(validJpeg, 'image/jpeg').valid, true);

  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(validateImageMagicBytes(validPng, 'image/png').valid, true);
});

test('formatWibDate formats Jakarta timezone and isSafeHttpUrl blocks javascript:', () => {
  const formatted = formatWibDate('2026-12-05T05:00:00Z', { includeTime: true });
  assert.equal(formatted.includes('WIB'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('https://prabusakti.id/berita/uji'), true);
  assert.equal(isSafeHttpUrl('/berita/uji'), true);
});

test('resolveLoginEmail and extractUsernameDisplay support both plain usernames and real emails', () => {
  assert.equal(resolveLoginEmail('SuperAdmin'), 'superadmin@users.prabusakti.internal');
  assert.equal(resolveLoginEmail('redaksi.tim_01'), 'redaksi.tim_01@users.prabusakti.internal');
  assert.equal(resolveLoginEmail('Admin@PrabuSakti.id'), 'admin@prabusakti.id');

  assert.equal(isInternalUsernameEmail('superadmin@users.prabusakti.internal'), true);
  assert.equal(isInternalUsernameEmail('editor@prabusakti.id'), false);

  assert.equal(extractUsernameDisplay('superadmin@users.prabusakti.internal'), 'superadmin');
  assert.equal(extractUsernameDisplay('superadmin@users.prabusakti.internal', 'bos_redaksi'), 'bos_redaksi');
  assert.equal(extractUsernameDisplay('editor@prabusakti.id'), 'editor@prabusakti.id');
});

