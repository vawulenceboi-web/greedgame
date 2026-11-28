import * as THREE from 'three'
import { loadAudio } from './assets'

/** Web Audio: sampled guns/footsteps/explosions, synthesised infected, ambience and score. */
export class Audio {
  ctx: AudioContext | null = null
  master!: GainNode
  sfx!: GainNode
  music!: GainNode
  buffers = new Map<string, AudioBuffer>()
  muted = false
  hostMuted = true
  paused = false
  listener = new THREE.Vector3()
  listenerYaw = 0
  private ambience: AudioNode[] = []
  private heartbeatT = 0
  private musicLevel = 0
  private musicTarget = 0
  private pulseT = 0
  private noise!: AudioBuffer
  private steps: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  private stepName = ''

  async init() {
    if (this.ctx) return
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    this.ctx = new Ctx()
    const c = this.ctx
    this.master = c.createGain()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -14; comp.ratio.value = 4
    this.master.connect(comp).connect(c.destination)
    this.sfx = c.createGain(); this.sfx.connect(this.master)
    this.music = c.createGain(); this.music.gain.value = 0.0; this.music.connect(this.master)
    this.applyGain()
    // white noise for synthesis
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const files = ['rifle-shot', 'pistol-shot', 'footsteps-walk', 'footsteps-run', 'small', 'car-1', 'police-siren']
    await Promise.all(files.map(async (f) => {
      try {
        const buf = await loadAudio(`sfx/${f}.mp3`)
        this.buffers.set(f, await c.decodeAudioData(buf.slice(0)))
      } catch { /* missing sound never blocks play */ }
    }))
    this.startAmbience()
  }

  resume() { this.ctx?.resume().catch(() => {}) }

  setMuted(m: boolean) { this.muted = m; this.applyGain() }
  setHostMuted(m: boolean) { this.hostMuted = m; this.applyGain() }
  setPaused(p: boolean) { this.paused = p; if (!this.ctx) return; if (p) this.ctx.suspend().catch(() => {}); else if (!this.hostMuted) this.ctx.resume().catch(() => {}) }
  private applyGain() { if (this.master) this.master.gain.value = this.muted || this.hostMuted ? 0 : 0.9 }

  /** Gain and pan for a world position relative to the listener. */
  private spatial(pos?: THREE.Vector3, range = 40) {
    if (!pos || !this.ctx) return { gain: 1, pan: 0 }
    const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z
    const dist = Math.hypot(dx, dz)
    const gain = 1 / (1 + (dist / (range * 0.25)) ** 2)
    const ang = Math.atan2(dx, dz) - this.listenerYaw
    // camera forward is the listener yaw; +x of camera is to the right
    const pan = THREE.MathUtils.clamp(-Math.sin(ang), -1, 1) * Math.min(1, dist / 3)
    return { gain, pan }
  }

