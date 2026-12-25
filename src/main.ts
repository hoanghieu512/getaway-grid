import '@fontsource/overpass/latin-700.css';
import '@fontsource/overpass/latin-900.css';
import '@fontsource/overpass-mono/latin-600.css';
import * as Phaser from 'phaser';
import { loadDrawings } from './game/art';
import { GameScene } from './game/GameScene';
import { COLORS, DENSITY, FONTS } from './game/theme';
import { HEIGHT, WIDTH } from './game/view';

const fonts = Promise.allSettled(FONTS.map((font) => document.fonts.load(font)));
const [drawings] = await Promise.all([loadDrawings(), fonts]);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH * DENSITY,
  height: HEIGHT * DENSITY,
  backgroundColor: COLORS.ground,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [new GameScene(drawings)],
});
