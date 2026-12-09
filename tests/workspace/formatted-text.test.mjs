import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentDocument, plainDocument, documentText, safeRichLink } from '../../mobile/shared/formattedText.ts';

test('legacy text preserves paragraphs, blank lines, and literal HTML', () => {
  const text = 'Travel notes\n\n<script>alert(1)</script>\nCall +44 1234 567890';
  assert.equal(documentText(plainDocument(text)), text);
});
test('existing bullets and numbered lists become editable lists', () => {
  const doc = plainDocument('Activities\n• Tennis\n• Bowling\n\n1. Arrive\n2. Check in');
  assert.equal(doc.content[1].type, 'bulletList');
  assert.equal(doc.content[3].type, 'orderedList');
  assert.equal(documentText(doc), 'Activities\n• Tennis\n• Bowling\n\n1. Arrive\n2. Check in');
});
test('formatting survives a JSON roundtrip while exports stay readable', () => {
  const doc = { type: 'doc', content: [{type:'heading', content:[{type:'text',text:'Activities', marks:[{type:'bold'},{type:'underline'}]}]}, ...plainDocument('• Tennis\n• Bowling').content] };
  const rich = JSON.parse(JSON.stringify({text:documentText(doc),doc}));
  assert.deepEqual(currentDocument(rich.text,rich),doc);
  assert.equal(rich.text,'Activities\n• Tennis\n• Bowling');
  assert.equal(currentDocument('Edited on an older app',rich),undefined);
});
test('unsafe link schemes are rejected', () => {
  for (const href of ['javascript:alert(1)','data:text/html,test','file:///etc/passwd','//evil.test',null]) assert.equal(safeRichLink(href),undefined);
  assert.equal(safeRichLink('https://example.com'),'https://example.com');
  assert.equal(safeRichLink('tel:+441234567890'),'tel:+441234567890');
});
