import { useState } from 'preact/hooks';

import { heatingEntitiesOf, heatingTileOf } from '@/dev/mock/entities.ts';
import { HEATING_STATES } from '@/dev/mock/scenarios/heating.ts';
import { Chip, Group, useMockChanges } from '@/dev/mock/ui.tsx';

import type { MockPanel } from './types.ts';

const label = (state: string) => state.charAt(0).toUpperCase() + state.slice(1);

export const heatingPanel: MockPanel = {
  id: 'heating',
  title: 'Heating',
  Panel: ({ mock }) => {
    useMockChanges(mock);
    const { rooms } = heatingTileOf();
    // The room the state, power and entity chips act on.
    const [room, setRoom] = useState(0);
    const { climate, demand, power, cloud } = heatingEntitiesOf(room);
    const single = new URLSearchParams(location.search).get('rooms') === 'one';
    const switchHouse = () => {
      const url = new URL(location.href);
      if (single) url.searchParams.delete('rooms');
      else url.searchParams.set('rooms', 'one');
      location.assign(url);
    };
    const state = mock.getState(climate);
    const attrs = state?.attributes ?? {};
    return (
      <>
        <p class="mb-3 font-mono text-small text-fg-dim">
          {climate}: {state?.state ?? 'missing'}
          {state && ` · target ${String(attrs.temperature ?? '–')}°`}
          {` · ${mock.getHeating(room)}`}
          {` · demand ${mock.getState(demand)?.state ?? '–'}`}
        </p>
        <Group label="House">
          <Chip active={single} onClick={switchHouse}>
            One room (reloads)
          </Chip>
        </Group>
        {rooms.length > 1 && (
          <Group label="Room the chips below act on">
            {rooms.map((r, i) => (
              <Chip
                key={r.label}
                active={room === i}
                onClick={() => setRoom(i)}
              >
                {r.label}
              </Chip>
            ))}
          </Group>
        )}
        <Group label="HA sets state (power × control)">
          {HEATING_STATES.map((heating) => (
            <Chip
              key={heating}
              active={mock.getHeating(room) === heating}
              onClick={() => mock.setHeating(heating, room)}
            >
              {label(heating)}
            </Chip>
          ))}
        </Group>
        <Group label="Boiler demand">
          <Chip
            active={mock.getState(demand)?.state === 'on'}
            onClick={() =>
              mock.setHeatingDemand(mock.getState(demand)?.state !== 'on')
            }
          >
            Demand
          </Chip>
        </Group>
        <Group label="Heating power">
          {[0, 20, 59, 80].map((percent) => (
            <Chip
              key={percent}
              active={mock.getState(power ?? '')?.state === String(percent)}
              onClick={() => mock.setHeatingPower(percent, room)}
            >
              {`${percent}%`}
            </Chip>
          ))}
        </Group>
        <Group label="Entities">
          <Chip onClick={() => mock.setUnavailable(climate)}>
            Room unavailable
          </Chip>
          <Chip onClick={() => mock.clearHeatingTarget(room)}>
            Unknown target
          </Chip>
          <Chip
            active={mock.getState(cloud)?.state === 'off'}
            onClick={() =>
              mock.setState(
                cloud,
                mock.getState(cloud)?.state === 'off' ? 'on' : 'off',
              )
            }
          >
            Cloud connection lost
          </Chip>
          <Chip onClick={() => mock.setHeating('schedule', room)}>
            Room back (schedule)
          </Chip>
        </Group>
        <Group label="Fetches and calls">
          <Chip onClick={() => mock.failHistory(!mock.isHistoryFailing())}>
            {mock.isHistoryFailing()
              ? 'History fails (tap to fix)'
              : 'Make history fail'}
          </Chip>
          <Chip onClick={() => mock.failServices(!mock.isServicesFailing())}>
            {mock.isServicesFailing()
              ? 'Calls fail (tap to fix)'
              : 'Make calls fail'}
          </Chip>
        </Group>
      </>
    );
  },
};
