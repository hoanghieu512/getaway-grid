import { expect, it } from 'vitest';
import { startRun } from '../src/engine/generator';

const hash = (text: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

const fingerprint = (seed: number): string => {
  const { block, tiles, loot, player, exits, patrols, cameras } = startRun(seed);
  return hash(JSON.stringify([block, tiles, loot, player, exits, patrols, cameras]));
};

it('builds the same block as ever from an old seed link', () => {
  const seeds = [1, 2, 7, 53, 345, 505, 28007, 55685, 56274, 98320];
  expect(Object.fromEntries(seeds.map((seed) => [seed, fingerprint(seed)]))).toMatchInlineSnapshot(`
    {
      "1": "ff673edc",
      "2": "3b30754b",
      "28007": "d3d85e19",
      "345": "8f3aad2f",
      "505": "cf2b2da5",
      "53": "d9013890",
      "55685": "e0dabd51",
      "56274": "b6cb7351",
      "7": "a424cd72",
      "98320": "44c544fa",
    }
  `);
});
