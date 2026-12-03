import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { createHash } from 'crypto';

// 🔥 Seeded Random Number Generator for deterministic results
function getSeededRNG(seedString: string) {
  const hash = createHash('sha256').update(seedString).digest('hex');
  const seed = parseInt(hash.substring(0, 8), 16);

  let s = seed;
  return function() {
    let t = s += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, visitors, productUrl, personas, goal } = body;

    const conversionRate = body.conversionRate || 5;

    if (!token || !visitors) return NextResponse.json({ error: 'Missing data' }, { status: 400 });

    let origin: string;
    try {
      const parsed = new URL(productUrl);
      if (!parsed.protocol.startsWith('http')) throw new Error();
      origin = parsed.origin;
    } catch {
      return NextResponse.json({ error: 'Invalid or missing product URL.' }, { status: 400 });
    }

    if (visitors > 5000) return NextResponse.json({ error: 'Max 5000 visitors per run.' }, { status: 400 });

    // 🔥 Check onboarding table to validate workspace
    const { data: profile } = await supabaseAdmin.from('onboarding').select('user_id').eq('user_id', token).single();
    if (!profile) return NextResponse.json({ error: 'Invalid workspace' }, { status: 401 });

    const seedString = `${productUrl}-${visitors}-${JSON.stringify(personas)}-${goal || 'signup'}`;
    const random = getSeededRNG(seedString);

    const eventsToInsert: any[] = [];
    const now = Date.now();
    const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);

    const paths = ['/', '/features', '/pricing', '/about', '/blog', '/contact', '/docs', '/signup'];
    const devices = ['Desktop', 'Mobile', 'Tablet'];

    // 🔥 REALISTIC SOURCES: Each persona gets sources that match their behavior
    const personaSources: Record<string, string[]> = {
      impatient: ['twitter.com', 'facebook.com', 'instagram.com'],
      skimming: ['google.com', 'bing.com', 'duckduckgo.com'],
      explorer: ['direct', 'google.com', 'reddit.com'],
      nonNative: ['google.com', 'bing.com', 'translate.google.com'],
      keyboard: ['direct', 'github.com', 'stackoverflow.com'],
      beginner: ['facebook.com', 'linkedin.com', 'youtube.com'],
    };

    const getPersona = () => {
      const rand = random() * 100;
      let cumulative = 0;
      for (const [persona, percent] of Object.entries(personas)) {
        cumulative += percent as number;
        if (rand <= cumulative) return persona;
      }
      return 'impatient';
    };

    for (let i = 0; i < visitors; i++) {
      const persona = getPersona();
      const ts = new Date(sevenDaysAgo + random() * (now - sevenDaysAgo));
      
      // 🔥 Pick source from the persona's specific list
      const personaSourceList = personaSources[persona] || ['google.com'];
      const source = personaSourceList[Math.floor(random() * personaSourceList.length)];
      
      const device = devices[Math.floor(random() * devices.length)];

      let pageDepth = 1;
      let timeOnPage = 5000;
      let willConvert = random() * 100 < conversionRate;

      if (persona === 'impatient') {
        pageDepth = random() > 0.6 ? 1 : 2;
        timeOnPage = 2000;
      } else if (persona === 'skimming') {
        pageDepth = Math.floor(random() * 3) + 1;
        timeOnPage = 3000;
      } else if (persona === 'explorer') {
        pageDepth = Math.floor(random() * 4) + 3;
        timeOnPage = 15000;
        willConvert = willConvert || random() > 0.5;
      } else if (persona === 'nonNative') {
        pageDepth = 2;
        timeOnPage = 25000;
        willConvert = random() * 100 < (conversionRate * 0.5);
      } else if (persona === 'keyboard') {
        pageDepth = 2;
        timeOnPage = 8000;
      } else if (persona === 'beginner') {
        pageDepth = random() > 0.7 ? 1 : 2;
        timeOnPage = 12000;
      }

      for (let p = 0; p < pageDepth; p++) {
        const path = p === 0 ? '/' : paths[Math.floor(random() * paths.length)];
        const fullUrl = `${origin}${path}`;
        const eventTime = new Date(ts.getTime() + (p * timeOnPage)).toISOString();

        eventsToInsert.push({
          user_id: token,
          event_type: 'pageview',
          url: fullUrl,
          referrer: source === 'direct' ? null : `https://${source}`,
          user_agent: `Mozilla/5.0 (Simulated ${device} - ${persona})`,
          metadata: { ip_hash: 'simulated', device, source, is_synthetic: true, simulation: true, persona, goal },
          created_at: eventTime,
        });
      }

      if (willConvert) {
        const convPath = random() > 0.5 ? '/signup' : '/pricing';
        eventsToInsert.push({
          user_id: token,
          event_type: 'conversion',
          url: `${origin}${convPath}`,
          referrer: source === 'direct' ? null : `https://${source}`,
          user_agent: `Mozilla/5.0 (Simulated ${device} - ${persona})`,
          metadata: { ip_hash: 'simulated', device, source, value: 29.99, is_synthetic: true, simulation: true, persona, goal },
          created_at: new Date(ts.getTime() + (pageDepth * timeOnPage) + 60000).toISOString(),
        });
      }
    }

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