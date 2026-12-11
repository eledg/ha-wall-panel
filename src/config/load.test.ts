import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockConfig } from '@/dev/mock/config.ts';

// The example lives at the repo root, outside `src`, so `@/` can't reach it.
// eslint-disable-next-line no-restricted-imports
import example from '../../config.example.jsonc?raw';
import {
  applyConfig,
  CALENDAR_COLORS,
  firstTile,
  getConfig,
  validateConfig,
} from './config.ts';
import type { RuntimeConfig, TileConfig } from './config.ts';
import { stripJsonComments } from './jsonc.ts';
import type * as Load from './load.ts';
// The example lives at the repo root, outside the `@` alias.

// The test setup stubs `loadConfig` for the app; these tests need the real one.
const { loadConfig, parseConfig } =
  await vi.importActual<typeof Load>('./load.ts');

const respond = (body: unknown, init: ResponseInit = {}) =>
  vi.fn(async () => new Response(JSON.stringify(body), init));

/** The runtime config as `config.json` spells it: entities sit beside the settings. */
const toFile = ({ tiles, night, locale, timeZone }: RuntimeConfig) => ({
  night,
  locale,
  timeZone,
  tiles: tiles.map(({ entities, label, ...tile }) => ({
    ...tile,
    ...(label !== '' && { label }),
    ...entities,
    ...('rooms' in tile && {
      rooms: tile.rooms.map((room) => ({
        label: room.label,
        ...room.entities,
      })),
    }),
  })),
});

const toggleTile = {
  type: 'toggle',
  col: 1,
  row: 1,
  entity: 'switch.desk_lamp',
};

afterEach(() => applyConfig(mockConfig));

