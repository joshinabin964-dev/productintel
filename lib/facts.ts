// lib/facts.ts — deterministic "Code for Facts" helpers. Pure, no side effects.
// Used by growth-engine so the AI can NEVER contradict a verified fact.

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(\+?\d[\d\s().-]{7,}\d)/;
const CONTACT_KW = /contact|about|hire|book|get[-_ ]?started|work[-_ ]?with[-_ ]?me/i;

// #1 Contact detection. Found if ANY of: anchor text/href has keyword, mailto:, tel:,
// an email, or a phone — scanned across BOTH raw HTML and rendered text.
export function contactFound(html: string, text: string): boolean {
  const h = html || '', t = text || '';
  const anchors = h.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
  if (anchors.some(a => CONTACT_KW.test(a))) return true;          // href or link text
  if (/href=["']mailto:/i.test(h)) return true;
  if (/href=["']tel:/i.test(h)) return true;
  if (EMAIL_RE.test(h) || EMAIL_RE.test(t)) return true;
  if (PHONE_RE.test(h) || PHONE_RE.test(t)) return true;
  if (CONTACT_KW.test(t)) return true;                              // rendered text fallback
  return false;
}

// #3 Brand = title part that matches the domain core. Never the H1.
export function brandFromTitle(title: string, domain: string): string {
  const core = (domain || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  const parts = (title || '').split(/[|–—·\-]/).map(s => s.trim()).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const match = parts.find(p => norm(p).includes(core) || core.includes(norm(p)));
  if (match) return match;
  // fallback: shortest part (least likely to be a tagline), else first
  const shortest = parts.slice().sort((a, b) => a.split(/\s+/).length - b.split(/\s+/).length)[0];
  return shortest || (title || '').trim().slice(0, 60);
}

// #4 First 3 image file names from raw HTML.
export function imageNames(html: string): string[] {
  const srcs = [...(html || '').matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1]);
  return srcs
    .map(s => { const clean = s.split('?')[0].split('#')[0]; return clean.split('/').pop() || s; })
    .filter(Boolean)
    .slice(0, 3);
}

// #5 Blog-vs-service hint.
export function looksLikeService(text: string): boolean {
  return /\bi (fix|build|make|design)|pricing|price list|get started|hire me|my services|work with me|packages?|no deposit|no quote/i.test(text || '');
}

// #2 Meta enforcement. Never mid-sentence, never ellipsis, <=160, ends with period.
export function finalizeMeta(existingMeta: string, pageSentences: string[]): { text: string; count: number } {
  const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim();
  const ensurePeriod = (s: string) => s.replace(/[…\.\s]+$/, '').trim() + '.';
  let base = norm(existingMeta);
  if (base && base.length <= 160) { const out = ensurePeriod(base); return { text: out, count: out.length }; }
  if (base && base.length > 160) {
    const cut = base.slice(0, 160);
    const lastDot = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
    let out = lastDot > 40 ? cut.slice(0, lastDot + 1) : cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 157);
    out = ensurePeriod(out);
    return { text: out, count: out.length };
  }
  // no usable meta -> build from whole sentences of the page
  const sents = (pageSentences || []).map(norm).filter(Boolean);
  let acc = '';
  for (const s of sents) { const next = acc ? acc + ' ' + s : s; if (next.length <= 160) acc = next; else break; }
  if (!acc && sents[0]) acc = sents[0].slice(0, 157);
  const out = ensurePeriod(acc);
  return { text: out, count: out.length };
}

export function extractSentences(text: string): string[] {
  return (text || '').replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+/g) || [];
}

// One call returns every verified fact the route needs.
export function computeFacts(o: { html: string; text: string; title: string; domain: string; businessType: string }) {
  return {
    contactFound: contactFound(o.html, o.text),
    brand: brandFromTitle(o.title, o.domain),
    imageNames: imageNames(o.html),
    serviceHint: o.businessType === 'blog' && looksLikeService(o.text),
  };
}