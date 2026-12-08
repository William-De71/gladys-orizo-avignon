# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for Orizo, the tram and buses
of the Grand Avignon: a Node.js service (Node 22+, ESM, no build step) that
runs in its own sandboxed Docker container and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It reads the official open data of Orizo (no
key, Licence Ouverte 2.0, published by the Grand Avignon), through the
stable links of data.gouv.fr that redirect to the Cityway platform of the
network (api.maas-fr.cityway.fr): the timetable (GTFS zip, 3 MB, kept in
/data, asked again daily: the platform sends no Last-Modified and ignores
If-Modified-Since, but announces the name of the file of the day in
Content-Disposition, compared before the body is downloaded) and the
GTFS-RT trip updates of the whole network (about 150 KB, one request for
every followed stop). Orizo publishes no service alerts: the integration has
no traffic part. The passages of the followed stops — three in the form, up
to 10 more added with the "Add a stop" button — come from the timetable
corrected by the real time.
Transport: cloud only.
Dataset: https://transport.data.gouv.fr/datasets/reseau-orizo-grand-avignon

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the timers
src/orizo-api.js        HTTP client of the open data of Orizo: GTFS (file name announced), trip updates, errors
src/gtfs.js             the GTFS zip (central directory + zlib, stop_times streamed) and its CSV
src/gtfs-rt.js          a GTFS Realtime (Protocol Buffers) decoder, without dependency
src/network.js          lines (tram, buses), stops (platforms of one name in one place), the timetable
src/departures.js       timetable + trip updates -> passages (real time, delay, cancelled)
src/events.js           scene trigger transitions, payloads, scene action outputs
src/device.js           the stop devices and their states
src/widgets.js          the departures dashboard widget
src/store.js            /data/orizo-avignon.json: network, `seen` (the zip: /data/orizo-avignon-gtfs.zip)
src/time.js             Paris wall-clock times, times of day (TZ), the service day
src/config.js           configuration (three stops + `added_stops`, interval, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/fixtures/          real open data of Orizo, reduced (Licence Ouverte 2.0): GTFS files, one feed
test/helpers/           the fake Orizo: a zip writer, a GTFS-RT encoder, fetch
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids (`stop:<stop code>_<line name>_<direction>`, e.g.
  `stop:gare-centre_t1_st-roch`; the stop code is the slug of the stop
  name, another place of the same slug gets "-2", "-3"… in the order of its
  smallest platform id), feature `category` / `type` / `unit` / `min` /
  `max` / `step`, the keys of `config_schema`, `actions`, the widget and its
  settings, scene triggers (fields, options, variables) and scene actions
  (fields, outputs), and the internal config keys `added_stops` (`[{ stop,
line, direction }]`, stored as stop codes and route ids, read back by
  route id first) and `last_language`. `test/structure.test.js` compares
  them to `test/fixtures/discovery.baseline.json`: never update the baseline
  to make a test pass without a documented migration.
- **Category / type pairs.** The next passage is `text` / `text`, the waits
  and the delay `duration` / `integer` in minutes (0-180, 0-120). Without a
  passage the waits are not published (a 0 would announce a tram now); without
  real time the delay is not published.
- **`should_poll` stays false**: the integration reads on its own timer — the
  trip updates of the network in ONE request for every followed stop every
  `interval` (30 s to 5 min, 1 min by default; 10 min while no stop announces
  anything in the next half hour); the timetable daily after 04:00 (the
  file name announced is the version: the 3 MB zip is downloaded only when
  a new one is published; a Last-Modified, if the platform ever sends one,
  is used with If-Modified-Since; without either, a SHA-1 compared after the
  download). A widget or a scene action reuses a reading of less than 90 s.
- **Memory.** The container has 256 MB: stop_times.txt (11.6 MB and
  173 000 rows inflated; shapes.txt, 6.7 MB, is never read) is inflated as a stream
  and scanned line by line, never held whole, and only the rows of the followed platforms are
  kept; the heap is bounded in the Dockerfile (measure a real reading:
  `docker run -m 256m`). The timetable of the stops lives in memory only
  (eight service days), rebuilt from the zip each day and when a stop is
  added.
- **Times.** GTFS times count from the noon of the service day in Paris minus
  12 hours (`serviceStart()`), beyond 24:00 after midnight; GTFS-RT times are
  Unix seconds. Never parse a GTFS time as a wall-clock time.
- **Real time.** A trip update is matched by trip id (the GTFS and the
  GTFS-RT share them, e.g. `6249781-26-27-11LàV27-Semaine-00`, UTF-8) and
  its `start_date` (Orizo sends none: the service day whose timetable is
  closest), a platform by its id and the estimate closest to the timetable
  (a loop calls twice at a platform). The feed is built from SIRI: Orizo
  sends the runs under way or due within about an hour, every platform of
  each from stop_sequence 1, a `time` on each, but a `delay` only on the
  platforms already read; **a platform sent without a delay carries the
  timetable itself** (checked on every such platform of a real feed), so it
  is no estimate (`at: null`). A platform without an estimate takes the
  delay of the last platform before it that has one; a run not started yet
  keeps its timetable; a platform missing from a run under way, with no
  delay before it, is `passed` when due within `PASSED_MS` (30 min). A
  cancelled trip or a skipped platform (SKIPPED: none seen yet) is a
  cancelled passage (left out of the waits, shown in the widget, fired once
  by `departure_cancelled` when due within the hour). Without a trip update,
  the timetable only (say it: "(timetable)"). Never invent a delay.
  An estimate more than 10 min early (`EARLY_LIMIT_S`) is dropped, never
  carried on: Orizo sends a few, -11 to -42 min (a vehicle matched to the
  wrong run); long delays (40 min on the CZR shuttle) are real and kept.
- **No traffic.** The open data of Orizo hold no service alerts (the
  dataset has one GTFS-RT, trip updates only): no line device, no traffic
  widget, no line trigger. Do not add one from the website
  orizo.fr without the maintainer's decision.
- **Lines and headsigns.** The tram T1 is route_type 0, the other routes
  3; Orizo sends no `route_sort_order`: the tram, the Chron'hop lines (C2,
  C3), the numbered lines (4 to 30, 907, 920), then the others by name
  (A2…, BAL, CZI, CZR, P1, NM, the school lines…) (`busRank()`). **The route
  ids are the names but for the zeros**: "04" is the line 4 (shown "4").
  A typed line is looked for by name first ("4", "04", "ligne 4"), the T1
  by "tram" alone, by route id last; an added stop stores the route id and
  is read back by route id first (`resolveLineById`). Devices use the line
  name ("t1", "4"), never the route id. A call with pickup_type 2 (on
  demand: none at Orizo today) is never a departure, and a line on demand
  only is no line; a call with pickup_type 1 (alighting only: the last stop
  of each trip) neither. A line "FLEX…" would be left out with the
  platforms it serves alone (none at Orizo). The stop names are written
  properly ("Hôpital", "St Roch", "Porte de l'Oulle"): kept as they are; the
  destination is the name of the last stop of the trip (the headsigns, in
  capitals, sometimes "Aller" / "Retour", are not used). The platforms are
  plain ids ("1932"); Orizo sends no stations; platforms are grouped by name
  within 500 m ("Centre" is in several villages: "centre", "centre-2"…).
- **Events once.** `seen` (in /data) remembers the reminders fired and the
  cancellations reported per stop. The first reading of a stop is a
  baseline: nothing fires. A scene action or a widget never fires an event.
- **Data licence.** Licence Ouverte 2.0: keep "Orizo" and the time of the
  reading visible in the widget, and the credit (Orizo, Grand Avignon) in
  the README, the docs and NOTICE.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Names of stops and destinations stay
  in French.
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `gladys_version` is `>=5.3.0` (widgets, scene triggers, catalog
  `keywords` and `countries`). Transport: `["cloud"]`. No permission, no
  secret.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (the fake API of
  `test/helpers/fixtures.js`).
