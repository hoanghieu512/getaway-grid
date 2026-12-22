export type Dir = 'N' | 'E' | 'S' | 'W';

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export type Tile = 'wall' | 'street' | 'exit' | 'start';

export type Action = { kind: 'move'; dir: Dir } | { kind: 'wait' };

/** A patrol walks a closed cyclic path, one cell per turn. */
export interface Patrol {
  readonly id: string;
  readonly path: readonly Vec[];
  readonly index: number;
  readonly range: number;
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

export type Status = 'playing' | 'escaped' | 'busted';

export type EventKind =
  | 'start'
  | 'loot_taken'
  | 'camera_spotted'
  | 'patrol_spotted'
  | 'roadblock'
  | 'escaped'
  | 'busted';

/** Structured evidence/event log entry: the single source of truth for heat, police and radio. */
export interface GameEvent {
  readonly turn: number;
  readonly kind: EventKind;
  readonly text: string;
  readonly at?: Vec;
  readonly by?: string;
}

export interface GameState {
  seed: number;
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
  maxHeat: number;
  /** Heat levels at which the police director responds, copied from the level. */
  dispatchThresholds: readonly number[];
  lastSeen: Vec | null;
  /** How many heat thresholds the police director has already answered. */
  dispatchLevel: number;
  status: Status;
  events: GameEvent[];
}
