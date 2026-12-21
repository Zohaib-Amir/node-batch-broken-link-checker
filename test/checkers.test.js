import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { internalChecker, isBroken, liveChecker, simulatedChecker } from '../src/checkers.js';

test('only statuses 200-207 count as working', () => {
  for (const code of [200, 204, 207]) assert.equal(isBroken(code), false, String(code));
  for (const code of [null, 199, 208, 301, 404, 410, 500]) assert.equal(isBroken(code), true, String(code));
});

test('internal checker finds files and directory index pages under the root', async () => {
  const check = internalChecker('sample-site');
  assert.deepEqual(await check('about.html'), { statusCode: 200, statusMessage: 'OK' });
  assert.deepEqual(await check('blog'), { statusCode: 200, statusMessage: 'OK' });
  assert.deepEqual(await check('contact.html'), { statusCode: 404, statusMessage: 'Not Found' });
  assert.deepEqual(await check('img'), { statusCode: 404, statusMessage: 'Not Found' }); // no index.html
  assert.deepEqual(await check('about.html/x'), { statusCode: 404, statusMessage: 'Not Found' });
  assert.deepEqual(await check('a*b?.html'), { statusCode: 404, statusMessage: 'Not Found' });
  assert.equal((await check('../package.json')).statusCode, 404, 'must not look outside the root');
});

test('simulated checker reads the status table and rejects unknown URLs', async () => {
  const check = await simulatedChecker('sample-data/simulated-external-status.json');
  assert.deepEqual(await check('https://example.com/docs/v1/'), { statusCode: 410, statusMessage: 'Gone' });
  await assert.rejects(check('https://example.com/not-in-table'), /No simulated status/);
});

// The live checker is tested against a local server, not the internet.
let server;
let base;
const methods = [];

before(async () => {
  server = createServer((req, res) => {
    methods.push(req.method);
    if (req.url === '/ok') return res.writeHead(200).end();
    if (req.url === '/moved') return res.writeHead(301, { location: '/ok' }).end();
    if (req.url === '/slow') return setTimeout(() => res.writeHead(200).end(), 500);
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('live checker sends HEAD requests and reports the final status', async () => {
  const check = liveChecker({ timeoutMs: 100 });
  assert.deepEqual(await check(`${base}/ok`), { statusCode: 200, statusMessage: 'OK' });
  assert.deepEqual(await check(`${base}/moved`), { statusCode: 200, statusMessage: 'OK' });
  assert.deepEqual(await check(`${base}/gone`), { statusCode: 404, statusMessage: 'Not Found' });
  assert.ok(methods.every((method) => method === 'HEAD'));

  const slow = await check(`${base}/slow`);
  assert.equal(slow.statusCode, null);
  assert.match(slow.statusMessage, /No response within 100 ms/);
});

test('live checker reports connection errors as broken', async () => {
  const closed = createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${closed.address().port}/`;
  await new Promise((resolve) => closed.close(resolve));

  const result = await liveChecker({ timeoutMs: 2000 })(url);
  assert.equal(result.statusCode, null);
  assert.equal(result.statusMessage, 'ECONNREFUSED');
});
