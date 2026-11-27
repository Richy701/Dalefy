import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const load = async (file, replace = s => s) => {
  const source = replace(readFileSync(new URL(`../../api/${file}`, import.meta.url), 'utf8'));
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
};
const { isDue, isFarOut, arrivalMs, scheduleDifference } = await load('_flightSchedule.ts', s => s.replace(/import \{ airportTz \} from "\.\/_airportTz\.js";/, 'const airportTz = () => null;'));
const { readAllowance, allowanceLevel, shouldWarn, isAllowanceRefusal } = await load('_flightAllowance.ts');

const dep = Date.UTC(2026, 10, 6, 8, 35);
const flight = (extra = {}) => ({ date: '2026-11-06', time: '08:35', endTime: '15:35', depTz: 'UTC', arrTz: 'UTC', ...extra });
const runs = (ev, fromH, toH) => {
  const hits = [];
  for (let t = Math.floor((dep + fromH * 36e5) / 9e5) * 9e5; t < dep + toH * 36e5; t += 9e5) if (isDue(ev, new Date(t))) hits.push(t);
  return hits;
};

test('nothing is looked up more than 3 days out', () => assert.equal(runs(flight(), -24 * 12, -72).length, 0));
test('2 to 3 days out it is checked once, at 06:00 UTC', () => {
  const hits = runs(flight(), -72, -24);
  assert.equal(hits.length, 1);
  assert.equal(new Date(hits[0]).getUTCHours(), 6);
});
test('the last day: once at 24 hours and 6 hours out, then every 30 minutes from 3 hours out', () => {
  assert.deepEqual(runs(flight(), -24, -3).map(t => (dep - t) / 6e4), [23 * 60 + 50, 5 * 60 + 50]);
  assert.equal(runs(flight(), -3, 1).length, 7);
});
test('every 3 hours in the air, every 30 minutes around expected landing', () => {
  assert.equal(runs(flight(), 1.25, 6).length, 1);
  assert.equal(runs(flight(), 6, 7.5).length, 3);
});
test('a late estimate moves the landing checks', () => {
  assert.equal(runs(flight({ revisedEndTime: '17:35' }), 9.5, 10.5).length, 3);
  assert.equal(runs(flight(), 9.5, 10.5).length, 0);
});
test('a delay keeps the departure checks going until the new time', () => {
  const at = new Date(Date.UTC(2026, 10, 6, 11, 30));
  assert.equal(isDue(flight({ revisedTime: '11:35' }), at), true);
  assert.equal(isDue(flight(), at), false);
});
test('no arrival details falls back to hourly', () => assert.equal(runs(flight({ endTime: undefined, arrTz: undefined }), 6, 7.5).length, 2));
test('belts are checked every 30 minutes for an hour after landing, and not once posted', () => {
  const at = new Date(dep + 7 * 36e5 + 18e3);
  const arrived = flight({ status: 'Arrived', arrivedAt: at.toISOString() });
  const after = [];
  for (let t = at.getTime() + 9e5; t <= at.getTime() + 2 * 36e5; t += 9e5) if (isDue(arrived, new Date(t))) after.push(t);
  assert.equal(after.length, 2);
  assert.equal(isDue({ ...arrived, baggageBelt: '5' }, new Date(at.getTime() + 30 * 6e4)), false);
});
test('a whole 7-hour flight costs at most 16 lookups', () => assert.ok(runs(flight(), -24 * 7, 12).length <= 16));
test('cancelled flights are never looked up', () => assert.equal(runs(flight({ status: 'Canceled' }), -48, 8).length, 0));
test('an overnight arrival with no date lands the next day', () => {
  const ev = flight({ time: '22:00', endTime: '06:00' });
  const d = Date.UTC(2026, 10, 6, 22, 0);
  assert.equal(arrivalMs(ev, d), Date.UTC(2026, 10, 7, 6, 0));
});
test('only flights over a day away count as far out', () => {
  assert.equal(isFarOut(flight(), new Date(dep - 25 * 36e5)), true);
  assert.equal(isFarOut(flight(), new Date(dep - 23 * 36e5)), false);
});
test('schedule differences: time, cancellation, once only, and never another leg', () => {
  const saved = { time: '08:35', endTime: '15:35', depAirport: 'LHR', arrAirport: 'DOH' };
  assert.equal(scheduleDifference(saved, { departTime: '8:35 AM', arriveTime: '15:35', depAirport: 'LHR', arrAirport: 'DOH' }), null);
  const moved = scheduleDifference(saved, { departTime: '09:10', arriveTime: '15:35', depAirport: 'LHR', arrAirport: 'DOH' });
  assert.deepEqual(moved.lines, ['Departure: saved as 08:35, now 09:10']);
  assert.equal(scheduleDifference({ ...saved, scheduleNotified: moved.key }, { departTime: '09:10', arriveTime: '15:35' }), null);
  assert.equal(scheduleDifference(saved, { departTime: '12:00', depAirport: 'DOH', arrAirport: 'BKK' }), null);
  assert.deepEqual(scheduleDifference(saved, { status: 'Canceled' }).lines, ['The flight now shows as cancelled']);
});

