import type { EffectCategories } from "~/lib/dogmaEffectCategory";
import type { ResolvedEffectDescription } from "~/lib/dogmaEffectDescription";

interface NamedRef {
  id: number;
  name: string;
}

/**
 * The type's own row, read on the server from our own database and handed to
 * the client page as a plain, serializable prop.
 *
 * It must come from the server: ESI's robots.txt disallows everything, so what
 * the browser fetches from there never reaches a search engine, which then sees
 * every item as the same empty page. ESI supplies only the prices.
 */
export interface TypeSdeInfo {
  typeId: number;
  name: string;
  description: string;
  published: boolean;
  group: NamedRef;
  category: NamedRef;
  marketGroup: NamedRef | null;
  volume: number | null;
  packagedVolume: number | null;
  capacity: number | null;
  mass: number | null;
  radius: number | null;
  portionSize: number | null;
}

/**
 * One type's dogma, resolved on the server like {@link TypeSdeInfo}: the
 * attributes and effects it has, and how to present them (display name, icon,
 * unit symbol and the category each is grouped under).
 */
export interface TypeDogmaAttributeMeta {
  value: number;
  displayName?: string;
  name?: string;
  iconId?: number;
  unitId?: number;
  categoryId?: number;
}

export interface TypeDogmaEffectMeta {
  isDefault: boolean;
  /** Display name, else the internal name. */
  name?: string;
  /** CCP's description, else our AI-generated one (resolveEffectDescription). */
  description?: ResolvedEffectDescription;
  /** The effect's category id, a key of `TypeDogmaMeta.effectCategories`. */
  categoryId?: number;
}

export interface TypeDogmaMeta {
  /** Keyed by attribute id. */
  attributes: Record<number, TypeDogmaAttributeMeta>;
  /** Unit symbol, keyed by unit id. */
  unitSymbols: Record<number, string>;
  /** Category name, keyed by dogma attribute category id. */
  categoryNames: Record<number, string>;
  /** Keyed by effect id. */
  effects: Record<number, TypeDogmaEffectMeta>;
  /** Every effect category, keyed by id, for grouping the effects. */
  effectCategories: EffectCategories;
}

export const emptyTypeDogmaMeta: TypeDogmaMeta = {
  attributes: {},
  unitSymbols: {},
  categoryNames: {},
  effects: {},
  effectCategories: {},
};
