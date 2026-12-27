export type Motion = Pick<MediaQueryList, 'matches'>;

export const COLORS = {
  ground: 0xffc800,
  ink: 0x17181a,
  wall: 0xd5d8da,
  roof: 0xbcc1c5,
  roofDark: 0x9aa1a6,
  street: 0x3b3e43,
  paint: 0xffffff,
  sign: 0x00703c,
  stop: 0xd2202f,
  guide: 0x1f5fbf,
  buttonHover: 0x3b3e43,
} as const;

export const INK = {
  ink: '#17181a',
  white: '#ffffff',
  yellow: '#ffc800',
  amber: '#ffb000',
  alert: '#ff7a6b',
  stop: '#d2202f',
  good: '#7fe0a8',
  off: '#8d9196',
} as const;

const SIGN_FACE = 'Overpass';
const SCANNER_FACE = 'Overpass Mono';

export const FONTS = [`700 20px "${SIGN_FACE}"`, `900 20px "${SIGN_FACE}"`, `600 20px "${SCANNER_FACE}"`];

export const DENSITY = 2;

const face = (family: string, weight: number, size: number, color: string) => ({
  fontFamily: `"${family}", sans-serif`,
  fontStyle: String(weight),
  fontSize: `${size}px`,
  color,
  resolution: DENSITY,
});

export const sign = (size: number, color: string = INK.ink) => face(SIGN_FACE, 700, size, color);
export const heavy = (size: number, color: string = INK.ink) => face(SIGN_FACE, 900, size, color);
export const scanner = (size: number, color: string = INK.amber) => face(SCANNER_FACE, 600, size, color);
