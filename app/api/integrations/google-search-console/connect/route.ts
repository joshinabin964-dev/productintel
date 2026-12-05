import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    // In a real production app, we would get the user from the session here.
    // For now, we are generating the OAuth URL.
    
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${process.env.NEXT_PUBLIC_APP_URL}/api/integrations/google-search-console/callback`;
    
    if (!clientId) {
      // Fallback for testing if env vars aren't set yet
      return NextResponse.json({ 
        error: 'Google Client ID not configured. Please add GOOGLE_CLIENT_ID to your .env.local file.',
        url: '#' 
      }, { status: 500 });
    }

    // Generate the Google OAuth URL
    const scopes = 'https://www.googleapis.com/auth/webmasters.readonly';
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&access_type=offline&prompt=consent`;

    return NextResponse.json({ url: authUrl });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}