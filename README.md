# Gladys Orizo Avignon

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-orizo-avignon?sort=semver)](https://github.com/William-De71/gladys-orizo-avignon/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-orizo-avignon/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-orizo-avignon/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Orizo Avignon for Gladys Assistant](cover.jpg)

External [Gladys Assistant](https://gladysassistant.com) integration for the **Orizo network**, the tram and buses of the Grand Avignon (the tram T1, the Chron'hop C2 and C3, the numbered lines, the Baladine, the Cityzen shuttles, the school lines): the next departures at your stops, corrected in real time, with their delay, the cancelled trips and the stops not served, with scenes and a dashboard widget. It reads the official open data of Orizo (GTFS and GTFS-RT), published by the Grand Avignon, with no account to create.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community integration, not affiliated with nor endorsed by Orizo or Grand Avignon.

## Features

- **One device per followed stop** (three in the form, up to 10 more with the **Add a stop** button), typed by its name or a platform id, and filtered by **line** and **direction**: next departure, wait of the next two departures, delay of the next one.
- **Real time**: the estimated time and the delay Orizo gives for the runs of about the next hour (the last known delay carried forward to the stops ahead), the timetable otherwise (marked as such), the cancelled trips and the stops not served when Orizo sends them; a tram or bus that has already passed is no longer announced.
- **2 scene triggers**, **1 scene action** and **1 dashboard widget** (below).
- **One single request for all the followed stops**: the real time of the whole network every minute by default (30 s to 5 min, every 10 min at night when nothing is announced), the timetable checked once a day, downloaded again only when a new file is published (kept in `/data`).
- Configuration buttons: test the connection, find a stop (platform ids, lines), add / remove / list stops, diagnostic.
- Four languages everywhere: English, French, German, Spanish.
- No traffic messages: Orizo publishes no alerts in its open data (they stay on orizo.fr).

## How it works

![Architecture: Gladys talks to the container of the integration, which reads the open data of Orizo on the internet (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-orizo-avignon container]
  I -->|HTTPS| A[data.gouv.fr → api.maas-fr.cityway.fr<br/>GTFS zip]
  I -->|HTTPS| R[data.gouv.fr → api.maas-fr.cityway.fr<br/>trip updates]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

At start, the integration downloads the timetable (the GTFS zip, about 3 MB, from the Cityway platform of the network, through a stable link of data.gouv.fr) and keeps it in `/data`. The Grand Avignon publishes a new file from time to time, under a new name. The platform sends no date and ignores `If-Modified-Since`: once a day, the integration compares the file name the server announces (`Content-Disposition`) before downloading, so the 3 MB are downloaded again only when a new file is published. It reads the lines (`routes.txt`: the tram T1, the Chron'hop C2 and C3, the numbered lines 4 to 30, then the Baladine, the Cityzen shuttles, the school lines) and gathers the platforms of one name within 500 m into a stop (`stops.txt`: "Porte de l'Oulle" gathers the platforms 103, 155, 1916 and 2284). It then resolves what you typed: "4", "04" or "ligne 4" is the line 4 (written "04" in the timetable), "tram" the T1, "gare centre" the stop Gare Centre, "1932" the stop of that platform. From the zip, it extracts the departures of the followed stops over eight days (`stop_times.txt`, 11.6 MB, is inflated as a stream and read line by line). On its own timer, it reads the trip updates of the whole network (about 150 KB, one request whatever the number of stops) and corrects each departure of its trip with the estimate of the platform. Orizo sends the runs of about the next hour: an estimated time with a delay for the stops the vehicle has already reached, the further stops at their timetable without a delay — the integration then carries the last known delay forward to them; a run that has not started yet keeps its timetable. Each reading is compared to the previous one to fire the scene triggers.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Open data of Orizo
  I->>A: GTFS zip (checked once a day, downloaded when a new file is published)
  I->>G: discovered devices (stops)
  U->>G: creates "Orizo Gare Centre (T1 → St Roch)"
  G->>I: device-created
  loop every minute
    I->>A: trip updates (whole network)
    A-->>I: GTFS-RT feed
    I->>G: states (next departure, waits, delay)
    I->>G: scene events (leaving soon, cancelled)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transport

Cloud only (`"transports": ["cloud"]`): the catalog shows the cloud badge. The integration contacts `data.gouv.fr` and `api.maas-fr.cityway.fr` (timetable and real time) only. There is no local access, so no "Prefer the local connection" button.

## Devices and features

| Device         | Feature                      | Category / type        | Values                               |
| -------------- | ---------------------------- | ---------------------- | ------------------------------------ |
| Orizo \<stop\> | Next passage                 | `text` / `text`        | "T1 → St Roch · 3 min (+1 min late)" |
| Orizo \<stop\> | Wait, wait for the following | `duration` / `integer` | 0 … 180 min                          |
| Orizo \<stop\> | Delay of the next passage    | `duration` / `integer` | 0 … 120 min                          |

Without a departure in the next three hours, the stop gives the first departure of the morning, with its day ("T1 → St Roch · tomorrow 05:59 (timetable)"); the delay is published only for a departure followed in real time.

## Scene triggers, actions and widget

![The widget of the next departures at Gare Centre (generated illustration, not a screenshot)](docs/assets/widgets.en.png)

**Scene triggers** (once per transition; the first reading is a baseline and fires nothing):

- **Departure soon**: a departure of a followed stop leaves in 2, 3, 5, 10, 15 or 20 minutes, on its real-time estimate. Filters: stop, minutes.
- **Departure cancelled**: a trip of the next hour at a followed stop is cancelled or does not serve it. Filter: stop.

**Scene action**: **next departures** of a stop (line, destination, wait, time, real time or not, delay, the following one, a sentence).

**Widget**: **Avignon departures** (a followed stop, several in a list, or any stop typed in the settings).

Examples:

- When **the T1 towards St Roch leaves Gare Centre in 10 minutes** → turn the hall lamp green.
- When **a departure of your stop is cancelled** → send `{{triggerEvent.data.summary}}` to your phone.
- Every weekday at 7:30 → **read the next departures** of your stop and have the kitchen speaker say the `summary`.

## Requirements

- Gladys Assistant **5.3.0** or later (widgets and scene triggers of external integrations, catalog keywords and countries of Gladys 5.3). Older instances cannot install the integration.
- Nothing else: the open data of Orizo need no account.

## Installation

- **From the store** of Gladys (Integrations → External integrations), in one click, once indexed.
- **From the repository URL**: `https://github.com/William-De71/gladys-orizo-avignon`.
- **Developer mode**: build the image locally (`docker build -t gladys-orizo-avignon .`) and install it from Gladys.

## Configuration

| Field                    | Description                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Stop (1 to 3)            | A name as written at the stop ("Gare Centre", "Porte de l'Oulle") or a platform id ("1932"). |
| Line                     | "T1", "C2", "4", "CZI", "BAL". Empty: every line of the stop.                                |
| Direction                | Words of the destination: "St Roch", "Hôpital \| Buld'Air". Empty: both.                     |
| Reading of the real time | 30 s, 1 min (default), 2 min or 5 min.                                                       |
| Language of the texts    | Names of the devices, summaries and outputs of the scenes.                                   |

Buttons: **Test the connection**, **Find a stop** (platform ids and lines of each stop found), **Add a stop**, **Remove a stop**, **List the stops** (the stops beyond the three of the form, kept in the configuration of Gladys) and **Diagnostic** (writes the stops, the timetable kept, the last departures, errors and requests to the Logs tab).

## Usage

1. Type one to three stops — more with **Add a stop** — (with their line and direction if you wish), then save.
2. In the **Discover** tab, create the "Orizo …" devices.
3. Add the **Avignon departures** widget to a dashboard, and build scenes with the triggers above.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR`; `ORIZO_GTFS_URL` and `ORIZO_TRIP_UPDATES_URL` point the integration to other sources (a mock); `DEBUG=gladys-integration-sdk` shows the SDK logs and checks every widget content. The tests use real open data of Orizo, reduced (`test/fixtures/`, Licence Ouverte 2.0): the zip is built and the feeds encoded by `test/helpers/fixtures.js`. The rules of the project are in [CLAUDE.md](CLAUDE.md).

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys and of the integration, the stop concerned, and the lines of the **Diagnostic** button.

## Contributing

Issues and pull requests are welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The integration needs no secret: it only reads public open data, and runs read-only, as a non-root user, in its container.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). The timetable and the real time are open data of the Orizo network (Grand Avignon) under the [Licence Ouverte 2.0 (Etalab)](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): the widgets show the source and the time of each reading. Thanks to the Gladys documentation and SDK, and to Orizo and the Grand Avignon for publishing these data in real time.
