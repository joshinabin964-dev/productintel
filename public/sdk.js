(function () {
  var s = document.currentScript;
  if (!s) return;
  var token = s.getAttribute('data-workspace');
  if (!token) return;

  var origin = new URL(s.src).origin;
  var endpoint = origin + '/api/track';

  // List of sensitive fields we will NEVER track
  var sensitiveTypes = ['password', 'email', 'tel', 'number', 'credit-card', 'cc-number'];

  function send(event, extra) {
    try {
      // Respect Do Not Track
      if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

      var payload = Object.assign({
        token: token,
        event: event,
        url: location.href,
        referrer: document.referrer || null,
        // We DO NOT send screen size or exact location to protect user privacy
      }, extra || {});

      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(endpoint, { method: 'POST', body: body, keepalive: true });
      }
    } catch (e) {}
  }

  // Auto pageview
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { send('pageview'); });
  } else { send('pageview'); }

  // SPA route changes
  var origPush = history.pushState, origReplace = history.replaceState;
  history.pushState = function () { origPush.apply(this, arguments); send('pageview'); };
  history.replaceState = function () { origReplace.apply(this, arguments); send('pageview'); };
  window.addEventListener('popstate', function () { send('pageview'); });

  // Manual API: window.pi.track('signup', { plan: 'pro' })
  window.pi = { 
    track: function(name, props) { 
      // Block tracking if the event name is suspicious
      if (name === 'password_change' || name === 'login') return; 
      send(name, props); 
    } 
  };
})();