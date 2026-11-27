import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(file, modules = {}) {
  const exports = {};
  const js = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, { exports, require: name => modules[name] ?? require(name), Date, Intl });
  return exports;
}
const { publishableContent, hasUnpublishedChanges, itineraryDays, tripDayNumber, tripDetailsErrors, restoreEvents } = load('src/lib/workspaceState.ts', {
  './dates': load('src/lib/dates.ts'), './sortEvents': load('src/lib/sortEvents.ts'),
});
const plain = value => JSON.parse(JSON.stringify(value));
const event = (id, date = '2027-01-15', extra = {}) => ({ id, date, title: 'Museum visit', type: 'activity', location: 'Museum', time: '10:00', ...extra });
const trip = () => ({ id: 'trip', name: 'Winter trip', image: 'cover.jpg', start: '2027-01-15', end: '2027-01-22', status: 'Published', events: [event('a')] });
const published = () => { const t = trip(); return { ...t, publishedSnapshot: { ...publishableContent(t), publishedAt: '2026-11-01' } }; };

test('every saved snapshot field can make the draft unpublished', () => {
  for (const change of [
    { description: 'Meet at the east door' }, { image: 'new.jpg' }, { endTime: '12:00' },
    { assignedTo: ['person'] }, { status: 'Cancelled' }, { documents: [{ id: 'doc', url: '/new.pdf' }] },
  ]) {
    const t = published();
    t.events = [{ ...t.events[0], ...change }];
    assert.equal(hasUnpublishedChanges(t), true, JSON.stringify(change));
  }
  for (const change of [{ destination: 'New destination' }, { documents: [{ id: 'trip-doc' }] }, { imagePosition: { x: 20, y: 40 } }, { travelers: [{ id: 'person', name: 'Alex', initials: 'A' }] }]) {
    assert.equal(hasUnpublishedChanges({ ...published(), ...change }), true, JSON.stringify(change));
  }
});

test('publishing the same content clears dirty state; metadata and optional array defaults do not dirty it', () => {
  const t = published();
  assert.equal(hasUnpublishedChanges(t), false);
  assert.equal(hasUnpublishedChanges({ ...t, archivedAt: 'today', tasks: [{ id: 'internal' }], history: [] }), false);
  const { info, documents, travelers, ...legacy } = t.publishedSnapshot;
  assert.equal(hasUnpublishedChanges({ ...t, publishedSnapshot: legacy }), false);
  t.events = [{ ...t.events[0], description: 'New instructions' }];
  t.publishedSnapshot = { ...publishableContent(t), publishedAt: 'later' };
  assert.equal(hasUnpublishedChanges(t), false);
});

test('property order is immaterial but event order and document content changes matter', () => {
  const t = published();
  t.events = [Object.fromEntries(Object.entries(t.events[0]).reverse())];
  assert.equal(hasUnpublishedChanges(t), false);
  t.events = [event('a'), event('b')];
  t.publishedSnapshot = { ...publishableContent(t), publishedAt: '' };
  t.events = [...t.events].reverse();
  assert.equal(hasUnpublishedChanges(t), true);
});

test('empty days remain visible and numbering survives traveller filtering', () => {
  const t = { ...trip(), events: [event('a', '2027-01-15', { assignedTo: ['other'] }), event('b', '2027-01-22')] };
  const days = itineraryDays(t, 'person');
  assert.equal(days.length, 8);
  assert.equal(days[0][1].length, 0);
  assert.equal(days[6][0], '2027-01-21');
  assert.equal(days[6][1].length, 0);
  assert.equal(tripDayNumber(t.start, days[7][0]), 8);
  assert.equal(itineraryDays({ ...t, events: [] }).length, 8);
});

test('out-of-range events are retained and calendar days survive daylight-saving transitions', () => {
  const t = { ...trip(), events: [event('early', '2027-01-14'), event('late', '2027-01-23')] };
  assert.equal(itineraryDays(t).length, 10);
  assert.equal(tripDayNumber(t.start, '2027-01-14'), undefined);
  assert.equal(tripDayNumber('2026-03-28', '2026-03-30'), 3);
  assert.equal(itineraryDays({ ...t, start: '', end: '' }).length, 2);
});

test('trip details reject empty names and reversed dates; same-day trips are valid', () => {
  assert.ok(tripDetailsErrors({ name: '  ', start: '', end: '' }).name);
  assert.ok(tripDetailsErrors({ name: 'Trip', start: '2027-01-22', end: '2027-01-15' }).dates);
  assert.deepEqual(plain(tripDetailsErrors({ name: 'Trip', start: '2027-01-15', end: '2027-01-15' })), {});
});

test('delete Undo restores booking data and linked rows without overwriting concurrent edits', () => {
  const hotel = event('hotel', '2027-01-15', { type: 'hotel', travelerRefs: { person: 'ABC123' } });
  const checkout = event('checkout', '2027-01-17', { type: 'hotel', checkoutFor: 'hotel' });
  const original = [hotel, event('other'), checkout];
  const current = [{ ...original[1], title: 'Updated by teammate' }, event('new')];
  const restored = restoreEvents(current, original, [hotel, checkout]);
  assert.equal(restored[0].travelerRefs.person, 'ABC123');
  assert.equal(restored.find(e => e.id === 'other').title, 'Updated by teammate');
  assert.ok(restored.some(e => e.id === 'new'));
  assert.equal(restored.find(e => e.id === 'checkout').checkoutFor, 'hotel');
  assert.equal(restoreEvents(restored, original, [hotel, checkout]).length, restored.length);
});
