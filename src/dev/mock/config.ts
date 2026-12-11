import {
  DEFAULT_NIGHT,
  DEFAULT_WEATHER_DETAILS,
  DEFAULT_WEATHER_METRIC,
} from '@/config/config.ts';
import type { HeatingRoomConfig, RuntimeConfig } from '@/config/config.ts';
import { DOORBELL_RECENT_MIN, DOORBELL_TIMEOUT_S } from '@/config/constants.ts';

/** A further heating room, with entities named as Tado Hijack names them. */
const mockRoom = (label: string, zone: string): HeatingRoomConfig => ({
  label,
  entities: {
    climate: `climate.${zone}_trv`,
    schedule: `switch.${zone}_schedule`,
    resume: `button.${zone}_resume_schedule`,
    power: `sensor.${zone}_heating_power`,
    humidity: `sensor.${zone}_humidity`,
    nextChange: `sensor.${zone}_next_schedule_change`,
    nextTarget: `sensor.${zone}_next_schedule_temperature`,
  },
});

/**
 * Fixture tiles, standing in for a real `config.json` in the mock and in tests.
 * The layout matches the one the dashboard shipped with, and the e2e baselines
 * depend on it. The mock's controls act on the first tile of each type.
 */
export const mockConfig: RuntimeConfig = {
  tiles: [
    {
      id: 'clock',
      type: 'clock',
      label: '',
      col: 1,
      row: 1,
      w: 3,
      h: 1,
      entities: {},
    },
    {
      id: 'weather',
      type: 'weather',
      label: 'Weather',
      col: 1,
      row: 2,
      w: 3,
      h: 1,
      entities: {
        entity: 'weather.home',
        sun: 'sun.sun',
        alerts: 'sensor.weather_warnings',
      },
      details: DEFAULT_WEATHER_DETAILS,
      metric: DEFAULT_WEATHER_METRIC,
    },
    {
      id: 'calendar',
      type: 'calendar',
      label: 'Calendar',
      col: 4,
      row: 1,
      w: 3,
      h: 2,
      entities: {},
      calendars: [
        { entity: 'calendar.family', label: 'Family', color: 'yellow' },
        {
          entity: 'calendar.birthdays',
          label: 'Birthdays',
          color: 'blue',
          showYears: true,
        },
        {
          entity: 'calendar.f1',
          label: 'F1',
          color: 'green',
          hideNotes: true,
          title: {
            match: String.raw`^(\S+)\s+FORMULA 1\s.*\s-\s(.+)$`,
            replace: '$1 F1 {location} - $2',
          },
        },
      ],
    },
    {
      id: 'light',
      type: 'toggle',
      label: 'Office light',
      col: 1,
      row: 3,
      w: 2,
      h: 1,
      entities: { entity: 'switch.wall_light' },
    },
    {
      id: 'room',
      type: 'temperature',
      label: 'Office',
      col: 3,
      row: 3,
      w: 1,
      h: 1,
      entities: {
        temperature: 'sensor.room_temperature',
        humidity: 'sensor.room_humidity',
        battery: 'sensor.room_battery',
      },
    },
    {
      id: 'heating',
      type: 'heating',
      label: 'Heating',
      col: 4,
      row: 3,
      w: 1,
      h: 1,
      entities: {
        demand: 'binary_sensor.heating_demand',
        cloud: 'binary_sensor.heating_cloud_connection',
        boost: 'button.heating_boost',
      },
      rooms: [
        {
          label: 'Office',
          entities: {
            climate: 'climate.heating',
            schedule: 'switch.heating_schedule',
            power: 'sensor.heating_power',
            resume: 'button.heating_resume_schedule',
            humidity: 'sensor.heating_humidity',
            nextChange: 'sensor.heating_next_change',
            nextTarget: 'sensor.heating_next_target',
          },
        },
        mockRoom('Living Room', 'living_room'),
        mockRoom('Master Bedroom', 'master_bedroom'),
        mockRoom("Kids' Room", 'kids_room'),
        mockRoom('Spare Room', 'spare_room'),
      ],
    },
    {
      id: 'ac',
      type: 'ac',
      label: 'AC',
      col: 5,
      row: 3,
      w: 1,
      h: 1,
      entities: {},
      rooms: [
        {
          label: 'Office',
          entities: {
            climate: 'climate.ac',
            powerful: 'switch.ac_powerful',
            economy: 'switch.ac_economy',
            quietFan: 'switch.ac_quiet_fan',
            temperature: 'sensor.room_temperature',
          },
        },
        {
          label: 'Living Room',
          entities: {
            climate: 'climate.living_room_ac',
            powerful: 'switch.living_room_ac_powerful',
          },
        },
        {
          label: 'Master Bedroom',
          entities: { climate: 'climate.master_bedroom_ac' },
        },
      ],
    },
    {
      id: 'door',
      type: 'door',
      label: 'Front door',
      col: 6,
      row: 3,
      w: 1,
      h: 1,
      entities: {
        ring: 'event.front_door_ring',
        camera: 'camera.front_door',
        packageCamera: 'camera.front_door_package',
      },
      timeoutSeconds: DOORBELL_TIMEOUT_S,
      recentMinutes: DOORBELL_RECENT_MIN,
      liveView: 'webrtc',
    },
  ],
  night: { ...DEFAULT_NIGHT, overrideSwitch: 'switch.night_override' },
  // Pinned so the e2e baselines look the same on any machine.
  locale: 'en-GB',
  timeZone: 'Europe/London',
};

/**
 * The fixture as a house with a single heating zone and AC unit: the heating
 * and AC tiles keep only their first room. The mock serves it for `?rooms=one`.
 */
export const singleRoomConfig: RuntimeConfig = {
  ...mockConfig,
  tiles: mockConfig.tiles.map((tile) => {
    if (tile.type === 'heating') return { ...tile, rooms: [tile.rooms[0]] };
    if (tile.type === 'ac') return { ...tile, rooms: [tile.rooms[0]] };
    return tile;
  }),
};

/** The fixture the mock serves for a page URL's query string. */
export const mockConfigFor = (search: string) =>
  new URLSearchParams(search).get('rooms') === 'one'
    ? singleRoomConfig
    : mockConfig;
