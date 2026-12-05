import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state'); // This is the user_id we passed earlier
    const error = searchParams.get('error');

    if (error) {
      return NextResponse.redirect(new URL('/dashboard/integrations?status=error', request.url));
    }

    if (!code || !state) {
      return NextResponse.redirect(new URL('/dashboard/integrations?status=error', request.url));
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = 'https://productintel-lake.vercel.app/api/integrations/gsc/callback';

    // Exchange code for tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId!,
        client_secret: clientSecret!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenRes.json();

    if (!tokenData.access_token) {
      console.error('Token exchange failed:', tokenData);
      return NextResponse.redirect(new URL('/dashboard/integrations?status=error', request.url));
    }

    // Save tokens to Supabase
    const { error: dbError } = await supabaseAdmin
      .from('integrations')
      .upsert({
        user_id: state,
        provider: 'gsc',
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expires_at: new Date(Date.now() + tokenData.expires_in * 1000).toISOString(),
      }, { onConflict: 'user_id, provider' });

    if (dbError) {
      console.error('DB Save Error:', dbError);
      return NextResponse.redirect(new URL('/dashboard/integrations?status=error', request.url));
    }

    // Redirect back to dashboard with success message
    return NextResponse.redirect(new URL('/dashboard/integrations?status=success', request.url));

  } catch (e: any) {
    console.error('Callback Error:', e);
    return NextResponse.redirect(new URL('/dashboard/integrations?status=error', request.url));
  }
}