describe('parseConfig', () => {
  it('reads the fixture config back unchanged, with no issues', () => {
    const { config, issues } = parseConfig(
      JSON.parse(JSON.stringify(toFile(mockConfig))),
    );

    expect(issues).toEqual([]);
    expect(config).toEqual(mockConfig);
  });

  it('reads locale and timeZone, and leaves them unset by default', () => {
    expect(parseConfig({ tiles: [toggleTile] }).config).not.toHaveProperty(
      'locale',
    );
    const { config, issues } = parseConfig({
      tiles: [toggleTile],
      locale: 'de-DE',
      timeZone: 'America/New_York',
    });

    expect(issues).toEqual([]);
    expect(config).toMatchObject({
      locale: 'de-DE',
      timeZone: 'America/New_York',
    });
  });

  it('reports a bad locale or time zone and ignores it', () => {
    const { config, issues } = parseConfig({
      tiles: [toggleTile],
      locale: 'not a locale',
      timeZone: 'Mars/Olympus',
    });

    expect(issues.map((i) => i.key)).toEqual(['locale', 'timeZone']);
    expect(config).not.toHaveProperty('locale');
    expect(config).not.toHaveProperty('timeZone');
  });

  it('reads a minimal tile and fills in the defaults', () => {
    const { config, issues } = parseConfig({ tiles: [toggleTile] });

    expect(issues).toEqual([]);
    expect(config.tiles).toEqual([
      {
        id: 'toggle-1',
        type: 'toggle',
        label: 'Light',
        col: 1,
        row: 1,
        w: 1,
        h: 1,
        entities: { entity: 'switch.desk_lamp' },
      },
    ]);
    expect(config.night).toEqual({ startHour: 21, endHour: 7, wakeMs: 15_000 });
  });

  it('numbers the default ids per type, so several tiles of a type are fine', () => {
    const { config } = parseConfig({
      tiles: [
        toggleTile,
        { ...toggleTile, col: 2 },
        { type: 'clock', col: 3, row: 1 },
        { ...toggleTile, col: 4, id: 'porch' },
      ],
    });

    expect(config.tiles.map((t) => t.id)).toEqual([
      'toggle-1',
      'toggle-2',
      'clock-1',
      'porch',
    ]);
  });

  it('takes label, size and night hours when given', () => {
    const { config, issues } = parseConfig({
      tiles: [{ ...toggleTile, label: ' Desk ', w: 2, h: 3 }],
      night: { startHour: 22 },
    });

    expect(issues).toEqual([]);
    expect(config.tiles[0]).toMatchObject({ label: 'Desk', w: 2, h: 3 });
    expect(config.night).toEqual({ startHour: 22, endHour: 7, wakeMs: 15_000 });
  });

  it('leaves a missing required entity empty, so validation flags it', () => {
    const { config } = parseConfig({
      tiles: [{ type: 'toggle', col: 1, row: 1 }],
    });

    expect(config.tiles[0]?.entities).toEqual({ entity: '' });
    expect(validateConfig(config)).toContainEqual({
      key: 'tiles[0].entity',
      message: 'entity ID is missing',
    });
  });

  it('keeps an optional entity out when it is not given', () => {
    const { config } = parseConfig({
      tiles: [
        {
          type: 'temperature',
          col: 1,
          row: 1,
          temperature: 'sensor.t',
          humidity: 'sensor.h',
        },
      ],
    });

    expect(config.tiles[0]?.entities).toEqual({
      temperature: 'sensor.t',
      humidity: 'sensor.h',
    });
  });

  it('reads calendars, with colours by position and formatting', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          type: 'calendar',
          col: 1,
          row: 1,
          calendars: [
            { entity: 'calendar.a', label: 'A' },
            {
              entity: 'calendar.b',
              color: 'green',
              hideNotes: true,
              showYears: true,
              title: { match: '^a', replace: 'b' },
            },
          ],
        },
      ],
    });

    expect(issues).toEqual([]);
    expect(config.tiles[0]).toMatchObject({
      calendars: [
        { entity: 'calendar.a', label: 'A', color: 'yellow' },
        {
          entity: 'calendar.b',
          label: '',
          color: 'green',
          hideNotes: true,
          showYears: true,
          title: { match: '^a', replace: 'b' },
        },
      ],
    });
  });

  it('accepts every palette colour and rotates through them by default', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          type: 'calendar',
          col: 1,
          row: 1,
          calendars: [
            ...CALENDAR_COLORS.map((color, i) => ({
              entity: `calendar.${i}`,
              color,
            })),
            { entity: 'calendar.plain' },
          ],
        },
      ],
    });

    expect(issues).toEqual([]);
    const tile = config.tiles[0] as { calendars: { color: string }[] };
    expect(tile.calendars.map((c) => c.color)).toEqual([
      ...CALENDAR_COLORS,
      CALENDAR_COLORS[0],
    ]);
  });

  it('reports bad calendars', () => {
    const { issues } = parseConfig({
      tiles: [
        {
          type: 'calendar',
          col: 1,
          row: 1,
          calendars: [
            { entity: 5 },
            {
              entity: 'calendar.b',
              color: 'orange',
              kind: 'f1',
              hideNotes: 'yes',
            },
            { entity: 'calendar.d', title: { match: '(', replace: '' } },
            { entity: 'calendar.e', title: { match: 'a' } },
            'calendar.c',
          ],
        },
        { type: 'calendar', col: 2, row: 1 },
      ],
    });

    expect(issues).toEqual([
      {
        key: 'tiles[0].calendars[0].entity',
        message: 'entity ID must be a string',
      },
      {
        key: 'tiles[0].calendars[1].kind',
        message: 'is not a setting of a calendar',
      },
      {
        key: 'tiles[0].calendars[1].color',
        message: 'must be one of yellow, blue, green, red, purple, teal, pink',
      },
      {
        key: 'tiles[0].calendars[1].hideNotes',
        message: 'must be true or false',
      },
      {
        key: 'tiles[0].calendars[2].title.match',
        message: 'must be a valid regular expression',
      },
      {
        key: 'tiles[0].calendars[3].title',
        message: 'must be an object with a "match" and a "replace" string',
      },
      {
        key: 'tiles[0].calendars[4]',
        message: 'must be an object with an "entity"',
      },
      { key: 'tiles[1].calendars', message: 'must be a list of calendars' },
    ]);
  });

  it('drops a tile of an unknown type and says so', () => {
    const { config, issues } = parseConfig({
      tiles: [{ type: 'garage', col: 1, row: 1 }, toggleTile],
    });

    expect(config.tiles).toHaveLength(1);
    expect(issues).toEqual([
      {
        key: 'tiles[0].type',
        message:
          'must be one of clock, weather, calendar, toggle, temperature, heating, ac, door (got "garage")',
      },
    ]);
  });

  it('reads the rooms of an AC tile, each with its own unit', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          type: 'ac',
          col: 1,
          row: 1,
          rooms: [
            {
              label: ' Office ',
              climate: 'climate.office',
              powerful: 'switch.p',
              economy: 'switch.e',
              quietFan: 'switch.q',
              temperature: 'sensor.office',
            },
            { label: 'Bedroom', climate: 'climate.bedroom' },
          ],
        },
      ],
    });

    expect(issues).toEqual([]);
    const tile = config.tiles[0] as TileConfig<'ac'>;
    expect(tile.entities).toEqual({});
    expect(tile.rooms).toEqual([
      {
        label: 'Office',
        entities: {
          climate: 'climate.office',
          powerful: 'switch.p',
          economy: 'switch.e',
          quietFan: 'switch.q',
          temperature: 'sensor.office',
        },
      },
      { label: 'Bedroom', entities: { climate: 'climate.bedroom' } },
    ]);
  });

  it('reports bad AC rooms, and the old flat AC settings', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          type: 'ac',
          col: 1,
          row: 1,
          roomLabel: 'Office',
          climate: 'climate.x',
          rooms: [{ label: 'A', climate: 'climate.a', room: 'sensor.r' }, {}],
        },
        { type: 'ac', col: 2, row: 1 },
      ],
    });

    expect(issues).toEqual([
      { key: 'tiles[0].roomLabel', message: 'is not a setting of a ac tile' },
      { key: 'tiles[0].climate', message: 'is not a setting of a ac tile' },
      {
        key: 'tiles[0].rooms[0].room',
        message: 'is not a setting of an AC room',
      },
      { key: 'tiles[0].rooms[1].label', message: 'is missing' },
      { key: 'tiles[1].rooms', message: 'must be a list of at least one room' },
    ]);
    expect(validateConfig(config)).toContainEqual({
      key: 'tiles[0].rooms[1].climate',
      message: 'entity ID is missing',
    });
    expect(validateConfig(config)).toContainEqual({
      key: 'tiles[1].rooms[0].climate',
      message: 'entity ID is missing',
    });
  });

  const heatingTile = {
    type: 'heating',
    col: 1,
    row: 1,
    demand: 'binary_sensor.demand',
    cloud: 'binary_sensor.bridge',
    boost: 'button.boost_all',
  };
  const office = {
    label: 'Office',
    climate: 'climate.office',
    schedule: 'switch.office_schedule',
    resume: 'button.office_resume',
  };

  it('reads a heating tile with one room', () => {
    const { config, issues } = parseConfig({
      tiles: [{ ...heatingTile, rooms: [office] }],
    });

    expect(issues).toEqual([]);
    expect(config.tiles[0]).toMatchObject({
      entities: {
        demand: 'binary_sensor.demand',
        cloud: 'binary_sensor.bridge',
        boost: 'button.boost_all',
      },
      rooms: [
        {
          label: 'Office',
          entities: {
            climate: 'climate.office',
            schedule: 'switch.office_schedule',
            resume: 'button.office_resume',
          },
        },
      ],
    });
  });

  it('reads several heating rooms in order, each with its own entities', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          ...heatingTile,
          rooms: [
            {
              ...office,
              humidity: 'sensor.office_humidity',
              nextChange: 'sensor.office_next_change',
              nextTarget: 'sensor.office_next_target',
            },
            {
              label: ' Living Room ',
              climate: 'climate.living',
              schedule: 'switch.living_schedule',
              resume: 'button.living_resume',
              power: 'sensor.living_power',
            },
          ],
        },
      ],
    });

    expect(issues).toEqual([]);
    const tile = config.tiles[0] as TileConfig<'heating'>;
    expect(tile.rooms).toEqual([
      {
        label: 'Office',
        entities: {
          climate: 'climate.office',
          schedule: 'switch.office_schedule',
          resume: 'button.office_resume',
          humidity: 'sensor.office_humidity',
          nextChange: 'sensor.office_next_change',
          nextTarget: 'sensor.office_next_target',
        },
      },
      {
        label: 'Living Room',
        entities: {
          climate: 'climate.living',
          schedule: 'switch.living_schedule',
          resume: 'button.living_resume',
          power: 'sensor.living_power',
        },
      },
    ]);
    expect(validateConfig({ tiles: [tile] })).toEqual([]);
  });

  it('needs at least one heating room, and flags its missing entities', () => {
    const { config, issues } = parseConfig({
      tiles: [heatingTile, { ...heatingTile, col: 2, rooms: [] }],
    });

    expect(issues).toEqual([
      { key: 'tiles[0].rooms', message: 'must be a list of at least one room' },
      { key: 'tiles[1].rooms', message: 'must be a list of at least one room' },
    ]);
    expect(validateConfig({ tiles: config.tiles.slice(0, 1) })).toEqual([
      { key: 'tiles[0].rooms[0].climate', message: 'entity ID is missing' },
      { key: 'tiles[0].rooms[0].schedule', message: 'entity ID is missing' },
      { key: 'tiles[0].rooms[0].resume', message: 'entity ID is missing' },
    ]);
  });

  it('reports bad heating rooms, and room roles on the tile itself', () => {
    const { config, issues } = parseConfig({
      tiles: [
        {
          ...heatingTile,
          climate: 'climate.office',
          rooms: [
            { climate: 'climate.a', schedule: 'switch.a', resume: 'button.a' },
            {
              label: 'B',
              climate: 'climate.b',
              resume: 'button.b',
              boost: 'button.b_boost',
              schedule: 7,
            },
            'Office',
          ],
        },
      ],
    });

    expect(issues).toEqual([
      {
        key: 'tiles[0].climate',
        message: 'is not a setting of a heating tile',
      },
      { key: 'tiles[0].rooms[0].label', message: 'is missing' },
      {
        key: 'tiles[0].rooms[1].boost',
        message: 'is not a setting of a heating room',
      },
      {
        key: 'tiles[0].rooms[1].schedule',
        message: 'entity ID must be a string',
      },
      {
        key: 'tiles[0].rooms[2]',
        message: 'must be an object with a "label" and entities',
      },
    ]);
    const tile = config.tiles[0] as TileConfig<'heating'>;
    expect(tile.rooms.map((room) => room.label)).toEqual(['Room 1', 'B']);
    expect(validateConfig({ tiles: [tile] })).toContainEqual({
      key: 'tiles[0].rooms[1].schedule',
      message: 'entity ID is missing',
    });
  });

  it('sets how long the doorbell overlay stays up, 45 seconds by default', () => {
    const door = { type: 'door', ring: 'event.r', camera: 'camera.c', row: 1 };
    const { config, issues } = parseConfig({
      tiles: [
        { ...door, col: 1, timeoutSeconds: 20 },
        { ...door, col: 2 },
      ],
    });

    expect(issues).toEqual([]);
    expect(
      config.tiles.map((t) => ('timeoutSeconds' in t ? t.timeoutSeconds : 0)),
    ).toEqual([20, 45]);
  });

  it('sets how long the door tile shows a ring, 30 minutes by default', () => {
    const door = { type: 'door', ring: 'event.r', camera: 'camera.c', row: 1 };
    const { config, issues } = parseConfig({
      tiles: [
        { ...door, col: 1, recentMinutes: 5 },
        { ...door, col: 2 },
        { ...door, col: 3, recentMinutes: 0 },
      ],
    });

    expect(issues).toEqual([
      {
        key: 'tiles[2].recentMinutes',
        message: 'must be a whole number from 1 to 1440',
      },
    ]);
    expect(
      config.tiles.map((t) => ('recentMinutes' in t ? t.recentMinutes : 0)),
    ).toEqual([5, 30, 30]);
  });

  it('picks the doorbell live view, WebRTC by default', () => {
    const door = { type: 'door', ring: 'event.r', camera: 'camera.c', row: 1 };
    const { config, issues } = parseConfig({
      tiles: [
        { ...door, col: 1, liveView: 'mjpeg' },
        { ...door, col: 2 },
        { ...door, col: 3, liveView: 'hls' },
      ],
    });

    expect(issues).toEqual([
      {
        key: 'tiles[2].liveView',
        message: 'must be one of webrtc, mjpeg, snapshot',
      },
    ]);
    expect(
      config.tiles.map((t) => ('liveView' in t ? t.liveView : undefined)),
    ).toEqual(['mjpeg', 'webrtc', 'webrtc']);
  });

  it('rejects a timeoutSeconds out of range or on another type of tile', () => {
    const { issues } = parseConfig({
      tiles: [
        {
          type: 'door',
          col: 1,
          row: 1,
          ring: 'event.r',
          camera: 'camera.c',
          timeoutSeconds: 1,
        },
        { ...toggleTile, col: 2, timeoutSeconds: 20 },
      ],
    });

    expect(issues).toEqual([
      {
        key: 'tiles[0].timeoutSeconds',
        message: 'must be a whole number from 5 to 600',
      },
      {
        key: 'tiles[1].timeoutSeconds',
        message: 'is not a setting of a toggle tile',
      },
    ]);
  });

  describe('the weather tile metric', () => {
    const metricOf = (metric?: unknown) => {
      const { config, issues } = parseConfig({
        tiles: [
          {
            type: 'weather',
            col: 1,
            row: 1,
            entity: 'weather.home',
            ...(metric !== undefined && { metric }),
          },
        ],
      });
      const tile = config.tiles[0];
      return {
        issues,
        metric: tile?.type === 'weather' ? tile.metric : undefined,
      };
    };

    it('defaults to rain', () => {
      expect(metricOf()).toEqual({ issues: [], metric: 'rain' });
    });

    it('accepts uv', () => {
      expect(metricOf('uv')).toEqual({ issues: [], metric: 'uv' });
    });

    it('reports an unknown metric and falls back to rain', () => {
      const { issues, metric } = metricOf('snow');
      expect(metric).toBe('rain');
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        key: 'tiles[0].metric',
        message: 'must be one of rain, uv',
      });
    });
  });

  describe('the weather screen settings', () => {
    const weather = { type: 'weather', col: 1, row: 1, entity: 'weather.home' };
    const detailsOf = (details?: unknown) => {
      const { config, issues } = parseConfig({
        tiles: [{ ...weather, ...(details !== undefined && { details }) }],
      });
      const tile = config.tiles[0];
      return {
        issues,
        details: tile?.type === 'weather' ? tile.details : undefined,
      };
    };

    it('shows everything the design has when `details` is absent or empty', () => {
      const all = {
        days: 7,
        hoursStep: 3,
        hoursCount: 5,
        stats: [
          'wind',
          'feelsLike',
          'humidity',
          'uv',
          'pressure',
          'visibility',
          'dewPoint',
          'sunrise',
          'sunset',
        ],
      };

      expect(detailsOf()).toEqual({ issues: [], details: all });
      expect(detailsOf({})).toEqual({ issues: [], details: all });
    });

    it('reads days, the hours and the stats in the order given', () => {
      expect(
        detailsOf({
          days: 5,
          hoursStep: 2,
          hoursCount: 6,
          stats: ['sunset', 'wind'],
        }),
      ).toEqual({
        issues: [],
        details: {
          days: 5,
          hoursStep: 2,
          hoursCount: 6,
          stats: ['sunset', 'wind'],
        },
      });
    });

    it('accepts 0 days, 0 columns and no stats, which hide them', () => {
      expect(detailsOf({ days: 0, hoursCount: 0, stats: [] })).toMatchObject({
        issues: [],
        details: { days: 0, hoursCount: 0, stats: [] },
      });
    });

    it('reports each bad number and keeps its default', () => {
      const { issues, details } = detailsOf({
        days: 8,
        hoursStep: 0,
        hoursCount: 2.5,
      });

      expect(details).toMatchObject({ days: 7, hoursStep: 3, hoursCount: 5 });
      expect(issues.map(({ key }) => key)).toEqual([
        'tiles[0].details.days',
        'tiles[0].details.hoursStep',
        'tiles[0].details.hoursCount',
      ]);
      expect(issues[0]!.message).toBe('must be a whole number from 0 to 7');
      expect(detailsOf({ days: '3' }).issues.map(({ key }) => key)).toEqual([
        'tiles[0].details.days',
      ]);
    });

    it('drops stats that are unknown or listed twice, and says which', () => {
      const { issues, details } = detailsOf({
        stats: ['wind', 'cloud', 'wind', 'uv', 4],
      });

      expect(details?.stats).toEqual(['wind', 'uv']);
      expect(issues.map(({ key }) => key)).toEqual([
        'tiles[0].details.stats[1]',
        'tiles[0].details.stats[2]',
        'tiles[0].details.stats[4]',
      ]);
      expect(issues[1]!.message).toBe('"wind" is listed twice');
    });

    it('reports a `stats` that is not a list, and unknown settings', () => {
      const { issues, details } = detailsOf({ stats: 'wind', stat: ['uv'] });

      expect(details?.stats).toHaveLength(9);
      expect(issues).toEqual([
        {
          key: 'tiles[0].details.stat',
          message: 'is not a setting of the weather screen',
        },
        expect.objectContaining({ key: 'tiles[0].details.stats' }),
      ]);
    });

    it('reports a `details` that is not an object, and one on another tile', () => {
      expect(detailsOf('big').issues).toEqual([
        { key: 'tiles[0].details', message: 'must be an object' },
      ]);
      expect(
        parseConfig({ tiles: [{ ...toggleTile, details: {} }] }).issues,
      ).toEqual([
        {
          key: 'tiles[0].details',
          message: 'is not a setting of a toggle tile',
        },
      ]);
    });
  });

  it('reports settings a tile does not have, and values of the wrong type', () => {
    const { issues } = parseConfig({
      tiles: [
        { ...toggleTile, entiti: 'x', col: 'one', label: '', id: 3 },
        { type: 'toggle', row: 1, entity: 7 },
      ],
      night: { wakeMs: 'soon' },
    });

    expect(issues).toEqual([
      { key: 'tiles[0].entiti', message: 'is not a setting of a toggle tile' },
      { key: 'tiles[0].id', message: 'must be a non-empty string' },
      { key: 'tiles[0].label', message: 'must be a non-empty string' },
      { key: 'tiles[0].col', message: 'must be a number' },
      { key: 'tiles[1].entity', message: 'entity ID must be a string' },
      { key: 'tiles[1].col', message: 'is missing' },
      { key: 'night', message: 'wakeMs must be a number' },
    ]);
  });

  it('reads the night override switch, and reports one that is not a string', () => {
    const night = (overrideSwitch: unknown) =>
      parseConfig({ tiles: [toggleTile], night: { overrideSwitch } });
    expect(night('switch.office').config.night.overrideSwitch).toBe(
      'switch.office',
    );
    expect(night('switch.office').issues).toEqual([]);
    expect(night(7).issues).toEqual([
      { key: 'night', message: 'overrideSwitch must be a string' },
    ]);
    expect(night(7).config.night).not.toHaveProperty('overrideSwitch');
  });

  it('points a config in the old format at the new one', () => {
    const { config, issues } = parseConfig({
      entities: { light: 'switch.wall_light' },
      labels: { light: 'Light' },
    });

    expect(config.tiles).toEqual([]);
    expect(issues.map(({ key }) => key)).toEqual(['entities', 'labels']);
    expect(issues[0]?.message).toMatch(/replaced by "tiles"/);
  });

  it('rejects something that is not an object, and tiles that are not a list', () => {
    expect(parseConfig([]).issues[0]).toEqual({
      key: 'config.json',
      message: 'must be a JSON object',
    });
    expect(parseConfig({ tiles: {} }).issues).toEqual([
      { key: 'tiles', message: 'must be a list of tiles' },
    ]);
    expect(parseConfig({ tiles: [5] }).issues).toEqual([
      { key: 'tiles[0]', message: 'must be an object' },
    ]);
  });
});

