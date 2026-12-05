import type { ComponentChildren } from 'preact';

import { HeatWavesIcon } from '@/components/icons/heat-waves-icon.tsx';
import { Temperature } from '@/components/tiles/base/device-tile.tsx';
import {
  heatingEntities,
  type HeatingRoomConfig,
  type TileConfig,
} from '@/config/config.ts';
import { useIdleClose } from '@/hooks/use-idle-close.ts';
import { useOffline } from '@/hooks/use-offline.ts';
import { useSnapshot } from '@/hooks/use-snapshot.ts';
import {
  HEATING_STATE_LABEL,
  type HeatingState,
  readHeating,
  roomsStatus,
} from '@/lib/climate/heating-model.ts';
import { formatTemp } from '@/lib/format.ts';
import type { HaStore } from '@/services/ha/store.ts';

import { ClimateButton, ClimateSheet } from './climate-controls.tsx';

/** A heating room's state in the tile's colours: blue on schedule, red manual, else dim. */
const TONE: Record<HeatingState, string> = {
  schedule: 'text-accent',
  manual: 'text-heating-manual',
  off: 'text-fg-dim',
  paused: 'text-fg-dim',
};

/**
 * Every room at a glance: its state, temperature, target and heat waves, the
 * panel's own room first and tagged. A row opens that room's controls.
 */
export const HeatingRooms = ({
  tile,
  store,
  idleMs,
  onClose,
  onOpen,
  headerAction,
}: {
  tile: TileConfig<'heating'>;
  store: HaStore;
  idleMs: number;
  onClose: () => void;
  /** Opens the controls of the room at this index. */
  onOpen: (room: number) => void;
  headerAction: ComponentChildren;
}) => {
  const demand = useSnapshot(store, (s) => s.entities[tile.entities.demand]);
  const cloud = useSnapshot(store, (s) => s.entities[tile.entities.cloud]);
  const offline = useOffline();
  const onActivity = useIdleClose(onClose, idleMs);
  const reachable = cloud?.state !== 'off';
  return (
    <ClimateSheet
      title="All rooms"
      titleId="heating-title"
      status={roomsStatus(
        tile.rooms.length,
        { reachable, demand: demand?.state === 'on' },
        offline,
      )}
      warning={!reachable}
      onClose={onClose}
      onActivity={onActivity}
      headerAction={headerAction}
    >
      <ul class="flex flex-col gap-1" aria-label="Rooms">
        {tile.rooms.map((room, index) => (
          <li key={room.entities.climate}>
            <RoomRow
              tile={tile}
              room={room}
              home={index === 0}
              dim={offline}
              store={store}
              onOpen={() => onOpen(index)}
            />
          </li>
        ))}
      </ul>
    </ClimateSheet>
  );
};

const RoomRow = ({
  tile,
  room,
  home,
  dim,
  store,
  onOpen,
}: {
  tile: TileConfig<'heating'>;
  room: HeatingRoomConfig;
  home: boolean;
  /** HA is out of reach: the readings are the last known. */
  dim: boolean;
  store: HaStore;
  onOpen: () => void;
}) => {
  const entities = heatingEntities(tile, room);
  const climate = useSnapshot(store, (s) => s.entities[entities.climate]);
  const schedule = useSnapshot(store, (s) => s.entities[entities.schedule]);
  const demand = useSnapshot(store, (s) => s.entities[entities.demand]);
  const cloud = useSnapshot(store, (s) => s.entities[entities.cloud]);
  const power = useSnapshot(store, (s) => s.entities[entities.power ?? '']);
  const view = readHeating(climate, schedule, demand, cloud, power);
  const running = view.state === 'schedule' || view.state === 'manual';
  const tone = view.usable ? TONE[view.state] : 'text-warn';
  const blank = <span class="text-2xl font-semibold">—</span>;

  let target: ComponentChildren = (
    <span class="text-2xl font-semibold">Off</span>
  );
  if (!view.usable || (running && view.target === undefined)) target = blank;
  else if (running && view.target !== undefined)
    target = <Temperature value={formatTemp(view.target)} matchDegree small />;

  return (
    <ClimateButton
      aria-label={home ? `${room.label}, this room` : room.label}
      onClick={onOpen}
      class={`grid w-full grid-cols-[minmax(0,1fr)_auto_auto_88px_20px] items-center gap-3 px-4 text-left ${
        !view.usable || dim ? 'opacity-50' : ''
      }`}
    >
      <span class="flex min-w-0 items-center gap-2">
        <span class="truncate font-medium">{room.label}</span>
        {home && (
          <span class="shrink-0 rounded-full border border-line bg-surface px-2 text-[11px] text-fg-dim">
            This room
          </span>
        )}
      </span>
      <span class={`text-xs ${tone}`}>
        {view.usable ? HEATING_STATE_LABEL[view.state] : 'Unavailable'}
      </span>
      <span class="text-fg-dim">
        {view.usable && view.current !== undefined ? (
          <Temperature value={formatTemp(view.current)} muted small />
        ) : (
          blank
        )}
      </span>
      <span class={`text-right ${tone}`}>{target}</span>
      <span class={tone}>
        {running && view.demandLevel > 0 && (
          <HeatWavesIcon level={view.demandLevel} class="size-5" />
        )}
      </span>
    </ClimateButton>
  );
};