  play(name: string, opts: { pos?: THREE.Vector3; volume?: number; rate?: number; range?: number; detune?: number } = {}) {
    const c = this.ctx
    const buf = this.buffers.get(name)
    if (!c || !buf || this.paused) return
    const { gain, pan } = this.spatial(opts.pos, opts.range ?? 60)
    if (gain < 0.01) return
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.06)
    if (opts.detune) src.detune.value = opts.detune
    const g = c.createGain(); g.gain.value = gain * (opts.volume ?? 1)
    const p = c.createStereoPanner(); p.pan.value = pan
    src.connect(g).connect(p).connect(this.sfx)
    src.start()
  }

  gun(kind: string, pos?: THREE.Vector3, player = false) {
    const pitch = kind === 'smg' ? 1.2 : kind === 'shotgun' ? 0.72 : 1
    this.play(kind === 'smg' ? 'pistol-shot' : 'rifle-shot', { pos, volume: player ? 0.75 : 0.55, rate: pitch, range: 90 })
    if (kind === 'shotgun') this.play('small', { pos, volume: 0.35, rate: 1.6 })
  }

  /** The infected: a throat formant over a buzzing glottal source. */
  groan(pos: THREE.Vector3, kind: 'moan' | 'scream' | 'attack' | 'die' = 'moan', pitch = 1) {
    const c = this.ctx
    if (!c || this.paused) return
    const { gain, pan } = this.spatial(pos, 30)
    if (gain < 0.02) return
    const t = c.currentTime
    const dur = kind === 'scream' ? 1.6 : kind === 'attack' ? 0.45 : kind === 'die' ? 1.1 : 0.9 + Math.random() * 0.9
    const base = (kind === 'scream' ? 180 : kind === 'attack' ? 120 : 70 + Math.random() * 35) * pitch
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(base, t)
    osc.frequency.linearRampToValueAtTime(base * (kind === 'scream' ? 1.8 : 0.75), t + dur)
    const vib = c.createOscillator(); vib.frequency.value = 5 + Math.random() * 9
    const vibG = c.createGain(); vibG.gain.value = base * 0.08
    vib.connect(vibG).connect(osc.frequency)
    const nz = c.createBufferSource(); nz.buffer = this.noise; nz.loop = true
    const nzG = c.createGain(); nzG.gain.value = kind === 'scream' ? 0.5 : 0.35
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = (kind === 'scream' ? 900 : 520) * pitch; f1.Q.value = 3
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = (kind === 'scream' ? 2300 : 1100) * pitch; f2.Q.value = 5
    const mix = c.createGain()
    const env = c.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(gain * (kind === 'scream' ? 0.9 : 0.55), t + 0.08)
    env.gain.setTargetAtTime(gain * 0.35, t + 0.2, 0.3)
    env.gain.linearRampToValueAtTime(0, t + dur)
    const dist = c.createWaveShaper()
    const curve = new Float32Array(256)
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3) }
    dist.curve = curve
    const p = c.createStereoPanner(); p.pan.value = pan
    osc.connect(f1); osc.connect(f2); nz.connect(nzG).connect(f1)
    f1.connect(mix); f2.connect(mix)
    mix.connect(dist).connect(env).connect(p).connect(this.sfx)
    osc.start(t); vib.start(t); nz.start(t, Math.random())
    osc.stop(t + dur + 0.05); vib.stop(t + dur + 0.05); nz.stop(t + dur + 0.05)
  }

  impact(pos: THREE.Vector3, flesh: boolean) {
    const c = this.ctx
    if (!c || this.paused) return
    const { gain, pan } = this.spatial(pos, 25)
    if (gain < 0.03) return
    const t = c.currentTime
    const src = c.createBufferSource(); src.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = flesh ? 'lowpass' : 'bandpass'; f.frequency.value = flesh ? 700 : 3200; f.Q.value = flesh ? 1 : 2
    const g = c.createGain(); g.gain.setValueAtTime(gain * (flesh ? 0.9 : 0.4), t); g.gain.exponentialRampToValueAtTime(0.001, t + (flesh ? 0.12 : 0.06))
    const p = c.createStereoPanner(); p.pan.value = pan
    src.connect(f).connect(g).connect(p).connect(this.sfx)
    src.start(t, Math.random()); src.stop(t + 0.15)
  }

  /** Dry click, a magazine out and in. */
  reload() {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    for (const [dt, fq] of [[0.05, 1800], [0.75, 1200], [1.3, 2400], [1.45, 900]] as const) {
      const src = c.createBufferSource(); src.buffer = this.noise
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = 6
      const g = c.createGain(); g.gain.setValueAtTime(0.5, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.05)
      src.connect(f).connect(g).connect(this.sfx)
      src.start(t + dt, Math.random()); src.stop(t + dt + 0.06)
    }
  }

  empty() { this.blip(2600, 0.03, 0.3, 'square') }
  ui(kind: 'hover' | 'click' | 'cash' | 'bad' | 'good') {
    if (kind === 'hover') this.blip(900, 0.03, 0.06)
    if (kind === 'click') this.blip(500, 0.06, 0.15, 'triangle')
    if (kind === 'cash') { this.blip(1200, 0.08, 0.15); setTimeout(() => this.blip(1800, 0.12, 0.15), 70) }
    if (kind === 'bad') this.blip(140, 0.3, 0.3, 'sawtooth')
    if (kind === 'good') { this.blip(660, 0.12, 0.15, 'triangle'); setTimeout(() => this.blip(990, 0.2, 0.15, 'triangle'), 110) }
  }
  private blip(freq: number, dur: number, vol: number, type: OscillatorType = 'sine') {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.02)
  }

  /** Footsteps loop for the player: walk, run or none. */
  footsteps(mode: '' | 'walk' | 'run') {
    const c = this.ctx
    if (!c || mode === this.stepName) return
    if (this.steps) { const s = this.steps; s.gain.gain.setTargetAtTime(0, c.currentTime, 0.05); setTimeout(() => s.src.stop(), 300); this.steps = null }
    this.stepName = mode
    if (!mode) return
    const buf = this.buffers.get(mode === 'run' ? 'footsteps-run' : 'footsteps-walk')
    if (!buf) return
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true
    const g = c.createGain(); g.gain.value = 0.32
    src.connect(g).connect(this.sfx); src.start()
    this.steps = { src, gain: g }
  }

  private startAmbience() {
    const c = this.ctx!
    // wind: filtered noise, slowly breathing
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true
    const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420
    const wg = c.createGain(); wg.gain.value = 0.11
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09
    const lg = c.createGain(); lg.gain.value = 0.06
    lfo.connect(lg).connect(wg.gain)
    wind.connect(wf).connect(wg).connect(this.sfx)
    wind.start(); lfo.start()
    // city drone
    const drone = c.createOscillator(); drone.type = 'sawtooth'; drone.frequency.value = 43.65
    const d2 = c.createOscillator(); d2.type = 'sine'; d2.frequency.value = 65.4
    const df = c.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 140
    const dg = c.createGain(); dg.gain.value = 0.05
    drone.connect(df); d2.connect(df); df.connect(dg).connect(this.music)
    drone.start(); d2.start()
    // distant sirens, muffled
    const siren = this.buffers.get('police-siren')
    if (siren) {
      const s = c.createBufferSource(); s.buffer = siren; s.loop = true; s.playbackRate.value = 0.94
      const sf = c.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 900
      const sg = c.createGain(); sg.gain.value = 0.035
      s.connect(sf).connect(sg).connect(this.sfx); s.start()
    }
    this.ambience.push(wind, drone, d2)
  }

  /** Tension score: 0 calm … 1 horde. A pulse and a stab that follow the danger. */
  setTension(level: number) { this.musicTarget = level }

  update(dt: number, hpFrac: number) {
    const c = this.ctx
    if (!c || this.paused) return
    this.musicLevel += (this.musicTarget - this.musicLevel) * Math.min(1, dt * 0.8)
    this.music.gain.value = 0.5 + this.musicLevel * 0.6
    // pulse
    const bpm = 70 + this.musicLevel * 60
    this.pulseT -= dt
    if (this.pulseT <= 0 && this.musicLevel > 0.08) {
      this.pulseT = 60 / bpm
      const t = c.currentTime
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 55
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(80, t + 0.2)
      const g = c.createGain(); g.gain.setValueAtTime(0.12 * this.musicLevel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25)
      o.connect(f).connect(g).connect(this.music); o.start(t); o.stop(t + 0.3)
      if (Math.random() < 0.18 * this.musicLevel) {
        // dissonant string stab
        for (const fq of [233, 247, 349]) {
          const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.value = fq
          const sf = c.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 1400
          const sg = c.createGain(); sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(0.03 * this.musicLevel, t + 0.4); sg.gain.linearRampToValueAtTime(0, t + 2.2)
          s.connect(sf).connect(sg).connect(this.music); s.start(t); s.stop(t + 2.3)
        }
      }
    }
    // heartbeat when hurt
    if (hpFrac < 0.4) {
      this.heartbeatT -= dt
      if (this.heartbeatT <= 0) {
        this.heartbeatT = 0.5 + hpFrac * 1.2
        const t = c.currentTime
        for (const off of [0, 0.16]) {
          const o = c.createOscillator(); o.frequency.setValueAtTime(70, t + off); o.frequency.exponentialRampToValueAtTime(35, t + off + 0.12)
          const g = c.createGain(); g.gain.setValueAtTime(0.5 * (1 - hpFrac), t + off); g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.15)
          o.connect(g).connect(this.sfx); o.start(t + off); o.stop(t + off + 0.2)
        }
      }
    }
  }
}
