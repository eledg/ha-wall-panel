import { writeFileSync } from 'node:fs';

import {
  CALENDAR_COLORS,
  DEFAULT_LIVE_VIEW,
  DEFAULT_NIGHT,
  DEFAULT_WEATHER_DETAILS,
  DEFAULT_WEATHER_METRIC,
  EXTRA_KEYS,
  isRoomTileType,
  LIVE_VIEWS,
  ROOM_ROLES,
  TILE_ROLES,
  TILE_TYPES,
  WEATHER_DETAILS_LIMITS,
  WEATHER_METRICS,
  WEATHER_STATS,
} from '../src/config/config.ts';
import type { RoomTileType, TileType } from '../src/config/config.ts';
import {
  DOORBELL_RECENT_LIMITS,
  DOORBELL_RECENT_MIN,
  DOORBELL_TIMEOUT_LIMITS,
  DOORBELL_TIMEOUT_S,
} from '../src/config/constants.ts';

/**
 * Writes `config.schema.json` from the same tables the runtime validator reads,
 * so editor hints cannot drift from it. Structure only: grid bounds, overlap,
 * duplicate ids and entity domains stay in `validateConfig`.
 */

type Json = Record<string, unknown>;

const whole = (description: string): Json => ({
  type: 'integer',
  minimum: 1,
  description,
});

const text = (description: string): Json => ({
  type: 'string',
  minLength: 1,
  description,
});

const calendar: Json = {
  type: 'object',
  additionalProperties: false,
  required: ['entity'],
  properties: {
    entity: text('A calendar.* entity ID.'),
    label: { type: 'string', description: 'The name in the legend.' },
    color: {
      enum: [...CALENDAR_COLORS],
      description: 'By default the colours are used in turn.',
    },
    showYears: {
      type: 'boolean',
      description:
        'Adds the years since the year in the event\'s notes (such as "Born 1977" or "Married 2010") to its title.',
    },
    hideNotes: {
      type: 'boolean',
      description: "Hides the events' notes (their description).",
    },
    title: {
      type: 'object',
      additionalProperties: false,
      required: ['match', 'replace'],
      properties: {
        match: text('A regular expression the event title is matched against.'),
        replace: {
          type: 'string',
          description:
            'What the match becomes: $1 to $9 are its groups, {location} the event location.',
        },
      },
      description: 'Rewrites the title shown in the tile, to shorten it.',
    },
  },
};

/** One room of a heating or AC tile: its name and entities. */
const room = (type: RoomTileType): Json => {
  const specs = Object.entries(
    ROOM_ROLES[type] as Record<string, { domain: string; optional?: true }>,
  );
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'label',
      ...specs.filter(([, spec]) => !spec.optional).map(([role]) => role),
    ],
    properties: {
      label: text("The room's name."),
      ...Object.fromEntries(
        specs.map(([role, spec]) => [
          role,
          text(`A ${spec.domain}.* entity ID.`),
        ]),
      ),
    },
  };
};

/** A heating or AC tile's `rooms`. */
const rooms = (type: RoomTileType): Json => ({
  type: 'array',
  minItems: 1,
  items: room(type),
  description:
    'The rooms, each with its own entities. The first is the room the panel is in.',
});

const count = (
  key: keyof typeof WEATHER_DETAILS_LIMITS,
  description: string,
): Json => ({
  type: 'integer',
  minimum: WEATHER_DETAILS_LIMITS[key].min,
  maximum: WEATHER_DETAILS_LIMITS[key].max,
  default: DEFAULT_WEATHER_DETAILS[key],
  description,
});

const details: Json = {
  type: 'object',
  additionalProperties: false,
  properties: {
    days: count('days', 'Days in the outlook, from today. 0 hides it.'),
    hoursStep: count(
      'hoursStep',
      'Hours between the columns of the hourly strip.',
    ),
    hoursCount: count('hoursCount', 'Columns in the hourly strip. 0 hides it.'),
    stats: {
      type: 'array',
      uniqueItems: true,
      items: { enum: [...WEATHER_STATS] },
      default: [...WEATHER_STATS],
      description:
        'The stat boxes to show, in this order. A stat the weather source does not report is left out.',
    },
  },
};

