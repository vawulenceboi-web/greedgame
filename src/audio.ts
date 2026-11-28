import * as THREE from 'three'
import { loadAudio, url } from './assets'

type Music = 'tension' | 'action' | 'ending' | ''

/**
 * Web Audio mixer. Sound effects, score and voices generated with ElevenLabs, plus
 * synthesised layers: infected throats for variety, the tension pulse.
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

  async init() {
    if (this.ctx) return
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    this.ctx = new Ctx()
    const c = this.ctx
    this.master = c.createGain()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -12; comp.ratio.value = 4
    this.master.connect(comp).connect(c.destination)
    this.sfx = c.createGain(); this.sfx.connect(this.master)
    this.music = c.createGain(); this.music.gain.value = 0.5; this.music.connect(this.master)
    this.voiceBus = c.createGain(); this.voiceBus.gain.value = 1.15; this.voiceBus.connect(this.master)
    this.applyGain()
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const es = ['z_growl1', 'z_growl2', 'z_growl3', 'z_scream', 'z_attack', 'z_death', 'gun_ak', 'gun_smg', 'gun_shotgun', 'gun_pump', 'gun_reload', 'gun_empty',
      'hit_flesh', 'hit_concrete', 'explosion', 'flare', 'z_roar1', 'z_roar2', 'z_roar3', 'coin', 'cash_count', 'stamp', 'vault_open', 'hack_beep', 'alarm', 'bag_zip', 'cash', 'van_start', 'fire_loop', 'heartbeat', 'sting_hit', 'page_turn', 'hurt', 'amb_city']
    const lib = ['footsteps-walk', 'footsteps-run', 'police-siren']
    await Promise.all([...es, ...lib].map((f) => [f, `sfx/el/${f}.mp3`]).map(async ([name, path]) => {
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

  gun(kind: string, pos?: THREE.Vector3, player = false) {
    const v = player ? 0.8 : 0.5
    if (kind === 'shotgun') { this.play('gun_shotgun', { pos, volume: v, range: 100, duration: 1.4 }); this.play('gun_pump', { pos, volume: v * 0.7, delay: 0.42 }) }
    else this.play(kind === 'smg' ? 'gun_smg' : 'gun_ak', { pos, volume: v, range: 100, duration: 0.9 })
  }

  groan(pos: THREE.Vector3, kind: 'moan' | 'scream' | 'attack' | 'die' = 'moan', pitch = 1) {
    if (kind === 'scream') return this.play('z_scream', { pos, volume: 0.9, rate: pitch, range: 70, duration: 2.4 })
    if (kind === 'attack') return this.play('z_attack', { pos, volume: 0.8, rate: pitch, range: 25 })
    if (kind === 'die') return this.play('z_death', { pos, volume: 0.7, rate: pitch, range: 35 })
    if (Math.random() < 0.7) {
      const n = ['z_growl1', 'z_growl2', 'z_growl3'][Math.floor(Math.random() * 3)]
      const buf = this.buffers.get(n)
      const off = buf ? Math.random() * Math.max(0, buf.duration - 2.2) : 0
      return this.play(n, { pos, volume: 0.6, rate: pitch * (0.85 + Math.random() * 0.3), range: 32, offset: off, duration: 1.6 + Math.random() })
    }
    this.synthGroan(pos, pitch)
  }

  /** A throat formant over a buzzing glottal source: no two infected sound alike. */
  private synthGroan(pos: THREE.Vector3, pitch: number) {
    const c = this.ctx
    if (!c || this.paused) return
    const { gain, pan } = this.spatial(pos, 30)
    if (gain < 0.02) return
    const t = c.currentTime, dur = 0.9 + Math.random() * 0.9
    const base = (70 + Math.random() * 35) * pitch
    const osc = c.createOscillator(); osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(base, t); osc.frequency.linearRampToValueAtTime(base * 0.75, t + dur)
    const vib = c.createOscillator(); vib.frequency.value = 5 + Math.random() * 9
    const vibG = c.createGain(); vibG.gain.value = base * 0.08
    vib.connect(vibG).connect(osc.frequency)
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 520 * pitch; f1.Q.value = 3
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1100 * pitch; f2.Q.value = 5
    const env = c.createGain()
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(gain * 0.4, t + 0.08); env.gain.linearRampToValueAtTime(0, t + dur)
    const p = c.createStereoPanner(); p.pan.value = pan
    osc.connect(f1); osc.connect(f2); f1.connect(env); f2.connect(env); env.connect(p).connect(this.sfx)
    osc.start(t); vib.start(t); osc.stop(t + dur + 0.05); vib.stop(t + dur + 0.05)
  }

  impact(pos: THREE.Vector3, flesh: boolean) { this.play(flesh ? 'hit_flesh' : 'hit_concrete', { pos, volume: flesh ? 0.55 : 0.3, range: 30 }) }
  reload() { this.play('gun_reload', { volume: 0.8 }) }
  empty() { this.play('gun_empty', { volume: 0.6, duration: 0.4 }) }
  hurt() { this.play('hurt', { volume: 0.6 }) }

  ui(kind: 'hover' | 'click' | 'cash' | 'bad' | 'good' | 'page' | 'sting') {
    if (kind === 'hover') this.blip(900, 0.03, 0.05)
    if (kind === 'click') this.blip(500, 0.06, 0.12, 'triangle')
    if (kind === 'cash') this.play('cash', { volume: 0.8 })
    if (kind === 'bad') this.blip(140, 0.3, 0.25, 'sawtooth')
    if (kind === 'good') { this.blip(660, 0.12, 0.12, 'triangle'); setTimeout(() => this.blip(990, 0.2, 0.12, 'triangle'), 110) }
    if (kind === 'page') this.play('page_turn', { volume: 0.7 })
    if (kind === 'sting') this.play('sting_hit', { volume: 0.9 })
  }
  private blip(freq: number, dur: number, vol: number, type: OscillatorType = 'sine') {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.02)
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
    this.loop('amb_city', 0.5, this.sfx)
    this.fireGain = this.loop('fire_loop', 0, this.sfx)
    const siren = this.loop('police-siren', 0.03, this.sfx)
    void siren
  }

  /** Streamed score; crossfades between the tension, action and ending cues. */
  setMusic(name: Music) {
    const c = this.ctx
    if (!c || name === this.currentMusic) return
    const files: Record<string, string> = { tension: 'mus_tension', action: 'mus_action', ending: 'mus_ending' }
    const old = this.tracks.get(this.currentMusic)
    if (old) { old.gain.gain.setTargetAtTime(0, c.currentTime, 0.8); const el = old.el; setTimeout(() => el.pause(), 3500) }
    this.currentMusic = name
    if (!name) return
    let tr = this.tracks.get(name)
    if (!tr) {
      const el = new window.Audio(url(`sfx/el/${files[name]}.mp3`))
      el.loop = true; el.crossOrigin = 'anonymous'; el.preload = 'auto'
      const src = c.createMediaElementSource(el)
      const gain = c.createGain(); gain.gain.value = 0
      src.connect(gain).connect(this.music)
      tr = { el, gain }
      this.tracks.set(name, tr)
    }
    tr.el.currentTime = name === 'action' ? 0 : tr.el.currentTime
    tr.el.play().catch(() => {})
    tr.gain.gain.setTargetAtTime(name === 'ending' ? 0.8 : 0.55, c.currentTime, 1.2)
  }

  /** An ElevenLabs line. Resolves when it finishes (or at once if it cannot play). */
  voice(key: string): Promise<void> {
    const c = this.ctx
    if (!c || this.paused) return Promise.resolve()
    if (this.voiceEl) { this.voiceEl.pause(); this.voiceEl = null }
    const el = new window.Audio(url(`vo/${key}.mp3`))
    el.crossOrigin = 'anonymous'
    const src = c.createMediaElementSource(el)
    src.connect(this.voiceBus)
    this.voiceEl = el
    this.duck = 0.45
    return new Promise((resolve) => {
      const done = () => { if (this.voiceEl === el) { this.voiceEl = null; this.duck = 1 } resolve() }
      el.addEventListener('ended', done, { once: true })
      el.addEventListener('error', done, { once: true })
      el.play().catch(done)
    })
  }

  setTension(level: number) { this.musicTarget = level }

  update(dt: number, hpFrac: number, fireDist: number) {
    const c = this.ctx
    if (!c || this.paused) return
    this.musicLevel += (this.musicTarget - this.musicLevel) * Math.min(1, dt * 0.8)
    this.music.gain.value += (0.85 * this.musicVol * this.duck - this.music.gain.value) * Math.min(1, dt * 4)
    if (this.fireGain) this.fireGain.gain.value = 0.55 / (1 + (fireDist / 4) ** 2)
    // low synth pulse under the score when the horde is close
    this.pulseT -= dt
    if (this.pulseT <= 0 && this.musicLevel > 0.3) {
      this.pulseT = 60 / (80 + this.musicLevel * 50)
      const t = c.currentTime
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 41
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(60, t + 0.2)
      const g = c.createGain(); g.gain.setValueAtTime(0.1 * this.musicLevel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25)
      o.connect(f).connect(g).connect(this.music); o.start(t); o.stop(t + 0.3)
    }
    if (hpFrac < 0.35) {
      this.heartbeatT -= dt
      if (this.heartbeatT <= 0) { this.heartbeatT = 0.7 + hpFrac * 1.5; this.play('heartbeat', { volume: 0.9 * (1 - hpFrac), duration: 0.9 }) }
    }
  }
}
