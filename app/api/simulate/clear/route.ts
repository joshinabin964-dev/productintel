import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token } = body;

    if (!token) return NextResponse.json({ error: 'Missing token' }, { status: 400 });

    // Validate Workspace
    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('id', token).single();
    if (!profile) return NextResponse.json({ error: 'Invalid workspace' }, { status: 401 });

    // 🔥 Delete all synthetic events for this user
    const { data, error } = await supabaseAdmin
      .from('events')
      .delete()
      .eq('user_id', token)
      .eq('metadata->>is_synthetic', 'true');

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: data?.length || 0 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}