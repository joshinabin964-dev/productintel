import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, product_url, objectives } = body;

    if (!userId) return NextResponse.json({ error: 'Missing userId' }, { status: 400 });

    // supabaseAdmin bypasses RLS. This will save.
    const { data, error } = await supabaseAdmin
      .from('onboarding')
      .upsert(
        { user_id: userId, product_url, objectives },
        { onConflict: 'user_id' }
      )
      .select();

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (e: any) {
    // If this fails, we will finally see the real database error in the response
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}