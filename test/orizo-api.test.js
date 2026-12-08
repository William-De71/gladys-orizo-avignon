import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  announcedName,
  createOrizoClient,
  fingerprint,
  USER_AGENT,
  GTFS_URL,
  TRIP_UPDATES_URL,
} from '../src/orizo-api.js';
import {
  fakeOrizo,
  GTFS_ZIP,
  GTFS_FILE_NAME,
  makeZip,
  GTFS_URL as TEST_GTFS_URL,
  TRIP_UPDATES_URL as TEST_TRIP_UPDATES_URL,
} from './helpers/fixtures.js';

const urls = {
  gtfsUrl: TEST_GTFS_URL,
  tripUpdatesUrl: TEST_TRIP_UPDATES_URL,
};

test('the official feeds of Orizo by default', () => {
  // The stable links of data.gouv.fr, to the Cityway platform of Orizo.
  assert.equal(
    GTFS_URL,
    'https://www.data.gouv.fr/api/1/datasets/r/40b26c33-9be2-47ea-a46c-8bda9f63273e',
  );
  assert.equal(
    TRIP_UPDATES_URL,
    'https://www.data.gouv.fr/api/1/datasets/r/91b75e0a-4fed-4aad-a21c-0eafc76c58f5',
  );
  assert.match(USER_AGENT, /^gladys-orizo-avignon\//);
});

test('the file name announced by the platform', () => {
  const named = (value) =>
    announcedName(new Response('', { headers: value ? { 'content-disposition': value } : {} }));
  assert.equal(
    named(
      "attachment; filename=PT_TH_OFFER_ORIZO_gtfs_20261207_673_OPENDATA.zip; filename*=UTF-8''PT_TH_OFFER_ORIZO_gtfs_20261207_673_OPENDATA.zip",
    ),
    'PT_TH_OFFER_ORIZO_gtfs_20261207_673_OPENDATA.zip',
  );
  assert.equal(named('attachment; filename="gtfs.zip"'), 'gtfs.zip');
  assert.equal(named('attachment'), '');
  assert.equal(named(''), '');
});

test('the timetable, then null while the same file is announced; the feed decoded', async () => {
  const fetch = fakeOrizo();
  const api = createOrizoClient({ fetch, ...urls });
  const answer = await api.gtfs();
  // The version is the file name the platform announces.
  assert.equal(answer.version, GTFS_FILE_NAME);
  assert.equal(answer.zip.length, GTFS_ZIP.length);
  assert.equal(fetch.calls[0].headers['if-modified-since'], undefined);
  // Unchanged: the same name, the body left unread; no If-Modified-Since
  // (a file name is no date).
  assert.equal(await api.gtfs(GTFS_FILE_NAME), null);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  // A new file: read again.
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  fetch.state.fileName = 'PT_TH_OFFER_ORIZO_gtfs_20261214_680_OPENDATA.zip';
  const changed = await api.gtfs(GTFS_FILE_NAME);
  assert.equal(changed.version, 'PT_TH_OFFER_ORIZO_gtfs_20261214_680_OPENDATA.zip');
  assert.equal((await api.tripUpdates()).tripUpdates.length, 105);
  assert.deepEqual(api.requests.byEndpoint, { gtfs: 3, trip_updates: 1 });
  assert.equal(api.requests.notModified, 1);
  assert.deepEqual(
    fetch.calls.map((call) => call.path),
    [TEST_GTFS_URL, TEST_GTFS_URL, TEST_GTFS_URL, TEST_TRIP_UPDATES_URL],
  );
  assert.ok(fetch.calls.every((call) => call.headers['user-agent'] === USER_AGENT));
});

test('a server with Last-Modified: the version, and a 304 to If-Modified-Since', async () => {
  const fetch = fakeOrizo();
  fetch.state.lastModified = 'Mon, 07 Dec 2026 02:00:27 GMT';
  const api = createOrizoClient({ fetch, ...urls });
  assert.equal((await api.gtfs()).version, 'Mon, 07 Dec 2026 02:00:27 GMT');
  assert.equal(await api.gtfs('Mon, 07 Dec 2026 02:00:27 GMT'), null);
  assert.equal(fetch.calls[1].headers['if-modified-since'], 'Mon, 07 Dec 2026 02:00:27 GMT');
  assert.equal(api.requests.notModified, 1);
});

test('a server announcing nothing: the SHA-1, compared after download', async () => {
  const fetch = fakeOrizo();
  fetch.state.fileName = '';
  const api = createOrizoClient({ fetch, ...urls });
  const answer = await api.gtfs();
  const sha1 = createHash('sha1').update(GTFS_ZIP).digest('hex');
  assert.equal(answer.version, sha1);
  assert.equal(fingerprint(GTFS_ZIP), sha1);
  // A SHA-1 is no date: no If-Modified-Since, the zip compared once received.
  assert.equal(await api.gtfs(sha1), null);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  assert.equal(api.requests.notModified, 1);
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  assert.notEqual((await api.gtfs(sha1)).version, sha1);
});

test('errors: unreachable, busy, invalid', async () => {
  const fetch = fakeOrizo();
  const api = createOrizoClient({ fetch, ...urls });
  fetch.state.fail = 'network';
  await assert.rejects(api.tripUpdates(), { kind: 'unreachable', message: 'ECONNREFUSED' });
  fetch.state.fail = 503;
  await assert.rejects(api.tripUpdates(), { kind: 'busy', status: 503 });
  fetch.state.fail = 404;
  await assert.rejects(api.gtfs(), { kind: 'invalid' });
  fetch.state.fail = null;
  fetch.state.tripUpdates = Buffer.from('<html>oops</html>');
  await assert.rejects(api.tripUpdates(), { kind: 'invalid' });
  assert.equal(api.requests.failed, 4);
});
