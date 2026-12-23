import type { SeasonScene } from '../utils/season';

/** The snow itself: plain canvas code, untouched by React. See snow.js. */
export interface Snow {
  stop(): void;
  setTheme(theme: 'light' | 'dark'): void;
  /** 0 falls straight down, 1 drives hard to the right. */
  setWind(strength: number): void;
  setScene(scene: SeasonScene): void;
  /** Whether a touch here belongs to the snow: the app then keeps its day. */
  owns(x: number, y: number): boolean;
}

export function start(options: {
  theme: 'light' | 'dark';
  wind?: number;
  scene?: SeasonScene;
}): Snow;
