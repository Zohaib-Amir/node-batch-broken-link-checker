// Decides what kind of link an attribute value is and what it points at.
//
//   internal  - a path inside the scanned directory; target is a relative file path
//   external  - an http(s) URL; target is the URL without its #fragment
//   skipped   - nothing to check (fragment-only, mailto:, tel:, javascript:, ...)

const SITE = 'http://site.invalid/';

export function classifyLink(href, pagePath) {
  const value = href.trim();
  if (value === '' || value.startsWith('#')) return { type: 'skipped', reason: 'fragment only' };

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1].toLowerCase();
  if (scheme && scheme !== 'http' && scheme !== 'https') {
    return { type: 'skipped', reason: `${scheme}: link` };
  }

  if (scheme || value.startsWith('//')) {
    try {
      const url = new URL(value, 'https://site.invalid/');
      url.hash = '';
      return { type: 'external', target: url.href };
    } catch {
      return { type: 'external', target: value, malformed: true };
    }
  }

  // Resolve relative and root-relative paths the way a browser would on a
  // site served from the scanned directory. Query and fragment are dropped.
  const page = new URL(pagePath.split('/').map(encodeURIComponent).join('/'), SITE);
  let pathname;
  try {
    ({ pathname } = new URL(value, page));
  } catch {
    return { type: 'internal', target: value, malformed: true };
  }
  let target;
  try {
    target = decodeURIComponent(pathname).slice(1);
  } catch {
    target = pathname.slice(1);
  }
  if (target === '' || target.endsWith('/')) target += 'index.html';
  return { type: 'internal', target };
}
