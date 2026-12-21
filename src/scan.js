import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { internalChecker } from './checkers.js';
import { classifyLink } from './classify.js';
import { extractLinks } from './extract.js';
import { buildReport } from './report.js';

const toPosix = (p) => p.split(path.sep).join('/');

// Runs fn over items with at most `limit` calls in flight; keeps input order.
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker);
  await Promise.all(workers);
  return results;
}

async function listHtmlFiles(rootDir) {
  const entries = await readdir(rootDir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /\.html?$/i.test(entry.name))
    .map((entry) => toPosix(path.relative(rootDir, path.join(entry.parentPath, entry.name))))
    .sort();
}

/**
 * Scans every .html file under rootDir and returns a report object.
 *
 * @param {string} rootDir
 * @param {object} options
 * @param {(url: string) => Promise<{statusCode: number|null, statusMessage: string}>} options.checkExternal
 * @param {string} options.externalChecks  label for the report, e.g. "live HEAD requests"
 * @param {RegExp[]} [options.exclude]  links whose href matches any pattern are not checked
 * @param {number} [options.concurrency]
 */
export async function scanDirectory(rootDir, { checkExternal, externalChecks, exclude = [], concurrency = 8 }) {
  const checkInternal = internalChecker(rootDir);

  // Stage 1: read and parse the pages in parallel.
  const files = await listHtmlFiles(rootDir);
  const pages = await mapLimit(files, concurrency, async (file) => {
    const { title, links } = extractLinks(await readFile(path.join(rootDir, file), 'utf8'));
    return {
      path: file,
      title,
      links: links.map((link) =>
        exclude.some((pattern) => pattern.test(link.value))
          ? { ...link, type: 'excluded' }
          : { ...link, ...classifyLink(link.value, file) },
      ),
    };
  });

  // Stage 2: check each distinct target once, however many pages link to it.
  const key = (link) => `${link.type} ${link.target}`;
  const unique = new Map();
  for (const page of pages) {
    for (const link of page.links) {
      if (link.type === 'internal' || link.type === 'external') unique.set(key(link), link);
    }
  }
  const targets = [...unique.values()];
  const statuses = await mapLimit(targets, concurrency, (link) => {
    if (link.malformed) return { statusCode: null, statusMessage: 'Malformed URL' };
    if (link.type === 'internal') return checkInternal(link.target);
    return checkExternal(link.target);
  });
  const statusByKey = new Map(targets.map((link, i) => [key(link), statuses[i]]));

  return buildReport({
    root: toPosix(path.normalize(rootDir)),
    externalChecks,
    exclude,
    pages,
    uniqueTargetsChecked: targets.length,
    statusOf: (link) => statusByKey.get(key(link)),
  });
}
