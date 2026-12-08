import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  groupStops,
  findLine,
  findStop,
  shortId,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createOrizoClient } from '../src/orizo-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  fakeOrizo,
  makeZip,
  gtfsFiles,
  GTFS_URL,
  TRIP_UPDATES_URL,
  storePath,
  silent,
  GTFS_FILE_NAME,
} from './helpers/fixtures.js';
import { fingerprint } from '../src/orizo-api.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold("Porte de l'Oulle"), 'porte de l oulle');
  assert.equal(fold('Hôpital'), 'hopital');
  assert.equal(slug("Porte de l'Oulle"), 'porte-de-l-oulle');
  assert.equal(slug('St Chamand'), 'st-chamand');
  assert.equal(gtfsDate(NOW, TZ), '20261208');
  // The short form of a GTFS id: Orizo sends plain ids.
  assert.equal(shortId('1932'), '1932');
  assert.equal(shortId('Orizo:StopPoint:1932'), '1932');
  assert.equal(shortId(''), '');
});

test('lines: route id, public name, mode and colour, in the order of the network', () => {
  assert.deepEqual(
    lines.find((line) => line.name === 'T1'),
    {
      id: 'T1',
      name: 'T1',
      longName: 'Saint-Chamand - Saint-Roch',
      mode: 'tram',
      color: '#363C42',
      order: null,
    },
  );
  // "04" reads "4".
  assert.deepEqual(
    [lines.find((line) => line.id === '04').name, lines.find((line) => line.id === '04').mode],
    ['4', 'bus'],
  );
  // No route_sort_order: the tram, the Chron'hop lines, the numbered lines,
  // then the others by name.
  assert.deepEqual(
    lines.map((line) => [line.name, line.id]),
    [
      ['T1', 'T1'],
      ['C2', 'C2'],
      ['4', '04'],
      ['5', '05'],
      ['6', '06'],
      ['8', '08'],
      ['9', '09'],
      ['10', '10'],
      ['11', '11'],
      ['16', '16'],
      ['18', '18'],
      ['20', '20'],
      ['BAL', 'BAL'],
      ['CZR', 'CZR'],
      ['P1', 'P1'],
    ],
  );
  assert.deepEqual(
    lines.filter((line) => line.mode === MODES.TRAM).map((line) => line.name),
    ['T1'],
  );
  const all = [
    { id: 'S1', shortName: 'S1', type: 3 },
    { id: 'C3', shortName: 'C3', type: 3 },
    { id: 'A2', shortName: 'A2', type: 3 },
    { id: '907', shortName: '907', type: 3 },
    { id: '30', shortName: '30', type: 3 },
    { id: 'C2', shortName: 'C2', type: 3 },
    { id: 'CZI', shortName: 'CZI', type: 3 },
    { id: 'T1', shortName: 'T1', type: 0 },
    { id: 'X', shortName: 'X', type: 715 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    all.map((line) => line.name),
    ['T1', 'C2', 'C3', '30', '907', 'A2', 'CZI', 'S1', 'X'],
  );
  assert.equal(all.at(-1).mode, MODES.BUS);
  // A network that sends its order keeps it.
  const ordered = [
    { id: '2', shortName: '2', type: 3, sortOrder: 1 },
    { id: 'T', shortName: 'T', type: 0, sortOrder: 2 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    ordered.map((line) => line.id),
    ['2', 'T'],
  );
});

test('a line is typed the way riders read it', () => {
  const id = (typed) => findLine(lines, typed)?.id ?? null;
  // The names first: "4", "04" and "ligne 4" are the route "04".
  assert.equal(id('4'), '04');
  assert.equal(id('04'), '04');
  assert.equal(id('ligne 4'), '04');
  assert.equal(id('bus 10'), '10');
  assert.equal(id('C2'), 'C2');
  assert.equal(id('c2'), 'C2');
  assert.equal(id('czr'), 'CZR');
  assert.equal(id('T1'), 'T1');
  assert.equal(id('ligne T1'), 'T1');
  // The tram typed by its mode alone: the T1, the only one.
  assert.equal(id('tram'), 'T1');
  assert.equal(id('Tramway'), 'T1');
  // Not in the fixture, or not a line: unknown.
  assert.equal(id('C3'), null);
  assert.equal(id('Z'), null);
  assert.equal(id(''), null);
  // Two trams (another network): the mode alone names none.
  const two = [
    lineOf({ id: 'T1', shortName: 'T1', type: 0 }),
    lineOf({ id: 'T2', shortName: 'T2', type: 0 }),
  ];
  assert.equal(findLine(two, 'tram'), null);
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 248);
  // Gare Centre: the tram and the buses.
  assert.deepEqual(
    stops.find((stop) => stop.name === 'Gare Centre'),
    {
      code: 'gare-centre',
      name: 'Gare Centre',
      ids: ['1932', '1933', '9017', '9018'],
      platforms: ['1932', '1933', '9017', '9018'],
      lines: ['04', '09', '11', 'C2', 'CZR', 'T1'],
      lat: 43.94256,
      lon: 4.8062,
    },
  );
  const gate = stops.find((stop) => stop.name === "Porte de l'Oulle");
  assert.equal(gate.code, 'porte-de-l-oulle');
  assert.deepEqual(gate.platforms, ['103', '155', '1916', '2284']);
  assert.equal(stops.find((stop) => stop.name === 'Poste').platforms.length, 8);
  // "Centre" is in several villages: two of them in the fixture.
  assert.deepEqual(
    stops.filter((stop) => stop.name === 'Centre').map((stop) => stop.code),
    ['centre', 'centre-2'],
  );
  // Every code is unique.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
  // A name in two places makes two stops, "-2" for the place of the
  // greater smallest platform id.
  const homonyms = groupStops(
    [
      { id: '20', code: '', name: 'Mairie', lat: 43.94, lon: 4.8 },
      { id: '21', code: '', name: 'Mairie', lat: 43.9405, lon: 4.8005 },
      { id: '10', code: '', name: 'Mairie', lat: 44.0, lon: 4.9 },
      { id: '31', code: '', name: 'St Lazare', lat: 0, lon: 0 },
      { id: '32', code: '', name: 'St-Lazare', lat: 0, lon: 0 },
    ],
    {},
  );
  assert.deepEqual(
    homonyms.map((stop) => [stop.code, stop.ids]),
    [
      ['mairie', ['10']],
      ['mairie-2', ['20', '21']],
      ['st-lazare', ['31', '32']],
    ],
  );
});

test('a stop is typed by its name, a few of its words or a platform id', () => {
  const name = (typed) => findStop(stops, typed)?.name ?? null;
  assert.equal(name('Gare Centre'), 'Gare Centre');
  assert.equal(name('GARE CENTRE'), 'Gare Centre');
  assert.equal(name('gare-centre'), 'Gare Centre');
  assert.equal(name('oulle'), "Porte de l'Oulle");
  assert.equal(name("porte de l'oulle"), "Porte de l'Oulle");
  assert.equal(name('hopital'), 'Hôpital');
  // A platform id.
  assert.equal(name('1932'), 'Gare Centre');
  assert.equal(name('9018'), 'Gare Centre');
  // Several stops hold the words: the user says which.
  assert.equal(name('gare'), null);
  assert.equal(name('Nulle part'), null);
  assert.equal(name(''), null);
  assert.deepEqual(
    searchStops(stops, 'gare').map((stop) => stop.name),
    ['Gare Centre', 'Gare de Montfavet', 'Villeneuve Gare'],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake Orizo, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeOrizo();
  const api = createOrizoClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'orizo-avignon-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, its file name compared before the body', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 15);
  assert.equal((await first.network.stops()).length, 248);
  await first.network.resolveStop('oulle');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.version, GTFS_FILE_NAME);
  assert.ok(existsSync(join(dirname(first.path), 'orizo-avignon-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('ligne 4')).id, '04');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day (after 04:00): asked again (no If-Modified-Since: the
  // platform ignores it), the same file announced, nothing read.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(
    restart.fetch.calls.map((call) => [call.path, call.headers['if-modified-since']]),
    [[GTFS_URL, undefined]],
  );
  assert.equal(restart.api.requests.notModified, 1);
  // A new timetable is read: a line less.
  const files = gtfsFiles();
  restart.fetch.state.zip = makeZip({
    ...files,
    'routes.txt': files['routes.txt']
      .split('\n')
      .filter((line) => !line.startsWith('P1,'))
      .join('\n'),
  });
  restart.fetch.state.fileName = 'PT_TH_OFFER_ORIZO_gtfs_20261214_680_OPENDATA.zip';
  assert.equal((await restart.network.lines(true)).length, 14);
  assert.equal(
    restart.store.data.network.version,
    'PT_TH_OFFER_ORIZO_gtfs_20261214_680_OPENDATA.zip',
  );
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 14);
});

test('a server with Last-Modified: asked with If-Modified-Since, a 304', async () => {
  const { network: net, fetch, store, clock } = await network();
  fetch.state.lastModified = 'Mon, 07 Dec 2026 02:00:27 GMT';
  await net.lines();
  assert.equal(store.data.network.version, 'Mon, 07 Dec 2026 02:00:27 GMT');
  clock.now = NOW + 24 * 3600 * 1000;
  await net.lines();
  assert.equal(fetch.calls.at(-1).headers['if-modified-since'], 'Mon, 07 Dec 2026 02:00:27 GMT');
});

test('a server announcing nothing: the zip compared by its SHA-1', async () => {
  const { network: net, fetch, store } = await network();
  fetch.state.fileName = '';
  await net.lines();
  assert.equal(store.data.network.version, fingerprint(GTFS_ZIP));
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const central = await net.resolveStop('Gare Centre');
  const gate = await net.resolveStop("porte de l'oulle");
  const first = await net.timetable([central]);
  assert.deepEqual(first.codes, ['gare-centre']);
  // From yesterday (by the calendar) to six days ahead.
  assert.equal(first.from, '20261207');
  assert.equal(first.to, '20261214');
  assert.ok(first.rows.length > 10);
  assert.ok(first.rows.every(([, stopId]) => central.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([central]), first);
  // Another stop: both.
  const both = await net.timetable([gate]);
  assert.deepEqual(both.codes, ['gare-centre', 'porte-de-l-oulle']);
  assert.equal(net.describeTimetable().stops.length, 2);
  // The lines of the stop of a platform.
  assert.deepEqual(net.linesOfPlatform('9017'), ['04', '09', '11', 'C2', 'CZR', 'T1']);
  assert.equal(net.peekLine('04').name, '4');
  assert.equal(net.peekLine('T1').mode, 'tram');
  assert.equal(net.peekLine('C2').mode, 'bus');
});
