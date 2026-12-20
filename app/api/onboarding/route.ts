import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, product_url, industry, objectives } = body; // 🔥 Added industry

    if (!userId) return NextResponse.json({ error: 'Missing userId' }, { status: 400 });

    // 🔥 supabaseAdmin bypasses RLS. Saves industry along with URL and objectives.
    const { data, error } = await supabaseAdmin
      .from('onboarding')
      .upsert(
        { 
          user_id: userId, 
          product_url, 
          industry: industry || 'generic', // Fallback to generic if empty
          objectives 
        },
        { onConflict: 'user_id' }
      )
      .select();

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}