import { DENSITY } from './theme';

const INK = '#17181a';
const RED = '#d2202f';
const YELLOW = '#ffc800';
const GREEN = '#00703c';
const BLUE = '#1f5fbf';

const car = (body: string, roof: string) =>
  `<rect x="24" y="11" width="40" height="66" rx="12" fill="${body}" stroke="${INK}" stroke-width="4"/>` +
  `<path d="M30 31Q44 23 58 31L56 40H32Z" fill="${INK}"/><path d="M32 63H56L58 70Q44 75 30 70Z" fill="${INK}"/>` +
  `<rect x="28" y="13" width="8" height="5" fill="#fff"/><rect x="52" y="13" width="8" height="5" fill="#fff"/>${roof}`;

const stripes = '<rect x="41" y="13" width="6" height="14" fill="#fff"/><rect x="41" y="42" width="6" height="20" fill="#fff"/>';
const caseOnRoof =
  `<rect x="31" y="43" width="26" height="18" rx="3" fill="${YELLOW}" stroke="${INK}" stroke-width="3"/>` +
  `<path d="M39 43v-4h10v4" fill="none" stroke="${INK}" stroke-width="3"/>`;
const policeRoof = `<rect x="25" y="43" width="38" height="17" fill="${BLUE}"/>`;

const board = (y: number) => {
  const slats = [0, 1, 2, 3].map((i) => `<path d="M${10 + i * 22} ${y + 26}l14 -26h11l-14 26z" fill="${RED}"/>`).join('');
  return (
    `<svg x="4" y="${y}" width="80" height="26" viewBox="4 ${y} 80 26"><rect x="4" y="${y}" width="80" height="26" fill="#fff"/>${slats}</svg>` +
    `<rect x="4" y="${y}" width="80" height="26" fill="none" stroke="${INK}" stroke-width="3"/>`
  );
};

const crossHatch = () => {
  let d = '';
  for (let c = -66; c <= 66; c += 33) d += `M${7 + c} 7l74 74M${81 + c} 7l-74 74`;
  return (
    `<rect x="4" y="4" width="80" height="80" fill="#3b3e43"/>` +
    `<svg x="7" y="7" width="74" height="74" viewBox="7 7 74 74"><path d="${d}" stroke="${YELLOW}" stroke-width="6"/></svg>` +
    `<rect x="7" y="7" width="74" height="74" fill="none" stroke="${YELLOW}" stroke-width="6"/>`
  );
};

const horn = (x: number, y: number, fill: string) =>
  `<g transform="translate(${x} ${y})"><path d="M-20 -7H-8L10 -20V20L-8 7H-20Z" fill="${fill}"/>` +
  `<path d="M17 -11q8 11 0 22M24 -17q13 17 0 34" stroke="${fill}" stroke-width="5" fill="none"/></g>`;

const cloud = (fill: string, opacity = 1) =>
  `<g fill="${fill}" opacity="${opacity}"><circle cx="27" cy="51" r="17"/><circle cx="46" cy="37" r="21"/><circle cx="64" cy="53" r="15"/><circle cx="45" cy="59" r="15"/></g>`;

const DRAWINGS = {
  you: car('#ff6a13', stripes),
  youLoaded: car('#ff6a13', caseOnRoof),
  cop: car('#ffffff', policeRoof),
  lightRed: `<rect x="29" y="37" width="13" height="8" rx="2" fill="#ff2436" stroke="${INK}" stroke-width="2"/>`,
  lightBlue: `<rect x="46" y="37" width="13" height="8" rx="2" fill="#3d8bff" stroke="${INK}" stroke-width="2"/>`,
  youDisc: `<circle cx="44" cy="44" r="39" fill="${INK}" stroke="#fff" stroke-width="4"/>`,
  package:
    `<circle cx="44" cy="44" r="40" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/><g transform="translate(4.4 4.4) scale(.9)">` +
    `<path d="M44 7L81 44L44 81L7 44Z" fill="${INK}"/><path d="M44 14L74 44L44 74L14 44Z" fill="none" stroke="#fff" stroke-width="3"/>` +
    `<rect x="29" y="36" width="30" height="22" rx="3" fill="#fff"/><path d="M37 36v-6h14v6" fill="none" stroke="#fff" stroke-width="4"/><path d="M29 47h30" stroke="${INK}" stroke-width="3"/></g>`,
  noEntry: `<circle cx="44" cy="44" r="35" fill="#fff"/><circle cx="44" cy="44" r="31" fill="${RED}"/><rect x="23" y="38" width="42" height="12" fill="#fff"/>`,
  watched: crossHatch(),
  exit:
    `<rect x="5" y="5" width="78" height="78" rx="9" fill="${GREEN}"/><rect x="10" y="10" width="68" height="68" rx="6" fill="none" stroke="#fff" stroke-width="4"/>` +
    `<path d="M44 68V25M27 41L44 23L61 41" fill="none" stroke="#fff" stroke-width="10"/>`,
  closed: board(12) + board(50),
  camera:
    `<rect x="13" y="13" width="62" height="62" rx="8" fill="${INK}"/><rect x="17" y="17" width="54" height="54" rx="6" fill="#fff"/>` +
    `<rect x="25" y="32" width="38" height="26" rx="4" fill="${INK}"/><rect x="34" y="26" width="14" height="8" fill="${INK}"/><circle cx="44" cy="45" r="8" fill="#fff"/><circle cx="44" cy="45" r="4" fill="${INK}"/>`,
  look: `<path d="M44 25L62 47H26Z" fill="${YELLOW}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
  lookNext: `<path d="M44 35L54 48H34Z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
  smoke: `<rect x="4" y="4" width="80" height="80" rx="10" fill="#e4e7ea" opacity=".55"/>` + cloud('#ffffff', 0.92),
  smokeIcon: cloud('#ffffff'),
  hornIcon: horn(42, 44, '#ffffff'),
  decoy: `<circle cx="44" cy="44" r="36" fill="${INK}"/><circle cx="44" cy="44" r="32" fill="${BLUE}"/>` + horn(42, 44, '#ffffff'),
  coolIcon: `<circle cx="44" cy="44" r="24" fill="none" stroke="#fff" stroke-width="6"/><path d="M44 31V55M34 46L44 56L54 46" stroke="#fff" stroke-width="6" fill="none"/>`,
  clockIcon: `<circle cx="44" cy="44" r="24" fill="none" stroke="#fff" stroke-width="6"/><path d="M44 30V45L55 52" stroke="#fff" stroke-width="6" fill="none"/>`,
} as const;

export type Drawing = keyof typeof DRAWINGS;

export async function loadDrawings(): Promise<Map<Drawing, HTMLImageElement>> {
  const px = 88 * DENSITY;
  const entries = await Promise.all(
    (Object.keys(DRAWINGS) as Drawing[]).map(async (name) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 88 88">${DRAWINGS[name]}</svg>`;
      const image = new Image(px, px);
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      return [name, image] as const;
    }),
  );
  return new Map(entries);
}
