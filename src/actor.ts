import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { loadClips, loadGLB } from './assets'

export type Faction = 'player' | 'crew' | 'zombie'
export type GunKind = 'ak47' | 'smg' | 'shotgun'

export interface GunSpec { kind: GunKind; name: string; damage: number; rpm: number; mag: number; spread: number; pellets: number; range: number; pitch: number; reload: number }
export const GUNS: Record<GunKind, GunSpec> = {
  ak47: { kind: 'ak47', name: 'AK-47', damage: 34, rpm: 600, mag: 30, spread: 0.012, pellets: 1, range: 90, pitch: 1, reload: 2.2 },
  smg: { kind: 'smg', name: 'MP5', damage: 21, rpm: 820, mag: 32, spread: 0.02, pellets: 1, range: 60, pitch: 1.25, reload: 1.8 },
  shotgun: { kind: 'shotgun', name: 'R-870', damage: 17, rpm: 75, mag: 6, spread: 0.07, pellets: 8, range: 30, pitch: 0.7, reload: 2.8 },
}

const gunCache = new Map<GunKind, Promise<{ model: THREE.Object3D; length: number }>>()
export function loadGun(kind: GunKind) {
  let p = gunCache.get(kind)
  if (!p) {
    p = loadGLB(`weapons/${kind}.glb`).then((scene) => {
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.castShadow = true
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          const s = mat as THREE.MeshStandardMaterial
          if (s.isMeshStandardMaterial) { s.metalness = Math.min(s.metalness, 0.45); s.roughness = Math.max(s.roughness, 0.42) }
        }
      })
      const box = new THREE.Box3().setFromObject(scene)
      return { model: scene, length: box.max.z }
    })
    gunCache.set(kind, p)
  }
  return p
}

/** Where the support hand closes on each gun (gun space: grip at the origin, muzzle +z). */
const GUARD: Record<GunKind, THREE.Vector3> = {
  ak47: new THREE.Vector3(0, 0.03, 0.3),
  smg: new THREE.Vector3(0, 0.0, 0.2),
  shotgun: new THREE.Vector3(0, 0.0, 0.36),
}

interface Bones {
  hips?: THREE.Bone; spine?: THREE.Bone; spine1?: THREE.Bone; spine2?: THREE.Bone; neck?: THREE.Bone; head?: THREE.Bone
  lArm?: THREE.Bone; lFore?: THREE.Bone; lHand?: THREE.Bone; lMid?: THREE.Bone
  rArm?: THREE.Bone; rFore?: THREE.Bone; rHand?: THREE.Bone; rMid?: THREE.Bone
  lFingers?: THREE.Bone[][]; rFingers?: THREE.Bone[][]; lIndex?: THREE.Bone; lPinky?: THREE.Bone; rIndex?: THREE.Bone; rPinky?: THREE.Bone
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3()
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion()
const _m = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)
/** Which way a finger closes about the knuckle line on this rig (found by eye). */
export let CURL_SIGN = 1
export function setCurlSign(v: number) { CURL_SIGN = v }

/** Analytic two-bone IK: upper/lower/end, reaching for target, bending towards pole. */
function twoBoneIK(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const A = upper.getWorldPosition(new THREE.Vector3())
  const B = lower.getWorldPosition(new THREE.Vector3())
  const C = end.getWorldPosition(new THREE.Vector3())
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C)
  const toT = new THREE.Vector3().subVectors(target, A)
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
  toT.normalize()
  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  const n = new THREE.Vector3().crossVectors(toT, new THREE.Vector3().subVectors(pole, A)).normalize()
  const bend = new THREE.Vector3().crossVectors(n, toT).normalize()
  const Bd = A.clone().addScaledVector(toT, cosA * l1).addScaledVector(bend, Math.sqrt(1 - cosA * cosA) * l1)
  aimBone(upper, lower, Bd.clone().sub(A).normalize(), 1)
  const T = A.clone().addScaledVector(toT, d)
  aimBone(lower, end, T.sub(lower.getWorldPosition(new THREE.Vector3())).normalize(), 1)
}

