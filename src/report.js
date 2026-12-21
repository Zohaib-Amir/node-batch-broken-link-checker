import { isBroken, OK_STATUS_RANGE } from './checkers.js';

function tally(rows, keyOf) {
  const counts = {};
  for (const row of rows) {
    const key = keyOf(row);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

// One row per broken link occurrence, like a row in a link report grid: where
// the link is (page, line, element), what it points at, and the status.
export function buildReport({ root, externalChecks, exclude, pages, uniqueTargetsChecked, statusOf }) {
  const brokenLinks = [];
  const pageRows = [];
  let linksSkipped = 0;
  let linksExcluded = 0;

  for (const page of pages) {
    let broken = 0;
    for (const link of page.links) {
      if (link.type === 'skipped') linksSkipped++;
      if (link.type === 'excluded') linksExcluded++;
      if (link.type !== 'internal' && link.type !== 'external') continue;

      const { statusCode, statusMessage } = statusOf(link);
      if (!isBroken(statusCode)) continue;
      broken++;
      brokenLinks.push({
        page: page.path,
        pageTitle: page.title,
        line: link.line,
        element: `${link.tag}[${link.attribute}]`,
        href: link.value,
        type: link.type,
        target: link.target,
        statusCode,
        statusMessage,
      });
    }
    pageRows.push({ path: page.path, title: page.title, links: page.links.length, broken });
  }

  return {
    root,
    externalChecks,
    okStatusRange: OK_STATUS_RANGE,
    excludePatterns: exclude.map(String),
    summary: {
      pagesScanned: pages.length,
      linksFound: pageRows.reduce((sum, page) => sum + page.links, 0),
      linksSkipped,
      linksExcluded,
      uniqueTargetsChecked,
      brokenLinks: brokenLinks.length,
      uniqueBrokenTargets: new Set(brokenLinks.map((row) => `${row.type} ${row.target}`)).size,
      brokenByType: tally(brokenLinks, (row) => row.type),
      brokenByStatus: tally(brokenLinks, (row) => String(row.statusCode ?? 'no response')),
    },
    pages: pageRows,
    brokenLinks,
  };
}
