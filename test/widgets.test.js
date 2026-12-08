// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  messageContent,
  readCount,
  routeValue,
  BOARD_COUNT,
  WIDGETS,
} from '../src/widgets.js';
import { LANGUAGES } from '../src/i18n.js';
import { NOW, TZ, passage, fixturePassages } from './helpers/fixtures.js';

const GARE = await fixturePassages('Gare Centre');
const OULLE = await fixturePassages("Porte de l'Oulle");

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

test('one widget only: the departures (Orizo publishes no traffic)', () => {
  assert.deepEqual(WIDGETS, { DEPARTURES: 'departures' });
});

test('departures widget: one compact row per route, soonest first, in every language', () => {
  for (const language of LANGUAGES) {
    const content = buildDeparturesWidget({
      title: 'Gare Centre',
      passages: GARE,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    });
    assertValid(content, language);
    const [heading, caption, status] = content.components;
    assert.equal(heading.text, 'Gare Centre');
    assert.match(caption.text, /^Orizo · .*10:23/);
    assert.equal(status.items.length, 6);
  }
  // Gare Centre: the tram both ways and the buses, the two next trips of
  // each route.
  const gare = buildDeparturesWidget({
    title: 'Gare Centre',
    passages: GARE,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    gare.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['9 → Agricola', '1 min · 23 min', 'success'],
      ['4 → P+R Agroparc', '1 min · 20 min', 'success'],
      ["C2 → Buld'Air", '2 min · 9 min', 'success'],
      ['T1 → St Chamand', '2 min · 11 min', 'success'],
      ['T1 → St Roch', '3 min · 12 min', 'success'],
      ['C2 → Hôpital', '5 min · 15 min', 'success'],
    ],
  );
  // Porte de l'Oulle: the buses at their platform now.
  const gate = buildDeparturesWidget({
    title: "Porte de l'Oulle",
    passages: OULLE,
    readAt: NOW,
    count: 4,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    gate.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['CZR → Jaurès', 'À l’approche · 16 min', 'success'],
      ['P1 → P+R Piot', 'À l’approche · 9 min', 'success'],
      ['5 → Poste', '4 min · 25 min', 'success'],
      ['5 → Cigalières', '8 min · 29 min', 'success'],
    ],
  );
});

test('departures widget: a cancelled trip and a late one colour their row', () => {
  const passages = [
    passage({ time: '10:28', cancelled: true, trip: 'C1' }),
    passage({ time: '10:36', trip: 'C2' }),
    passage({ time: '10:26', line: 'C2', destination: 'Hôpital', delay: 6 }),
    passage({ time: '10:30', line: '9', destination: 'Agricola' }),
  ].sort((a, b) => a.at - b.at);
  const content = buildDeparturesWidget({
    title: 'Gare Centre',
    passages,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'troubled');
  assert.deepEqual(
    content.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['9 → Agricola', '6 min', 'success'],
      ['C2 → Hôpital', '8 min', 'warning'],
      ['T1 → St Roch', 'supprimé 10:28 · 12 min', 'warning'],
    ],
  );
});

