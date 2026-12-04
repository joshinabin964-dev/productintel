// ProductIntel Tracking Script
(function() {
  // 1. Get the User's UUID from the script tag attribute
  const script = document.currentScript;
  const token = script.getAttribute('data-site-id');
  
  if (!token) {
    console.error('ProductIntel: Missing data-site-id attribute.');
    return;
  }

  // 2. Generate or retrieve a unique anonymous Visitor ID
  let visitorId = localStorage.getItem('pi_visitor_id');
  if (!visitorId) {
    visitorId = 'v_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('pi_visitor_id', visitorId);
  }

  // 3. Prepare the payload to match your API's exact structure
  const payload = {
    token: token, // API expects 'token' (36-char UUID)
    event: 'pageview', // API expects 'event'
    url: window.location.href,
    referrer: document.referrer || 'direct',
    metadata: {
      visitor_id: visitorId,
      title: document.title,
      screen_width: window.screen.width,
      screen_height: window.screen.height
    }
  };

  // 4. Send using sendBeacon (Sends JSON body, works even if user closes tab, avoids CORS issues)
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  navigator.sendBeacon('https://productintel-lake.vercel.app/api/track', blob);
})();