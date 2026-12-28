/**
 * The building YAML, read into typed values with defaults. Field meanings are documented in
 * schemas/building.schema.json; this file only says what the generator falls back to.
 */
import type { Entry } from '../../core/catalogue.ts';

export type RoofShape =
  | 'flat'
  | 'gable'
  | 'hip'
  | 'half-hip'
  | 'mansard'
  | 'shed'
  | 'sawtooth'
  | 'twin'
  | 'barrel'
  | 'tower'
  | 'none';

export type Span = number | [number, number];

export type ColourRole = 'facade' | 'accent' | 'timber' | 'stone' | 'frame' | 'metal' | 'dark' | 'light' | 'roof' | 'glass';

export interface WallLayer {
  material?: string | null;
  colour?: ColourRole;
  /** Upper layer: first floor (0 = ground floor) that gets this material. */
  fromFloor?: number;
}

export interface WallsSpec {
  material: string | null;
  colour: ColourRole;
  upper?: WallLayer;
  gable?: WallLayer;
  plinth?: { material?: string | null; colour?: ColourRole; heightM?: number; projectionM?: number } | false;
  /** Glass walls (greenhouse, office curtain wall): mullions every `mullionM`. */
  glazed?: { mullionM?: number; spandrel?: boolean; frame?: ColourRole } | false;
  /** Sides without walls: replaced by posts (carport, open stable, shelters). */
  open?: { sides?: Array<'all' | 'front' | 'back' | 'sides' | 'gables' | 'eaves'>; postM?: number; spacingM?: number; colour?: ColourRole; parapetM?: number } | false;
  /** Open storeys with floor slabs (parking garage, lookout tower platforms). */
  decks?: { parapetM?: number; colour?: ColourRole } | false;
  /** Granary on posts with stone discs. */
  raised?: { heightM?: number; stones?: boolean } | false;
}

export interface RoofSpec {
  shape: RoofShape;
  cover: string | null;
  colours: string[];
  measuredWeight: number;
  overhangM: Span;
  thicknessM: number;
  fascia: ColourRole;
  parapetM: number;
  /** Spans for twin, barrel and sawtooth roofs. */
  spans?: number;
  /** Tower top for shape: tower, and whether it carries a cross. */
  top?: string;
  cross: boolean;
  /** Underside of the overhang: timber boards or plaster. */
  soffit: ColourRole;
}

export interface OpeningsSpec {
  window?: Record<string, unknown> & { part?: string };
  shutter?: Record<string, unknown> & { part?: string; chance?: number };
  door?: Record<string, unknown> & { part?: string };
  gate?: Record<string, unknown> & { part?: string };
  shop?: Record<string, unknown> & { part?: string };
  /** Ground floor of the front: windows, shop, arcade, garage, barn, none. */
  ground: 'windows' | 'shop' | 'arcade' | 'garage' | 'none';
  pattern: 'single' | 'paired' | 'ribbon' | 'grid' | 'tower' | 'sparse';
  bayM: number;
  gableWindows: boolean;
  /** Painted-on (flat) openings only, at every distance (bunker disguised as a chalet). */
  fake: boolean;
  /** Fraction of bays left blank on side and back walls. */
  blankShare: number;
}

export interface KitItem {
  part: string;
  on?: string;
  floors?: number[];
  chance?: number;
  count?: Span;
  share?: number;
  previewOnly?: boolean;
  [field: string]: unknown;
}

export interface BarnSpec {
  share: number;
  material?: string | null;
  colour?: ColourRole;
  gate?: string;
}

export interface PreviewSpec {
  width: number;
  depth: number;
  floors: number;
  riseM: number;
  eaveM?: number;
  ridge: 'across' | 'along';
  footprint: 'rect' | 'circle' | 'l';
}

