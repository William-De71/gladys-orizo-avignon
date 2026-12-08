import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  EARLY_LIMIT_S,
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import {
  NOW,
  TRIP_UPDATES,
  encodeFeed,
  paris,
  passage,
  fixturePassages,
  GTFS_ZIP,
} from './helpers/fixtures.js';
import { readGtfs } from '../src/gtfs.js';
import { groupStops } from '../src/network.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261208'), Date.parse('2026-12-07T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  // The time of the fixture is 10:23:39 of the service day of the 8th.
  assert.equal(paris('10:23:39'), NOW);
  assert.deepEqual(directionTerms('St Roch | St Chamand'), ['st roch', 'st chamand']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform closest to the timetable', () => {
  const scheduled = paris('10:34');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const GARE_CENTRE = '1932';
  const LIMBERT = '2044';
  const POSTE = '1712';
  const updates = index([
    {
      // A loop calls twice at one platform.
      tripId: '1',
      startDate: '20261208',
      stops: [
        { stopId: GARE_CENTRE, time: at(-40), delay: 0 },
        { stopId: LIMBERT, time: at(-5), delay: 0 },
        { stopId: GARE_CENTRE, time: at(3), delay: 180 },
        { stopId: GARE_CENTRE, time: at(2), delay: 120 },
      ],
    },
    { tripId: '2', startDate: '20261208', cancelled: true },
    // A skipped platform (no time: a diversion).
    { tripId: '3', startDate: '20261208', stops: [{ stopId: GARE_CENTRE, skipped: true }] },
    // A platform left out in the middle of a run: the platform before gives
    // its delay.
    {
      tripId: '4',
      startDate: '20261208',
      stops: [{ stopId: LIMBERT, time: at(-5) + 30, delay: 30 }],
    },
  ]);
  assert.equal(updates.get('1').startDate, '20261208');
  assert.deepEqual(applyRealtime(updates.get('1'), GARE_CENTRE, scheduled, NOW), {
    at: scheduled + 2 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  assert.equal(applyRealtime(updates.get('2'), GARE_CENTRE, scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('2'), GARE_CENTRE, scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(
    applyRealtime(updates.get('3'), GARE_CENTRE, scheduled + MINUTE, NOW).cancelled,
    true,
  );
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, GARE_CENTRE, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  assert.equal(
    applyRealtime(updates.get('1'), GARE_CENTRE, scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
  assert.deepEqual(applyRealtime(updates.get('4'), POSTE, scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  // A platform missing from the update of a run under way, before the
  // first platform sent, due within half an hour, is passed (Orizo sends
  // every platform of a run from the first: never seen).
  const missing = index([
    { tripId: '5', stops: [{ stopId: LIMBERT, time: at(45) + 60, delay: 60 }] },
  ]);
  assert.deepEqual(applyRealtime(missing.get('5'), POSTE, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: true,
  });
  // Due later, it keeps its timetable.
  assert.deepEqual(applyRealtime(missing.get('5'), POSTE, scheduled + 35 * MINUTE, NOW), {
    at: scheduled + 35 * MINUTE,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  // The run of another day (21 hours later) says nothing of it.
  assert.equal(
    applyRealtime(missing.get('5'), POSTE, scheduled + 21 * 60 * MINUTE, NOW).passed,
    false,
  );
  // A platform sent without a delay repeats the timetable: no estimate. A
  // run not started yet (every platform of that kind) keeps its timetable,
  // and its platforms are not passed.
  const notStarted = index([
    {
      tripId: '7',
      stops: [
        { stopId: LIMBERT, time: at(-5) },
        { stopId: GARE_CENTRE, time: at(0) },
      ],
    },
  ]);
  assert.deepEqual(notStarted.get('7').stops, [
    { stopId: LIMBERT, at: null, delay: null, skipped: false },
    { stopId: GARE_CENTRE, at: null, delay: null, skipped: false },
  ]);
  assert.deepEqual(applyRealtime(notStarted.get('7'), GARE_CENTRE, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  assert.equal(applyRealtime(notStarted.get('7'), POSTE, scheduled, NOW).passed, false);
  // A run read up to a platform (3 min late), the timetable sent after it:
  // the next platforms take that delay.
  const halfRead = index([
    {
      tripId: '8',
      stops: [
        { stopId: LIMBERT, time: at(-5) + 180, delay: 180 },
        { stopId: GARE_CENTRE, time: at(0) },
      ],
    },
  ]);
  assert.deepEqual(applyRealtime(halfRead.get('8'), GARE_CENTRE, scheduled, NOW), {
    at: scheduled + 3 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  // An estimate far ahead of the timetable (a vehicle matched to the wrong
  // run: -42 min seen on the line 12) is no reading: the platform takes the
  // delay read before it. A few minutes early stays an estimate.
  const tooEarly = index([
    {
      tripId: '9',
      stops: [
        { stopId: LIMBERT, time: at(-5) + 120, delay: 120 },
        { stopId: GARE_CENTRE, time: at(-42), delay: -42 * 60 },
        { stopId: POSTE, time: at(5) - 4 * 60, delay: -4 * 60 },
      ],
    },
  ]);
  assert.deepEqual(tooEarly.get('9').stops[1], {
    stopId: GARE_CENTRE,
    at: null,
    delay: null,
    skipped: false,
  });
  assert.equal(
    applyRealtime(tooEarly.get('9'), GARE_CENTRE, scheduled, NOW).at,
    scheduled + 2 * MINUTE,
  );
  assert.equal(tooEarly.get('9').stops[2].delay, -4 * 60);
  assert.equal(EARLY_LIMIT_S, 600);
  // A start_date that is no date is ignored.
  assert.equal(index([{ tripId: '6', startDate: 'soon' }]).get('6').startDate, '');
});

test('the start_date of an update: another service day is not corrected', () => {
  const GARE_CENTRE = '1932';
  const timetable = {
    services: { W: ['20261208'] },
    trips: { t1: ['T1', 'W', 'St Roch', 0] },
    rows: [['t1', GARE_CENTRE, (10 * 60 + 34) * 60]],
  };
  const update = (startDate) =>
    index([
      {
        tripId: 't1',
        startDate,
        stops: [{ stopId: GARE_CENTRE, time: (paris('10:34') + 3 * MINUTE) / 1000, delay: 180 }],
      },
    ]);
  const today = buildPassages({
    timetable,
    stop: { ids: [GARE_CENTRE] },
    realtime: update('20261208'),
    now: NOW,
  });
  assert.deepEqual(
    today.map((p) => [p.trip, p.realtime, p.delay]),
    [['t1@20261208', true, 3]],
  );
  // The update of the run of the 7th: today keeps its timetable.
  const other = buildPassages({
    timetable,
    stop: { ids: [GARE_CENTRE] },
    realtime: update('20261207'),
    now: NOW,
  });
  assert.deepEqual(
    other.map((p) => [p.trip, p.realtime]),
    [['t1@20261208', false]],
  );
});

test('the real feed: a time on every platform, a delay on those already read', async () => {
  const updates = indexTripUpdates(decodeFeed(TRIP_UPDATES));
  assert.equal(updates.size, 105);
  // The 11 towards Poste, read 8 min late at its 21st platform: Gare Centre
  // (1933, its 28th) sent at its timetable, without a delay — no estimate.
  const bus = updates.get('6249781-26-27-11LàV27-Semaine-00');
  assert.equal(bus.startDate, '');
  assert.equal(bus.stops.length, 23);
  assert.deepEqual(bus.stops[0], { stopId: '620', at: 1796719777000, delay: 37, skipped: false });
  assert.deepEqual(
    bus.stops.find((stop) => stop.stopId === '1933'),
    { stopId: '1933', at: null, delay: null, skipped: false },
  );
  // 57 runs not started yet: every platform at its timetable.
  const waiting = [...updates.values()].filter((update) =>
    update.stops.every((stop) => stop.at === null),
  );
  assert.equal(waiting.length, 57);
  const gare = await fixturePassages('Gare Centre');
  const timetable = await fixturePassages('Gare Centre', { realtime: false });
  // The 11 of 10:24, due before now, comes 8 min late: one more passage.
  assert.equal(gare.length, timetable.length + 1);
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0));
  assert.equal(gare.filter((p) => p.realtime).length, 18);
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const gare = await fixturePassages('Gare Centre');
  assert.equal(gare.length, 53);
  assert.ok(gare.every((p, i) => i === 0 || gare[i - 1].at <= p.at));
  // The delay is the estimate minus the timetable; the delay read before
  // Gare Centre carries on (the 11, 8 min late); a run not started yet
  // keeps its timetable (the 9, the T1 towards St Chamand).
  assert.deepEqual(
    gare.slice(0, 8).map((p) => [p.line, p.destination, p.realtime, p.delay, minutesLeft(p, NOW)]),
    [
      ['9', 'Agricola', false, 0, 1],
      ['4', 'P+R Agroparc', true, 1, 1],
      ['C2', "Buld'Air", true, 4, 2],
      ['T1', 'St Chamand', false, 0, 2],
      ['T1', 'St Roch', true, 0, 3],
      ['C2', 'Hôpital', true, 2, 5],
      ['CZR', 'Jaurès', true, 13, 7],
      ['11', 'Poste', true, 8, 9],
    ],
  );
  assert.deepEqual(new Set(gare.map((p) => p.line)), new Set(['T1', 'C2', '4', '9', '11', 'CZR']));
  assert.ok(gare.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  const routes = Map.groupBy(gare, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  // Filters: the tram towards St Roch (platform 9017).
  const tram = await fixturePassages('Gare Centre', { lineId: 'T1', direction: 'roch' });
  assert.deepEqual(
    tram.slice(0, 3).map((p) => [p.trip, p.realtime, p.delay, minutesLeft(p, NOW), p.platform]),
    [
      ['6253716-26-27-TRLàV27-Semaine-00@20261208', true, 0, 3, '9017'],
      ['6253641-26-27-TRLàV27-Semaine-00@20261208', true, 0, 12, '9017'],
      ['6253579-26-27-TRLàV27-Semaine-00@20261208', false, 0, 21, '9017'],
    ],
  );
  // The C2 both ways, one platform each.
  const c2 = await fixturePassages('Gare Centre', { lineId: 'C2' });
  assert.deepEqual(
    c2.slice(0, 4).map((p) => [p.destination, p.platform, p.delay]),
    [
      ["Buld'Air", '1932', 4],
      ['Hôpital', '1933', 2],
      ["Buld'Air", '1932', 1],
      ['Hôpital', '1933', 4],
    ],
  );
  // The line 4 by its route id "04".
  const four = await fixturePassages('Gare Centre', { lineId: '04' });
  assert.ok(four.length > 0 && four.every((p) => p.line === '4' && p.lineId === '04'));
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('a line silent for three hours: its first departure of the next 24 hours', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find(
    (s) => s.name === 'Gare Centre',
  );
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261207',
    to: '20261214',
  });
  // Tuesday 12:30 (the fixture holds nothing later that day): the first
  // tram and buses of Wednesday.
  const list = buildPassages({ timetable, stop, now: paris('12:30') });
  assert.deepEqual(
    list.slice(0, 3).map((p) => [p.lineId, p.destination, p.trip, p.realtime, p.at]),
    [
      ['C2', 'Hôpital', '6236848-26-27-C2LàV27-Semaine-00@20261209', false, paris('30:05')],
      ['T1', 'St Roch', '6253792-26-27-TRLàV27-Semaine-00@20261209', false, paris('30:10')],
      ['C2', "Buld'Air", '6236917-26-27-C2LàV27-Semaine-00@20261209', false, paris('30:14')],
    ],
  );
});

test('a cancelled trip or a skipped platform: a cancelled passage', async () => {
  // No trip is cancelled in the reading of the fixtures: the C2 towards
  // Hôpital of 10:48 turned into a cancelled trip by hand, the one of 10:58
  // skipping the platform (a diversion).
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find(
    (s) => s.name === 'Gare Centre',
  );
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261207',
    to: '20261214',
  });
  const realtime = index([
    { tripId: '6236869-26-27-C2LàV27-Semaine-00', cancelled: true },
    {
      tripId: '6236870-26-27-C2LàV27-Semaine-00',
      stops: [{ stopId: '1933', skipped: true }],
    },
  ]);
  const passages = buildPassages({ timetable, stop, realtime, now: NOW, lineId: 'C2' });
  assert.deepEqual(
    cancelledPassages(passages, NOW).map((p) => [p.trip.split('@')[0], p.destination, p.realtime]),
    [
      ['6236869-26-27-C2LàV27-Semaine-00', 'Hôpital', false],
      ['6236870-26-27-C2LàV27-Semaine-00', 'Hôpital', false],
    ],
  );
  assert.equal(upcomingPassages(passages, NOW).length, passages.length - 2);
});

test('an early vehicle gone from the platform is not announced', () => {
  const GARE_CENTRE = '1932';
  const timetable = {
    services: { W: ['20261208'] },
    trips: {
      t1: ['T1', 'W', 'St Roch', 0],
      t2: ['T1', 'W', 'St Roch', 0],
    },
    rows: [
      ['t1', GARE_CENTRE, (10 * 60 + 26) * 60],
      ['t2', GARE_CENTRE, (10 * 60 + 39) * 60],
    ],
  };
  const realtime = index([
    // t1 is ahead of its time: Gare Centre is already left (its estimate in
    // the past).
    { tripId: 't1', stops: [{ stopId: GARE_CENTRE, time: NOW / 1000 - 60, delay: -137 }] },
    {
      tripId: 't2',
      stops: [{ stopId: GARE_CENTRE, time: (NOW + 15 * MINUTE) / 1000 + 46, delay: 0 }],
    },
  ]);
  const list = buildPassages({ timetable, stop: { ids: [GARE_CENTRE] }, realtime, now: NOW });
  assert.deepEqual(
    list.map((p) => [p.trip, p.realtime, p.delay]),
    [['t2@20261208', true, 0]],
  );
  // Without real time, the timetable.
  assert.equal(buildPassages({ timetable, stop: { ids: [GARE_CENTRE] }, now: NOW }).length, 2);
});

test('a trip leaving from two platforms of one stop is listed once', () => {
  const timetable = {
    services: { W: ['20261208'] },
    trips: { t1: ['C2', 'W', 'Hôpital', 0] },
    rows: [
      ['t1', '1932', (10 * 60 + 34) * 60],
      ['t1', '1933', (10 * 60 + 36) * 60],
    ],
  };
  const list = buildPassages({
    timetable,
    stop: { ids: ['1932', '1933'] },
    now: NOW,
    lineName: (id) => id,
  });
  assert.deepEqual(
    list.map((p) => [p.line, p.platform]),
    [['C2', '1933']],
  );
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '10:23' }),
    passage({ time: '10:32', cancelled: true }),
    passage({ time: '10:35' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 11);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['T1-10:35'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['T1-10:32'],
  );
  assert.equal(routeOf(list[0]), 'T1|st roch');
  assert.equal(passage({ line: '4' }).lineId, '04');
  assert.equal(passage({ line: 'C2' }).lineId, 'C2');
});
