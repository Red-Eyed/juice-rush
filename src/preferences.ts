import type { Mode } from './rules';

export type Settings = { sound: boolean; music: boolean; haptics: boolean; effects: boolean };
export type Profile = { settings: Settings; best: Record<Mode, number> };
const key = 'juice-rush/profile-v1';

export function loadProfile(): Profile {
  const defaults: Profile = { settings: { sound: true, music: true, haptics: true, effects: true }, best: { survival: 0, arcade: 0, zen: 0 } };
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null');
    for (const name of Object.keys(defaults.settings) as (keyof Settings)[]) {
      if (typeof raw?.settings?.[name] === 'boolean') defaults.settings[name] = raw.settings[name];
    }
    for (const mode of Object.keys(defaults.best) as Mode[]) {
      const score = raw?.best?.[mode];
      if (Number.isSafeInteger(score) && score >= 0) defaults.best[mode] = score;
    }
  } catch { /* Storage can be disabled in private browser profiles. */ }
  return defaults;
}

export function saveProfile(profile: Profile) {
  try { localStorage.setItem(key, JSON.stringify(profile)); }
  catch { /* Keep the in-memory score and settings for this session. */ }
}
