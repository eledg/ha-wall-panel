# Entity reference

The entities each tile reads. A tile in `config.json` (see
[configuration.md](configuration.md#tiles)) names its entities by the settings
below; you supply the Home Assistant entity ID for each, and it must be in the
domain shown. A tile type may appear any number of times.

| Tile type     | Setting         | Domain          | Attributes read                                                                                                                         | Notes                                                                           |
| ------------- | --------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `clock`       | none            |                 |                                                                                                                                         | The time and date.                                                              |
| `toggle`      | `entity`        | `switch`        | `state`                                                                                                                                 | A room light. A plain switch: no dimming.                                       |
| `weather`     | `entity`        | `weather`       | `state`, `temperature`, `supported_features`; forecast via `weather.get_forecasts`                                                      | Current conditions plus an hourly forecast. See [Weather](#weather).            |
|               | `sun`           | `sun`           | `next_rising`, `next_setting`                                                                                                           | Optional. Sunrise and sunset on the weather screen.                             |
|               | `alerts`        | `sensor`        | `warnings`                                                                                                                              | Optional. Official weather warnings. See [Weather warnings](#weather-warnings). |
| `calendar`    | `calendars`     | `calendar`      | `state`; events via REST                                                                                                                | A list of calendars, each with `entity`. See [Calendars](#calendars).           |
| `ac`          | `rooms`         |                 |                                                                                                                                         | At least one; the first is the panel's room. Each has the roles below.          |
| (each room)   | `climate`       | `climate`       | `state`, `hvac_modes`, `temperature`, `current_temperature`, `min_temp`, `max_temp`, `target_temp_step`, `fan_mode(s)`, `swing_mode(s)` | The room's unit. See [Air conditioning](#air-conditioning).                     |
|               | `powerful`      | `switch`        | `state`                                                                                                                                 | Optional. Powerful boost.                                                       |
|               | `economy`       | `switch`        | `state`                                                                                                                                 | Optional. Economy mode.                                                         |
|               | `quietFan`      | `switch`        | `state`                                                                                                                                 | Optional. Quiet fan.                                                            |
|               | `temperature`   | `sensor`        | `state`                                                                                                                                 | Optional. The room's temperature; without it, `current_temperature`.            |
| `temperature` | `temperature`   | `sensor`        | `state`                                                                                                                                 | Room temperature + sheet. See [Room temperature](#room-temperature).            |
|               | `humidity`      | `sensor`        | `state`                                                                                                                                 | Room humidity.                                                                  |
|               | `battery`       | `sensor`        | `state`                                                                                                                                 | Optional. Room sensor battery; diagnostics only.                                |
| `heating`     | `demand`        | `binary_sensor` | `state`                                                                                                                                 | Boiler demand, whole house. See [Heating](#heating).                            |
|               | `cloud`         | `binary_sensor` | `state`                                                                                                                                 | Heating cloud link; `off` makes the heating unavailable.                        |
|               | `boost`         | `button`        | none (press only)                                                                                                                       | Heating: Boost, every room.                                                     |
|               | `rooms`         |                 |                                                                                                                                         | At least one; the first is the panel's room. Each has the roles below.          |
| (each room)   | `climate`       | `climate`       | `state`, `temperature`, `current_temperature`, `min_temp`, `max_temp`                                                                   | The room's thermostat. See [Rooms](#rooms).                                     |
|               | `schedule`      | `switch`        | `state`                                                                                                                                 | Heating control: on follows the schedule.                                       |
|               | `resume`        | `button`        | none (press only)                                                                                                                       | Resume the room's schedule.                                                     |
|               | `power`         | `sensor`        | `state`                                                                                                                                 | Optional. Heating power in percent; grades the heat waves.                      |
|               | `humidity`      | `sensor`        | `state`                                                                                                                                 | Optional. The room's humidity.                                                  |
|               | `nextChange`    | `sensor`        | `state` (a timestamp)                                                                                                                   | Optional. When the room's schedule next changes its target.                     |
|               | `nextTarget`    | `sensor`        | `state`                                                                                                                                 | Optional. The target it changes to.                                             |
| `door`        | `ring`          | `event`         | `state`, `event_type`                                                                                                                   | The doorbell's ring. See [Doorbell](#doorbell).                                 |
|               | `camera`        | `camera`        | `state`                                                                                                                                 | The doorbell's camera.                                                          |
|               | `packageCamera` | `camera`        | `state`, `access_token`                                                                                                                 | Optional. A camera on the doorstep, shown small beside the main one.            |

## Calendars

Only the calendars listed in a `calendar` tile are shown; any other calendar in
HA is ignored. Several tiles may each list their own.

- **State** is `on` while an event is in progress, else `off`. The attributes
  describe a single event (`message`, `all_day`, `start_time`, `end_time`), so
  they cannot build an agenda.
- **Events** come from `GET /api/calendars/<entity_id>?start=<ISO>&end=<ISO>`,
  fetched with the websocket session's bearer token (`auth.accessToken`)
  from a relative `/api/...` URL. HA serves the page, so that is same-origin;
  `pnpm dev` proxies `/api` to `HA_DEV_URL`, since HA's REST API answers CORS
  preflights from other origins with 403. Each item is
  `{ summary, start, end, description, location, uid, recurrence_id, rrule }`.
  - Timed events: `start` / `end` are `{ dateTime }` with a UTC offset, which
    differs across a clock change (`+01:00`, then `+00:00`).
  - All-day events: `start` / `end` are `{ date }`, and `end` is **exclusive**
    (a one-day event ends the next day).
  - `description` and `location` may be missing, `null` or `""`; the store keeps
    them only when they hold text. The store reads `summary`, `start`, `end`,
    `location` and `description` and ignores the rest. The detail sheet shows
    the full title, the times, the `location` and the description as notes.
  - F1 descriptions are the same ~1.5 KB of promotional links on every event, so
    that calendar is set to `hideNotes` and the sheet shows no notes.
- **Order is not guaranteed.** Neither this endpoint nor the `calendar.get_events`
  service sorts or takes a sort option, so the tile sorts by start time.
- **Titles can be long.** F1 summaries carry sponsor names
  (`🏁 FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX 2026 - Race`). A
  calendar's `title` rule rewrites them for the tile's rows, for example to
  `🏁 F1 Singapore - Race`: the leading emoji, `F1`, the event's `location`
  (clean: `Singapore`, `United States`, ...) and the text after the last `-`
  (see [configuration.md](configuration.md#tiles) for the rule). Sessions seen
  in 2026: Practice 1-3, Qualifying, Race, Sprint Qualification and Sprint Race.
  A title the rule doesn't match, or an event with no location, is kept as HA
  sends it. A calendar with `showYears` also gets the years since a year in the
  notes (`Born 1977`, `Married 2010`). The detail sheet shows the title in full,
  as HA sends it (with the count).
- **Health:** a calendar whose entity is missing is a config error and is left out.
  One that is `unavailable` is usually transient, so its cached events stay,
  flagged in the legend. Cached events are badged `stale` once 15 minutes pass
  without a successful refresh.
- HA sends no event when a calendar changes, so the store refetches on
  connect and every 5 minutes, for today and the next 7 days.

## Weather

The tile needs hourly forecast support (see `supported_features` below); the
weather screen also uses the daily forecast and an optional `sun` entity. Tested
with the Met Office integration. An integration with only daily forecasts shows
current conditions on the tile and the week on the screen. Every field is
optional: the screen shows only what is reported.

- **State** is the condition (`sunny`, `partlycloudy`, `rainy`, `pouring`, ...).
  The tile maps every HA condition onto the design's eight icons.
- **Attributes** read: `temperature`, `humidity`, `uv_index`, `dew_point`,
  `pressure`, `visibility`, `wind_speed` and `wind_bearing`, each with its
  `*_unit` attribute (Met Office wind is km/h; the screen shows HA's unit, it
  does not convert). There is **no `forecast` attribute**: HA removed it, and
  the Met Office entity has no feels-like, gust or cloud cover.
- **Hourly forecast** comes from `weather.get_forecasts` with `{ type: 'hourly' }`,
  called with `return_response`. The response is
  `{ [entity_id]: { forecast: [...] } }`: about 49 items, one per hour, starting
  from the current hour, with UTC `datetime`s. Fields read: `condition`,
  `temperature`, `apparent_temperature` (the screen's "feels like"),
  `precipitation_probability`, `precipitation` (mm, `null` when unknown),
  `uv_index` and `wind_gust_speed`.
- **Daily forecast** is the same call with `{ type: 'daily' }`: 7 days including
  today, each dated midnight UTC (so the weekday is the UTC date). Fields read:
  `condition`, `temperature` (the high), `templow`, `precipitation_probability`.
  Its `precipitation` is always `null`, so the week shows no rain amounts.
- **`supported_features`** is a bitmask: 1 daily, 2 hourly, 4 twice-daily. The Met
  Office integration reports 7. The store asks for each forecast only when its
  bit is set.
- **`sun`** (optional, `sun.sun`): `next_rising` and `next_setting` give the
  screen's sunrise and sunset. Without the role they are left out.
- HA sends no event when a forecast changes, so the store refetches on entity
  changes, on reconnect, and every 30 minutes. Opening the weather screen
  refetches when the forecasts are over 10 minutes old.

### Weather warnings

The tile shows a severity-coloured badge and the weather screen a header
control (tap for the details) when the optional `alerts` sensor lists a warning
that is in force or still to come. Home Assistant's core Met Office integration
provides **no warnings**, so the panel reads a sensor you add. Warnings are
never inferred from the forecast.

The sensor's state is not read (use the count). Its **`warnings` attribute** is
a list; each item has:

| Field                                                      | Notes                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `severity`                                                 | Required: `yellow`, `amber` or `red`. Items with another value are skipped.             |
| `event`                                                    | Required. The short hazard, e.g. `Wind`; shown on the tile and header.                  |
| `starts`, `ends`                                           | ISO 8601 with a time zone. A warning that has ended, or has no usable times, is hidden. |
| `id`, `title`, `area`, `description`, `guidance`, `source` | Optional text for the details; blank ones are left out.                                 |

Most severe first, then earliest start; the most severe is the headline. An
unavailable or missing sensor shows no warnings.

#### Example: Met Office warnings from the RSS feed

The Met Office publishes a warnings RSS feed per region, at
`https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/<code>`
(`se` is London and the South East, `ee` the East of England; the other regions
are linked from its warnings page). **Pick the region your location is in**: a
county can sit in a different region than you would expect (Hertfordshire is in
`ee`, not `se`), and a warning is issued per region. The example uses `se`;
change the URL and the `area` text in the template together. The panel does not
know your location: it shows whatever the sensor lists.

This builds the sensor from the feed in `configuration.yaml`. The feed has no
year, no time zone and no advice text, so the template assumes the current year
and your HA time zone, and leaves `guidance` empty.

```yaml
rest_command:
  fetch_rss:
    url: '{{ url }}'
    method: get
    headers:
      user-agent: 'Mozilla/5.0'

template:
  - triggers:
      - trigger: time_pattern
        minutes: '/15'
      - trigger: homeassistant
        event: start
    actions:
      - action: rest_command.fetch_rss
        data:
          url: https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/se
        response_variable: feed
    sensor:
      - name: Weather warnings
        unique_id: weather_warnings
        state: "{{ feed.content | regex_findall('<item>') | length }}"
        attributes:
          warnings: >-
            {% macro stamp(text) %}{{ strptime(text ~ ' ' ~ now().year, '%H%M %a %d %b %Y').replace(tzinfo=now().tzinfo).isoformat() }}{% endmacro %}
            {% set ns = namespace(out=[]) %}
            {% for it in (feed.content | replace('<![CDATA[', '') | replace(']]>', '') | regex_findall('(?s)<item>(.*?)</item>')) %}
              {% set title = ((it | regex_findall('(?s)<title>(.*?)</title>'))[0] | replace('&amp;', '&') | trim) %}
              {% set desc = ((it | regex_findall('(?s)<description>(.*?)</description>'))[0] | replace('&amp;', '&') | trim) %}
              {% set event = title | regex_findall('(?i)warning of (.+?) affecting') %}
              {% set when = desc | regex_findall('valid from (\\d{4} \\w{3} \\d{2} \\w{3}) to (\\d{4} \\w{3} \\d{2} \\w{3})') %}
              {% set areas = desc | regex_findall(': (.+?) valid from') %}
              {% set id = it | regex_findall('id=([0-9a-f-]{36})') %}
              {% if title.split(' ')[0] | lower in ['yellow', 'amber', 'red'] and event | length > 0 and when | length > 0 %}
                {% set ns.out = ns.out + [{
                  'id': id[0] if id else title,
                  'severity': title.split(' ')[0] | lower,
                  'event': event[0] | capitalize,
                  'title': title,
                  'starts': stamp(when[0][0]) | trim,
                  'ends': stamp(when[0][1]) | trim,
                  'area': 'London & South East England',
                  'description': areas[0] if areas else desc,
                  'guidance': '',
                  'source': 'Met Office'
                }] %}
              {% endif %}
            {% endfor %}
            {{ ns.out | to_json }}
```

If you already have a `rest_command` that returns the feed as `content`, use it
instead of `fetch_rss`. If `configuration.yaml` already has a `template:` list,
add this as **its own item** of that list, with its own `triggers`: placed under
another item's trigger, the sensor would never run the fetch. The `homeassistant`
start trigger fills the sensor as soon as HA starts; a template reload alone
leaves it `unknown` until the next quarter hour. If the fetch fails the sensor keeps its last value, and
the panel hides a warning once its `ends` time passes. Reload with
Developer tools → YAML → Template entities, then check the attribute under
Developer tools → States. Then point the tile at it:

```json
"entities": { "entity": "weather.home", "alerts": "sensor.weather_warnings" }
```

## Air conditioning

An `ac` tile lists its `rooms`, one unit each, from the room's `climate` entity.
The first room is the one the panel is in: the tile (`components/tiles/ac-tile.tsx`)
shows it and opens its control sheet (`ac-sheet.tsx`).

- **State** is the HVAC mode: `off`, `cool`, `heat`, `fan_only`, `dry` or `auto`.
  The sheet's power button uses `climate.turn_on` / `climate.turn_off`; the mode
  picker lists `hvac_modes` without `off`.
- **Attributes** read: `temperature` (the target), `current_temperature`,
  `min_temp` (16), `max_temp` (30), `target_temp_step` (0.5), `fan_mode` /
  `fan_modes` (`Quiet`, `low`, `medium`, `high`, `auto`) and `swing_mode` /
  `swing_modes` (`Vertical Swing`, `Highest`, `High`, `Low`, `Lowest`). The
  limits and step are never shown: they only stop the − / + buttons. The
  remaining attributes (`indoor_tmp: "7400"`, `set_tmp`, ...) are the unit's
  raw values in odd units; ignore them.
- **Services** (`supported_features` 425): `turn_on`, `turn_off`,
  `set_hvac_mode`, `set_temperature`, `set_fan_mode`, `set_swing_mode`. No
  presets or humidity. Rapid − / + taps are sent as one `set_temperature`.
- **Swing** is one setting with two kinds of value: `Vertical Swing` sweeps the
  flap, the other four hold it at a fixed height. The picker labels the first
  `Swing`.
- **Current temperature** beside the target is the room's `temperature` sensor,
  or the unit's own `current_temperature` without one. The unit measures at its
  head, so a sensor in the room is usually closer to what it feels like.
- **Switches** Powerful, Economy and Quiet are separate `switch` entities, each
  optional: a room without one has no button for it. HA
  also has `..._power` (duplicates the climate on/off), `..._energy_saving_fan`,
  `..._indoor_led` and outdoor / indoor temperature sensors; the dashboard
  ignores them (the indoor sensor repeats `current_temperature`).

## Room temperature

The room tile (`components/tiles/temperature-tile.tsx`) reads one temperature and
humidity sensor (tested with a Shelly BLU H&T):
`temperature` (shown to one decimal) and
`humidity` (whole percent, with a droplet, above the
temperature). A missing, `unavailable` or non-numeric
temperature shows "— n/a"; an unusable humidity shows "—" and leaves the
temperature alone. `battery` is subscribed too, but only so the diagnostics
screen lists it (`100 %`); no tile shows it.

Tapping the tile opens the climate sheet (`components/sheets/room-sheet.tsx`),
built from the same two sensors:

- **Comfort label** under the reading: `Humid` above 65%, `Dry air` below 30%,
  `Cool` below 18°, `Warm` above 25°, else `Comfortable` (`room-model.ts`). An
  unavailable temperature shows "unavailable" in the status line, but the sheet
  still opens.
- **History** of both sensors over the last six hours is read from
  `/api/history/period` when the sheet opens and every minute while it is open
  (`services/ha/history.ts`). An empty or failed first read shows "No climate
  history available"; a failed refresh keeps the last chart.
- **Linked tiles:** the sheet uses the panel's first `heating` and first `ac`
  tile, if it has them; no setting is needed. Their buttons open those sheets.
  The heating `demand` history and the AC `climate` history (any state but `off`
  is a run) are shaded behind the chart, and their targets are drawn as dashed
  lines while they are on. Without a heating or AC tile the sheet shows the
  sensors alone.
- **Heating power:** when the heating tile has the optional `power` sensor, its
  history is drawn as a stepped area from the bottom, scaled on the right-hand
  0–100% axis, in place of the full-height `demand` bands. Without a `power`
  sensor, or with no history for it, the `demand` bands stay.

## Heating

The Heating tile (`components/tiles/heating-tile.tsx`) and its sheet
(`heating-sheet.tsx`) control **the room the panel is in**, the tile's first room.
**They are built around [Tado](https://www.tado.com)**; see
[Heating system](#heating-system) for what that needs. The tile shows that room's
target (or "Off"), with no humidity, as in the design, and its heat waves follow
that room's `power`. The sheet is titled with the room and shows its temperature
(from its `climate`), its humidity and, while it is heating, its next schedule
change ("Following schedule · Schedule: 5.0° at 22:00").

With more than one room the sheet's header has **All rooms (n)**, which opens the
room list (`components/climate/heating-rooms.tsx`): each room's state, temperature,
target and heat waves, the panel's room first and tagged "This room", and a
status line with the room count and whether the boiler is heating. A row opens
that room's controls, which act on that room's `climate`, `schedule` and `resume`
alone; their header leads back to the list and to the panel's room. A room whose
`climate` or `schedule` is unusable is greyed on its own. Boost is labelled
**Boost all rooms**, as Tado boosts every room. The sheet always opens on the
panel's room. With one room there is no list and Boost is plain **Boost**, as
before. A target tapped in just before switching room or closing the sheet is
still sent.

### Rooms

A heating tile lists its `rooms` (Tado zones), at least one. **The first is the room
the panel is in**; a house with one heating zone lists just that. Each room has a
`label` and its own entities. `demand`, `cloud` and `boost` are on the tile: Tado has
one boiler demand, one cloud link (use the bridge's, not one device's) and boosts
every room at once.

Tado Hijack names the room entities after the zone: `switch.<zone>_schedule`,
`button.<zone>_resume_schedule`, `sensor.<zone>_heating_power`,
`sensor.<zone>_humidity`, `sensor.<zone>_next_schedule_change` and
`sensor.<zone>_next_schedule_temperature`. Each room's `climate` is its thermostat,
added to HA through Matter (Tado X: share each device from the Tado app); a room
with a sensor as well as radiator thermostats uses the sensor's, as Tado does.

Two signals, kept separate (`heating-model.ts`):

| State    | Power (`climate`) | Control (`schedule`) |
| -------- | ----------------- | -------------------- |
| Schedule | `heat`            | `on`                 |
| Manual   | `heat`            | `off`                |
| Off      | `off`             | `off`                |
| Paused   | `off`             | `on`                 |

- **Control comes from the schedule switch**, not a zone-mode sensor:
  after switching off by hand the zone mode lags the switch by ~4 s and would show
  a false "Paused".
- **Paused** is Tado's automatic ~15-minute shut-off (probably open-window
  detection, unconfirmed). The UI says "Paused" and never a cause or countdown.
- **Demand** (`demand`) is home-wide and drives the
  heat-waves icon alone: filled when `on`, outlined when `off`, in every state. In
  Schedule or Manual the target can be reached with no demand, so a lit tile with
  outlined waves is correct. With the optional `power` sensor (a percentage, such as
  Tado's heating power sensor) the waves fill left to right
  instead: none at 0%, one up to 33%, two up to 66%, three above. Tado doesn't
  publish these bands; they are the community's reading of its app. On a relay
  (non-OpenTherm) boiler the percentage is Tado's estimate, not a signal the
  boiler receives. A `power` that is missing or not a number falls back to all or
  none by `demand`.
- **Unavailable**: a room's climate or schedule entity unusable (that room
  only), or `cloud` `off` (every room). The cloud
  link drops without an error, so this is the only signal that the data is stale.
- **Services**: power is `climate.set_hvac_mode` (`heat` / `off`); the target is
  `climate.set_temperature` (5 to 30, 0.5 steps; the entity has no
  `target_temp_step`), with rapid taps sent as one call. Resume is `button.press`
  on `resume` and Boost on
  `boost`. The buttons stay `unknown` after a press, so
  the sheet's pending state is a short local timer, and Boost shows no state.
- **Resume** is enabled in Manual and Off (`canResume`). Whether Resume from Off
  returns to the schedule is **untested**.
  Boost is enabled whenever heating is on.
- **Demand history** is read from `/api/history/period` when the sheet opens and
  every minute while it is open (`services/ha/history.ts`). With the optional
  `power` sensor the bar is graded by its history instead: no fill at 0%, a
  stronger accent the higher the percentage, and each band's tooltip gives the
  percentage. Without `power`, or with no history for it, the bar is plain
  on/off from `demand`. An empty or failed first read
  shows "No demand history available"; a failed refresh keeps the last bars.
- Tado's cloud API allows 20,000 calls a day, so the dashboard doesn't poll.

### Heating system

The tile needs six roles, three for the house and three per room (see the table above; `power` and the rest are optional), and the logic follows Tado's
behaviour: control from a schedule switch, the "Paused" state, a cloud sensor for
stale data, and resume and boost buttons. Nothing about it is configurable by
provider.

| Setup                                                                                      | Works? | Notes                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tado X with [Tado Hijack](https://github.com/banter240/tado_hijack) (HACS)                 | Yes    | The author's setup. The only one tested.                                                                                                                                                                  |
| Tado V3 Classic with Tado Hijack (HACS)                                                    | Likely | Hijack lists V3 support and creates the same entities, but this is **untested**. The `climate` entity then comes from the HomeKit integration, and `cloud` is probably `binary_sensor.bridge_connection`. |
| Tado V3 with the core [Tado integration](https://www.home-assistant.io/integrations/tado/) | **No** | It has no schedule switch, home-wide demand sensor, cloud sensor or buttons, so the tile can't reach a usable state.                                                                                      |
| Any other heating system                                                                   | No     | Untested. Not supported.                                                                                                                                                                                  |

Install [Tado Hijack](https://github.com/banter240/tado_hijack) from HACS and remove
the core Tado integration first (both poll the same account). Keep the HomeKit (V3)
or Matter (Tado X) integration: it supplies the `climate` entity. Tado Hijack
gives (names vary with your home and zone):

| Setting    | Tado Hijack entity                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| `climate`  | From HomeKit or Matter, e.g. `climate.living_room` (Tado X: one per room, see [Rooms](#rooms))            |
| `schedule` | `switch.<zone>_schedule`                                                                                  |
| `demand`   | `binary_sensor.tado_<home>_heating_demand`                                                                |
| `power`    | `sensor.<zone>_heating_power`                                                                             |
| `cloud`    | A cloud connection `binary_sensor` (Tado X: `..._cloud_connection`; V3: `bridge_connection`, unconfirmed) |
| `resume`   | `button.<zone>_resume_schedule`                                                                           |
| `boost`    | `button.tado_<home>_boost_all_zones` (no per-zone boost)                                                  |

**A different heating system** needs all six roles with the same meanings.
Template entities might fill the gaps; that is untested.

**No `provider` setting (decided, for now).** Nothing in the tile varies by
provider, and the logic is shaped by Tado, so a general version can't be designed
before a second system exists. Revisit it if the V3 check shows different entities
are needed. A new setting could default to Tado so existing configs keep working.

## Doorbell

The door tile (`components/tiles/door-tile.tsx`) is built around a UniFi Protect
doorbell (a G6 Entry); [doorbell.md](doorbell.md) records what HA provides for it.

- **`ring`** is the doorbell's `event` entity (`event.<entry>_doorbell` with
  Protect). Its state is the time of the last ring. The tile shows "Rang 09:41"
  in the accent colour for `recentMinutes` (default 30) after a ring, and the
  camera badge otherwise. Dismiss on the overlay clears it; the overlay closing
  by timeout does not (see [Doorbell](doorbell.md#the-overlay)); `unknown` (no ring since HA restarted) is normal.
- **A ring** is a change of that state to a new time, with `event_type: ring`,
  within 10 seconds of the panel's clock (`services/ha/ring.ts`). The state the
  panel connects with, the same state sent again on reconnect, `unknown` and
  `unavailable` are not rings, and rings within 5 seconds of each other count
  once (one press fires twice). A ring after `unknown` counts, so the first one
  after HA restarts is not lost. Keep the display's clock in time with HA's, or
  rings arrive "old" and are dropped.
- **`camera`** is the doorbell's camera (with Protect, the medium resolution
  channel). The tile is unavailable while the camera or the doorbell is.
- **`packageCamera`** (optional) is a second camera on the step (with Protect,
  `camera.<entry>_package_camera`). The overlay shows it as a refreshing still,
  scaled down by HA; it never makes the tile unavailable. See
  [Package camera](doorbell.md#package-camera).
- A ring brings up the door's camera on any screen, and so does a tap on the tile.
