'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import { supabase } from '../lib/supabaseClient';

export default function TrackingScript() {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
      }
    };
    getUser();
  }, []);

  // Only load the SDK if we have a real logged-in user
  if (!userId) return null;

  return (
    <Script 
      src="/sdk.js" 
      data-workspace={userId} 
      strategy="afterInteractive" 
    />
  );
}