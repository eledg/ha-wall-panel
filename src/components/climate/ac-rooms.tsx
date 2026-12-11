import type { ComponentChildren } from 'preact';

import { Temperature } from '@/components/tiles/base/device-tile.tsx';
import type { AcRoomConfig, TileConfig } from '@/config/config.ts';
import { useIdleClose } from '@/hooks/use-idle-close.ts';
import { useOffline } from '@/hooks/use-offline.ts';
import { useSnapshot } from '@/hooks/use-snapshot.ts';
import {
  acRoomsStatus,
  acRoomTemperature,
  modeLabel,
  readAc,
} from '@/lib/climate/ac-model.ts';
import { formatTemp } from '@/lib/format.ts';
import type { HaStore } from '@/services/ha/store.ts';

import { ModeIcon } from './ac-controls.tsx';
import { ClimateButton, ClimateSheet } from './climate-controls.tsx';
import { ThisRoomTag } from './room-nav.tsx';

/**
 * Every AC room at a glance: its mode, temperature and target, the panel's own
 * room first and tagged. A row opens that room's controls.
 */
export const AcRooms = ({
  tile,
  store,
  idleMs,
  onClose,
  onOpen,
  headerAction,
}: {
  tile: TileConfig<'ac'>;
  store: HaStore;
  idleMs: number;
  onClose: () => void;
  /** Opens the controls of the room at this index. */
  onOpen: (room: number) => void;
  headerAction: ComponentChildren;
}) => {
  const on = useSnapshot(
    store,
    (s) =>
      tile.rooms.filter(
        ({ entities }) => readAc(s.entities[entities.climate]).on,
      ).length,
  );
  const offline = useOffline();
  const onActivity = useIdleClose(onClose, idleMs);
  return (
    <ClimateSheet
      title="All rooms"
      titleId="ac-title"
      status={acRoomsStatus(tile.rooms.length, on, offline)}
      onClose={onClose}
      onActivity={onActivity}
      headerAction={headerAction}
    >
      <ul class="flex flex-col gap-1" aria-label="Rooms">
        {tile.rooms.map((room, index) => (
          <li key={room.entities.climate}>
            <RoomRow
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
  room,
  home,
  dim,
  store,
  onOpen,
}: {
  room: AcRoomConfig;
  home: boolean;
  /** HA is out of reach: the readings are the last known. */
  dim: boolean;
  store: HaStore;
  onOpen: () => void;
}) => {
  const { entities } = room;
  const climate = useSnapshot(store, (s) => s.entities[entities.climate]);
  const sensor = useSnapshot(
    store,
    (s) => s.entities[entities.temperature ?? ''],
  );
  const view = readAc(climate);
  const current = acRoomTemperature(
    view,
    entities.temperature !== undefined,
    sensor,
  );
  let tone = 'text-fg-dim';
  if (!view.usable) tone = 'text-warn';
  else if (view.on) tone = 'text-accent';
  const blank = <span class="text-2xl font-semibold">—</span>;

  let target: ComponentChildren = (
    <span class="text-2xl font-semibold">Off</span>
  );
  if (!view.usable || (view.on && view.target === undefined)) target = blank;
  else if (view.on && view.target !== undefined)
    target = <Temperature value={formatTemp(view.target)} matchDegree small />;

  let state = 'Unavailable';
  if (view.usable) state = view.on && view.mode ? modeLabel(view.mode) : 'Off';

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
        {home && <ThisRoomTag />}
      </span>
      <span class={`text-xs ${tone}`}>{state}</span>
      <span class="text-fg-dim">
        {view.usable && current !== undefined ? (
          <Temperature value={formatTemp(current)} muted small />
        ) : (
          blank
        )}
      </span>
      <span class={`text-right ${tone}`}>{target}</span>
      <span class={`grid place-items-center ${tone}`}>
        {view.on && <ModeIcon mode={view.mode} small />}
      </span>
    </ClimateButton>
  );
};
