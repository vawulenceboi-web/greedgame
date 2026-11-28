/**
 * Everything the game keeps between visits, in this browser only (localStorage):
 * the run in progress (checkpoint, crew, bag, ammo, pickups), settings and a lifetime
 * profile (endings found, best take, totals). Never required: every read survives
 * blocked or cleared storage.
 */

export type Checkpoint = 'street' | 'loot' | 'escape'

export interface RunSave {
  v: 2
  checkpoint: Checkpoint
  crew: { id: string; hp: number; loyalty: number; state: string }[]
  player: { hp: number; mag: number; reserve: number }
  bag: number
  bagStart: number
  stats: { kills: number; headshots: number; shots: number; hits: number; time: number; lost: number; revives: number }
  pickups: boolean[]
  drums: boolean[]
  savedAt: number
}

export interface Settings { volume: number; music: number; sensitivity: number; subtitles: boolean }
export interface Profile { endings: string[]; best: number; runs: number; kills: number; headshots: number; deaths: number; taken: number }

// v2: builds before this kept a run after you died; those saves are ignored (and removed)
const KEY_RUN = 'greed.run.v2'
const OLD_RUN_KEYS = ['greed.run.v1']
const RUN_MAX_AGE = 48 * 3600 * 1000
const CHECKPOINTS: Checkpoint[] = ['street', 'loot', 'escape']
const CREW_IDS = ['raven', 'ade', 'nkem', 'twitch', 'mike', 'vivian']
const KEY_SET = 'greed.settings.v1'
const KEY_PRO = 'greed.profile.v1'

function read<T>(key: string, fallback: T): T {
  try { const s = localStorage.getItem(key); return s ? { ...fallback, ...JSON.parse(s) } : fallback } catch { return fallback }
}
function write(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private window: play on */ } }

export const save = {
  /** The run in progress, only if it is a real, live one: right version, a known checkpoint,
   *  three known crewmates, a living player, saved in the last two days. Anything else is wiped. */
  run(): RunSave | null {
    try {
      for (const k of OLD_RUN_KEYS) localStorage.removeItem(k)
      const s = localStorage.getItem(KEY_RUN)
      if (!s) return null
      const r = JSON.parse(s) as RunSave
      const ok = r && r.v === 2 && CHECKPOINTS.includes(r.checkpoint) && Array.isArray(r.crew) && r.crew.length === 3 &&
        r.crew.every((c) => CREW_IDS.includes(c.id)) && r.player && r.player.hp > 0 && Date.now() - (r.savedAt || 0) < RUN_MAX_AGE
      if (!ok) { localStorage.removeItem(KEY_RUN); return null }
      return r
    } catch { return null }
  },
  saveRun(r: RunSave) { write(KEY_RUN, r) },
  clearRun() { try { localStorage.removeItem(KEY_RUN) } catch { /* */ } },
  settings(): Settings { return read<Settings>(KEY_SET, { volume: 0.9, music: 0.7, sensitivity: 1, subtitles: true }) },
  saveSettings(s: Settings) { write(KEY_SET, s) },
  profile(): Profile { return read<Profile>(KEY_PRO, { endings: [], best: 0, runs: 0, kills: 0, headshots: 0, deaths: 0, taken: 0 }) },
  updateProfile(fn: (p: Profile) => void) { const p = save.profile(); fn(p); write(KEY_PRO, p); return p },
}