/** Rotate a bone by a world-space delta rotation, keeping its children attached. */
export function rotateBoneWorld(bone: THREE.Object3D, delta: THREE.Quaternion) {
  const parent = bone.parent!
  parent.getWorldQuaternion(_q2)
  bone.getWorldQuaternion(_q3)
  _q3.premultiply(delta)
  bone.quaternion.copy(_q2.invert().multiply(_q3))
  bone.updateMatrixWorld(true)
}

/** Point a bone's child direction (bone→child) toward a world direction, with a weight. */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3, w: number) {
  bone.getWorldPosition(_a); child.getWorldPosition(_b)
  _c.subVectors(_b, _a).normalize()
  _q.setFromUnitVectors(_c, dir)
  _q.slerp(_q2.identity(), 1 - w)
  rotateBoneWorld(bone, _q)
}

export interface Look { tint?: THREE.Color; zombie?: boolean }

export class Actor {
  root = new THREE.Group()
  body!: THREE.Object3D
  mixer!: THREE.AnimationMixer
  actions = new Map<string, THREE.AnimationAction>()
  current = ''
  bones: Bones = {}
  faction: Faction
  hp = 100
  maxHp = 100
  alive = true
  radius = 0.34
  vel = new THREE.Vector3()
  speedNow = 0
  yaw = 0
  gun?: THREE.Object3D
  gunKind?: GunKind
  gunLen = 0.6
  gunVisible = true
  /** Extra yaw on the body so a rifle stance aims straight down the root's forward. */
  stanceYaw = 0
  aimPitch = 0
  zombieArms = 0
  name = ''
  hitFlash = 0
  oneShotUntil = 0
  time = 0
  materials: THREE.MeshStandardMaterial[] = []

  constructor(faction: Faction) { this.faction = faction }

