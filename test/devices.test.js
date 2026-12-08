// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

import {
  stopKey,
  followedName,
  idsOf,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  DEVICE_TYPES,
} from '../src/device.js';
import { LANGUAGES } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, passage } from './helpers/fixtures.js';

const GARE_T1 = {
  stop: { code: 'gare-centre', name: 'Gare Centre' },
  line: { id: 'T1', name: 'T1', mode: 'tram' },
  direction: 'St Roch',
};
GARE_T1.key = stopKey(GARE_T1.stop, GARE_T1.line, GARE_T1.direction);
GARE_T1.name = followedName(GARE_T1);
const OULLE = {
  stop: { code: 'porte-de-l-oulle', name: "Porte de l'Oulle" },
  line: null,
  direction: '',
};
OULLE.key = stopKey(OULLE.stop, null, '');
OULLE.name = followedName(OULLE);
// The line 4 is the route "04": the device uses its name.
const POSTE_4 = {
  stop: { code: 'poste', name: 'Poste' },
  line: { id: '04', name: '4', mode: 'bus' },
  direction: '',
};
POSTE_4.key = stopKey(POSTE_4.stop, POSTE_4.line, '');
POSTE_4.name = followedName(POSTE_4);
const PASSAGES = [
  passage({ time: '10:37', delay: 1 }),
  passage({ time: '10:52', delay: 0 }),
  passage({ time: '10:33', line: '4', destination: 'P+R Agroparc' }),
];
const forStop = (list) => list.filter((entry) => entry.lineId === 'T1').sort((a, b) => a.at - b.at);

const devices = (language) => [
  buildStopDevice(fakeGladys, GARE_T1, language),
  buildStopDevice(fakeGladys, OULLE, language),
  buildStopDevice(fakeGladys, POSTE_4, language),
];

// Pairs with an icon and a label in the Gladys front (front/src/utils/consts.js).
const PAIRS = [
  [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined],
  [
    DEVICE_FEATURE_CATEGORIES.DURATION,
    DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    DEVICE_FEATURE_UNITS.MINUTES,
  ],
];
test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max']) {
          assert.equal(typeof feature[key], 'number', `${feature.external_id}.${key}`);
        }
        assert.ok(feature.min <= feature.max, feature.external_id);
        assert.equal(feature.read_only, true, feature.external_id);
        assert.equal(feature.has_feedback, false, feature.external_id);
        assert.ok(feature.name.length > 0 && feature.name.length <= 255);
      }
      const names = new Set(device.features.map((feature) => feature.name));
      assert.equal(names.size, device.features.length, 'every feature has its own name');
    }
  }
});

test('category / type / unit pairs known to the Gladys front, from the SDK constants', () => {
  for (const feature of devices('en').flatMap((device) => device.features)) {
    assert.ok(
      PAIRS.some(
        ([category, type, unit]) =>
          feature.category === category && feature.type === type && feature.unit === unit,
      ),
      `${feature.external_id}: ${feature.category}/${feature.type}/${feature.unit}`,
    );
  }
});

