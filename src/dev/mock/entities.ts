import { firstTile, heatingEntities } from '@/config/config.ts';
import type { TileEntities, TileType } from '@/config/config.ts';

/**
 * The entities of the first tile of `type`, which the mock's panels act on.
 * The mock cannot run without the tile, so its absence is an error.
 */
export const entitiesOf = <T extends TileType>(type: T): TileEntities<T> => {
  const tile = firstTile(type);
  if (!tile) throw new Error(`The mock needs a ${type} tile in its config`);
  return tile.entities as TileEntities<T>;
};

/** The mock's heating tile, which its panel acts on. */
export const heatingTileOf = () => {
  const tile = firstTile('heating');
  if (!tile) throw new Error('The mock needs a heating tile in its config');
  return tile;
};

/** The mock's AC tile, which its panel acts on. */
export const acTileOf = () => {
  const tile = firstTile('ac');
  if (!tile) throw new Error('The mock needs an AC tile in its config');
  return tile;
};

/** An AC room's entities, the first by default. */
export const acEntitiesOf = (room = 0) => {
  const { rooms } = acTileOf();
  return (rooms[room] ?? rooms[0]).entities;
};

/** A heating room's entities (the first by default) with the house's. */
export const heatingEntitiesOf = (room = 0) => {
  const tile = heatingTileOf();
  return heatingEntities(tile, tile.rooms[room]);
};
