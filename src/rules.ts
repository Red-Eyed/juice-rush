export type Mode = 'survival' | 'arcade' | 'zen';
export type Kind = 'orange' | 'lime' | 'melon' | 'plum' | 'thorn';
export const fruitKinds = ['orange', 'lime', 'melon', 'plum'] as const;
export const modes = {
  survival: { name: 'Survival', description: 'Three lives. Make every slice count.', detail: '3 LIVES', color: '#ff6b89', icon: 'flame' },
  arcade: { name: 'Arcade', description: 'Race the clock and chase combos.', detail: '60 SECONDS', color: '#fce165', icon: 'bolt' },
  zen: { name: 'Zen', description: 'Find your flow at your own pace.', detail: 'NO LIMITS', color: '#c9fa62', icon: 'leaf' },
} as const satisfies Record<Mode, object>;

export const fieldHeight = 12;
export const fixedStep = 1 / 120;
export const gravity = 17;
export const arcadeSeconds = 60;
export const comboWindow = 0.19;
export const minimumStroke = 0.014;
export const fruitShape: Record<Kind, { radius: number; juice: number }> = {
  orange: { radius: 0.61, juice: 0xff9a2e },
  lime: { radius: 0.56, juice: 0xc7ec40 },
  melon: { radius: 0.78, juice: 0xff5374 },
  plum: { radius: 0.58, juice: 0xeb60b0 },
  thorn: { radius: 0.57, juice: 0xa979f5 },
};
