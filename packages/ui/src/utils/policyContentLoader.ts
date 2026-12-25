export type PolicyKind = 'terms' | 'privacy';

export interface PolicyLink {
  text: string;
  href: string;
}

export interface PolicyBlock {
  type: 'subheading' | 'paragraph' | 'list' | 'ordered-list' | 'callout';
  text?: string;
  items?: string[];
  links?: PolicyLink[];
}

export interface PolicySection {
  id: string;
  heading: string;
  blocks: PolicyBlock[];
}

export interface PolicyDocument {
  kind: PolicyKind;
  url: string;
  title: string;
  version: string;
  lastUpdated: string;
  sections: PolicySection[];
}

const POLICY_URLS: Record<PolicyKind, string> = {
  terms: '/terms',
  privacy: '/privacy',
};

const policyCache = new Map<PolicyKind, PolicyDocument>();
const inFlightFetches = new Map<PolicyKind, Promise<PolicyDocument>>();

function extractLinks(el: Element): PolicyLink[] {
  const seen = new Set<string>();
  const links: PolicyLink[] = [];
  for (const a of Array.from(el.querySelectorAll('a[href]'))) {
    const href = (a.getAttribute('href') || '').trim();
    const text = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!href || !text || href.startsWith('#')) continue;
    const key = `${text}::${href}`;
    if (!seen.has(key)) {
      seen.add(key);
      links.push({ text, href });
    }
  }
  return links;
}

function extractBlocks(container: Element): PolicyBlock[] {
  const blocks: PolicyBlock[] = [];
  const children = Array.from(container.children);

  for (const el of children) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h2') continue;

    if (tag === 'h3') {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'subheading', text });
    } else if (tag === 'p') {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const links = extractLinks(el);
      if (text) blocks.push({ type: 'paragraph', text, ...(links.length ? { links } : {}) });
    } else if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.querySelectorAll('li'))
        .map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const links = extractLinks(el);
      if (items.length > 0) {
        blocks.push({
          type: tag === 'ol' ? 'ordered-list' : 'list',
          items,
          ...(links.length ? { links } : {}),
        });
      }
    } else if (tag === 'div') {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const links = extractLinks(el);
      if (text) blocks.push({ type: 'callout', text, ...(links.length ? { links } : {}) });
    }
  }

  return blocks;
}

function parsePolicyHtml(kind: PolicyKind, html: string): PolicyDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const title =
    (doc.querySelector('.hero h1')?.textContent || '').trim() ||
    (kind === 'terms' ? 'Terms & Conditions' : 'Privacy Policy');

  const dateTagText = (doc.querySelector('.date-tag')?.textContent || '').replace(/\s+/g, ' ').trim();
  const versionMatch = dateTagText.match(/Version:\s*([^\s·]+)/i);
  const updatedMatch = dateTagText.match(/Last Updated:\s*([^·]+)/i);

  const version = versionMatch ? versionMatch[1].trim() : '2026-12-01';
  const lastUpdated = updatedMatch ? updatedMatch[1].trim() : '1 December 2026';

  const sections: PolicySection[] = [];

  const summaryCard = doc.querySelector('main .summary-card');
  if (summaryCard) {
    const summaryHeading = (summaryCard.querySelector('h2')?.textContent || 'Overview').trim();
    const summaryBlocks = extractBlocks(summaryCard);
    if (summaryBlocks.length > 0) {
      sections.push({
        id: `${kind}-summary`,
        heading: summaryHeading,
        blocks: summaryBlocks,
      });
    }
  }

  const sectionEls = Array.from(doc.querySelectorAll('main section'));
  for (let i = 0; i < sectionEls.length; i++) {
    const sec = sectionEls[i];
    const heading = (sec.querySelector('h2')?.textContent || `Section ${i + 1}`).replace(/\s+/g, ' ').trim();
    const blocks = extractBlocks(sec);
    if (blocks.length > 0) {
      sections.push({
        id: sec.id || `${kind}-sec-${i}`,
        heading,
        blocks,
      });
    }
  }

  return {
    kind,
    url: POLICY_URLS[kind],
    title,
    version,
    lastUpdated,
    sections,
  };
}

export async function loadPolicyDocument(kind: PolicyKind): Promise<PolicyDocument> {
  const cached = policyCache.get(kind);
  if (cached) return cached;

  const existingPromise = inFlightFetches.get(kind);
  if (existingPromise) return existingPromise;

  const url = POLICY_URLS[kind];
  const fetchPromise = fetch(url, { credentials: 'same-origin' })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load policy (${res.status})`);
      }
      const html = await res.text();
      const parsed = parsePolicyHtml(kind, html);
      policyCache.set(kind, parsed);
      return parsed;
    })
    .finally(() => {
      inFlightFetches.delete(kind);
    });

  inFlightFetches.set(kind, fetchPromise);
  return fetchPromise;
}

export function getCachedPolicyDocument(kind: PolicyKind): PolicyDocument | null {
  return policyCache.get(kind) || null;
}

export function clearPolicyCache(): void {
  policyCache.clear();
  inFlightFetches.clear();
}
