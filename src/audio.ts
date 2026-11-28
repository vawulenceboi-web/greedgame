import * as THREE from 'three'
import { loadAudio, url } from './assets'

type Music = 'story' | 'tension' | 'action' | 'ending' | ''

/**
 * Web Audio mixer. Recorded sounds only: real gunshots, CC0 zombie recordings, Kevin MacLeod's
 * score. Deliberately sparse: menus are silent, the crew talk in subtitles, and the zombies only
 * make a noise when it means something (moaning nearby, spotting you, attacking, dying).
 */
export class Audio {
  ctx: AudioContext | null = null
  master!: GainNode
  sfx!: GainNode
  music!: GainNode
  voiceBus!: GainNode
  buffers = new Map<string, AudioBuffer>()
  muted = false
  hostMuted = true
  paused = false
  listener = new THREE.Vector3()
  listenerYaw = 0
  private heartbeatT = 0
  private musicLevel = 0
  private musicTarget = 0
  private pulseT = 0
  private noise!: AudioBuffer
  private steps: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  private stepName = ''
  private fireGain: GainNode | null = null
  private tracks = new Map<string, { el: HTMLAudioElement; gain: GainNode }>()
  private currentMusic: Music = ''
  private voiceEl: HTMLAudioElement | null = null
  private duck = 1
  private lp: BiquadFilterNode | null = null

