import React from 'react';
import { Flame, CookingPot, Salad, Wine, CakeSlice } from 'lucide-react';
import { Station } from '../types';

export interface StationMeta {
  id: Station;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const STATIONS: StationMeta[] = [
  { id: 'grill', label: 'Grill', icon: Flame },
  { id: 'fry', label: 'Fry', icon: CookingPot },
  { id: 'cold', label: 'Cold', icon: Salad },
  { id: 'bar', label: 'Bar', icon: Wine },
  { id: 'pastry', label: 'Pastry', icon: CakeSlice },
];

export function stationLabel(station: Station): string {
  const found = STATIONS.find((s) => s.id === station);
  return found ? found.label : station;
}

export function stationMeta(station: Station): StationMeta {
  return STATIONS.find((s) => s.id === station) || STATIONS[0];
}
