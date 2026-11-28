export type WallpaperId = 'graphite'|'midnight'|'aurora'|'dusk'|'ember'|'forest'|'black';

export const WALLPAPERS: Record<WallpaperId, {name:string; css:string}> = {
  graphite: {
    name: 'Graphite',
    css: 'linear-gradient(165deg,#2a2a2a 0%,#131313 45%,#050505 100%)',
  },
  midnight: {
    name: 'Midnight',
    css: 'radial-gradient(120% 90% at 15% 0%,#1d2c52 0%,#0a1328 45%,#03050b 100%)',
  },
  aurora: {
    name: 'Aurora',
    css: 'radial-gradient(80% 60% at 20% 10%,rgb(30 170 135 / 50%) 0%,transparent 70%),radial-gradient(70% 70% at 85% 25%,rgb(80 64 190 / 50%) 0%,transparent 72%),linear-gradient(#06080f,#020305)',
  },
  dusk: {
    name: 'Dusk',
    css: 'linear-gradient(160deg,#432150 0%,#1e1336 42%,#0a0912 100%)',
  },
  ember: {
    name: 'Ember',
    css: 'radial-gradient(120% 85% at 85% 110%,#74300f 0%,#261108 50%,#070404 100%)',
  },
  forest: {
    name: 'Forest',
    css: 'linear-gradient(170deg,#1a382f 0%,#0c1c17 50%,#040807 100%)',
  },
  black: {
    name: 'Black',
    css: '#000',
  },
};

export const DEFAULT_WALLPAPER: WallpaperId = 'graphite';
