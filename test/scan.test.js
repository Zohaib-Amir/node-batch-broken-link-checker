import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { simulatedChecker } from '../src/checkers.js';
import { mapLimit, scanDirectory } from '../src/scan.js';

const STATUS_TABLE = 'sample-data/simulated-external-status.json';

async function scanSample(options = {}) {
  const lookup = await simulatedChecker(STATUS_TABLE);
  const checked = [];
  const checkExternal = (url) => {
    checked.push(url);
    return lookup(url);
  };
  const report = await scanDirectory('sample-site', { checkExternal, externalChecks: 'test', ...options });
  return { report, checked };
}

test('finds every broken link in the sample site', async () => {
  const { report } = await scanSample();

  assert.deepEqual(
    report.brokenLinks.map((row) => [row.page, row.line, row.href, row.statusCode]),
    [
      ['about.html', 11, 'team.html', 404],
      ['about.html', 12, 'img/team-photo.jpg', 404],
      ['about.html', 14, 'https://example.org/partners', 404],
      ['blog/index.html', 12, 'post-2.html', 404],
      ['blog/post-1.html', 17, 'https://example.com/docs/v1/', 410],
      ['blog/post-1.html', 18, 'https://example.org/partners', 404],
      ['blog/post-1.html', 19, 'https://example.org/api/status', 500],
      ['blog/post-1.html', 21, 'post-2.html', 404],
      ['index.html', 14, 'contact.html', 404],
    ],
  );
  assert.deepEqual(report.summary, {
    pagesScanned: 4,
    linksFound: 27,
    linksSkipped: 2,
    linksExcluded: 0,
    uniqueTargetsChecked: 16,
    brokenLinks: 9,
    uniqueBrokenTargets: 7,
    brokenByType: { internal: 5, external: 4 },
    brokenByStatus: { 404: 7, 410: 1, 500: 1 },
  });
});

test('each external URL is checked once, however many pages link to it', async () => {
  const { checked } = await scanSample();
  assert.equal(checked.length, 6);
  assert.equal(new Set(checked).size, 6);
});

test('links matching an exclude pattern are counted but not checked', async () => {
  const { report, checked } = await scanSample({ exclude: [/^https:\/\/example\.org\//] });
  assert.ok(checked.every((url) => !url.startsWith('https://example.org/')));
  assert.equal(report.summary.linksExcluded, 3);
  assert.equal(report.summary.brokenLinks, 6);
  assert.deepEqual(report.excludePatterns, ['/^https:\\/\\/example\\.org\\//']);
});

test('mapLimit keeps order and never exceeds the concurrency limit', async () => {
  let running = 0;
  let peak = 0;
  const results = await mapLimit([5, 1, 4, 2, 3], 2, async (ms) => {
    peak = Math.max(peak, ++running);
    await new Promise((resolve) => setTimeout(resolve, ms));
    running--;
    return ms * 10;
  });
  assert.deepEqual(results, [50, 10, 40, 20, 30]);
  assert.equal(peak, 2);
});

test('CLI writes the same report the library builds', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'check-links-'));
  try {
    const out = path.join(dir, 'report.json');
    const run = promisify(execFile);
    const { stdout } = await run(process.execPath, [
      'bin/check-links.js', 'sample-site', '--simulated', STATUS_TABLE, '--out', out,
    ]);
    assert.match(stdout, /Scanned 4 pages, 27 links: 9 broken \(7 unique targets\)/);

    const written = JSON.parse(await readFile(out, 'utf8'));
    const { report } = await scanSample();
    assert.deepEqual(written.brokenLinks, report.brokenLinks);
    assert.equal(written.externalChecks, `simulated (${STATUS_TABLE})`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI refuses to run without choosing simulated or live checks', async () => {
  const run = promisify(execFile);
  await assert.rejects(run(process.execPath, ['bin/check-links.js', 'sample-site']), (error) => {
    assert.equal(error.code, 2);
    assert.match(error.stderr, /Choose one of --simulated <file> or --live/);
    return true;
  });
});