export interface BuildingSpec {
  id: string;
  palette: Partial<Record<ColourRole, string>>;
  referenceColours: Partial<Record<ColourRole, string>>;
  walls: WallsSpec;
  storeyM: number;
  groundStoreyM: number;
  roof: RoofSpec;
  openings: OpeningsSpec;
  ornament: KitItem[];
  kit: KitItem[];
  barn?: BarnSpec;
  front: 'gable' | 'eave' | 'longest';
  preview: PreviewSpec;
  /** What the type is used for (catalogue `use`: church, chapel, stable …). */
  use: string[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = <T extends string>(v: unknown, d: T): T => (typeof v === 'string' ? (v as T) : d);

export function readSpec(entry: Entry): BuildingSpec {
  const walls = obj(entry.walls);
  const roof = obj(entry.roof);
  const openings = obj(entry.openings);
  const preview = obj(entry.preview);
  const storeyM = num(entry.storeyM, 2.86);
  const kit = (Array.isArray(entry.kit) ? entry.kit : []) as KitItem[];
  const ornament = (Array.isArray(entry.ornament) ? entry.ornament : []) as KitItem[];
  const barn = entry.barn ? (obj(entry.barn) as unknown as BarnSpec) : undefined;
  return {
    id: entry.id,
    use: Array.isArray(entry.use) ? (entry.use as unknown[]).map(String) : [],
    palette: obj(entry.palette) as BuildingSpec['palette'],
    referenceColours: obj(entry.referenceColours) as BuildingSpec['referenceColours'],
    walls: {
      material: walls.material === null ? null : str(walls.material, 'materials/wall/plaster'),
      colour: str(walls.colour, 'facade'),
      upper: walls.upper ? (obj(walls.upper) as WallLayer) : undefined,
      gable: walls.gable ? (obj(walls.gable) as WallLayer) : undefined,
      plinth: walls.plinth === false ? false : (obj(walls.plinth) as WallsSpec['plinth']),
      glazed: walls.glazed ? (obj(walls.glazed) as WallsSpec['glazed']) : false,
      open: walls.open ? (obj(walls.open) as WallsSpec['open']) : false,
      decks: walls.decks ? (obj(walls.decks) as WallsSpec['decks']) : false,
      raised: walls.raised ? (obj(walls.raised) as WallsSpec['raised']) : false,
    },
    storeyM,
    groundStoreyM: num(entry.groundStoreyM, storeyM),
    roof: {
      shape: str(roof.shape, 'gable'),
      cover: roof.cover === null ? null : str(roof.cover, 'materials/roof/clay-tiles'),
      colours: Array.isArray(roof.colours) ? (roof.colours as string[]) : ['#9e5133'],
      measuredWeight: num(roof.measuredWeight, 0.6),
      overhangM: (roof.overhangM as Span) ?? 0.5,
      thicknessM: num(roof.thicknessM, 0.18),
      fascia: str(roof.fascia, 'dark'),
      parapetM: num(roof.parapetM, 0),
      spans: typeof roof.spans === 'number' ? roof.spans : undefined,
      top: typeof roof.top === 'string' ? roof.top : undefined,
      cross: roof.cross === true,
      soffit: str(roof.soffit, 'timber'),
    },
    openings: {
      window: openings.window as OpeningsSpec['window'],
      shutter: openings.shutter ? (openings.shutter as OpeningsSpec['shutter']) : undefined,
      door: openings.door as OpeningsSpec['door'],
      gate: openings.gate ? (openings.gate as OpeningsSpec['gate']) : undefined,
      shop: openings.shop as OpeningsSpec['shop'],
      ground: str(openings.ground, 'windows'),
      pattern: str(openings.pattern, 'single'),
      bayM: num(openings.bayM, 2.6),
      gableWindows: openings.gableWindows !== false,
      fake: openings.fake === true,
      blankShare: num(openings.blankShare, 0),
    },
    ornament,
    kit,
    barn,
    front: str(entry.front, 'longest'),
    preview: {
      width: num(preview.width, 10),
      depth: num(preview.depth, 9),
      floors: Math.max(1, Math.round(num(preview.floors, 2))),
      riseM: num(preview.riseM, 3),
      eaveM: typeof preview.eaveM === 'number' ? preview.eaveM : undefined,
      ridge: str(preview.ridge, 'across'),
      footprint: str(preview.footprint, 'rect'),
    },
  };
}
