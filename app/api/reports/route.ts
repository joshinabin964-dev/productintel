import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    // In a real app, we'd get the user ID from the session. 
    // For this MVP, we'll just grab the 5 most recent audits across the system.
    const { data, error } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(5);

    if (error) throw error;
    return NextResponse.json({ reports: data || [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}