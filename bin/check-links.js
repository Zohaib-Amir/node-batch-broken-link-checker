#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { liveChecker, simulatedChecker } from '../src/checkers.js';
import { scanDirectory } from '../src/scan.js';

const USAGE = `Usage: check-links <dir> (--simulated <status-file> | --live) [options]

  --simulated <file>   take external link statuses from a JSON table (offline)
  --live               send a HEAD request to each external URL
  --exclude <regex>    do not check links whose href matches (repeatable)
  --concurrency <n>    files read / links checked at once (default 8)
  --out <file>         write the JSON report here instead of stdout`;

function fail(message) {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      simulated: { type: 'string' },
      live: { type: 'boolean', default: false },
      exclude: { type: 'string', multiple: true, default: [] },
      concurrency: { type: 'string', default: '8' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
} catch (error) {
  fail(error.message);
}
const { values: options, positionals } = args;

if (options.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length !== 1) fail('Expected exactly one directory to scan.');
if (Boolean(options.simulated) === options.live) fail('Choose one of --simulated <file> or --live.');
const concurrency = Number(options.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) fail('--concurrency must be a positive integer.');

try {
  const report = await scanDirectory(positionals[0], {
    checkExternal: options.live ? liveChecker() : await simulatedChecker(options.simulated),
    externalChecks: options.live
      ? 'live HEAD requests'
      : `simulated (${options.simulated.replaceAll('\\', '/')})`,
    exclude: options.exclude.map((pattern) => new RegExp(pattern)),
    concurrency,
  });
  const json = `${JSON.stringify(report, null, 2)}\n`;

  if (options.out) {
    await writeFile(options.out, json);
    const { pagesScanned, linksFound, brokenLinks, uniqueBrokenTargets } = report.summary;
    console.log(
      `Scanned ${pagesScanned} pages, ${linksFound} links: ${brokenLinks} broken ` +
        `(${uniqueBrokenTargets} unique targets). Report written to ${options.out}`,
    );
  } else {
    process.stdout.write(json);
  }
} catch (error) {
  console.error(`check-links: ${error.message}`);
  process.exit(1);
}
