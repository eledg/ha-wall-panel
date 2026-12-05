import type { HassEntity } from 'home-assistant-js-websocket';

import { formatTemp, formatTime } from '@/lib/format.ts';
import { isUsable, num, parseNumber } from '@/services/ha/entity.ts';
import type { Sample } from '@/services/ha/history.ts';

/** Where the target comes from, and whether heating is on (see docs/entities.md#heating). */
export type HeatingState = 'schedule' | 'manual' | 'off' | 'paused';

/** Each state as the tile and the room list name it. */
export const HEATING_STATE_LABEL: Record<HeatingState, string> = {
  schedule: 'Schedule',
  manual: 'Manual',
  off: 'Off',
  paused: 'Paused',
};

/** Limits used when the entity doesn't report its own. */
const DEFAULT_MIN = 5;
const DEFAULT_MAX = 30;
/** Tado reports no `target_temp_step`; it takes half degrees. */
export const HEATING_STEP = 0.5;

/** How many of the three heat waves are filled. */
export type DemandLevel = 0 | 1 | 2 | 3;

/**
 * Heating power (percent) up to which one, then two, waves are filled; above
 * it, three. Tado doesn't publish its own, so these are the community's
 * reading of its app: 1–33%, 34–66%, 67–100%.
 */
const LEVEL_CEILINGS = [33, 66] as const;

/** The waves for a heating power in percent: none at 0, all three above the last ceiling. */
export const demandLevelOf = (percent: number): DemandLevel => {
  if (percent <= 0) return 0;
  if (percent <= LEVEL_CEILINGS[0]) return 1;
  return percent <= LEVEL_CEILINGS[1] ? 2 : 3;
};

/** A stretch of the window at one heating power (percent, 0–100). */
export type PowerSegment = { start: number; end: number; percent: number };

/**
 * Back-to-back segments over `start`..`end` from power samples: each reading
 * holds until the next, the last to `end`. Time before the first sample is 0%.
 * Percentages are clamped to 0–100. `[]` when there are no samples.
 */
export const powerSegments = (
  samples: Sample[],
  start: number,
  end: number,
): PowerSegment[] => {
  const points = samples.filter((s) => s.at < end);
  if (points.length === 0) return [];
  const segments: PowerSegment[] = [];
  const first = Math.max(start, points[0]!.at);
  if (first > start) segments.push({ start, end: first, percent: 0 });
  points.forEach((point, i) => {
    const from = Math.max(start, point.at);
    const to = points[i + 1]?.at ?? end;
    if (to > from) {
      segments.push({
        start: from,
        end: to,
        percent: Math.min(100, Math.max(0, point.value)),
      });
    }
  });
  return segments;
};

/**
 * How much of the accent a segment shows over the off colour: none at 0%,
 * 35% at the faintest power, full at 100%.
 */
export const powerStrength = (percent: number) =>
  percent <= 0 ? 0 : 35 + (Math.min(percent, 100) * 65) / 100;

export type HeatingView = {
  /** The climate entity answers and the Tado cloud connection is up. */
  usable: boolean;
  /** Power: the climate entity is in `heat`. */
  on: boolean;
  /** `schedule` when the schedule switch is on; anything else is a manual or off control. */
  following: boolean;
  state: HeatingState;
  /** Boiler demand, home-wide. Only ever true while usable. */
  demand: boolean;
  /**
   * Boiler demand in waves. From the `power` sensor when it reads a number,
   * else all or none by `demand`. 0 unless usable.
   */
  demandLevel: DemandLevel;
  target: number | undefined;
  /** The room's temperature, from its thermostat. */
  current: number | undefined;
  min: number;
  max: number;
  step: number;
};

/**
 * What the heating tile and sheet need. Control comes from the schedule
 * switch, not `sensor.living_room_zone_mode`, which lags it by seconds and
 * would show a false "Paused" after a manual switch-off.
 */
