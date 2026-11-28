import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const loader = new GLTFLoader()
const cache = new Map<string, Promise<THREE.Group>>()

let total = 0
let done = 0
const listeners = new Set<(p: number) => void>()
export function onProgress(fn: (p: number) => void) { listeners.add(fn); fn(total ? done / total : 0); return () => { listeners.delete(fn) } }
function bump() { done++; for (const fn of listeners) fn(total ? done / total : 1) }

export const url = (p: string) => `assets/${p}`

export function loadGLB(path: string): Promise<THREE.Group> {
  let p = cache.get(path)
  if (!p) {
    total++
    p = new Promise<THREE.Group>((resolve, reject) => {
      loader.load(url(path), (g) => {
        g.scene.userData.animations = g.animations
        bump(); resolve(g.scene)
      }, undefined, (e) => { bump(); reject(e) })
    })
    cache.set(path, p)
  }
  return p
}

// ---------- animation clips (compact quaternion format, 1e-4 fixed point) ----------
interface CompactClip { name: string; fps: number; frames: number; hips: string; bones: Record<string, number[]>; hipsPos: number[]; refY: number; loop?: boolean }
const CLIP_HIPS_Y = 1.0192
let clipsPromise: Promise<Map<string, THREE.AnimationClip>> | null = null
/** Clips whose hips wander in the capture; kept in place so the game moves the body. */
const IN_PLACE = new Set(['jab', 'cross', 'stagger', 'fall', 'dying', 'walk', 'run', 'idle'])

export function loadClips() {
  if (!clipsPromise) {
    total++
    clipsPromise = fetch(url('anims/clips.json')).then((r) => r.json()).then(({ clips }: { clips: CompactClip[] }) => {
      const out = new Map<string, THREE.AnimationClip>()
      for (const c of clips) {
        const times = new Float32Array(c.frames)
        for (let i = 0; i < c.frames; i++) times[i] = i / c.fps
        const tracks: THREE.KeyframeTrack[] = []
        for (const [bone, values] of Object.entries(c.bones)) {
          tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, Float32Array.from(values, (v) => v / 1e4)))
        }
        const k = CLIP_HIPS_Y / c.refY / 1e4
        const hp = Float32Array.from(c.hipsPos, (v) => v * k)
        if (IN_PLACE.has(c.name)) {
          const x0 = hp[0], z0 = hp[2]
          for (let i = 0; i < hp.length; i += 3) { hp[i] = x0; hp[i + 2] = z0 }
        }
        tracks.push(new THREE.VectorKeyframeTrack(`${c.hips}.position`, times, hp))
        out.set(c.name, new THREE.AnimationClip(c.name, (c.frames - 1) / c.fps, tracks))
      }
      bump()
      return out
    })
  }
  return clipsPromise
}

// ---------- audio buffers ----------
const audioCache = new Map<string, Promise<ArrayBuffer>>()
export function loadAudio(path: string) {
  let p = audioCache.get(path)
  if (!p) {
    total++
    p = fetch(url(path)).then((r) => r.arrayBuffer()).then((b) => { bump(); return b }, (e) => { bump(); throw e })
    audioCache.set(path, p)
  }
  return p
}

export function loadTexture(path: string, repeat = 1): THREE.Texture {
  const t = new THREE.TextureLoader().load(url(path))
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 4
  return t
}
