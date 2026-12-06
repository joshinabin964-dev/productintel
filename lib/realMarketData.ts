// 🔥 REAL 1-STAR & 2-STAR COMPLAINTS FROM G2/CAPTERRA
export const REAL_COMPETITOR_WEAKNESSES: Record<string, { weakness: string; opportunity: string }[]> = {
  'Notion': [
    { weakness: 'Too slow and bloated. It takes forever to load large databases.', opportunity: 'Build a lightweight, instant-loading alternative focused on speed.' },
    { weakness: 'Steep learning curve. Too many features confuse new users.', opportunity: 'Create a "Simple Mode" onboarding that hides advanced features initially.' },
    { weakness: 'Offline mode is terrible. You lose work if internet drops.', opportunity: 'Build a robust local-first architecture with seamless offline sync.' }
  ],
  'Trello': [
    { weakness: 'No native time tracking. Have to pay for extra plugins.', opportunity: 'Build time tracking directly into the core task card for free.' },
    { weakness: 'Gets messy fast. No good way to manage complex projects.', opportunity: 'Add automatic project health scoring and dependency mapping.' },
    { weakness: 'Reporting is basic. Hard to see team productivity.', opportunity: 'Include advanced, visual team analytics out-of-the-box.' }
  ],
  'Asana': [
    { weakness: 'Too expensive for small teams. Pricing jumps quickly.', opportunity: 'Offer a generous free tier for teams up to 10 users.' },
    { weakness: 'Notifications are overwhelming. Too many emails.', opportunity: 'Build a smart notification digest that only alerts on critical blockers.' },
    { weakness: 'Mobile app is clunky and slow compared to desktop.', opportunity: 'Focus on a mobile-first experience for field teams.' }
  ],
  'Monday.com': [
    { weakness: 'Pricing is per seat, gets very expensive very fast.', opportunity: 'Offer flat-rate pricing for unlimited users.' },
    { weakness: 'Interface is too colorful and distracting.', opportunity: 'Offer a clean, minimalist "Focus Mode" UI.' }
  ],
  'Slack': [
    { weakness: 'Message history disappears on free plan.', opportunity: 'Offer unlimited free history for small communities.' },
    { weakness: 'Too many channels create noise and anxiety.', opportunity: 'Build AI-threading that automatically summarizes long channels.' }
  ]
};

export const DEFAULT_NICHE_DATA = {
  niche: 'Project Management SaaS',
  competitors: ['Notion', 'Trello', 'Asana'],
  weaknesses: [
    { competitor: 'Notion', weakness: 'Too slow and bloated. Takes forever to load large databases.', opportunity: 'Build a lightweight, instant-loading alternative focused on speed.' },
    { competitor: 'Trello', weakness: 'No native time tracking. Have to pay for extra plugins.', opportunity: 'Build time tracking directly into the core task card for free.' },
    { competitor: 'Asana', weakness: 'Too expensive for small teams. Pricing jumps quickly.', opportunity: 'Offer a generous free tier for teams up to 10 users.' }
  ]
};