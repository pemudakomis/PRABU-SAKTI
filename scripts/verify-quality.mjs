import fs from 'node:fs';
import path from 'node:path';

const errors = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

// 1. Ensure no leftover debug artifacts in public/assets/aistudio
const aiStudioAssetsDir = path.resolve('public/assets/aistudio');
if (fs.existsSync(aiStudioAssetsDir)) {
  const files = fs.readdirSync(aiStudioAssetsDir).filter((f) => !f.startsWith('.'));
  check(
    files.length === 0,
    `Debug artifacts found in public/assets/aistudio: ${files.join(', ')}`
  );
}

// 2. Verify vercel.json SEO & security header invariants
const vercelPath = path.resolve('vercel.json');
check(fs.existsSync(vercelPath), 'Missing vercel.json');
if (fs.existsSync(vercelPath)) {
  const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const headers = Array.isArray(vercel.headers) ? vercel.headers : [];
  const rewrites = Array.isArray(vercel.rewrites) ? vercel.rewrites : [];

  const hasHeader = (source, key, expectedSubstring) =>
    headers.some(
      (entry) =>
        entry.source === source &&
        Array.isArray(entry.headers) &&
        entry.headers.some(
          (h) =>
            String(h.key).toLowerCase() === key.toLowerCase() &&
            String(h.value).toLowerCase().includes(expectedSubstring.toLowerCase())
        )
    );

  check(hasHeader('/admin', 'X-Robots-Tag', 'noindex'), 'vercel.json missing X-Robots-Tag noindex on /admin');
  check(
    hasHeader('/admin/(.*)', 'X-Robots-Tag', 'noindex'),
    'vercel.json missing X-Robots-Tag noindex on /admin/(.*)'
  );
  check(
    hasHeader('/(.*)', 'Strict-Transport-Security', 'max-age='),
    'vercel.json missing Strict-Transport-Security on /(.*)'
  );
  check(
    hasHeader('/(.*)', 'X-Content-Type-Options', 'nosniff'),
    'vercel.json missing X-Content-Type-Options on /(.*)'
  );
  check(
    hasHeader('/(.*)', 'Content-Security-Policy', "default-src 'self'"),
    'vercel.json missing Content-Security-Policy on /(.*)'
  );
  check(
    hasHeader('/(.*)', 'Referrer-Policy', 'strict-origin-when-cross-origin'),
    'vercel.json missing Referrer-Policy on /(.*)'
  );

  for (const [src, dest] of [
    ['/sitemap.xml', '/api/seo?type=sitemap'],
    ['/news-sitemap.xml', '/api/seo?type=news-sitemap'],
    ['/feed.xml', '/api/seo?type=feed'],
  ]) {
    check(
      rewrites.some((r) => r.source === src && r.destination === dest),
      `vercel.json missing rewrite ${src} -> ${dest}`
    );
  }
}

// 3. Verify firebase.json points to named Firestore database and rules
const firebaseJsonPath = path.resolve('firebase.json');
check(fs.existsSync(firebaseJsonPath), 'Missing firebase.json');
if (fs.existsSync(firebaseJsonPath)) {
  const fb = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8'));
  const fsEntries = Array.isArray(fb.firestore) ? fb.firestore : [fb.firestore].filter(Boolean);
  check(
    fsEntries.some((entry) => entry && entry.rules === 'firestore.rules' && Boolean(entry.database)),
    'firebase.json must configure named Firestore database with firestore.rules'
  );
}

// 4. HTML entry accessibility & security checks (dist/app.html or index.html)
const htmlCandidate = fs.existsSync('dist/app.html')
  ? 'dist/app.html'
  : fs.existsSync('dist/index.html')
    ? 'dist/index.html'
    : 'index.html';
const html = fs.readFileSync(path.resolve(htmlCandidate), 'utf8');
check(/<html[^>]*\blang=["']id["']/i.test(html), `${htmlCandidate} missing lang="id"`);
check(/<meta[^>]*\bname=["']viewport["']/i.test(html), `${htmlCandidate} missing viewport meta`);
check(/<div[^>]*\bid=["']root["']/i.test(html), `${htmlCandidate} missing #root container`);
check(!/\son(?:click|error|load|mouseover)=/i.test(html), `${htmlCandidate} contains inline event handler`);

// 5. Public components basic accessibility check (every <img must have an alt attribute)
const publicDir = path.resolve('src/components/public');
if (fs.existsSync(publicDir)) {
  const tsxFiles = fs.readdirSync(publicDir).filter((f) => f.endsWith('.tsx'));
  let hasMainLandmark = false;
  for (const file of tsxFiles) {
    const content = fs.readFileSync(path.join(publicDir, file), 'utf8');
    if (content.includes('<main')) hasMainLandmark = true;
    const imgTags = content.match(/<img\b[\s\S]*?>/g) ?? [];
    for (const tag of imgTags) {
      if (!/\balt=/.test(tag)) {
        errors.push(`Missing alt attribute on <img> in src/components/public/${file}`);
      }
    }
  }
  check(hasMainLandmark, 'No <main> landmark found in src/components/public/*.tsx');
}

// 6. Verify robots.txt has sitemap pointer and blocks /admin
const robotsPath = path.resolve('public/robots.txt');
if (fs.existsSync(robotsPath)) {
  const robots = fs.readFileSync(robotsPath, 'utf8');
  check(/Sitemap:\s*https:\/\/www\.prabu-sakti\.com\/sitemap\.xml/i.test(robots), 'robots.txt missing sitemap.xml pointer');
  check(/Disallow:\s*\/admin/i.test(robots), 'robots.txt missing Disallow: /admin');
}

if (errors.length > 0) {
  console.error('Quality verification failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('Quality verification passed (SEO, security headers, Firebase config, assets, and a11y checks).');
