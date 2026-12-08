import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  zipEntries,
  readEntry,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
  cleanName,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Gare, Avignon"\r\n\r\n2,GARE\r\n'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Gare, Avignon'],
    ['2', 'GARE'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('names as written, spaces tidied', () => {
  assert.equal(cleanName('  Gare  Centre '), 'Gare Centre');
  assert.equal(cleanName("Porte de l'Oulle"), "Porte de l'Oulle");
  assert.equal(cleanName(undefined), '');
});

test('the GTFS of Orizo: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  // The routes that run: the tram T1 (route_type 0) and buses (3), no sort
  // order; the route ids are the names, "04" for the line 4 included.
  assert.deepEqual(
    reference.routes.map((route) => [route.id, route.shortName, route.type, route.sortOrder]),
    [
      ['04', '04', 3, null],
      ['05', '05', 3, null],
      ['06', '06', 3, null],
      ['08', '08', 3, null],
      ['09', '09', 3, null],
      ['10', '10', 3, null],
      ['11', '11', 3, null],
      ['16', '16', 3, null],
      ['18', '18', 3, null],
      ['20', '20', 3, null],
      ['BAL', 'BAL', 3, null],
      ['C2', 'C2', 3, null],
      ['CZR', 'CZR', 3, null],
      ['P1', 'P1', 3, null],
      ['T1', 'T1', 0, null],
    ],
  );
  // The platforms (Orizo sends no stations), read through the BOM.
  assert.equal(reference.stops.length, 427);
  assert.equal(reference.timetable, null);
  assert.deepEqual(
    reference.stops.filter((stop) => stop.name === 'Gare Centre').map((stop) => stop.id),
    ['1932', '1933', '9017', '9018'],
  );
  // The names as Orizo writes them, accents and apostrophes included.
  assert.ok(reference.stops.some((stop) => stop.name === "Porte de l'Oulle"));
  assert.ok(reference.stops.some((stop) => stop.name === 'Hôpital'));
  // Gare Centre: the buses at 1932 and 1933, the tram at 9017 and 9018.
  const lines = (id) => [...reference.linesByStop[id]].sort();
  assert.deepEqual(lines('1932'), ['04', '09', '11', 'C2']);
  assert.deepEqual(lines('1933'), ['04', '09', '11', 'C2', 'CZR']);
  assert.deepEqual(lines('9017'), ['T1']);
  const ids = ['1932', '1933', '9017', '9018'];
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(ids),
    from: '20261208',
    to: '20261209',
  });
  assert.equal(timetable.rows.length, 73);
  assert.deepEqual(
    ids.map((id) => timetable.rows.filter((row) => row[1] === id).length),
    [23, 30, 10, 10],
  );
  // calendar.txt and calendar_dates.txt: the weekday services, Tuesday and
  // Wednesday.
  assert.deepEqual(timetable.services['5325:1-34-127'], ['20261208', '20261209']);
  assert.equal(Object.keys(timetable.services).length, 6);
  // The destination: the name of the last stop (the headsign reads
  // "AVIGNON POSTE").
  assert.deepEqual(timetable.trips['6249781-26-27-11LàV27-Semaine-00'], [
    '11',
    '5325:42-34-127',
    'Poste',
    0,
  ]);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.ok(ids.includes(stopId));
    assert.ok(seconds >= 6 * 3600 && seconds <= 12 * 3600, `${tripId} ${seconds}`);
    const trip = timetable.trips[tripId];
    assert.ok(timetable.services[trip[1]].length > 0, tripId);
  }
  // A terminus is an arrival, never a departure: the last stop of a trip
  // (its highest stop_sequence).
  const files = gtfsFiles();
  const rows = files['stop_times.txt']
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.split(','));
  const tripId = rows.at(-1)[0];
  const last = rows
    .filter((row) => row[0] === tripId)
    .sort((a, b) => Number(b[4]) - Number(a[4]))[0];
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261206',
    to: '20261213',
  });
  assert.ok(!end.rows.some(([id]) => id === last[0]));
});

