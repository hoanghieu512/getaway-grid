import { DIRS, expandRoute, key, manhattan } from './geometry';
import type { LevelDef } from './levels';
import { BACKUP_ID } from './patrols';
import type { Vec } from './types';

const MAP_CHARS = '#.SEL';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isVec = (v: unknown): v is Vec => isRecord(v) && Number.isInteger(v.x) && Number.isInteger(v.y);
const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
/** Array.from turns holes into undefined, so the checks below cannot skip them. */
const toList = (v: unknown): unknown[] | null => (Array.isArray(v) ? Array.from<unknown>(v) : null);

function checkMap(map: unknown, errors: string[]): string[] {
  const list = toList(map);
  if (!list || list.length === 0) {
    errors.push('map must be a non-empty list of rows');
    return [];
  }
  if (!list.every((r) => typeof r === 'string')) errors.push('map rows must be strings');
  const rows = list.map((r) => (typeof r === 'string' ? r : ''));
  const width = rows[0]!.length;
  if (width === 0 || rows.some((r) => r.length !== width)) {
    errors.push('map must be rectangular with non-empty rows');
  }
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (!MAP_CHARS.includes(ch)) errors.push(`unknown map character "${ch}" at ${x},${y}`);
    });
  });
  const count = (ch: string) => rows.join('').split(ch).length - 1;
  if (count('S') !== 1) errors.push(`map needs exactly one S, found ${count('S')}`);
  if (count('L') === 0) errors.push('map needs at least one L');
  if (count('E') === 0) errors.push('map needs at least one E');
  return rows;
}

function checkRoute(name: string, patrol: Record<string, unknown>, rows: string[], errors: string[]): void {
  const { mode } = patrol;
  if (mode !== 'loop' && mode !== 'pingpong') {
    errors.push(`${name} mode must be loop or pingpong`);
    return;
  }
  const points = toList(patrol.waypoints);
  if (!points || points.length === 0 || !points.every(isVec)) {
    errors.push(`${name} needs a non-empty list of waypoints with integer x and y`);
    return;
  }
  // Both checks run before expanding: expandRoute throws on a diagonal and would build huge paths for far cells.
  const outside = points.find((p) => rows[p.y]?.[p.x] === undefined);
  if (outside) {
    errors.push(`${name} waypoint ${key(outside)} is outside the grid`);
    return;
  }
  const ends = mode === 'loop' ? [...points, points[0]!] : points;
  const bent = ends.findIndex((p, i) => i > 0 && p.x !== ends[i - 1]!.x && p.y !== ends[i - 1]!.y);
  if (bent > 0) {
    errors.push(
      `${name} path cells are not orthogonal neighbours: segment ${key(ends[bent - 1]!)} -> ${key(ends[bent]!)} is not straight`,
    );
    return;
  }

  const path = expandRoute(points, mode);
  if (path.length < 2) {
    errors.push(`${name} path needs at least 2 cells`);
    return;
  }
  const bad = path.find((c) => rows[c.y]?.[c.x] === undefined || rows[c.y]?.[c.x] === '#');
  if (bad) errors.push(`${name} path cell ${key(bad)} is a wall or outside the grid`);
  const gap = path.findIndex((c, i) => manhattan(c, path[(i + 1) % path.length]!) !== 1);
  if (gap >= 0) errors.push(`${name} path cells are not orthogonal neighbours after ${key(path[gap]!)}`);
}

/** Lists every problem that would break a game on this level. Empty when the level is valid. */
export function validateLevel(level: LevelDef): string[] {
  // Level data may come from outside the type system, so nothing about its shape is assumed.
  const input: unknown = level;
  if (!isRecord(input)) return ['level must be an object'];

  const errors: string[] = [];
  const rows = checkMap(input.map, errors);
  const ids = new Set<string>();

  const threats = (field: 'patrols' | 'cameras', label: string) => {
    const list = toList(input[field]);
    if (!list) errors.push(`${field} must be a list`);
    return (list ?? []).flatMap((t, i) => {
      if (!isRecord(t)) {
        errors.push(`${label} ${i} must be an object`);
        return [];
      }
      let name = `${label} ${i}`;
      if (typeof t.id !== 'string' || t.id === '') errors.push(`${name} needs a non-empty string id`);
      else {
        name = t.id;
        if (ids.has(t.id)) errors.push(`duplicate id "${t.id}"`);
        if (t.id === BACKUP_ID) errors.push(`id "${t.id}" is reserved for the police director`);
        ids.add(t.id);
      }
      if (!isPositiveInt(t.range)) errors.push(`${name} range must be a positive integer`);
      return [{ name, threat: t }];
    });
  };

  for (const { name, threat } of threats('patrols', 'patrol')) checkRoute(name, threat, rows, errors);

  for (const { name, threat } of threats('cameras', 'camera')) {
    const { pos } = threat;
    if (!isVec(pos) || rows[pos.y]?.[pos.x] === undefined) errors.push(`${name} must be inside the grid`);
    const dirs = toList(threat.dirs);
    if (!dirs || dirs.length === 0) errors.push(`${name} needs a non-empty dirs list`);
    else if (!dirs.every((d) => DIRS.some((dir) => dir === d))) errors.push(`${name} has an unknown direction`);
  }

  if (!isPositiveInt(input.maxHeat)) errors.push('maxHeat must be a positive integer');
  const thresholds = toList(input.dispatchThresholds);
  if (!thresholds || !thresholds.every((t, i) => isPositiveInt(t) && (i === 0 || t > Number(thresholds[i - 1])))) {
    errors.push('dispatchThresholds must be strictly increasing positive integers');
  }

  return errors;
}