export const readHeating = (
  climate: HassEntity | undefined,
  schedule: HassEntity | undefined,
  demand: HassEntity | undefined,
  cloud: HassEntity | undefined,
  power?: HassEntity,
): HeatingView => {
  const attrs = climate?.attributes ?? {};
  // A dropped cloud connection leaves stale data with no error.
  const usable =
    isUsable(climate) && isUsable(schedule) && cloud?.state !== 'off';
  const on = isUsable(climate) && climate!.state !== 'off';
  const following = schedule?.state === 'on';
  let state: HeatingState = 'off';
  if (on) state = following ? 'schedule' : 'manual';
  else if (following) state = 'paused';
  const percent = isUsable(power) ? parseNumber(power!.state) : undefined;
  const demanded = usable && demand?.state === 'on';
  let demandLevel: DemandLevel = demanded ? 3 : 0;
  if (usable && percent !== undefined) demandLevel = demandLevelOf(percent);
  return {
    usable,
    on,
    following,
    state,
    demand: demanded,
    demandLevel,
    target: num(attrs.temperature),
    current: num(attrs.current_temperature),
    min: num(attrs.min_temp) ?? DEFAULT_MIN,
    max: num(attrs.max_temp) ?? DEFAULT_MAX,
    step: HEATING_STEP,
  };
};

/**
 * Resume returns to the schedule: pressable whenever control isn't already
 * the schedule (Manual and Off). Whether Resume from Off works on the real
 * system is untested.
 */
export const canResume = (view: Pick<HeatingView, 'usable' | 'state'>) =>
  view.usable && (view.state === 'manual' || view.state === 'off');

/** Boost needs heating on and the backend reachable. */
export const canBoost = (view: Pick<HeatingView, 'usable' | 'on'>) =>
  view.usable && view.on;

/** When a room's schedule next changes its target, and to what. */
export type NextChange = { at: Date; target: number };

/**
 * The room's next schedule change, from Tado Hijack's timestamp and
 * temperature sensors; `undefined` unless both read.
 */
export const readNextChange = (
  at: HassEntity | undefined,
  target: HassEntity | undefined,
): NextChange | undefined => {
  if (!isUsable(at) || !isUsable(target)) return undefined;
  const when = Date.parse(at!.state);
  const temperature = parseNumber(target!.state);
  if (Number.isNaN(when) || temperature === undefined) return undefined;
  return { at: new Date(when), target: temperature };
};

/** `Schedule: 5.0° at 22:00`. */
export const nextChangeText = ({ at, target }: NextChange) =>
  `Schedule: ${formatTemp(target)}° at ${formatTime(at)}`;

/** Tado boosts every room at once, so with several rooms the button says so. */
export const boostLabel = (rooms: number) =>
  rooms > 1 ? 'Boost all rooms' : 'Boost';

/** The status line of the room list. */
export const roomsStatus = (
  rooms: number,
  house: Pick<HeatingView, 'demand'> & { reachable: boolean },
  stale: boolean,
) => {
  if (!house.reachable) return 'Heating unavailable';
  if (stale) return 'Last known readings · stale';
  return `${rooms} rooms · boiler ${house.demand ? 'heating' : 'idle'}`;
};

/**
 * The line under the sheet's title. `pendingPower` is a power change not yet
 * confirmed. While the room is heating, `next` adds its next schedule change.
 */
export const heatingStatus = (
  view: Pick<HeatingView, 'usable' | 'state'>,
  stale: boolean,
  pendingPower?: boolean,
  next?: NextChange,
) => {
  const status = baseStatus(view, stale, pendingPower);
  const heating = status === STATUS.schedule || status === STATUS.manual;
  return heating && next ? `${status} · ${nextChangeText(next)}` : status;
};

const STATUS = {
  schedule: 'Following schedule',
  manual: 'Manual target',
} as const;

const baseStatus = (
  view: Pick<HeatingView, 'usable' | 'state'>,
  stale: boolean,
  pendingPower?: boolean,
) => {
  if (!view.usable) return 'Heating unavailable';
  if (
    pendingPower === true &&
    view.state !== 'schedule' &&
    view.state !== 'manual'
  ) {
    return 'Turning on…';
  }
  if (
    pendingPower === false &&
    (view.state === 'schedule' || view.state === 'manual')
  ) {
    return 'Turning off…';
  }
  if (stale) return 'Last known readings · stale';
  switch (view.state) {
    case 'paused':
      return 'Heating paused. It will resume automatically.';
    case 'schedule':
      return STATUS.schedule;
    case 'manual':
      return STATUS.manual;
    case 'off':
      return 'Heating off';
  }
};