  async init() {
    if (this.ctx) return
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    this.ctx = new Ctx()
    const c = this.ctx
    this.master = c.createGain()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -12; comp.ratio.value = 4
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000; this.lp.Q.value = 0.7
    this.master.connect(this.lp).connect(comp).connect(c.destination)
    this.sfx = c.createGain(); this.sfx.connect(this.master)
    this.music = c.createGain(); this.music.gain.value = 0.5; this.music.connect(this.master)
    this.voiceBus = c.createGain(); this.voiceBus.gain.value = 1.15; this.voiceBus.connect(this.master)
    this.applyGain()
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const rec = ['gun_rifle', 'gun_pistol', 'explosion',
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `z_moan${i}`), ...[1, 2, 3, 4, 5, 6].map((i) => `z_attack${i}`),
      'z_roar1', 'z_roar2', 'z_roar3', 'z_death1', 'z_death2', 'z_death3', 'z_death4']
    const el = ['gun_pump', 'gun_reload', 'gun_empty', 'hit_flesh', 'hit_concrete', 'coin', 'cash_count', 'stamp', 'vault_open', 'bag_zip', 'cash', 'van_start', 'fire_loop', 'heartbeat', 'footsteps-walk', 'footsteps-run']
    await Promise.all([...rec.map((f) => [f, `sfx/rec/${f}.mp3`]), ...el.map((f) => [f, `sfx/el/${f}.mp3`])].map(async ([name, path]) => {
      try { this.buffers.set(name, await c.decodeAudioData((await loadAudio(path)).slice(0))) } catch { /* a missing sound never blocks play */ }
    }))
    this.startAmbience()
  }

  resume() { this.ctx?.resume().catch(() => {}) }
  setMuted(m: boolean) { this.muted = m; this.applyGain() }
  private volume = 0.9
  private musicVol = 0.7
  setLevels(volume: number, music: number) { this.volume = volume; this.musicVol = music; this.applyGain() }
  setHostMuted(m: boolean) { this.hostMuted = m; this.applyGain() }
  setPaused(p: boolean) {
    this.paused = p
    if (!this.ctx) return
    if (p) { this.ctx.suspend().catch(() => {}); for (const t of this.tracks.values()) t.el.pause(); this.voiceEl?.pause() }
    else { if (!this.hostMuted) this.ctx.resume().catch(() => {}); const t = this.tracks.get(this.currentMusic); t?.el.play().catch(() => {}) }
  }
  private applyGain() { if (this.master) this.master.gain.value = this.muted || this.hostMuted ? 0 : this.volume }

  private spatial(pos?: THREE.Vector3, range = 40) {
    if (!pos || !this.ctx) return { gain: 1, pan: 0 }
    const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z
    const dist = Math.hypot(dx, dz)
    const gain = 1 / (1 + (dist / (range * 0.25)) ** 2)
    const ang = Math.atan2(dx, dz) - this.listenerYaw
    const pan = THREE.MathUtils.clamp(Math.sin(ang), -1, 1) * Math.min(1, dist / 3)
    return { gain, pan }
  }

  play(name: string, opts: { pos?: THREE.Vector3; volume?: number; rate?: number; range?: number; offset?: number; duration?: number; delay?: number } = {}) {
    const c = this.ctx
    const buf = this.buffers.get(name)
    if (!c || !buf || this.paused) return
    const { gain, pan } = this.spatial(opts.pos, opts.range ?? 60)
    if (gain < 0.01) return
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.06)
    const g = c.createGain(); g.gain.value = gain * (opts.volume ?? 1)
    const p = c.createStereoPanner(); p.pan.value = pan
    src.connect(g).connect(p).connect(this.sfx)
    const t = c.currentTime + (opts.delay ?? 0)
    if (opts.duration) { g.gain.setValueAtTime(gain * (opts.volume ?? 1), t + opts.duration - 0.08); g.gain.linearRampToValueAtTime(0, t + opts.duration) }
    src.start(t, opts.offset ?? 0, opts.duration)
  }

  /** Real recorded shots: the rifle crack for rifles and SMGs (tighter, higher), a deep pistol report for the shotgun. */
  gun(kind: string, pos?: THREE.Vector3, player = false) {
    const v = player ? 1 : 0.55
    if (kind === 'shotgun') { this.play('gun_pistol', { pos, volume: v * 1.1, rate: 0.68, range: 110 }); this.play('gun_pump', { pos, volume: v * 0.6, delay: 0.45 }) }
    else if (kind === 'smg') this.play('gun_rifle', { pos, volume: v * 0.85, rate: 1.14, range: 90, duration: 0.7 })
    else this.play('gun_rifle', { pos, volume: v, range: 110 })
  }

  private moanAt = 0
  groan(pos: THREE.Vector3, kind: 'moan' | 'scream' | 'attack' | 'die' = 'moan', pitch = 1) {
    const pick = (base: string, n: number) => `${base}${1 + Math.floor(Math.random() * n)}`
    if (kind === 'scream') return this.play('z_roar2', { pos, volume: 1, rate: 0.8 * pitch, range: 80 })
    if (kind === 'attack') return this.play(pick('z_attack', 6), { pos, volume: 0.85, rate: pitch, range: 25 })
    if (kind === 'die') return this.play(pick('z_death', 4), { pos, volume: 0.7, rate: pitch, range: 35 })
    // moans: never a wall of noise, one at a time from the horde
    const now = this.ctx?.currentTime ?? 0
    if (now < this.moanAt) return
    this.moanAt = now + 0.9 + Math.random() * 1.2
    this.play(pick('z_moan', 10), { pos, volume: 0.6, rate: pitch * (0.9 + Math.random() * 0.2), range: 30 })
  }

  impact(pos: THREE.Vector3, flesh: boolean) { this.play(flesh ? 'hit_flesh' : 'hit_concrete', { pos, volume: flesh ? 0.55 : 0.3, range: 30 }) }
  reload() { this.play('gun_reload', { volume: 0.8 }) }
  empty() { this.play('gun_empty', { volume: 0.6, duration: 0.4 }) }
  hurt() { this.play('hit_flesh', { volume: 0.5, rate: 0.8 }) }

  /** Menus are silent; only the money makes a noise. */
  ui(kind: 'hover' | 'click' | 'cash' | 'bad' | 'good' | 'page' | 'sting') {
    if (kind === 'cash') this.play('cash', { volume: 0.8 })
  }

  footsteps(mode: '' | 'walk' | 'run') {
    const c = this.ctx
    if (!c || mode === this.stepName) return
    if (this.steps) { const s = this.steps; s.gain.gain.setTargetAtTime(0, c.currentTime, 0.05); setTimeout(() => { try { s.src.stop() } catch { /* */ } }, 300); this.steps = null }
    this.stepName = mode
    const buf = mode && this.buffers.get(mode === 'run' ? 'footsteps-run' : 'footsteps-walk')
    if (!buf) return
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true
    const g = c.createGain(); g.gain.value = 0.3
    src.connect(g).connect(this.sfx); src.start()
    this.steps = { src, gain: g }
  }

  private loop(name: string, vol: number, bus: GainNode) {
    const c = this.ctx!, buf = this.buffers.get(name)
    if (!buf) return null
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true
    const g = c.createGain(); g.gain.value = vol
    s.connect(g).connect(bus); s.start(0, Math.random() * buf.duration)
    return g
  }

  private startAmbience() {
    this.fireGain = this.loop('fire_loop', 0, this.sfx)
  }

  /** Streamed score; crossfades between the tension, action and ending cues. */
  setMusic(name: Music) {
    const c = this.ctx
    if (!c || name === this.currentMusic) return
    const files: Record<string, string> = { story: 'mus_story', tension: 'mus_tension', action: 'mus_action', ending: 'mus_ending' }
    const old = this.tracks.get(this.currentMusic)
    if (old) { old.gain.gain.setTargetAtTime(0, c.currentTime, 0.8); const el = old.el; setTimeout(() => el.pause(), 3500) }
    this.currentMusic = name
    if (!name) return
    let tr = this.tracks.get(name)
    if (!tr) {
      const el = new window.Audio(url(`sfx/rec/${files[name]}.mp3`))
      el.loop = true; el.crossOrigin = 'anonymous'; el.preload = 'auto'
      const src = c.createMediaElementSource(el)
      const gain = c.createGain(); gain.gain.value = 0
      src.connect(gain).connect(this.music)
      tr = { el, gain }
      this.tracks.set(name, tr)
    }
    tr.el.currentTime = name === 'action' ? 0 : tr.el.currentTime
    tr.el.play().catch(() => {})
    tr.gain.gain.setTargetAtTime(name === 'ending' || name === 'story' ? 0.8 : 0.6, c.currentTime, 1.2)
  }

  /** The crew speak in subtitles only: no synthetic voices. Kept so callers can await it. */
  voice(_key: string): Promise<void> { return Promise.resolve() }

  setTension(level: number) { this.musicTarget = level }

  /** You're gone: everything sinks under a low-pass, one deep hit, two slow heartbeats, then near-silence. */
  eliminated() {
    const c = this.ctx
    if (!c || !this.lp) return
    const t = c.currentTime
    this.lp.frequency.cancelScheduledValues(t)
    this.lp.frequency.setValueAtTime(this.lp.frequency.value, t)
    this.lp.frequency.exponentialRampToValueAtTime(260, t + 1.4)
    this.duck = 0.12
    this.footsteps('')
    this.play('explosion', { volume: 0.9, rate: 0.42 })
    this.play('heartbeat', { volume: 1, rate: 0.8, delay: 0.9, duration: 0.9 })
    this.play('heartbeat', { volume: 0.7, rate: 0.7, delay: 2.4, duration: 0.9 })
  }
  /** Back to normal hearing (retry, new run). */
  recover() {
    const c = this.ctx
    if (!c || !this.lp) return
    this.lp.frequency.cancelScheduledValues(c.currentTime)
    this.lp.frequency.setTargetAtTime(22000, c.currentTime, 0.3)
    this.duck = 1
  }

  update(dt: number, hpFrac: number, fireDist: number) {
    const c = this.ctx
    if (!c || this.paused) return
    this.musicLevel += (this.musicTarget - this.musicLevel) * Math.min(1, dt * 0.8)
    this.music.gain.value += (0.85 * this.musicVol * this.duck - this.music.gain.value) * Math.min(1, dt * 4)
    if (this.fireGain) this.fireGain.gain.value = 0.55 / (1 + (fireDist / 4) ** 2)
    if (hpFrac < 0.35) {
      this.heartbeatT -= dt
      if (this.heartbeatT <= 0) { this.heartbeatT = 0.7 + hpFrac * 1.5; this.play('heartbeat', { volume: 0.9 * (1 - hpFrac), duration: 0.9 }) }
    }
  }
}
