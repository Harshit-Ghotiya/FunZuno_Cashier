import type { Category, MenuItem, ModifierGroup, RestaurantSettings } from '../types';

export interface BundledCatalog {
  version: string;
  categories: Category[];
  modifierGroups: ModifierGroup[];
  menuItems: MenuItem[];
}

export interface CatalogSyncInput {
  bundled: BundledCatalog;
  existingCategories: Category[];
  existingModifierGroups: ModifierGroup[];
  existingMenuItems: MenuItem[];
  existingSettings: RestaurantSettings;
  previousBundledItemIds: string[];
  previousBundledCategoryIds: string[];
  previousBundledModifierGroupIds: string[];
  previousHadBundledPhotos: boolean;
}

export interface CatalogSyncSummary {
  addedItems: number;
  updatedItems: number;
  archivedItems: number;
  photosCount: number;
  switchedToPhotoTiles: boolean;
}

export interface CatalogSyncResult {
  categories: Category[];
  modifierGroups: ModifierGroup[];
  menuItems: MenuItem[];
  settings: RestaurantSettings;
  bundledItemIds: string[];
  bundledCategoryIds: string[];
  bundledModifierGroupIds: string[];
  hasBundledPhotos: boolean;
  summary: CatalogSyncSummary;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministic fingerprint combining the explicit catalog version with the
 * serialized bundled categories, modifier groups, and menu items (including photos).
 * Any remote menu or photo edit automatically changes this fingerprint on release.
 */
export function computeCatalogFingerprint(bundled: BundledCatalog): string {
  const payload = JSON.stringify({
    version: bundled.version,
    categories: bundled.categories,
    modifierGroups: bundled.modifierGroups,
    menuItems: bundled.menuItems,
  });
  return `${bundled.version}:${fnv1aHex(payload)}`;
}

/**
 * Merge an updated bundled menu catalog into existing localStorage state.
 * - Updates bundled categories, modifier groups, and menu items (prices, names, photos, etc.).
 * - Adds new bundled entries.
 * - Soft-archives bundled items removed from a newer release.
 * - Preserves locally created custom items/categories/modifiers and tracked inventory counts.
 * - Automatically enables photo tiles on Register the first time bundled photos ship.
 */
export function mergeBundledCatalog(input: CatalogSyncInput): CatalogSyncResult {
  const {
    bundled,
    existingCategories,
    existingModifierGroups,
    existingMenuItems,
    existingSettings,
    previousBundledItemIds,
    previousBundledCategoryIds,
    previousBundledModifierGroupIds,
    previousHadBundledPhotos,
  } = input;

  const prevBundledCatSet = new Set(previousBundledCategoryIds);
  const bundledCatIds = new Set(bundled.categories.map((c) => c.id));
  const customCategories = existingCategories.filter(
    (c) => !bundledCatIds.has(c.id) && !prevBundledCatSet.has(c.id)
  );
  const mergedCategories: Category[] = [
    ...bundled.categories.map((c) => ({ ...c })),
    ...customCategories.map((c, idx) => ({
      ...c,
      sortOrder: bundled.categories.length + idx + 1,
    })),
  ];

  const prevBundledModSet = new Set(previousBundledModifierGroupIds);
  const bundledModIds = new Set(bundled.modifierGroups.map((g) => g.id));
  const customModifiers = existingModifierGroups.filter(
    (g) => !bundledModIds.has(g.id) && !prevBundledModSet.has(g.id)
  );
  const mergedModifierGroups: ModifierGroup[] = [
    ...bundled.modifierGroups.map((g) => ({
      ...g,
      options: g.options.map((o) => ({ ...o })),
    })),
    ...customModifiers.map((g) => ({
      ...g,
      options: g.options.map((o) => ({ ...o })),
    })),
  ];

  const existingById = new Map(existingMenuItems.map((m) => [m.id, m]));
  const prevBundledItemSet = new Set(previousBundledItemIds);
  const bundledItemIds = new Set(bundled.menuItems.map((m) => m.id));

  let addedItems = 0;
  let updatedItems = 0;
  let archivedItems = 0;

  const mergedMenuItems: MenuItem[] = bundled.menuItems.map((bundledItem) => {
    const existing = existingById.get(bundledItem.id);
    if (!existing) {
      addedItems += 1;
      return {
        ...bundledItem,
        modifierGroupIds: [...bundledItem.modifierGroupIds],
      };
    }

    const preserveStock = existing.trackStock;
    const nextItem: MenuItem = {
      ...bundledItem,
      modifierGroupIds: [...bundledItem.modifierGroupIds],
      archived: false,
      trackStock: preserveStock ? existing.trackStock : bundledItem.trackStock,
      stockOnHand: preserveStock ? existing.stockOnHand : bundledItem.stockOnHand,
      parLevel: preserveStock ? existing.parLevel : bundledItem.parLevel,
      lowStockAt: preserveStock ? existing.lowStockAt : bundledItem.lowStockAt,
      autoEightySixed: preserveStock ? existing.autoEightySixed : bundledItem.autoEightySixed,
      available:
        preserveStock && existing.autoEightySixed ? false : bundledItem.available,
    };

    const changed =
      existing.code !== nextItem.code ||
      existing.name !== nextItem.name ||
      existing.category !== nextItem.category ||
      existing.description !== nextItem.description ||
      existing.priceCents !== nextItem.priceCents ||
      existing.taxCategory !== nextItem.taxCategory ||
      existing.station !== nextItem.station ||
      existing.available !== nextItem.available ||
      existing.archived !== nextItem.archived ||
      existing.image !== nextItem.image ||
      existing.imageAlt !== nextItem.imageAlt ||
      JSON.stringify(existing.modifierGroupIds) !== JSON.stringify(nextItem.modifierGroupIds);

    if (changed) {
      updatedItems += 1;
    }
    return nextItem;
  });

  for (const existing of existingMenuItems) {
    if (bundledItemIds.has(existing.id)) continue;
    if (prevBundledItemSet.has(existing.id)) {
      if (!existing.archived) {
        archivedItems += 1;
      }
      mergedMenuItems.push({ ...existing, archived: true });
    } else {
      mergedMenuItems.push({
        ...existing,
        modifierGroupIds: [...existing.modifierGroupIds],
      });
    }
  }

  const photosCount = bundled.menuItems.filter(
    (m) => typeof m.image === 'string' && m.image.trim().length > 0
  ).length;
  const hasBundledPhotos = photosCount > 0;
  const switchedToPhotoTiles =
    !previousHadBundledPhotos &&
    hasBundledPhotos &&
    existingSettings.registerTileStyle !== 'photo';

  const nextSettings: RestaurantSettings = switchedToPhotoTiles
    ? { ...existingSettings, registerTileStyle: 'photo' }
    : existingSettings;

  return {
    categories: mergedCategories,
    modifierGroups: mergedModifierGroups,
    menuItems: mergedMenuItems,
    settings: nextSettings,
    bundledItemIds: bundled.menuItems.map((m) => m.id),
    bundledCategoryIds: bundled.categories.map((c) => c.id),
    bundledModifierGroupIds: bundled.modifierGroups.map((g) => g.id),
    hasBundledPhotos,
    summary: {
      addedItems,
      updatedItems,
      archivedItems,
      photosCount,
      switchedToPhotoTiles,
    },
  };
}