describe('$schema', () => {
  it('is accepted at the top level without an issue', () => {
    const { issues } = parseConfig({
      $schema: 'https://example.com/config.schema.json',
      tiles: [toggleTile],
    });

    expect(issues).toEqual([]);
  });
});

describe('config.example.jsonc', () => {
  it('parses and validates with no issues', () => {
    const { config, issues } = parseConfig(
      JSON.parse(stripJsonComments(example)),
    );

    expect(issues).toEqual([]);
    expect(validateConfig(config)).toEqual([]);
    expect(config.tiles.map((tile) => tile.type)).toEqual([
      'clock',
      'weather',
      'calendar',
      'toggle',
      'temperature',
      'heating',
      'ac',
      'door',
    ]);
  });
});

describe('loadConfig', () => {
  it('applies the fetched config', async () => {
    const fetchFn = respond({
      tiles: [{ ...toggleTile, label: 'Desk lamp' }],
    });

    await loadConfig('/local/wall.config.json', fetchFn as typeof fetch);

    expect(fetchFn).toHaveBeenCalledWith('/local/wall.config.json', {
      cache: 'no-store',
    });
    expect(firstTile('toggle')?.entities.entity).toBe('switch.desk_lamp');
    expect(getConfig().tiles[0]?.label).toBe('Desk lamp');
    expect(validateConfig()).toEqual([]);
  });

  it('accepts comments in the file', async () => {
    const body = `{
      // one light
      "tiles": [{ "type": "toggle", "col": 1, "row": 1, "entity": "switch.desk_lamp" /* here */ }]
    }`;
    const fetchFn = vi.fn(async () => new Response(body));

    await loadConfig('/x.json', fetchFn as typeof fetch);

    expect(firstTile('toggle')?.entities.entity).toBe('switch.desk_lamp');
    expect(validateConfig()).toEqual([]);
  });

  it('reports a missing file instead of throwing', async () => {
    const fetchFn = respond({}, { status: 404 });

    await loadConfig('/x.json', fetchFn as typeof fetch);

    expect(validateConfig()).toEqual([
      { key: 'config.json', message: 'could not read /x.json: HTTP 404' },
    ]);
  });

  it('reports invalid JSON and network errors', async () => {
    await loadConfig(
      '/x.json',
      (async () => new Response('{ nope')) as typeof fetch,
    );
    expect(validateConfig()[0]?.message).toMatch(/could not read \/x\.json/);

    await loadConfig('/x.json', (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch);
    expect(validateConfig()).toEqual([
      {
        key: 'config.json',
        message: 'could not read /x.json: Failed to fetch',
      },
    ]);
  });
});
