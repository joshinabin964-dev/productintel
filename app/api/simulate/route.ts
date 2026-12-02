import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, visitors, conversionRate } = body;

    if (!token || !visitors) return NextResponse.json({ error: 'Missing data' }, { status: 400 });

    // Validate Workspace
    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('id', token).single();
    if (!profile) return NextResponse.json({ error: 'Invalid workspace' }, { status: 401 });

    const eventsToInsert = [];
    const now = Date.now();
    const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);
    
    const pages = ['/', '/features', '/pricing', '/about', '/blog', '/contact'];
    const sources = ['google.com', 'twitter.com', 'linkedin.com', 'direct'];
    const devices = ['Desktop', 'Mobile', 'Tablet'];

    for (let i = 0; i < visitors; i++) {
      const timestamp = new Date(sevenDaysAgo + Math.random() * (now - sevenDaysAgo)).toISOString();
      const source = sources[Math.floor(Math.random() * sources.length)];
      const device = devices[Math.floor(Math.random() * devices.length)];
      
      // 1. Pageview Event
      eventsToInsert.push({
        user_id: token,
        event_type: 'pageview',
        url: pages[Math.floor(Math.random() * pages.length)],
        referrer: source === 'direct' ? null : `https://${source}`,
        user_agent: `Mozilla/5.0 (Simulated ${device})`,
        metadata: { ip_hash: 'simulated', device, source },
        created_at: timestamp
      });

      // 2. Conversion Event (based on rate)
      if (Math.random() * 100 < conversionRate) {
        eventsToInsert.push({
          user_id: token,
          event_type: 'conversion',
          url: '/pricing',
          referrer: source === 'direct' ? null : `https://${source}`,
          user_agent: `Mozilla/5.0 (Simulated ${device})`,
          metadata: { ip_hash: 'simulated', device, source, value: 29.99 },
          created_at: new Date(new Date(timestamp).getTime() + 120000).toISOString() // 2 mins later
        });
      }
    }

    // Insert directly into DB (Bypasses rate limiter)
    const { error } = await supabaseAdmin.from('events').insert(eventsToInsert);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ eventsGenerated: eventsToInsert.length });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}