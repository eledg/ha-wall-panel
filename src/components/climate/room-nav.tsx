import { useState } from 'preact/hooks';

import { ClimateButton } from './climate-controls.tsx';

/** The header's room buttons. */
const PILL = 'flex shrink-0 items-center gap-2 rounded-full px-5 font-medium';

/**
 * Which room a climate sheet with rooms shows, and the header buttons that move
 * between them. It opens on the room the panel is in (the first). With more
 * than one room, a header button leads to the room list and from there to any
 * room; with one there is no list and no buttons.
 */
export const useRoomNav = (rooms: readonly { label: string }[]) => {
  const [view, setView] = useState({ room: 0, list: false });
  const home = rooms[0]!;
  const several = rooms.length > 1;
  const room = rooms[view.room] === undefined ? 0 : view.room;
  const openRoom = (index: number) => setView({ room: index, list: false });
  const homeButton = (back: boolean) => (
    <ClimateButton class={PILL} onClick={() => openRoom(0)}>
      {back ? `‹ ${home.label}` : home.label}
    </ClimateButton>
  );
  return {
    /** The room list is showing, not a room's controls. */
    list: several && view.list,
    /** The index of the room whose controls show. */
    room,
    openRoom,
    /** The room list's header button: back to the panel's room. */
    listHeader: homeButton(true),
    /** A room's header buttons: to the panel's room and to the list. */
    roomHeader: several && (
      <>
        {room !== 0 && homeButton(false)}
        <ClimateButton
          class={PILL}
          onClick={() => setView({ room, list: true })}
        >
          {room === 0 ? `All rooms (${rooms.length})` : '‹ All rooms'}
        </ClimateButton>
      </>
    ),
  };
};

/** Tags the panel's own room in a room list. */
export const ThisRoomTag = () => (
  <span class="shrink-0 rounded-full border border-line bg-surface px-2 text-[11px] text-fg-dim">
    This room
  </span>
);
