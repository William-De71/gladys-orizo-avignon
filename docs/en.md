# Orizo Avignon

## Overview

This integration brings the **Orizo network** into Gladys: the tram and buses of the Grand Avignon. It gives the **next departures, corrected in real time, with their delay**, at the stops you choose (three in the form, up to 10 more with a button), filtered by line and direction. Each stop becomes a device to show on a dashboard and to use in scenes.

The data come from the **official open data of Orizo** (published by the Grand Avignon) under the Licence Ouverte 2.0 (Etalab): no account and no key to create. The **timetable** (GTFS) is checked once a day, downloaded again only when a new file is published, and kept by the integration. The **real time** (GTFS-RT) of the whole network is read in **one request for every followed stop**, every minute by default (every 10 minutes while no stop announces anything in the next half hour, at night).

Orizo gives the **estimated time of its runs for about the next hour**: an estimated time with a delay for the stops the vehicle has already reached; the further stops come at their timetable without a delay, and the integration carries the last known delay forward to them. A run that has not started yet keeps its **timetable**, marked "(timetable)". **Cancelled trips** and **stops not served** are shown when Orizo sends them; a tram or bus already gone is no longer announced, even when it was early.

Orizo publishes **no traffic messages** in its open data: the integration therefore shows none. The disruption messages stay on [orizo.fr](https://www.orizo.fr/).

This is a **cloud** integration: it contacts `data.gouv.fr` and `api.maas-fr.cityway.fr` (timetable and real time) only. Nothing else leaves your network.

## Requirements

- Gladys Assistant 5.3.0 or later.
- Nothing else: the open data of Orizo need no account.

## Configuration

| Field                    | What to enter                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Stop 1, 2, 3             | The name of the stop as written on it ("Gare Centre", "Porte de l'Oulle") or the id of a platform ("1932"). |
| Line                     | Only this line: "T1", "C2", "4", "CZI", "BAL". Empty: every line of the stop.                               |
| Direction                | Only the destinations holding these words: "St Roch", "Hôpital \| Buld'Air". Empty: both ways.              |
| Reading of the real time | Every 30 seconds, every minute, every 2 minutes or every 5 minutes.                                         |
| Language of the texts    | Names of the devices, summaries and outputs of the scenes. Stop names and destinations stay in French.      |

A stop gathers the platforms of one name within 500 m: "Gare Centre" gives the tram and buses of both directions. A name in several places makes several stops ("Centre" is in several villages): their lines tell them apart. The **Find a stop** button gives the stops holding a few words, with the ids of their platforms and their lines ("Gare Centre [1932, 1933, 9017, 9018] → T1, C2, 4, 9, 11, CZR"). A few words are enough when one stop only holds them. **Test the connection** asks for the timetable again and reads each stop at once.

A line is written as on the vehicle: "T1" (or simply "tram"), "C2" and "C3" (the Chron'hop), "4" to "30", "BAL" (the Baladine), "CZI" and "CZR" (the Cityzen shuttles), "P1", "NM", the school lines ("A2", "E1", "S1"…). The line 4 is written "04" in the timetable: "4", "04" or "ligne 4" all find it. Orizo publishes no on-demand line in its open data.

More stops than the three of the form (home, work, school…): **Add a stop** takes the same three fields — stop, line, direction — and follows up to 10 more stops. **List the stops** shows every followed stop, numbered; **Remove a stop** takes that number (or the name). The added stops are kept in the configuration of Gladys, so in its backups.

## Usage

### Devices

In the **Discover** tab, create the devices you want: **Orizo \<stop\>**, such as "Orizo Gare Centre (T1 → St Roch)", with the next departure as text ("T1 → St Roch · 3 min (+1 min late)"), the wait of the next departure and of the following one (minutes), and the delay of the next one (minutes, published only when it is followed in real time).

At night, with no departure in the next three hours, the device gives the first departure of the morning.

### Dashboard widget

![The Orizo departures widget at Gare Centre (generated illustration, not a screenshot)](https://raw.githubusercontent.com/William-De71/gladys-orizo-avignon/main/docs/assets/widgets.en.png)

**Avignon departures**: the next departures of a stop, compact. One row per line and destination, with its next two departures, each with its unit ("2 min · 17 min"; the time beyond an hour of wait: "23:55 · 00:05"). A departure of another day gives its day ("tomorrow 05:59") and is then shown alone. The trips cancelled within the hour and the stops not served are shown ("7 min · cancelled 18:58 · 22 min") and turn the row orange, like a delay of 5 minutes or more. When a row is too long, the departure after the next goes first, then the cancellations: the next departure always stays. The **Routes shown** setting sets the number of rows. Pick a followed stop, or type any stop (and a line) in the settings of the widget. With **Several stops**, one widget shows several stop devices: those of one stop are gathered under its name; for different stops, each stop opens with a row of its name.

### Scenes

Triggers, once per change (the first reading is only a baseline):

- **Orizo: departure soon**: a departure of a followed stop leaves in 2, 3, 5, 10, 15 or 20 minutes, counted on its real-time estimate.
- **Orizo: departure cancelled**: a trip of the next hour at a followed stop is cancelled, or does not serve the stop (diversion).

Each gives a ready-made sentence, `{{triggerEvent.data.summary}}`, and its values (line, destination, time, delay…). The action **Orizo: next departures** returns the same kind of values, to put in a message or test in a condition.

Examples:

- When the T1 towards St Roch leaves Gare Centre in 10 minutes → turn the hall lamp green.
- When a departure of your stop is cancelled → send the summary to your phone before you leave.
- Every weekday at 7:30 → read the next departures of your stop and have the kitchen speaker announce them.

### Transport

Cloud only: the data come from the internet. The timetable once a day, the real time of the whole network in one request.

## Troubleshooting

- **"Unknown or ambiguous"**: use **Find a stop**, then copy the exact name or a platform id; for a line, its name as on the vehicle ("T1", "C2", "4", "CZI").
- **"(timetable)" after a departure**: the trip is not followed in real time yet (Orizo sends about the next hour, and a run that has not started yet keeps its timetable); the time is the timetable.
- **No departure in the direction typed**: the destinations are the last stops of the trips ("St Roch", "St Chamand", "Hôpital", "Buld'Air", "P+R Agroparc", "Avignon TGV"); empty the direction to see them all.
- **No traffic messages**: Orizo publishes none in its open data; see orizo.fr.
- **"The open data of Orizo do not answer"**: the integration tries again at each reading; meanwhile, the departures come from the timetable kept.
- **To report a problem**: press **Diagnostic**, then copy the lines starting with "Orizo diagnostic" from the Logs tab into a GitHub issue or a reply on the forum, with the versions of Gladys and of the integration.
