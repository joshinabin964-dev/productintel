import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { cookies } from 'next/headers';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (!code) return NextResponse.json({ error: 'No code provided' }, { status: 400 });

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.NODE_ENV === 'production' 
    ? 'https://productintel-lake.vercel.app/api/google-callback' 
    : 'http://localhost:3000/api/google-callback';

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Get the user's email to find their ProductIntel account
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    const email = userInfo.data.email;

    if (!email) return NextResponse.json({ error: 'Could not get email' }, { status: 400 });

    // Find user in Supabase
    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('email', email).single(); // Note: You might need to query auth.users or adjust this based on your profiles table structure. If your profiles table doesn't have email, query auth.users first.
    
    // For now, let's assume we store it against the user who is currently logged in via cookie/session
    // A safer way for MVP: Just store it in a new table 'google_integrations' linked by email
    
    const { error } = await supabaseAdmin.from('google_integrations').upsert({
      email: email,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expiry: tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null
    }, { onConflict: 'email' });

    if (error) {
      console.error('DB Error:', error);
      return NextResponse.redirect(new URL('/dashboard/settings?error=db_failed', request.url));
    }

    return NextResponse.redirect(new URL('/dashboard/settings?success=google_connected', request.url));

  } catch (error) {
    console.error('Google Auth Error:', error);
    return NextResponse.redirect(new URL('/dashboard/settings?error=auth_failed', request.url));
  }
}