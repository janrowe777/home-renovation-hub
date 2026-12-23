export interface ShowroomNavHotspot {
  id: string;
  target: string;
  label: string;
  u: number;
  v: number;
}

export interface ShowroomDetailPin {
  id: string;
  label: string;
  u: number;
  v: number;
  category: string;
  specs: string[];
  details: string[];
  pitfalls: string[];
}

export interface ShowroomLightingVariant {
  id: string;
  label: string;
  shortLabel?: string;
  light?: 'day' | 'night';
  furn?: 'sofa' | 'bed';
  door?: 'open' | 'closed';
  assetKey: string;
}

export interface ShowroomRoom {
  id: string;
  name: string;
  shortName: string;
  area: string;
  tagline: string;
  planSummary: string;
  trialBadge?: string;
  mapPos: { x: number; z: number };
  planBounds: { x: number; z: number; w: number; h: number };
  initialView: { yaw: number; pitch: number; fov: number };
  northOffsetDeg: number;
  compassSign: number;
  lightingVariants?: ShowroomLightingVariant[];
  navHotspots: ShowroomNavHotspot[];
  detailPins: ShowroomDetailPin[];
  materials: {
    surfaces: Array<{ item: string; spec: string }>;
    dimensions: string[];
    furniture: string[];
    pitfalls: string[];
  };
}

export const ROOMS: ShowroomRoom[];
export const ROOM_MAP: Record<string, ShowroomRoom>;
export const BUDGET_SUMMARY: {
  totalLabel: string;
  contractCap: string;
  reserveNote: string;
  principles: string[];
  items: Array<{ name: string; pct: number; range: string; note: string }>;
};
export const STYLE_PALETTE: Array<{ name: string; hex: string; role: string }>;
export const UI_COPY: Record<string, string>;
