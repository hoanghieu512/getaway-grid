export type Dir = 'N' | 'E' | 'S' | 'W';

export interface Vec {
  x: number;
  y: number;
}

export type Tile = 'wall' | 'street' | 'exit' | 'start';

export type Action = { kind: 'move'; dir: Dir } | { kind: 'wait' };

/** A patrol walks a closed cyclic path, one cell per turn. */
export interface Patrol {
  id: string;
  path: Vec[];
  index: number;
  range: number;
}

/** A camera is fixed on a tile and turns to the next direction each turn. */
export interface Camera {
  id: string;
  pos: Vec;
  dirs: Dir[];
  index: number;
  range: number;
}

export interface Exit {
  id: string;
  pos: Vec;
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
  turn: number;
  kind: EventKind;
  text: string;
  at?: Vec;
  by?: string;
}

export interface GameState {
  seed: number;
  turn: number;
  width: number;
  height: number;
  /** Row-major: tiles[y][x]. */
  tiles: Tile[][];
  player: Vec;
  loot: Vec;
  hasLoot: boolean;
  exits: Exit[];
  patrols: Patrol[];
  cameras: Camera[];
  heat: number;
  maxHeat: number;
  /** Heat levels at which the police director responds, copied from the level. */
  dispatchThresholds: number[];
  lastSeen: Vec | null;
  /** How many heat thresholds the police director has already answered. */
  dispatchLevel: number;
  status: Status;
  events: GameEvent[];
}
