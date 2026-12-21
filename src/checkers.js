import { readFile, stat } from 'node:fs/promises';
import { STATUS_CODES } from 'node:http';
import path from 'node:path';

// Same rule as etoolbox-link-inspector: a status outside 200-207 means broken.
// A missing status (network error, timeout) is broken too.
export const OK_STATUS_RANGE = [200, 207];

export function isBroken(statusCode) {
  return statusCode == null || statusCode < OK_STATUS_RANGE[0] || statusCode > OK_STATUS_RANGE[1];
}

function status(statusCode, statusMessage = STATUS_CODES[statusCode] ?? '') {
  return { statusCode, statusMessage };
}

// An internal link is valid when the file exists under the scanned directory.
// A directory counts if it has an index.html.
export function internalChecker(rootDir) {
  const root = path.resolve(rootDir);
  return async (target) => {
    const file = path.resolve(root, target);
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return status(404);
    try {
      const info = await stat(file);
      if (info.isDirectory()) await stat(path.join(file, 'index.html'));
      return status(200);
    } catch (error) {
      // EINVAL / ENAMETOOLONG: a name the file system cannot hold cannot exist either.
      if (['ENOENT', 'ENOTDIR', 'EINVAL', 'ENAMETOOLONG'].includes(error.code)) return status(404);
      throw error;
    }
  };
}

// Looks external URLs up in a JSON table instead of the network, so the demo
// runs offline. The table's statuses are made up; see sample-data/.
export async function simulatedChecker(tableFile) {
  const { statuses } = JSON.parse(await readFile(tableFile, 'utf8'));
  return async (url) => {
    if (!Object.hasOwn(statuses, url)) {
      throw new Error(`No simulated status for ${url} in ${tableFile}`);
    }
    return status(statuses[url]);
  };
}

// Sends a HEAD request and follows redirects, so the final status is reported.
export function liveChecker({ timeoutMs = 10_000, userAgent = 'node-batch-broken-link-checker' } = {}) {
  return async (url) => {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        headers: { 'user-agent': userAgent },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return status(response.status, STATUS_CODES[response.status] ?? response.statusText);
    } catch (error) {
      if (error.name === 'TimeoutError') return status(null, `No response within ${timeoutMs} ms`);
      return status(null, error.cause?.code ?? error.message);
    }
  };
}
