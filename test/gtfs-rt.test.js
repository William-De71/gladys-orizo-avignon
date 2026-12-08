import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decodeFeed, readVarint } from '../src/gtfs-rt.js';
import { TRIP_UPDATES, NOW, encodeFeed, varint } from './helpers/fixtures.js';

test('varints, negative ones on 64 bits', () => {
  assert.deepEqual(readVarint(varint(300), 0), [300n, 2]);
  assert.equal(BigInt.asIntN(64, readVarint(varint(-44), 0)[0]), -44n);
  assert.throws(() => readVarint(Buffer.from([0x80]), 0), { kind: 'invalid' });
});

test('the real trip updates of Orizo', () => {
  const feed = decodeFeed(TRIP_UPDATES);
  // The trip updates and the time of the fixture are one reading.
  assert.equal(feed.timestamp, NOW / 1000);
  assert.equal(feed.tripUpdates.length, 105);
  assert.deepEqual(feed.alerts, []);
  const [first] = feed.tripUpdates;
  // The trip (its id holds an "à": UTF-8), its route, its direction; no
  // service day (Orizo sends no start_date).
  assert.deepEqual(
    [first.tripId, first.routeId, first.directionId, first.startDate],
    ['6249781-26-27-11LàV27-Semaine-00', '11', 0, ''],
  );
  // A time on every event, a delay on the platforms already read only; no
  // trip cancelled, no platform skipped.
  const events = feed.tripUpdates.flatMap((update) =>
    update.stops.flatMap((stop) => [stop.arrival, stop.departure].filter(Boolean)),
  );
  assert.equal(events.length, 3770);
  assert.ok(events.every((event) => Number.isFinite(event.time)));
  assert.equal(events.filter((event) => event.delay !== null).length, 1053);
  assert.ok(feed.tripUpdates.every((update) => !update.cancelled));
  assert.ok(feed.tripUpdates.every((update) => update.stops.every((stop) => !stop.skipped)));
  // Every run from its first platform.
  assert.ok(feed.tripUpdates.every((update) => update.stops[0].sequence === 1));
  assert.deepEqual(first.stops.slice(0, 2), [
    {
      sequence: 1,
      stopId: '620',
      arrival: null,
      departure: { delay: 37, time: 1796719777 },
      skipped: false,
      noData: false,
    },
    {
      sequence: 2,
      stopId: '1596',
      arrival: { delay: 36, time: 1796719836 },
      departure: { delay: 36, time: 1796719836 },
      skipped: false,
      noData: false,
    },
  ]);
  // Past its last platform read (8 min late), the run gives the timetable
  // without a delay: Gare Centre (1933) at 10:25:00, as planned.
  const gare = first.stops.find((stop) => stop.stopId === '1933');
  assert.deepEqual([gare.sequence, gare.departure], [28, { delay: null, time: 1796721900 }]);
  assert.equal(first.stops.find((stop) => stop.sequence === 21).departure.delay, 492);
});

test('cancelled trips, skipped stops, effects; garbage refused', () => {
  const feed = decodeFeed(
    encodeFeed({
      tripUpdates: [
        { tripId: '1', routeId: 'T1', cancelled: true },
        {
          tripId: '2',
          routeId: 'C4',
          directionId: 1,
          startDate: '20261206',
          stops: [
            { stopId: '596', time: 1796557000, delay: -30 },
            { stopId: '597', skipped: true },
          ],
        },
      ],
      alerts: [
        {
          id: 'a',
          routeIds: ['C'],
          stopIds: ['596'],
          effect: 1,
          url: 'https://x.fr',
        },
      ],
    }),
  );
  assert.equal(feed.tripUpdates[0].cancelled, true);
  const [arrival, skipped] = feed.tripUpdates[1].stops;
  assert.deepEqual(arrival.departure, { delay: -30, time: 1796557000 });
  assert.equal(feed.tripUpdates[1].startDate, '20261206');
  assert.equal(skipped.skipped, true);
  assert.equal(feed.tripUpdates[1].directionId, 1);
  assert.deepEqual(
    [feed.alerts[0].effect, feed.alerts[0].stopIds, feed.alerts[0].url],
    [1, ['596'], 'https://x.fr'],
  );
  assert.throws(() => decodeFeed(Buffer.from('<html>Bad Gateway</html>')), { kind: 'invalid' });
  assert.throws(() => decodeFeed(Buffer.alloc(0)), { kind: 'invalid' });
});
