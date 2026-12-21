import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyLink } from '../src/classify.js';

test('resolves internal links relative to the page, dropping query and fragment', () => {
  const cases = [
    ['post-2.html', 'blog/post-1.html', 'blog/post-2.html'],
    ['../index.html', 'blog/post-1.html', 'index.html'],
    ['/about.html?from=blog#history', 'blog/index.html', 'about.html'],
    ['/blog/', 'index.html', 'blog/index.html'],
    ['./', 'blog/post-1.html', 'blog/index.html'],
    ['../../../../etc/passwd', 'blog/post-1.html', 'etc/passwd'],
    ['my%20page.html', 'index.html', 'my page.html'],
  ];
  for (const [href, page, target] of cases) {
    assert.deepEqual(classifyLink(href, page), { type: 'internal', target }, `${href} from ${page}`);
  }
});

test('normalises external links and drops the fragment', () => {
  assert.deepEqual(classifyLink('https://Example.com/a#b', 'index.html'), {
    type: 'external',
    target: 'https://example.com/a',
  });
  assert.deepEqual(classifyLink('//example.net/widget.js', 'index.html'), {
    type: 'external',
    target: 'https://example.net/widget.js',
  });
  assert.equal(classifyLink('http://exa mple.com/', 'index.html').malformed, true);
});

test('flags hrefs that cannot be parsed instead of throwing', () => {
  assert.deepEqual(classifyLink('\\\\[bad', 'index.html'), { type: 'internal', target: '\\\\[bad', malformed: true });
});

test('skips links there is nothing to check for', () => {
  for (const href of ['', '#top', 'mailto:a@example.com', 'tel:+100', 'javascript:void(0)', 'data:,x']) {
    assert.equal(classifyLink(href, 'index.html').type, 'skipped', href);
  }
});
