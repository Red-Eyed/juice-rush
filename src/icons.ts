const paths = {
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .32 1.76l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.76-.32 1.6 1.6 0 0 0-.98 1.46V21a2 2 0 0 1-4 0v-.09a1.6 1.6 0 0 0-1.04-1.46 1.6 1.6 0 0 0-1.76.32l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .32-1.76 1.6 1.6 0 0 0-1.46-.98H3.3a2 2 0 0 1 0-4h.09A1.6 1.6 0 0 0 4.85 9.2a1.6 1.6 0 0 0-.32-1.76l-.06-.06A2 2 0 0 1 7.3 4.55l.06.06a1.6 1.6 0 0 0 1.76.32A1.6 1.6 0 0 0 10.1 3.47V3.4a2 2 0 0 1 4 0v.09a1.6 1.6 0 0 0 .98 1.46 1.6 1.6 0 0 0 1.76-.32l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.32 1.76 1.6 1.6 0 0 0 1.46.98h.09a2 2 0 0 1 0 4h-.09a1.6 1.6 0 0 0-1.41.8Z" transform="translate(.7 .7) scale(.94)"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4V5Zm4 4a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6"/>',
  play: '<path d="m8 5 12 7-12 7z" fill="currentColor" stroke-linejoin="round"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.4 2.4 0 0 1 4.8.1c0 1.9-2.5 2.2-2.5 3.7m0 3.1h.01"/>',
  swipe: '<path d="M3 18c5-5 10-10 18-12m-5-2 5 2-2 5M5 13l3-3m0 10 3-3"/>',
  trophy: '<path d="M7 4h10v7a5 5 0 0 1-10 0V4Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 4v4m-4 0h8"/>',
  flame: '<path d="M12 22c-4.1 0-7-2.9-7-6.8 0-3.2 1.8-5.4 3.6-6.8-.1 3 1.4 3.6 1.4 3.6C12 9.8 13 6.9 12 2c4.2 3 7 7.2 7 12.2 0 4.6-2.8 7.8-7 7.8Z"/><path d="M10 18c0-1.8 1.2-2.2 2-4 1.3 1.1 2 2.2 2 4a2 2 0 0 1-4 0Z"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7z"/>',
  leaf: '<path d="M5 14c0-6 5-9 14-10 0 9-3 14-9 14-2.8 0-5-1.3-5-4Zm-2 7L14 10"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  heart: '<path d="M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  infinity: '<path d="M12 12c-2-2.8-3.5-4.5-5.3-4.5a4.5 4.5 0 0 0 0 9c2 0 3.4-1.7 5.3-4.5 2-2.8 3.5-4.5 5.3-4.5a4.5 4.5 0 1 1 0 9c-2 0-3.4-1.7-5.3-4.5Z"/>',
  brand: '<path fill="currentColor" stroke="none" d="M5.3 5.1a9.2 9.2 0 0 1 13.2 0l-6.6 6.5Zm-1.5 1.5 6.5 6.5-5.4 5.4A9.1 9.1 0 0 1 3.8 6.6Zm3 13.3 13-13a9.2 9.2 0 0 1-13 13Z"/><path d="m7 14 3-2m4-6-2 4m4 4-3 3" stroke="#201127" opacity=".64"/>',
} as const;

type Icon = keyof typeof paths;
export function icon(name: Icon) {
  return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
export function paintIcons(root: ParentNode = document) {
  for (const node of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    node.innerHTML = icon(node.dataset.icon as Icon);
  }
}