  static async create(model: string, faction: Faction, look: Look = {}, gun?: GunKind) {
    const a = new Actor(faction)
    const [src, clips] = await Promise.all([loadGLB(`people/${model}.glb`), loadClips()])
    a.body = cloneSkinned(src)
    a.root.add(a.body)
    a.body.traverse((o) => {
      const b = o as THREE.Bone
      if (b.isBone) {
        const n = b.name.replace(/^mixamorig:?/i, '')
        const map: Record<string, keyof Bones> = { Hips: 'hips', Spine: 'spine', Spine1: 'spine1', Spine2: 'spine2', Neck: 'neck', Head: 'head', LeftArm: 'lArm', LeftForeArm: 'lFore', LeftHand: 'lHand', LeftHandMiddle1: 'lMid', RightArm: 'rArm', RightForeArm: 'rFore', RightHand: 'rHand', RightHandMiddle1: 'rMid' }
        if (map[n]) (a.bones as Record<string, unknown>)[map[n]] = b
        const f = /^(Left|Right)Hand(Index|Middle|Ring|Pinky)([123])$/.exec(n)
        if (f) {
          const key = f[1] === 'Left' ? 'lFingers' : 'rFingers'
          const list = (a.bones[key] ??= [[], [], [], []])
          list[['Index', 'Middle', 'Ring', 'Pinky'].indexOf(f[2])][+f[3] - 1] = b
          if (f[3] === '1' && f[2] === 'Index') a.bones[f[1] === 'Left' ? 'lIndex' : 'rIndex'] = b
          if (f[3] === '1' && f[2] === 'Pinky') a.bones[f[1] === 'Left' ? 'lPinky' : 'rPinky'] = b
        }
      }
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = false
        m.frustumCulled = false
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mm) => {
          const c = (mm as THREE.MeshStandardMaterial).clone()
          c.roughness = Math.max(c.roughness ?? 0.7, 0.6)
          c.metalness = 0
          if (look.tint) c.color.multiply(look.tint)
          a.materials.push(c)
          return c
        })
        m.material = Array.isArray(m.material) ? mats : mats[0]
      }
    })
    a.mixer = new THREE.AnimationMixer(a.body)
    for (const [name, clip] of clips) {
      const act = a.mixer.clipAction(clip)
      a.actions.set(name, act)
    }
    if (look.zombie) a.addZombieEyes()
    if (gun) await a.equip(gun)
    return a
  }

  /** A model that brings its own skeleton and takes (Sketchfab zombies). */
  static async createCustom(path: string, faction: Faction, alias: Record<string, string>, opts: { height: number; inPlace?: string[]; tint?: THREE.Color }) {
    const a = new Actor(faction)
    const src = await loadGLB(path)
    a.body = cloneSkinned(src)
    a.alias = alias
    a.height = opts.height
    const inner = new THREE.Group()
    inner.add(a.body)
    a.root.add(inner)
    a.body.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(a.body)
    const k = opts.height / (box.max.y - box.min.y)
    a.body.scale.multiplyScalar(k)
    a.body.position.y -= box.min.y * k
    // `body` turns for stances; keep the custom rig under it with its own fit
    const fitted = a.body
    a.body = inner
    fitted.traverse((o) => {
      const b = o as THREE.Bone
      if (b.isBone) {
        const n = b.name
        if (/Head(?!Top|Jaw)/i.test(n) && !/End/i.test(n) && !a.bones.head) a.bones.head = b
        if (/Neck/i.test(n) && !a.bones.neck) a.bones.neck = b
        if (/(Hips|Pelvis)/i.test(n) && !a.bones.hips) a.bones.hips = b
        if (/Spine2|Ribcage/i.test(n) && !a.bones.spine2) a.bones.spine2 = b
      }
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.castShadow = true
        m.frustumCulled = false
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mm) => {
          const c = (mm as THREE.MeshStandardMaterial).clone()
          if (c.isMeshStandardMaterial) { c.metalness = Math.min(c.metalness, 0.1); c.roughness = Math.max(c.roughness, 0.55) }
          if (opts.tint && c.color) c.color.multiply(opts.tint)
          a.materials.push(c)
          return c
        })
        m.material = Array.isArray(m.material) ? mats : mats[0]
      }
    })
    a.mixer = new THREE.AnimationMixer(fitted)
    const clips: THREE.AnimationClip[] = src.userData.animations ?? []
    for (const clip of clips) {
      let c = clip
      if (opts.inPlace?.includes(clip.name)) {
        c = clip.clone()
        for (const t of c.tracks) {
          if (!t.name.endsWith('.position') || !/(Hips|Pelvis|rootJoint)/i.test(t.name)) continue
          const v = t.values
          for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2] }
        }
      }
      a.actions.set(clip.name, a.mixer.clipAction(c))
    }
    return a
  }

  addZombieEyes() {
    const head = this.bones.head
    if (!head) return
    const mat = new THREE.SpriteMaterial({ color: 0xff3a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 })
    for (const x of [-0.032, 0.032]) {
      const s = new THREE.Sprite(mat)
      s.scale.setScalar(0.05)
      // Head bone space: up is +y, forward is +z on this rig.
      s.position.set(x, 0.085, 0.095)
      head.add(s)
    }
  }

  async equip(kind: GunKind) {
    const { model, length } = await loadGun(kind)
    if (this.gun) this.gun.removeFromParent()
    this.gun = model.clone(true)
    this.gunKind = kind
    this.gunLen = length
    this.root.add(this.gun)
  }

  private shadowOn = true
  /** Shadows only for people near the camera. */
  setShadow(on: boolean) {
    if (on === this.shadowOn) return
    this.shadowOn = on
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = on })
  }

  get position() { return this.root.position }

  /** Logical animation names (walk, attack, dieBack…) mapped to this model's clips. */
  alias: Record<string, string> = {}
  height = 1.75

  has(name: string) { return this.actions.has(this.alias[name] ?? name) }

  play(name: string, fade = 0.22, opts: { once?: boolean; timeScale?: number; restart?: boolean } = {}) {
    name = this.alias[name] ?? name
    const next = this.actions.get(name)
    if (!next) return
    if (opts.timeScale !== undefined) next.timeScale = opts.timeScale
    if (this.current === name && !opts.restart) return
    const prev = this.actions.get(this.current)
    next.reset()
    next.setLoop(opts.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
    next.clampWhenFinished = !!opts.once
    next.enabled = true
    next.setEffectiveWeight(1)
    next.play()
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false)
    this.current = name
    if (opts.once) this.oneShotUntil = this.time + next.getClip().duration / Math.abs(next.timeScale || 1) - fade
  }

  get busy() { return this.time < this.oneShotUntil }

  update(dt: number) {
    this.time += dt
    this.root.rotation.y = this.yaw
    this.body.rotation.y = this.stanceYaw
    this.mixer.update(dt)
    this.root.updateMatrixWorld(true)
    if (this.zombieArms > 0) this.poseZombieArms()
    if (this.aimPitch !== 0) this.poseAimPitch()
    if (this.gun) {
      this.gun.visible = this.gunVisible && this.alive
      if (this.gun.visible) this.holdGun()
    }
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 4)
      for (const m of this.materials) m.emissive.setRGB(this.hitFlash * 0.5, 0, 0)
    }
  }

  private poseAimPitch() {
    const b = this.bones
    const spines = [b.spine1, b.spine2].filter(Boolean) as THREE.Bone[]
    if (!spines.length) return
    _d.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(_q))
    _q.setFromAxisAngle(_d, -this.aimPitch / spines.length)
    for (const s of spines) rotateBoneWorld(s, _q.clone())
  }

  private poseZombieArms() {
    const b = this.bones
    if (!b.lArm || !b.lFore || !b.lHand || !b.rArm || !b.rFore || !b.rHand) return
    this.root.getWorldQuaternion(_q)
    const fwd = _d.set(0, 0, 1).applyQuaternion(_q)
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(_q)
    const w = this.zombieArms
    const sway = Math.sin(this.time * 2.3) * 0.12
    for (const s of [-1, 1]) {
      const arm = s < 0 ? b.lArm : b.rArm, fore = s < 0 ? b.lFore : b.rFore, hand = s < 0 ? b.lHand : b.rHand
      const dir = new THREE.Vector3().copy(fwd).multiplyScalar(1).addScaledVector(UP, -0.12 + sway * s).addScaledVector(side, -s * 0.14).normalize()
      aimBone(arm, fore, dir, w)
      const dir2 = new THREE.Vector3().copy(fwd).addScaledVector(UP, 0.05 - sway * s * 0.5).addScaledVector(side, -s * 0.05).normalize()
      aimBone(fore, hand, dir2, w * 0.9)
    }
  }

  /**
   * The gun in the right hand at the grip, pointing where the take's two hands point; then the
   * left arm reaches (two-bone IK) for the handguard and both hands close round the gun.
   */
  private holdGun() {
    const b = this.bones
    const gun = this.gun!
    if (!b.rHand || !b.lHand) return
    const grip = b.rHand.getWorldPosition(new THREE.Vector3())
    if (b.rMid) grip.lerp(b.rMid.getWorldPosition(_b), 0.55)
    const support = b.lHand.getWorldPosition(new THREE.Vector3())
    if (b.lMid) support.lerp(b.lMid.getWorldPosition(_b), 0.5)
    const dir = _d.subVectors(support, grip)
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(_q))
    dir.normalize()
    const side = new THREE.Vector3().crossVectors(UP, dir).normalize()
    const up = new THREE.Vector3().crossVectors(dir, side)
    _m.makeBasis(side, up, dir)
    _q.setFromRotationMatrix(_m)
    this.root.getWorldQuaternion(_q2)
    gun.quaternion.copy(_q2.clone().invert().multiply(_q))
    grip.addScaledVector(up, -0.025)
    gun.position.copy(this.root.worldToLocal(grip.clone()))
    gun.updateMatrixWorld(true)
    // support hand onto the handguard, palm under it, elbow down and out
    if (b.lArm && b.lFore && this.gunKind) {
      const guard = GUARD[this.gunKind].clone().applyMatrix4(gun.matrixWorld)
      const wrist = guard.clone().addScaledVector(dir, -0.075).addScaledVector(up, -0.045).addScaledVector(side, -0.02)
      const shoulder = b.lArm.getWorldPosition(new THREE.Vector3())
      const pole = shoulder.clone().addScaledVector(UP, -1).addScaledVector(side, -0.6).addScaledVector(dir, -0.2)
      twoBoneIK(b.lArm, b.lFore, b.lHand, wrist, pole)
      // fingers forward along the handguard, wrapping up round it
      const along = dir.clone().multiplyScalar(0.75).addScaledVector(side, 0.45).addScaledVector(up, 0.25).normalize()
      aimBone(b.lHand, b.lMid ?? b.lHand.children[0], along, 1)
    }
    this.curl(b.rFingers, b.rIndex, b.rPinky, 1.25, 0.7)
    this.curl(b.lFingers, b.lIndex, b.lPinky, 1.1, 1)
  }

  /** Close a hand: every finger joint turns about the knuckle line. */
  private curl(fingers: THREE.Bone[][] | undefined, index: THREE.Bone | undefined, pinky: THREE.Bone | undefined, amount: number, indexShare: number) {
    if (!fingers || !index || !pinky) return
    const across = pinky.getWorldPosition(new THREE.Vector3()).sub(index.getWorldPosition(_a)).normalize()
    fingers.forEach((chain, f) => {
      const k = f === 0 ? indexShare : 1
      chain.forEach((bone, j) => {
        if (!bone) return
        _q.setFromAxisAngle(across, -amount * k * (j === 0 ? 0.75 : 0.9) * CURL_SIGN)
        rotateBoneWorld(bone, _q)
      })
    })
  }

  muzzleWorld(out: THREE.Vector3) {
    if (!this.gun) return this.headWorld(out)
    this.gun.updateMatrixWorld(true)
    return out.set(0, 0.06, this.gunLen).applyMatrix4(this.gun.matrixWorld)
  }

  gunDirWorld(out: THREE.Vector3) {
    if (!this.gun) return out.set(0, 0, 1).applyQuaternion(this.root.quaternion)
    return out.set(0, 0, 1).applyQuaternion(this.gun.getWorldQuaternion(_q))
  }

  headWorld(out: THREE.Vector3) {
    if (this.bones.head) return this.bones.head.getWorldPosition(out).add(_b.set(0, 0.08, 0))
    return out.copy(this.root.position).add(_b.set(0, 1.65, 0))
  }

  chestWorld(out: THREE.Vector3) {
    if (this.bones.spine2) return this.bones.spine2.getWorldPosition(out)
    return out.copy(this.root.position).add(_b.set(0, 1.3, 0))
  }

  /** Ray against a capsule body and a head sphere. Returns distance and whether it was the head. */
  rayHit(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { t: number; head: boolean } | null {
    if (!this.alive) return null
    const head = this.headWorld(new THREE.Vector3())
    const th = raySphere(origin, dir, head, 0.15)
    const top = this.bones.neck ? this.bones.neck.getWorldPosition(new THREE.Vector3()) : head.clone().add(_b.set(0, -0.25, 0))
    const bottom = this.root.position.clone().add(_b.set(0, 0.2, 0))
    if (this.bones.hips) { const hy = this.bones.hips.getWorldPosition(new THREE.Vector3()); bottom.x = hy.x; bottom.z = hy.z; bottom.y = Math.min(bottom.y, hy.y - 0.6) }
    const tb = rayCapsule(origin, dir, bottom, top, 0.27)
    let best: { t: number; head: boolean } | null = null
    if (th !== null && th < maxDist) best = { t: th, head: true }
    if (tb !== null && tb < maxDist && (!best || tb < best.t - 0.05)) best = { t: tb, head: false }
    return best
  }

  dispose() {
    this.root.removeFromParent()
    this.mixer.stopAllAction()
    for (const m of this.materials) m.dispose()
  }
}