test('on demand (pickup_type 2): never a departure', async () => {
  // None at Orizo today: a trip of the line 4 leaving Gare Centre (platform
  // 1932) at 10:24, turned on demand by hand.
  const trip = '6234921-26-27-04LàV27-Semaine-00';
  const files = gtfsFiles();
  const regular = `${trip},10:24:00,10:24:00,1932,2,,,384`;
  assert.ok(files['stop_times.txt'].includes(regular));
  const range = { stopIds: new Set(['1932']), from: '20261208', to: '20261208' };
  const { timetable } = await readGtfs(GTFS_ZIP, range);
  assert.ok(timetable.rows.some(([tripId]) => tripId === trip));
  const booked = files['stop_times.txt'].replace(
    regular,
    `${trip},10:24:00,10:24:00,1932,2,2,2,384`,
  );
  const { timetable: onDemand } = await readGtfs(
    makeZip({ ...files, 'stop_times.txt': booked }),
    range,
  );
  assert.ok(!onDemand.rows.some(([tripId]) => tripId === trip));
  assert.ok(onDemand.rows.some(([tripId]) => tripId === '6234920-26-27-04LàV27-Semaine-00'));
});

test('a line dropping riders on demand ("FLEX…") is left out with its own platforms', async () => {
  // None at Orizo today: a made-up line through a made-up platform.
  const files = gtfsFiles();
  const zip = makeZip({
    ...files,
    'routes.txt': `${files['routes.txt'].trimEnd()}\nFLEX,34,FLEX,Flex,,3,,000000,FFFFFF\n`,
    'trips.txt': `${files['trips.txt'].trimEnd()}\nFLEX,5325:1-34-127,FLEX-1,Flex,,0,,,,\n`,
    'stops.txt': `${files['stops.txt'].trimEnd()}\nFX0,FX0,Flex zone,,43.95,4.80,,,0,,\n`,
    'stop_times.txt': `${files['stop_times.txt'].trimEnd()}\nFLEX-1,10:30:00,10:30:00,1932,1,0,0,0\nFLEX-1,10:40:00,10:40:00,FX0,2,0,0,0\n`,
  });
  const reference = await readGtfs(zip);
  assert.ok(!reference.routes.some((route) => route.id === 'FLEX'));
  assert.ok(!reference.stops.some((stop) => stop.id === 'FX0'));
  assert.ok(reference.stops.some((stop) => stop.id === '1932'));
});

test('destinations: the last stop of the trip, whatever the headsign', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_type\nR,9,3\n',
    'stops.txt':
      'stop_id,stop_name,stop_lat,stop_lon\nS1,Un,48.00,0.19\nS2,Deux Sèvres,48.01,0.19\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\nR,W,t1,DEUX SEVRES\nR,W,t2,Aller\nR,W,t3,\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'W,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type\n' +
      't1,08:00:00,08:00:00,S1,1,0\nt1,08:05:00,08:05:00,S2,2,0\n' +
      't2,09:00:00,09:00:00,S1,1,\nt2,09:05:00,09:05:00,S2,2,\n' +
      't3,10:00:00,10:00:00,S1,1,2\nt3,10:05:00,10:05:00,S2,2,2\n',
  };
  const zip = makeZip(files);
  const reference = await readGtfs(zip);
  assert.deepEqual(reference.linesByStop, { S1: ['R'], S2: ['R'] });
  const { timetable } = await readGtfs(zip, {
    stopIds: new Set(['S1']),
    from: '20261203',
    to: '20261203',
  });
  assert.deepEqual(
    timetable.rows.map(([tripId]) => [tripId, timetable.trips[tripId][2]]),
    [
      ['t1', 'Deux Sèvres'],
      ['t2', 'Deux Sèvres'],
    ],
  );
  // A line on demand everywhere is no line.
  const onDemand = await readGtfs(
    makeZip({
      ...files,
      'stop_times.txt': files['stop_times.txt'].replace(/,0\n/g, ',2\n').replace(/,\n/g, ',2\n'),
    }),
  );
  assert.deepEqual(onDemand.routes, []);
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\n1\n' })), {
    kind: 'invalid',
  });
});
