import { createClient } from '@supabase/supabase-js';

// Server-side ONLY. Uses the service role key. Never import this into a
// 'use client' component or it will leak the secret. Safe inside API routes.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export const supabaseAdmin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});