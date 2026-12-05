import type { HassEntity } from 'home-assistant-js-websocket';
import { describe, expect, it } from 'vitest';

import {
  boostLabel,
  canBoost,
  canResume,
  demandLevelOf,
  heatingStatus,
  nextChangeText,
  powerSegments,
  powerStrength,
  readHeating,
  readNextChange,
  roomsStatus,
} from './heating-model.ts';
import { stepTarget } from './target.ts';

const entity = (
  state: string,
  attributes: Record<string, unknown> = {},
): HassEntity =>
  ({ entity_id: 'x.y', state, attributes }) as unknown as HassEntity;

const attrs = { temperature: 20, current_temperature: 19.9 };
const read = (
  power: string,
  schedule: string,
  { demand = 'off', cloud = 'on', percent }: Record<string, string> = {},
) =>
  readHeating(
    entity(power, attrs),
    entity(schedule),
    entity(demand),
    entity(cloud),
    percent === undefined ? undefined : entity(percent),
  );

describe('demandLevelOf', () => {
  it.each([
    [0, 0],
    [1, 1],
    [33, 1],
    [34, 2],
    [66, 2],
    [67, 3],
    [100, 3],
  ])('puts %i%% at %i waves', (percent, level) => {
    expect(demandLevelOf(percent)).toBe(level);
  });
});

describe('readHeating', () => {
  it.each([
    ['heat', 'on', 'schedule'],
    ['heat', 'off', 'manual'],
    ['off', 'off', 'off'],
    ['off', 'on', 'paused'],
  ] as const)('power %s with schedule %s is %s', (power, schedule, state) => {
    expect(read(power, schedule).state).toBe(state);
  });

  it('reads the target and room temperature', () => {
    const view = read('heat', 'on');

    expect(view).toMatchObject({
      usable: true,
      on: true,
      target: 20,
      current: 19.9,
      min: 5,
      max: 30,
      step: 0.5,
    });
  });

  it('grades demand by the power sensor when it reads a number', () => {
    expect(read('heat', 'on', { percent: '59' }).demandLevel).toBe(2);
    // The power wins over the on/off flag.
    expect(read('heat', 'on', { percent: '0', demand: 'on' }).demandLevel).toBe(
      0,
    );
  });

  it('falls back to all or none by the demand flag without a usable power', () => {
    expect(read('heat', 'on', { demand: 'on' }).demandLevel).toBe(3);
    expect(read('heat', 'on').demandLevel).toBe(0);
    for (const percent of ['unavailable', 'unknown', 'n/a', '']) {
      expect(read('heat', 'on', { demand: 'on', percent }).demandLevel).toBe(3);
    }
  });

  it('shows no waves when the cloud connection drops, whatever the power', () => {
    expect(
      read('heat', 'on', { percent: '90', cloud: 'off' }).demandLevel,
    ).toBe(0);
  });

  it('follows demand on its own, whatever the state', () => {
    for (const [power, schedule] of [
      ['heat', 'on'],
      ['heat', 'off'],
      ['off', 'off'],
      ['off', 'on'],
    ]) {
      expect(read(power!, schedule!, { demand: 'on' }).demand).toBe(true);
      expect(read(power!, schedule!).demand).toBe(false);
    }
  });

  it('is unusable when the climate or schedule is unavailable', () => {
    expect(read('unavailable', 'on').usable).toBe(false);
    expect(read('heat', 'unavailable').usable).toBe(false);
    expect(read('unknown', 'on').usable).toBe(false);
  });

  it('is unusable, with no demand, when the Tado cloud connection drops', () => {
    const view = read('heat', 'on', { demand: 'on', cloud: 'off' });

    expect(view.usable).toBe(false);
    expect(view.demand).toBe(false);
  });

  it('survives missing entities', () => {
    const view = readHeating(undefined, undefined, undefined, undefined);

    expect(view).toMatchObject({
      usable: false,
      on: false,
      target: undefined,
      current: undefined,
      min: 5,
      max: 30,
    });
  });
});

describe('what the sheet allows', () => {
  it('resumes in Manual and Off only', () => {
    expect(canResume(read('heat', 'off'))).toBe(true);
    expect(canResume(read('off', 'off'))).toBe(true);
    expect(canResume(read('heat', 'on'))).toBe(false);
    expect(canResume(read('off', 'on'))).toBe(false);
    expect(canResume(read('heat', 'off', { cloud: 'off' }))).toBe(false);
  });

  it('boosts only while on and reachable', () => {
    expect(canBoost(read('heat', 'on'))).toBe(true);
    expect(canBoost(read('heat', 'off'))).toBe(true);
    expect(canBoost(read('off', 'off'))).toBe(false);
    expect(canBoost(read('off', 'on'))).toBe(false);
    expect(canBoost(read('heat', 'on', { cloud: 'off' }))).toBe(false);
  });

  it('steps the target by half a degree within 5 to 30', () => {
    const view = read('heat', 'on');

    expect(stepTarget(20, 1, view)).toBe(20.5);
    expect(stepTarget(20, -1, view)).toBe(19.5);
    expect(stepTarget(30, 1, view)).toBe(30);
    expect(stepTarget(5, -1, view)).toBe(5);
    expect(stepTarget(5.5, -1, view)).toBe(5);
  });
});