const headers = o => ({ get: n => o[n] ?? null });
const a = (remaining, limit = 5000) => ({ limit, remaining, resetsInSeconds: 100 });
test('allowance is read from the response headers', () => {
  assert.deepEqual(readAllowance(headers({ 'x-ratelimit-api-units-limit': '5000', 'x-ratelimit-api-units-remaining': '4990', 'x-ratelimit-api-units-reset': '2591848' })), { limit: 5000, remaining: 4990, resetsInSeconds: 2591848 });
  assert.equal(readAllowance(headers({})), null);
});
test('warning levels', () => {
  assert.equal(allowanceLevel(a(1001)), null);
  assert.equal(allowanceLevel(a(1000)), 'low');
  assert.equal(allowanceLevel(a(250)), 'very-low');
  assert.equal(allowanceLevel(a(0)), 'exhausted');
  assert.equal(allowanceLevel(null, true), 'exhausted');
  assert.equal(allowanceLevel(null), null);
  assert.equal(isAllowanceRefusal(429), true);
  assert.equal(isAllowanceRefusal(200), false);
});
test('each level warns once per billing period', () => {
  assert.equal(shouldWarn('low', {}, 'p1'), true);
  assert.equal(shouldWarn('low', { level: 'low', period: 'p1' }, 'p1'), false);
  assert.equal(shouldWarn('very-low', { level: 'low', period: 'p1' }, 'p1'), true);
  assert.equal(shouldWarn('low', { level: 'exhausted', period: 'p1' }, 'p1'), false);
  assert.equal(shouldWarn('low', { level: 'exhausted', period: 'p1' }, 'p2'), true);
  assert.equal(shouldWarn(null, {}, 'p1'), false);
});

const { pickBookedFlight } = await load('_validate.ts');
const service = (date, from = 'LHR', to = 'DOH', time = '08:35', status = 'Scheduled') => ({
  status,
  departure: { airport: { iata: from }, scheduledTime: { local: `${date} ${time}+00:00` } },
  arrival: { airport: { iata: to }, ...(status === 'Arrived' ? { actualTime: { utc: `${date} 15:00Z` } } : {}) },
});
const booking = { date: '2026-11-06', time: '08:35', depAirport: 'LHR', arrAirport: 'DOH' };
test('yesterday’s landed flight cannot replace today’s booked service', () => {
  const today = service('2026-11-06');
  assert.equal(pickBookedFlight([service('2026-11-05', 'LHR', 'DOH', '08:35', 'Arrived'), today], booking), today);
  assert.equal(pickBookedFlight([service('2026-11-05')], booking), null);
});
test('a completed different leg cannot send landing updates for the booked leg', () => {
  const today = service('2026-11-06');
  assert.equal(pickBookedFlight([service('2026-11-06', 'DOH', 'BKK', '08:35', 'Arrived'), today], booking), today);
  assert.equal(pickBookedFlight([service('2026-11-06', 'DOH', 'BKK')], booking), null);
});
test('ambiguous services are skipped unless the booked time identifies one', () => {
  const first = service('2026-11-06');
  const later = service('2026-11-06', 'LHR', 'DOH', '20:35');
  assert.equal(pickBookedFlight([first, later], booking), first);
  assert.equal(pickBookedFlight([first, later], { ...booking, time: undefined }), null);
  assert.equal(pickBookedFlight([first, later], { ...booking, time: '8:35 PM' }), later);
});
test('a genuine arrival on the booked date is retained', () => {
  const arrived = service('2026-11-06', 'LHR', 'DOH', '08:35', 'Arrived');
  assert.equal(pickBookedFlight([arrived], booking), arrived);
});