export function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z
  const b = ox * d.x + oy * d.y + oz * d.z
  const cc = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - cc
  if (disc < 0) return null
  const t = -b - Math.sqrt(disc)
  return t >= 0 ? t : null
}

/** Ray vs capsule (segment a-b, radius r): approximate via closest approach of the ray to the segment. */
export function rayCapsule(o: THREE.Vector3, d: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): number | null {
  const u = d, v = new THREE.Vector3().subVectors(b, a), w = new THREE.Vector3().subVectors(o, a)
  const A = u.dot(u), B = u.dot(v), C = v.dot(v), D = u.dot(w), E = v.dot(w)
  const den = A * C - B * B
  let sc: number, tc: number
  if (den < 1e-6) { sc = 0; tc = B > C ? D / B : E / C }
  else { sc = (B * E - C * D) / den; tc = (A * E - B * D) / den }
  tc = Math.max(0, Math.min(1, tc))
  // recompute sc for clamped tc
  sc = Math.max(0, (tc * B - D) / A)
  const p = new THREE.Vector3().copy(o).addScaledVector(u, sc)
  const q = new THREE.Vector3().copy(a).addScaledVector(v, tc)
  const dist = p.distanceTo(q)
  if (dist > r) return null
  return Math.max(0, sc - Math.sqrt(r * r - dist * dist))
}
