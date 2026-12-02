import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, visitors, conversionRate, productUrl } = body;

    if (!token || !visitors) return NextResponse.json({ error: 'Missing data' }, { status: 400 });

    // 🔥 Validate the REAL product URL
    let origin: string;
    try {
      const parsed = new URL(productUrl);
      if (!parsed.protocol.startsWith('http')) throw new Error();
      origin = parsed.origin; // e.g. https://realproduct.com
    } catch {
      return NextResponse.json({ error: 'Invalid or missing product URL. Connect a product first.' }, { status: 400 });
    }

    if (visitors > 5000) return NextResponse.json({ error: 'Max 5000 visitors per run.' }, { status: 400 });

    // Validate Workspace
    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('id', token).single();
    if (!profile) return NextResponse.json({ error: 'Invalid workspace' }, { status: 401 });

    const eventsToInsert: any[] = [];
    const now = Date.now();
    const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);

    // 🔥 Realistic page paths built on the REAL domain
    const paths = ['/', '/features', '/pricing', '/about', '/blog', '/contact', '/docs', '/signup'];
    const sources = ['google.com', 'twitter.com', 'linkedin.com', 'facebook.com', 'direct'];
    const devices = ['Desktop', 'Mobile', 'Tablet'];

    for (let i = 0; i < visitors; i++) {
      // Diurnal-ish spread across the last 7 days
      const ts = new Date(sevenDaysAgo + Math.random() * (now - sevenDaysAgo));
      const path = paths[Math.floor(Math.random() * paths.length)];
      const source = sources[Math.floor(Math.random() * sources.length)];
      const device = devices[Math.floor(Math.random() * devices.length)];
      const fullUrl = `${origin}${path}`;

      // 1. Pageview
      eventsToInsert.push({
        user_id: token,
        event_type: 'pageview',
        url: fullUrl,
        referrer: source === 'direct' ? null : `https://${source}`,
        user_agent: `Mozilla/5.0 (Simulated ${device})`,
        metadata: { ip_hash: 'simulated', device, source, is_synthetic: true, simulation: true },
        created_at: ts.toISOString(),
      });

      // 2. Conversion (a couple minutes later, on /pricing or /signup)
      if (Math.random() * 100 < conversionRate) {
        const convPath = Math.random() > 0.5 ? '/signup' : '/pricing';
        eventsToInsert.push({
          user_id: token,
          event_type: 'conversion',
          url: `${origin}${convPath}`,
          referrer: source === 'direct' ? null : `https://${source}`,
          user_agent: `Mozilla/5.0 (Simulated ${device})`,
          metadata: { ip_hash: 'simulated', device, source, value: 29.99, is_synthetic: true, simulation: true },
          created_at: new Date(ts.getTime() + 120000).toISOString(),
        });
      }
    }

    // 🔥 BATCH inserts (500 at a time) so we never blow the Vercel function timeout
    const CHUNK = 500;
    for (let i = 0; i < eventsToInsert.length; i += CHUNK) {
      const chunk = eventsToInsert.slice(i, i + CHUNK);
      const { error } = await supabaseAdmin.from('events').insert(chunk);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ eventsGenerated: eventsToInsert.length });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}