test('departures widget: the two next trips, the cancellations of the hour, the colour of what is shown', () => {
  const rows = (passages) =>
    buildDeparturesWidget({
      title: 'Gare Centre',
      passages: passages.sort((a, b) => a.at - b.at),
      readAt: NOW,
      count: 6,
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    }).components[2].items.map((item) => [item.label, item.value, item.color]);
  // A short destination: room for two trips and a cancellation.
  const short = (fields) => passage({ line: '5', destination: 'Villeneuve', ...fields });
  // A cancellation after the two next trips is shown: it explains the orange.
  assert.deepEqual(
    rows([
      short({ time: '10:30' }),
      short({ time: '10:40' }),
      short({ time: '10:50', cancelled: true }),
    ]),
    [['5 → Villeneuve', '6 min · 16 min · supprimé 10:50', 'warning']],
  );
  // A cancellation between two trips does not hide the second one.
  assert.deepEqual(
    rows([
      short({ time: '10:30' }),
      short({ time: '10:40', cancelled: true }),
      short({ time: '10:50' }),
    ]),
    [['5 → Villeneuve', '6 min · supprimé 10:40 · 26 min', 'warning']],
  );
  // Beyond the hour, the same service day: still two trips.
  assert.deepEqual(rows([short({ time: '11:43' }), short({ time: '11:52' })]), [
    ['5 → Villeneuve', '11:43 · 11:52', 'success'],
  ]);
  // Too long for one line: the trip after the next goes first, then the
  // latest cancellations; the next trip that runs always stays.
  const far = (fields) => passage({ line: '9', destination: 'Lycée René Char', ...fields });
  assert.deepEqual(
    rows([
      far({ time: '10:27', cancelled: true }),
      far({ time: '10:28', cancelled: true }),
      far({ time: '10:31' }),
      far({ time: '10:45' }),
    ]),
    [['9 → Lycée René Char', 'supprimé 10:27 · 7 min', 'warning']],
  );
  // A row cut down to its next trip is no longer orange for what it hides.
  const longest = (fields) =>
    passage({
      line: '9',
      destination: 'Lycée René Char / P+R Agroparc / Avignon TGV / Poste',
      ...fields,
    });
  assert.deepEqual(
    rows([longest({ time: '10:28', cancelled: true }), longest({ time: '10:31' })]).map(
      ([, value, color]) => [value, color],
    ),
    [['7 min', 'success']],
  );
});

test('departures widget: times beyond an hour, the next days, nothing announced', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const late = [passage({ time: '10:30' }), passage({ time: '10:56', realtime: false })];
  assert.equal(routeValue(late, options), '6 min · 32 min');
  // Later today on the clock stays a plain time.
  assert.equal(routeValue([passage({ time: '11:52' })], options), '11:52');
  const timetable = (time) => passage({ time, realtime: false });
  assert.equal(routeValue([timetable('13:43')], options), '13:43');
  const sunday = buildDeparturesWidget({
    title: 'St Roch',
    passages: [timetable('29:55'), timetable('30:16')],
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(sunday, 'tomorrow');
  assert.equal(sunday.components[2].items[0].value, 'demain 05:55');
  assert.equal(routeValue([timetable('53:10')], options), 'Thu 05:10');
  const empty = buildDeparturesWidget({
    title: 'St Roch',
    passages: [],
    readAt: NOW,
    count: 6,
    language: 'de',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(empty, 'empty');
  assert.equal(
    empty.components[1].text,
    'Keine Abfahrt angekündigt. Orizo · aktualisiert um 10:23.',
  );
  assert.equal(empty.ttl_seconds, 300);
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      {
        title: 'Gare Centre',
        label: 'Gare Centre',
        passages: GARE.filter((p) => p.lineId === 'T1'),
        readAt: NOW,
      },
      {
        title: "Porte de l'Oulle",
        label: "Porte de l'Oulle",
        passages: OULLE,
        readAt: NOW - 60000,
      },
      { title: 'Lycée Jean Vilar', label: 'Lycée Jean Vilar', passages: [], readAt: NOW },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  // Cut to the length the core keeps.
  assert.equal(heading.text, "Gare Centre · Porte de l'Oulle · Lycée …");
  assert.equal(caption.text, 'Orizo');
  assert.equal(status.items[0].icon, 'map-pin');
  assert.equal(status.items[0].value, 'lu à 10:23');
  // Ten rows at most: each stop keeps its row, its routes share the rest.
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Gare Centre', 'lu à 10:23'],
      ['T1 → St Chamand', '2 min · 11 min'],
      ['T1 → St Roch', '3 min · 12 min'],
      ["Porte de l'Oulle", 'lu à 10:22'],
      ['CZR → Jaurès', 'À l’approche · 16 min'],
      ['P1 → P+R Piot', 'À l’approche · 9 min'],
      ['Lycée Jean Vilar', 'Aucun passage annoncé'],
    ],
  );
  assert.ok(status.items.length <= 10);
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
});
