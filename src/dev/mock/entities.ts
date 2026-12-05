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

/** The heating tile's whole-house entities and its first room's, which the mock's panel acts on. */
export const heatingEntitiesOf = () => {
  const tile = firstTile('heating');
  if (!tile) throw new Error('The mock needs a heating tile in its config');
  return heatingEntities(tile);
};
