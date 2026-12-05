import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const clientId = process.env.GOOGLE_CLIENT_ID;
    // IMPORTANT: This must match exactly what you put in Google Cloud Console
    const redirectUri = 'https://productintel-lake.vercel.app/api/integrations/gsc/callback';
    
    if (!clientId) {
      return NextResponse.json({ error: 'Google Client ID missing in Vercel' }, { status: 500 });
    }

    // We pass the userId in the 'state' parameter so the callback knows who to save the token for
    const scopes = 'https://www.googleapis.com/auth/webmasters.readonly';
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&access_type=offline&prompt=consent&state=${userId}`;

    return NextResponse.json({ url: authUrl });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}