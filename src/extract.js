// Pulls link-bearing attributes out of an HTML document.
//
// This is a small tag scanner, not a full HTML5 parser: it skips comments and
// the bodies of <script>/<style>, and reads attributes from start tags. That is
// enough for ordinary static pages; see the README for what it does not cover.

const LINK_ATTRIBUTES = {
  a: 'href',
  link: 'href',
  img: 'src',
  script: 'src',
  iframe: 'src',
};

const ATTRS = `((?:[^>"']|"[^"]*"|'[^']*')*)`;
const TOKEN = new RegExp(
  `<!--[\\s\\S]*?-->` + // comment: ignored
    `|<(script|style)\\b${ATTRS}>[\\s\\S]*?<\\/\\1\\s*>` + // raw-text element: attrs only
    `|<([a-zA-Z][\\w-]*)\\b${ATTRS}>`, // any other start tag
  'gi',
);
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const TITLE = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] !== '#') return NAMED_ENTITIES[entity] ?? match;
    const hex = entity[1] === 'x' || entity[1] === 'X';
    const codePoint = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
  });
}

function parseAttributes(source) {
  const attributes = {};
  for (const [, name, double, single, bare] of source.matchAll(ATTR)) {
    const key = name.toLowerCase();
    if (!(key in attributes)) attributes[key] = decodeEntities(double ?? single ?? bare ?? '');
  }
  return attributes;
}

/**
 * @returns {{ title: string, links: { tag: string, attribute: string, value: string, line: number }[] }}
 */
export function extractLinks(html) {
  const links = [];
  let line = 1;
  let position = 0;

  for (const match of html.matchAll(TOKEN)) {
    for (; position < match.index; position++) if (html[position] === '\n') line++;

    const tag = (match[1] ?? match[3])?.toLowerCase();
    const attribute = LINK_ATTRIBUTES[tag];
    if (!attribute) continue;

    const value = parseAttributes(match[2] ?? match[4])[attribute];
    if (value !== undefined) links.push({ tag, attribute, value, line });
  }

  const title = decodeEntities(TITLE.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  return { title, links };
}
