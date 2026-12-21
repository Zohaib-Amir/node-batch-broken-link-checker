import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeEntities, extractLinks } from '../src/extract.js';

test('extracts link attributes with tag, attribute and line number', () => {
  const html = [
    '<html><head><title> My\n  Page </title>',
    '<link rel="stylesheet" href="a.css">',
    '</head><body>',
    "<a class=nav href='b.html'>B</a> <img src=c.png alt=\"\">",
    '<iframe src="d.html"></iframe><div data-href="not-checked.html"></div>',
    '</body></html>',
  ].join('\n');

  const { title, links } = extractLinks(html);

  assert.equal(title, 'My Page');
  assert.deepEqual(links, [
    { tag: 'link', attribute: 'href', value: 'a.css', line: 3 },
    { tag: 'a', attribute: 'href', value: 'b.html', line: 5 },
    { tag: 'img', attribute: 'src', value: 'c.png', line: 5 },
    { tag: 'iframe', attribute: 'src', value: 'd.html', line: 6 },
  ]);
});

test('ignores comments and markup inside script and style bodies', () => {
  const html = `
    <!-- <a href="commented.html">x</a> -->
    <script src="app.js">document.write('<a href="in-script.html">')</script>
    <style>/* <img src="in-style.png"> */</style>
    <a href="real.html">real</a>`;

  assert.deepEqual(
    extractLinks(html).links.map((link) => link.value),
    ['app.js', 'real.html'],
  );
});

test('handles quoted ">" in attributes, uppercase tags and anchors without href', () => {
  const html = '<A TITLE="a > b" HREF="x.html">x</A><a name="top">top</a>';
  assert.deepEqual(extractLinks(html).links, [{ tag: 'a', attribute: 'href', value: 'x.html', line: 1 }]);
});

test('decodes HTML entities in attribute values', () => {
  assert.equal(decodeEntities('/search?a=1&amp;b=2&#38;c=&#x33;'), '/search?a=1&b=2&c=3');
  assert.equal(decodeEntities('&unknown; &#xFFFFFFF;'), '&unknown; &#xFFFFFFF;');
});
