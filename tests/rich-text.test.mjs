import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, parseRichText, safeRichTextHref } from '../src/client/richText.js';

test('parses headings, paragraphs, lists and quotes', () => {
  const blocks = parseRichText('### Title\n\nA line\nnext line\n\n- one\n- two\n\n1. first\n2. second\n\n> quote\n> next\n\n##### End');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'list', 'list', 'quote', 'heading']);
  assert.equal(blocks[0].level, 3);
  assert.equal(blocks[1].content[0].text, 'A line\nnext line');
  assert.equal(blocks[2].items.length, 2);
  assert.equal(blocks[3].ordered, true);
  assert.equal(blocks[4].lines.length, 2);
  assert.equal(blocks[5].level, 5);
  assert.equal(parseRichText('- a\n\n- b').length, 2);
});

test('parses inline formatting and allows only safe links', () => {
  assert.deepEqual(parseInline('**bold** *em* `code` [page](/pages/home) [site](https://example.com)').map((p) => p.type), ['strong', 'text', 'em', 'text', 'code', 'text', 'link', 'text', 'link']);
  for (const href of ['javascript:alert', 'http://example.com', '//example.com', '/pages/../admin', 'https://user:pass@example.com', 'https://example.com\\evil']) assert.equal(safeRichTextHref(href), null, href);
  assert.equal(safeRichTextHref('/pages/hello-world'), '/pages/hello-world');
  assert.equal(parseInline('![alt](https://example.com/image.png)').some((p) => p.type === 'link'), false);
  assert.equal(parseInline('[bad](javascript:alert)').some((p) => p.type === 'link'), false);
  assert.equal(parseInline('<img src=x onerror=alert(1)>')[0].type, 'text');
});

test('preserves oversized input as plain text', () => {
  const long = '*'.repeat(100_001);
  assert.equal(parseRichText(long)[0].content[0].text, long);
  const manyLines = 'a\n'.repeat(5001);
  assert.equal(parseRichText(manyLines)[0].content[0].text, manyLines);
  assert.equal(parseInline('a'.repeat(4001))[0].type, 'text');
});
