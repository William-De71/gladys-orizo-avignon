// -----------------------------------------------------------------------------
// HTTP client of the open data of Orizo, the tram and buses of Grand Avignon:
// https://transport.data.gouv.fr/datasets/reseau-orizo-grand-avignon
// No key, Licence Ouverte 2.0 (Etalab). Two sources, both stable links of
// data.gouv.fr that redirect to the Cityway platform of the network
// (api.maas-fr.cityway.fr):
//   GTFS_URL          the timetable (3 MB zip, stop_times.txt 11.6 MB once
//                     inflated, shapes.txt 6.7 MB never read). The platform
//                     sends no Last-Modified and ignores If-Modified-Since,
//                     but names the file of the day in Content-Disposition
//                     ("PT_TH_OFFER_ORIZO_gtfs_20261207_673_OPENDATA.zip"):
//                     asked at most daily, that name is the version, read
//                     before the body (the body of a known version is never
//                     downloaded); without a name, the SHA-1 of the zip;
//   TRIP_UPDATES_URL  GTFS-RT trip updates of the whole network (about
//                     150 KB: the trips of the next hour), ONE request for
//                     every followed stop.
// Orizo publishes no service alerts in its open data.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodeFeed } from './gtfs-rt.js';

const GTFS_URL =
  process.env.ORIZO_GTFS_URL ||
  'https://www.data.gouv.fr/api/1/datasets/r/40b26c33-9be2-47ea-a46c-8bda9f63273e';
const TRIP_UPDATES_URL =
  process.env.ORIZO_TRIP_UPDATES_URL ||
  'https://www.data.gouv.fr/api/1/datasets/r/91b75e0a-4fed-4aad-a21c-0eafc76c58f5';
const TIMEOUT_MS = 20000;
const GTFS_TIMEOUT_MS = 120000;
// The zip is about 3 MB: anything far bigger is not the timetable.
const GTFS_MAX_BYTES = 64 * 1024 * 1024;
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `gladys-orizo-avignon/${version} (+https://github.com/William-De71/gladys-orizo-avignon)`;

const ENDPOINTS = {
  GTFS: 'gtfs',
  TRIP_UPDATES: 'trip_updates',
};

