import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { target_url, week_start, calls, bookings, notes } = await request.json();
  if (!target_url || !week_start) return NextResponse.json({ error: 'Missing data' }, { status: 400 });

  const { error } = await supabaseAdmin.from('progress_logs').upsert({
    user_id: userId,
    target_url,
    week_start,
    calls: calls || 0,
    bookings: bookings || 0,
    notes: notes || '',
  }, { onConflict: 'user_id,target_url,week_start' });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  
  const url = request.nextUrl.searchParams.get('url');
  if (!url) return NextResponse.json({ error: 'No URL' }, { status: 400 });

  const { data, error } = await supabaseAdmin.from('progress_logs').select('*').eq('user_id', userId).eq('target_url', url).order('week_start', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  
  return NextResponse.json({ data: data || [] });
}