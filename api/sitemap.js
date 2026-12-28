import { createClient } from '@supabase/supabase-js';

const xml = (value) => String(value ?? '').replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]);

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).setHeader('Allow', 'GET').end();
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!supabaseUrl || !serviceKey || !host) return res.status(503).type('text/plain').send('Sitemap is not configured.');

  try {
    const configuredUrl = process.env.SITE_URL || `${req.headers['x-forwarded-proto'] || 'https'}://${host}`;
    const origin = new URL(configuredUrl).origin;
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.from('anime').select('slug,updated_at').eq('is_published', true).order('updated_at', { ascending: false }).limit(50000);
    if (error) throw error;
    const pages = ['', 'about', 'privacy', 'terms', 'contact', 'calendar'].map((path) => ({ loc: `${origin}/${path}`, lastmod: new Date().toISOString() }));
    for (const item of data || []) {
      if (!item.slug) continue;
      pages.push({ loc: `${origin}/anime/${encodeURIComponent(item.slug)}`, lastmod: item.updated_at || new Date().toISOString() });
    }
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((page) => `<url><loc>${xml(page.loc)}</loc><lastmod>${xml(new Date(page.lastmod).toISOString())}</lastmod></url>`).join('')}</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).send(body);
  } catch {
    return res.status(500).type('text/plain').send('Could not build sitemap.');
  }
}
