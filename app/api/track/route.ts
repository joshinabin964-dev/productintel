import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

function checkRateLimit(key: string, limit = 120, windowMs = 60000) {
  const now = Date.now();
  const record = rateLimitMap.get(key);
  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return true;
  }
  if (record.count >= limit) return false;
  record.count++;
  return true;
}

export async function POST(request: NextRequest) {
  try {
    // 1. Rate Limit
    const ip = request.headers.get('x-forwarded-for') || 'unknown';
    if (!checkRateLimit(ip, 120, 60000)) {
      return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
    }

    // 2. Validate Payload
    let body: any;
    try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
    if (!body || typeof body.token !== 'string' || body.token.length !== 36) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    // 3. Validate Workspace
    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('id', body.token).single();
    if (!profile) return NextResponse.json({ error: 'Invalid workspace' }, { status: 401 });

    // 4. Privacy: Hash the IP address so we NEVER store raw PII
    const hashedIp = createHash('sha256').update(ip).digest('hex');

    // 5. Insert Event
    const userAgent = request.headers.get('user-agent') || null;
    const { error } = await supabaseAdmin.from('events').insert({
      user_id: body.token,
      event_type: body.event || 'pageview',
      url: body.url || null,
      referrer: body.referrer || null,
      user_agent: userAgent,
      metadata: { ip_hash: hashedIp, ...(body.metadata || {}) }, // Store hash, not raw IP
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return new NextResponse(null, { status: 204 }); 

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}