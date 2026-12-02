import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    // 1. Get User ID from headers (passed from client) or query params
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // 2. Fetch all synthetic events for this user
    // We fetch max 5000 to prevent timeout, which is plenty for a simulation view
    const { data: events, error } = await supabaseAdmin
      .from('events')
      .select('event_type, url, metadata')
      .eq('user_id', userId)
      .eq('metadata->>simulation', 'true')
      .limit(5000);

    if (error) throw error;

    if (!events || events.length === 0) {
      return NextResponse.json({ personas: [] });
    }

    // 3. Aggregate data in Node.js (safer than complex Supabase JSONB queries)
    const personaStats: any = {};

    events.forEach((event: any) => {
      const persona = event.metadata?.persona;
      if (!persona) return;

      if (!personaStats[persona]) {
        personaStats[persona] = {
          pageviews: 0,
          conversions: 0,
          sources: {} as Record<string, number>,
        };
      }

      if (event.event_type === 'pageview') personaStats[persona].pageviews++;
      if (event.event_type === 'conversion') personaStats[persona].conversions++;

      const source = event.metadata?.source || 'Unknown';
      personaStats[persona].sources[source] = (personaStats[persona].sources[source] || 0) + 1;
    });

    // 4. Format the response
    const formattedData = Object.entries(personaStats).map(([name, stats]: [string, any]) => {
      const totalSources = Object.values(stats.sources).reduce((a: number, b: number) => a + b, 0);
      const topSource = Object.entries(stats.sources).sort((a: any, b: any) => b[1] - a[1])[0]?.[0] || 'Direct';
      const conversionRate = stats.pageviews > 0 ? ((stats.conversions / stats.pageviews) * 100).toFixed(1) : '0.0';

      return {
        name,
        pageviews: stats.pageviews,
        conversions: stats.conversions,
        conversionRate: `${conversionRate}%`,
        topSource,
      };
    });

    return NextResponse.json({ personas: formattedData });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}