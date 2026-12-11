import { useState } from 'preact/hooks';

import { ModeIcon } from '@/components/climate/ac-controls.tsx';
import { SnowflakeIcon } from '@/components/icons/snowflake-icon.tsx';
import { AcSheet } from '@/components/sheets/ac-sheet.tsx';
import type { TileConfig } from '@/config/config.ts';
import { useSnapshot } from '@/hooks/use-snapshot.ts';
import { modeLabel, readAc } from '@/lib/climate/ac-model.ts';
import { formatTemp } from '@/lib/format.ts';
import { haStore } from '@/services/ha/instance.ts';
import type { HaStore } from '@/services/ha/store.ts';

import { DeviceTile, Temperature } from './base/device-tile.tsx';
import { tileState } from './base/tile.tsx';

/**
 * The air conditioning of the room the panel is in (the tile's first room): the
 * target temperature and mode when on, "Off" when not. Tapping opens the
 * `AcSheet` with every control.
 */
export const AcTile = ({
  tile,
  store = haStore,
}: {
  tile: TileConfig<'ac'>;
  store?: HaStore;
}) => {
  const entity = useSnapshot(
    store,
    (s) => s.entities[tile.rooms[0].entities.climate],
  );
  const [open, setOpen] = useState(false);
  const view = readAc(entity);
  const state = tileState([entity], view.usable);

  return (
    <>
      <DeviceTile
        place={tile}
        state={state}
        onTap={state === 'unavailable' ? undefined : () => setOpen(true)}
        tone={view.on ? 'accent' : 'neutral'}
        icon={<SnowflakeIcon class="size-4" />}
        label={tile.label}
        right={
          view.on && view.mode ? (
            <span
              role="img"
              aria-label={modeLabel(view.mode)}
              title={modeLabel(view.mode)}
              class="inline-grid place-items-center"
            >
              <ModeIcon mode={view.mode} small />
            </span>
          ) : undefined
        }
        value={
          view.on && view.target !== undefined ? (
            <Temperature value={formatTemp(view.target)} matchDegree />
          ) : (
            <div class="tnum text-4xl font-semibold">
              {view.on ? 'On' : 'Off'}
            </div>
          )
        }
      />
      {open && (
        <AcSheet tile={tile} store={store} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