const extras: Json = {
  details,
  metric: {
    enum: [...WEATHER_METRICS],
    default: DEFAULT_WEATHER_METRIC,
    description:
      'What the tile shows beside the temperature and under each hour: the chance of rain or the UV index.',
  },
  calendars: {
    type: 'array',
    minItems: 1,
    items: calendar,
    description: 'The calendars merged into the agenda.',
  },
  timeoutSeconds: {
    type: 'integer',
    minimum: DOORBELL_TIMEOUT_LIMITS.min,
    maximum: DOORBELL_TIMEOUT_LIMITS.max,
    default: DOORBELL_TIMEOUT_S,
    description: 'Seconds the doorbell overlay stays up before it closes.',
  },
  recentMinutes: {
    type: 'integer',
    minimum: DOORBELL_RECENT_LIMITS.min,
    maximum: DOORBELL_RECENT_LIMITS.max,
    default: DOORBELL_RECENT_MIN,
    description:
      'Minutes after a ring that the door tile shows when it rang, unless dismissed.',
  },
  liveView: {
    enum: [...LIVE_VIEWS],
    default: DEFAULT_LIVE_VIEW,
    description:
      "How the doorbell overlay shows the camera: WebRTC through HA's go2rtc (falling back to MJPEG, then snapshots), HA's MJPEG stream, or snapshots only.",
  },
};

const common: Json = {
  id: text('A name unique across the file. Default: the type and a count.'),
  label: text('The name shown on the tile.'),
  col: whole('Left column, 1 to 6.'),
  row: whole('Top row, 1 to 3.'),
  w: whole('Columns spanned. Default 1.'),
  h: whole('Rows spanned. Default 1.'),
};

const tile = (type: TileType): Json => {
  const roles = Object.entries(
    TILE_ROLES[type] as Record<string, { domain: string; optional?: true }>,
  );
  const own = EXTRA_KEYS[type] ?? [];
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'type',
      'col',
      'row',
      ...roles.filter(([, spec]) => !spec.optional).map(([role]) => role),
      ...own.filter((key) => key === 'calendars' || key === 'rooms'),
    ],
    properties: {
      type: { const: type },
      ...common,
      ...Object.fromEntries(
        roles.map(([role, spec]) => [
          role,
          text(`A ${spec.domain}.* entity ID.`),
        ]),
      ),
      ...Object.fromEntries(
        own.map((key) => [
          key,
          key === 'rooms' && isRoomTileType(type) ? rooms(type) : extras[key],
        ]),
      ),
    },
  };
};

export const buildSchema = (): Json => ({
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'ha-wall-panel config.json',
  type: 'object',
  additionalProperties: false,
  required: ['tiles'],
  properties: {
    $schema: { type: 'string' },
    tiles: {
      type: 'array',
      description: 'The tiles on the display, each with its position.',
      items: { oneOf: TILE_TYPES.map(tile) },
    },
    night: {
      type: 'object',
      additionalProperties: false,
      description: 'Dim warm palette between startHour and endHour.',
      properties: {
        ...Object.fromEntries(
          Object.entries(DEFAULT_NIGHT).map(([key, value]) => [
            key,
            { type: 'number', default: value },
          ]),
        ),
        overrideSwitch: text(
          'A switch.* entity ID (such as a room light); while on, night mode is off.',
        ),
      },
    },
    locale: text('A language tag such as "en-GB".'),
    timeZone: text('An IANA time zone name such as "Europe/London".'),
  },
});

export const SCHEMA_PATH = 'config.schema.json';

if (import.meta.main) {
  writeFileSync(SCHEMA_PATH, `${JSON.stringify(buildSchema(), null, 2)}\n`);
}
