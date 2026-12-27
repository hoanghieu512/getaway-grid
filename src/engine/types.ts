export type Dir = 'N' | 'E' | 'S' | 'W';

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export type Tile = 'wall' | 'street' | 'exit' | 'start';

export type Action = { kind: 'move'; dir: Dir } | { kind: 'wait' } | { kind: 'smoke' } | { kind: 'decoy'; target: Vec };

/** A patrol walks a closed cyclic path, one cell per turn, unless a detour takes it off. */
export interface Patrol {
  readonly id: string;
  readonly path: readonly Vec[];
  /** Where the patrol is on its path, or where it rejoins it while on a detour. */
  readonly index: number;
  readonly range: number;
  readonly pos: Vec;
  /** The exact cells the patrol will occupy on its next turns. */
  readonly detour: readonly Vec[];
}

/** A camera is fixed on a tile and turns to the next direction each turn. */
export interface Camera {
  readonly id: string;
  readonly pos: Vec;
  readonly dirs: readonly Dir[];
  readonly index: number;
  readonly range: number;
}

export interface Exit {
  readonly id: string;
  readonly pos: Vec;
  blocked: boolean;
}

export interface SmokeCloud {
  readonly cells: readonly Vec[];
  /** Detections the cloud still covers. */
  readonly turnsLeft: number;
}

export type ResponseKind = 'roadblock' | 'sweep' | 'backup';

export interface OptionFacts {
  readonly at?: Vec;
  readonly by?: string;
  readonly distance?: number;
}

export interface DecisionOption {
  readonly kind: ResponseKind;
  readonly score: number | null;
  readonly reason: string;
  readonly facts: OptionFacts | null;
}

/** One police director decision, kept with every score for the X-Ray HUD. */
export interface Decision {
  readonly turn: number;
  readonly heat: number;
  readonly mark: number;
  readonly hasLoot: boolean;
  readonly lastSeen: Vec;
  /** A null score means the response was unavailable. */
  readonly options: readonly DecisionOption[];
  readonly chosen: ResponseKind | null;
}

export type Status = 'playing' | 'escaped' | 'busted';

export type EventKind =
  | 'start'
  | 'loot_taken'
  | 'camera_spotted'
  | 'patrol_spotted'
  | 'roadblock'
  | 'sweep'
  | 'backup'
  | 'smoke_used'
  | 'decoy_used'
  | 'escaped'
  | 'busted';

export type BustCause = 'ran_into' | 'stepped_into' | 'caught' | 'heat';

/** Structured evidence/event log entry: the single source of truth for heat, police and radio. */
export interface GameEvent {
  readonly turn: number;
  readonly kind: EventKind;
  readonly text: string;
  readonly at?: Vec;
  readonly by?: string;
  readonly cause?: BustCause;
}

export interface GameState {
  seed: number;
  block: string;
  turn: number;
  width: number;
  height: number;
  /** Row-major: tiles[y][x]. */
  tiles: readonly (readonly Tile[])[];
  player: Vec;
  loot: Vec;
  hasLoot: boolean;
  exits: Exit[];
  patrols: readonly Patrol[];
  cameras: readonly Camera[];
  heat: number;
  heatAtStart: number;
  maxHeat: number;
  /** Heat levels at which the police director responds, copied from the level. */
  dispatchThresholds: readonly number[];
  lastSeen: Vec | null;
  /** How many heat thresholds the police director has already answered. */
  dispatchLevel: number;
  smokeCharges: number;
  decoyCharges: number;
  smoke: readonly SmokeCloud[];
  backupUsed: boolean;
  decisions: readonly Decision[];
  status: Status;
  events: GameEvent[];
}