class OrizoError extends Error {
  /**
   * @param {string} kind - `busy`, `unreachable` or `invalid`.
   * @param {string} message - The detail.
   * @param {object} [extra] - `{ status }`.
   */
  constructor(kind, message, { status = null } = {}) {
    super(message);
    this.name = 'OrizoError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description The fingerprint of a zip.
 * @param {Buffer} bytes - The archive.
 * @returns {string} Its SHA-1, in hex.
 */
const fingerprint = (bytes) => createHash('sha1').update(bytes).digest('hex');

/**
 * @description The name of the file an answer announces.
 * @param {Response} response - The answer.
 * @returns {string} "PT_TH_OFFER_ORIZO_gtfs_20261207_673_OPENDATA.zip", or ''.
 */
function announcedName(response) {
  const header = response.headers.get('content-disposition') ?? '';
  const match = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return match ? match[1].trim() : '';
}

/**
 * @description A client of the open data of Orizo.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - The fetch function (tests).
 * @param {Function} [options.now] - `() => number` in ms.
 * @param {string} [options.gtfsUrl] - The timetable (tests, end-to-end runs).
 * @param {string} [options.tripUpdatesUrl] - The trip updates (same).
 * @returns {object} The methods, and `requests` for the diagnostic.
 */
function createOrizoClient({
  fetch: fetchFn = globalThis.fetch,
  now = () => Date.now(),
  gtfsUrl = GTFS_URL,
  tripUpdatesUrl = TRIP_UPDATES_URL,
} = {}) {
  // Requests made, per endpoint, for the diagnostic.
  const requests = { total: 0, byEndpoint: {}, failed: 0, notModified: 0, last: null };

  /**
   * @description Get a file of the open data.
   * @param {string} endpoint - ENDPOINTS, for the counters.
   * @param {string} url - The URL.
   * @param {object} [options] - `{ timeout, headers }`.
   * @returns {Promise<Response>} The answer (200, or 304 to a conditional
   * request).
   */
  async function call(endpoint, url, { timeout = TIMEOUT_MS, headers = {} } = {}) {
    requests.total += 1;
    requests.byEndpoint[endpoint] = (requests.byEndpoint[endpoint] ?? 0) + 1;
    requests.last = now();
    let response;
    try {
      response = await fetchFn(url, {
        headers: { 'user-agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      requests.failed += 1;
      throw new OrizoError('unreachable', err.cause?.code ?? err.message);
    }
    if (response.status === 304) {
      requests.notModified += 1;
      return response;
    }
    if (!response.ok) {
      requests.failed += 1;
      let kind = 'unreachable';
      if (response.status === 429 || response.status === 503) {
        kind = 'busy';
      } else if (response.status >= 400 && response.status < 500) {
        kind = 'invalid';
      }
      throw new OrizoError(kind, `${endpoint}: HTTP ${response.status}`, {
        status: response.status,
      });
    }
    return response;
  }

  /**
   * @description The bytes of an answer.
   * @param {string} endpoint - ENDPOINTS.
   * @param {Response} response - The answer.
   * @param {number} [max] - The largest accepted size.
   * @returns {Promise<Buffer>} The bytes.
   */
  async function bytesOf(endpoint, response, max = GTFS_MAX_BYTES) {
    let body;
    try {
      body = Buffer.from(await response.arrayBuffer());
    } catch (err) {
      requests.failed += 1;
      throw new OrizoError('unreachable', `${endpoint}: ${err.message}`);
    }
    if (body.length > max) {
      requests.failed += 1;
      throw new OrizoError('invalid', `${endpoint}: ${body.length} bytes`);
    }
    return body;
  }

  return {
    requests,
    /**
     * @description The timetable, when it changed.
     * @param {string} [known] - The version of the copy kept: its
     * Last-Modified, else the file name announced, else its SHA-1.
     * @returns {Promise<{ zip: Buffer, version: string }|null>} The archive
     * and its version, null when it is the copy kept.
     */
    gtfs: async (known = '') => {
      // A Last-Modified kept (an HTTP date) is asked conditionally; a file
      // name or a SHA-1 is compared once the headers come.
      const conditional = /\bGMT$/.test(known);
      const response = await call(ENDPOINTS.GTFS, gtfsUrl, {
        timeout: GTFS_TIMEOUT_MS,
        headers: conditional ? { 'if-modified-since': known } : {},
      });
      if (response.status === 304) {
        return null;
      }
      // The name of the file of the day, known before the body: a known
      // one is not downloaded again.
      const named = response.headers.get('last-modified') || announcedName(response);
      if (named && named === known) {
        requests.notModified += 1;
        await response.body?.cancel().catch(() => {});
        return null;
      }
      const zip = await bytesOf(ENDPOINTS.GTFS, response);
      const version = named || fingerprint(zip);
      if (known && version === known) {
        requests.notModified += 1;
        return null;
      }
      return { zip, version };
    },
    /**
     * @description The trip updates of the whole network.
     * @returns {Promise<object>} `{ timestamp, tripUpdates }`.
     */
    tripUpdates: async () => {
      const response = await call(ENDPOINTS.TRIP_UPDATES, tripUpdatesUrl);
      const body = await bytesOf(ENDPOINTS.TRIP_UPDATES, response, 8 * 1024 * 1024);
      try {
        return decodeFeed(body);
      } catch (err) {
        requests.failed += 1;
        throw new OrizoError('invalid', `${ENDPOINTS.TRIP_UPDATES}: ${err.message}`);
      }
    },
  };
}

export {
  announcedName,
  GTFS_URL,
  TRIP_UPDATES_URL,
  USER_AGENT,
  ENDPOINTS,
  OrizoError,
  fingerprint,
  createOrizoClient,
};