describe('heatingStatus', () => {
  it('says what the heating is doing', () => {
    expect(heatingStatus(read('heat', 'on'), false)).toBe('Following schedule');
    expect(heatingStatus(read('heat', 'off'), false)).toBe('Manual target');
    expect(heatingStatus(read('off', 'off'), false)).toBe('Heating off');
    expect(heatingStatus(read('off', 'on'), false)).toBe(
      'Heating paused. It will resume automatically.',
    );
    expect(heatingStatus(read('unavailable', 'on'), false)).toBe(
      'Heating unavailable',
    );
    expect(heatingStatus(read('heat', 'on'), true)).toBe(
      'Last known readings · stale',
    );
  });

  it('shows a power change that HA has not confirmed yet', () => {
    expect(heatingStatus(read('off', 'off'), false, true)).toBe('Turning on…');
    expect(heatingStatus(read('heat', 'on'), false, false)).toBe(
      'Turning off…',
    );
  });
});

describe('powerSegments', () => {
  it('holds each reading until the next and the last to the end', () => {
    expect(
      powerSegments(
        [
          { at: 10, value: 50 },
          { at: 20, value: 0 },
        ],
        0,
        30,
      ),
    ).toEqual([
      { start: 0, end: 10, percent: 0 },
      { start: 10, end: 20, percent: 50 },
      { start: 20, end: 30, percent: 0 },
    ]);
  });

  it('clamps to 0–100 and has nothing for no samples', () => {
    expect(powerSegments([{ at: 0, value: 140 }], 0, 5)[0]?.percent).toBe(100);
    expect(powerSegments([{ at: 0, value: -3 }], 0, 5)[0]?.percent).toBe(0);
    expect(powerSegments([], 0, 5)).toEqual([]);
  });
});

describe('powerStrength', () => {
  it('is none at 0 and grows with power up to full', () => {
    expect(powerStrength(0)).toBe(0);
    expect(powerStrength(1)).toBeGreaterThan(35);
    expect(powerStrength(50)).toBeLessThan(powerStrength(80));
    expect(powerStrength(100)).toBe(100);
  });
});

describe('readNextChange', () => {
  const at = '2026-12-05T22:00:00+00:00';

  it('reads the time and target from the two sensors', () => {
    expect(readNextChange(entity(at), entity('5.0'))).toEqual({
      at: new Date(at),
      target: 5,
    });
  });

  it.each([
    ['no time sensor', undefined, entity('5')],
    ['no target sensor', entity(at), undefined],
    ['an unknown time', entity('unknown'), entity('5')],
    ['a time that does not parse', entity('soon'), entity('5')],
    ['a target that is not a number', entity(at), entity('warm')],
  ])('is undefined with %s', (_, time, target) => {
    expect(readNextChange(time, target)).toBeUndefined();
  });

  it('reads as the status line shows it', () => {
    expect(nextChangeText({ at: new Date(at), target: 5 })).toMatch(
      /^Schedule: 5\.0° at \d\d:\d\d$/,
    );
  });
});

describe('heatingStatus with a next change', () => {
  const next = { at: new Date('2026-12-05T22:00:00Z'), target: 5 };

  it('adds the next change while the room heats', () => {
    expect(heatingStatus(read('heat', 'on'), false, undefined, next)).toMatch(
      /^Following schedule · Schedule: 5\.0° at /,
    );
    expect(heatingStatus(read('heat', 'off'), false, undefined, next)).toMatch(
      /^Manual target · Schedule: 5\.0° at /,
    );
  });

  it('leaves it out when off, paused, stale, unavailable or changing power', () => {
    expect(heatingStatus(read('off', 'off'), false, undefined, next)).toBe(
      'Heating off',
    );
    expect(heatingStatus(read('off', 'on'), false, undefined, next)).toBe(
      'Heating paused. It will resume automatically.',
    );
    expect(heatingStatus(read('heat', 'on'), true, undefined, next)).toBe(
      'Last known readings · stale',
    );
    expect(
      heatingStatus(
        read('heat', 'on', { cloud: 'off' }),
        false,
        undefined,
        next,
      ),
    ).toBe('Heating unavailable');
    expect(heatingStatus(read('heat', 'on'), false, false, next)).toBe(
      'Turning off…',
    );
  });
});

describe('boostLabel', () => {
  it('says every room only when there are several', () => {
    expect(boostLabel(1)).toBe('Boost');
    expect(boostLabel(5)).toBe('Boost all rooms');
  });
});

describe('roomsStatus', () => {
  it('counts the rooms and says whether the boiler heats', () => {
    expect(roomsStatus(5, { reachable: true, demand: true }, false)).toBe(
      '5 rooms · boiler heating',
    );
    expect(roomsStatus(2, { reachable: true, demand: false }, false)).toBe(
      '2 rooms · boiler idle',
    );
  });

  it('is unavailable without the cloud link, and stale while offline', () => {
    expect(roomsStatus(5, { reachable: false, demand: true }, false)).toBe(
      'Heating unavailable',
    );
    expect(roomsStatus(5, { reachable: true, demand: true }, true)).toBe(
      'Last known readings · stale',
    );
  });
});
