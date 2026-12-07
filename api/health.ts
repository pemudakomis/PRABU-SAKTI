export default async function handler(
  req: { method?: string },
  res: {
    statusCode?: number;
    setHeader: (name: string, value: string) => void;
    end: (body?: string) => void;
  }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      service: 'prabu-sakti',
      timestamp: new Date().toISOString(),
    })
  );
}