test('ids from the code of the stop, the line name and the direction; read back', () => {
  const [tram, gate, post] = devices('fr');
  assert.equal(tram.external_id, 'ext:orizo-avignon:stop:gare-centre_t1_st-roch');
  assert.equal(tram.name, 'Orizo Gare Centre (T1 → St Roch)');
  assert.equal(tram.model, 'Orizo');
  assert.equal(gate.external_id, 'ext:orizo-avignon:stop:porte-de-l-oulle');
  assert.equal(gate.name, "Orizo Porte de l'Oulle");
  // The line name ("4"), never the route id ("04").
  assert.deepEqual(
    [post.external_id, post.name],
    ['ext:orizo-avignon:stop:poste_4', 'Orizo Poste (4)'],
  );
  assert.deepEqual(parseExternalId('ext:orizo-avignon:stop:porte-de-l-oulle:wait'), {
    type: 'stop',
    key: 'porte-de-l-oulle',
  });
  assert.deepEqual(parseExternalId('ext:orizo-avignon:stop:poste_4'), {
    type: 'stop',
    key: 'poste_4',
  });
  // No line device: a line id is not ours.
  assert.equal(parseExternalId('ext:orizo-avignon:line:t1'), null);
  assert.equal(parseExternalId('something'), null);
  // Other accents or case in the direction: the same device.
  assert.equal(stopKey(GARE_T1.stop, GARE_T1.line, 'ST-ROCH'), GARE_T1.key);
  assert.deepEqual(
    tram.params.map((param) => [param.name, param.value]),
    [
      ['ORIZO_STOP', 'Gare Centre'],
      ['ORIZO_LINE', 'T1'],
      ['ORIZO_DIRECTION', 'St Roch'],
    ],
  );
  assert.deepEqual(
    gate.params.map((param) => param.name),
    ['ORIZO_STOP'],
  );
});

test('stop states: the next passage, the two waits and the delay', () => {
  const states = buildStopStates(fakeGladys, GARE_T1, forStop(PASSAGES), {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const byKey = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state ?? s.text]),
  );
  // 10:23:39: the tram of 10:37, 1 min late (10:38), then the one of 10:52.
  assert.equal(byKey.wait, 14);
  assert.equal(byKey.following, 28);
  assert.equal(byKey.delay, 1);
  assert.equal(byKey.next, 'T1 → St Roch · 14 min (+1 min de retard)');
  // An early one counts 0.
  const early = buildStopStates(fakeGladys, GARE_T1, [passage({ time: '10:47', delay: -10 })], {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.equal(early.find((s) => s.device_feature_external_id.endsWith(':delay')).state, 0);
  // The timetable only: no delay published, the text says it.
  const scheduled = buildStopStates(
    fakeGladys,
    GARE_T1,
    [passage({ time: '10:29', realtime: false })],
    { language: 'en', now: NOW, timeZone: TZ },
  );
  assert.deepEqual(
    scheduled.map((s) => s.device_feature_external_id.split(':').pop()),
    ['next', 'wait'],
  );
  assert.equal(scheduled[0].text, 'T1 → St Roch · 5 min (timetable)');
  // At 10:23, the first trip of the next service day (05:59 on the 9th) is
  // tomorrow on the clock.
  const morning = buildStopStates(
    fakeGladys,
    GARE_T1,
    [passage({ time: '29:59', realtime: false })],
    { language: 'fr', now: NOW, timeZone: TZ },
  );
  assert.equal(morning[0].text, 'T1 → St Roch · demain 05:59 (théorique)');
  // Nothing announced: the waits are left untouched.
  const empty = buildStopStates(fakeGladys, OULLE, [], { language: 'es', now: NOW });
  assert.deepEqual(
    empty.map((s) => s.text),
    ['Ningún paso anunciado'],
  );
});

test('the discovery batch and the states pass the checks of the fake host API', async (t) => {
  const gladys = createFakeGladys({});
  t.after(() => gladys.fake.shutdown());
  await gladys.connect();
  for (const language of LANGUAGES) {
    await gladys.publishDiscoveredDevices([
      buildStopDevice(gladys, GARE_T1, language),
      buildStopDevice(gladys, POSTE_4, language),
    ]);
  }
  const [stop, other] = gladys.fake.discoveredDevices;
  await gladys.fake.deviceCreated(stop);
  await gladys.fake.deviceCreated(other);
  await gladys.publishStates(
    buildStopStates(gladys, GARE_T1, forStop(PASSAGES), { language: 'en', now: NOW }),
  );
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, GARE_T1.key).device, stop.external_id);
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, POSTE_4.key).device, other.external_id);
  assert.equal(gladys.fake.lastState(`${stop.external_id}:wait`), 14);
});
