import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // 🔥 Added created_at + referrer to the select (additive, safe)
    const { data: events, error } = await supabaseAdmin
      .from('events')
      .select('event_type, url, referrer, created_at, metadata')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5000);

    if (error) throw error;

    const emptyShape = { personas: [], traffic: [], topPages: [], devices: [], referrers: [] };
    if (!events || events.length === 0) {
      return NextResponse.json(emptyShape);
    }

    // ===== 1. PERSONA AGGREGATION (UNCHANGED — your working code) =====
    const personaStats: any = {};
    events.forEach((event: any) => {
      const persona = event.metadata?.persona;
      if (!persona) return;
      if (!personaStats[persona]) {
        personaStats[persona] = { pageviews: 0, conversions: 0, sources: {} as Record<string, number> };
      }
      if (event.event_type === 'pageview') personaStats[persona].pageviews++;
      if (event.event_type === 'conversion') personaStats[persona].conversions++;
      const source = event.metadata?.source || 'Unknown';
      personaStats[persona].sources[source] = (personaStats[persona].sources[source] || 0) + 1;
    });

    const formattedData = Object.entries(personaStats).map(([name, stats]: [string, any]) => {
      const topSource = Object.entries(stats.sources).sort((a: any, b: any) => b[1] - a[1])[0]?.[0] || 'Direct';
      const conversionRate = stats.pageviews > 0 ? ((stats.conversions / stats.pageviews) * 100).toFixed(1) : '0.0';
      return { name, pageviews: stats.pageviews, conversions: stats.conversions, conversionRate: `${conversionRate}%`, topSource };
    });

    // ===== 2. TRAFFIC PULSE (events per day, last 14 days) =====
    const dailyMap: Record<string, number> = {};
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dailyMap[d.toISOString().slice(0, 10)] = 0;
    }
    events.forEach((e: any) => {
      const key = (e.created_at || '').slice(0, 10);
      if (key in dailyMap) dailyMap[key] += 1;
    });
    const traffic = Object.entries(dailyMap).map(([date, count]) => ({ date, count }));

    // ===== 3. TOP PAGES =====
    const pageMap: Record<string, number> = {};
    events.forEach((e: any) => {
      if (!e.url) return;
      let path = e.url;
      try { path = new URL(e.url).pathname; } catch { /* keep raw */ }
      pageMap[path] = (pageMap[path] || 0) + 1;
    });
    const topPages = Object.entries(pageMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([path, views]) => ({ path, views }));

    // ===== 4. DEVICES (from metadata.device, honest) =====
    const deviceMap: Record<string, number> = {};
    events.forEach((e: any) => {
      const dev = e.metadata?.device || 'Unknown';
      deviceMap[dev] = (deviceMap[dev] || 0) + 1;
    });
    const devices = Object.entries(deviceMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));

    // ===== 5. REFERRERS (referrer column + metadata.source) =====
    const refMap: Record<string, number> = {};
    events.forEach((e: any) => {
      let src = 'Direct';
      if (e.referrer && e.referrer.trim() !== '') {
        try { src = new URL(e.referrer).hostname; } catch { src = e.referrer; }
      } else if (e.metadata?.source && e.metadata.source !== 'Unknown') {
        src = e.metadata.source;
      }
      refMap[src] = (refMap[src] || 0) + 1;
    });
    const referrers = Object.entries(refMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([source, count]) => ({ source, count }));

    return NextResponse.json({
      personas: formattedData,
      traffic,
      topPages,
      devices,
      referrers,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}