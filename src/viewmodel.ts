import * as THREE from 'three'
import { muzzleFlashTexture, randomFlashFrame } from './fx'
import { loadGLB } from './assets'

type VMAction = 'idle' | 'walk' | 'run' | 'shoot' | 'reload' | 'draw' | 'inspect'
const CLIPS: Record<VMAction, string> = {
  idle: 'Armature|Arms_FPS_Anim_Idle', walk: 'Armature|Arms_FPS_Anim_Walk', run: 'Armature|Arms_FPS_Anim_Run',
  shoot: 'Armature|Arms_FPS_Anim_Shoot', reload: 'Armature|Arms_FPS_Anim_Reload_Fast', draw: 'Armature|Arms_FPS_Anim_Draw', inspect: 'Armature|Arms_FPS_Anim_rifle_inspect',
}

/**
 * The player's gloved arms and rifle ("Animated FPS hands" by Cransh, CC BY), drawn in their
 * own pass over the world with a cleared depth buffer, so the gun never sinks into a wall.
 */
export class Viewmodel {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.01, 20)
  root = new THREE.Group()
  model!: THREE.Object3D
  mixer!: THREE.AnimationMixer
  actions = new Map<VMAction, THREE.AnimationAction>()
  current: VMAction = 'idle'
  busyUntil = 0
  time = 0
  /** Fit, found by eye on the rig: hip pose, and down the holo sight. */
  offset = new THREE.Vector3(0.03, -0.062, 0.004)
  rot = new THREE.Euler(0.02, 3.18, 0)
  adsOffset = new THREE.Vector3(-0.0224, -0.0454, 0)
  adsRot = new THREE.Euler(0, Math.PI, 0)
  scale = 0.2
  /** Where the muzzle sits in camera space, hip and aimed. */
  hipMuzzle = new THREE.Vector3(0.115, -0.085, -0.62)
  adsMuzzle = new THREE.Vector3(0.0, -0.05, -0.7)
  sway = new THREE.Vector2()
  bob = 0
  kick = 0
  aim = 0
  lowered = 0
  flash: THREE.PointLight
  muzzleLocal = new THREE.Vector3(0, -0.05, -0.8)
  private muzzleSprite!: THREE.Sprite
  private flashTex!: THREE.Texture

  constructor() {
    this.scene.add(this.camera)
    this.camera.add(this.root)
    const hemi = new THREE.HemisphereLight(0x8a96b8, 0x2a1d14, 1.4)
    const key = new THREE.DirectionalLight(0xffd2a0, 1.2)
    key.position.set(1, 2, 1)
    this.flash = new THREE.PointLight(0xffb860, 0, 3, 2)
    this.scene.add(hemi, key)
    this.camera.add(this.flash)
  }

  async load() {
    const src = await loadGLB('fps/rifle_arms.glb')
    this.model = src
    this.model.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.frustumCulled = false
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const s = mat as THREE.MeshStandardMaterial
        if (s.isMeshStandardMaterial) { s.metalness = Math.min(s.metalness, 0.5); s.roughness = Math.max(s.roughness, 0.4) }
      }
    })
    this.root.add(this.model)
    // the rig ships with a silencer; this crew does not care about noise
    this.model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && /silencer/i.test(m.material.name)) m.visible = false })
    this.mixer = new THREE.AnimationMixer(this.model)
    const clips: THREE.AnimationClip[] = src.userData.animations ?? []
    for (const [k, name] of Object.entries(CLIPS) as [VMAction, string][]) {
      const c = clips.find((x) => x.name === name)
      if (c) this.actions.set(k, this.mixer.clipAction(c))
    }
    const tex = muzzleFlashTexture()
    this.flashTex = tex
    this.muzzleSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }))
    this.muzzleSprite.visible = false
    this.muzzleSprite.scale.setScalar(0.22)
    this.camera.add(this.muzzleSprite)
    this.play('idle')
  }

  play(a: VMAction, fade = 0.15, once = false, timeScale = 1) {
    const next = this.actions.get(a)
    if (!next) return
    if (a === this.current && !once) return
    const prev = this.actions.get(this.current)
    next.reset()
    next.timeScale = timeScale
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
    next.clampWhenFinished = once
    next.setEffectiveWeight(1)
    next.play()
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false)
    this.current = a
    if (once) this.busyUntil = this.time + next.getClip().duration / timeScale - fade
  }

  get busy() { return this.time < this.busyUntil }

  fire() {
    this.play('shoot', 0.03, true, 1)
    this.kick = 1
    this.flash.intensity = 6
    this.muzzleSprite.visible = true
    this.muzzleSprite.material.rotation = Math.random() * 6
    randomFlashFrame(this.flashTex)
    this.muzzleSprite.position.lerpVectors(this.hipMuzzle, this.adsMuzzle, this.aim)
  }

  reload(secs: number) {
    const c = this.actions.get('reload')
    this.play('reload', 0.1, true, c ? c.getClip().duration / secs : 1)
  }

  draw() { this.play('draw', 0.05, true) }

  update(dt: number, state: { moving: boolean; sprint: boolean; aiming: boolean; lookDX: number; lookDY: number }) {
    this.time += dt
    if (!this.busy) this.play(state.sprint ? 'run' : state.moving && !state.aiming ? 'walk' : 'idle', 0.2)
    this.mixer.update(dt)
    this.aim += ((state.aiming ? 1 : 0) - this.aim) * Math.min(1, dt * 12)
    this.sway.x += (-state.lookDX * 0.0006 - this.sway.x) * Math.min(1, dt * 8)
    this.sway.y += (state.lookDY * 0.0006 - this.sway.y) * Math.min(1, dt * 8)
    this.kick = Math.max(0, this.kick - dt * 14)
    if (state.moving) this.bob += dt * (state.sprint ? 13 : 8)
    const bobAmt = state.moving ? (state.sprint ? 0.018 : 0.008) * (1 - this.aim * 0.8) : 0
    const a = this.aim
    const lower = this.lowered
    this.root.position.set(
      THREE.MathUtils.lerp(this.offset.x, this.adsOffset.x, a) + this.sway.x + Math.sin(this.bob) * bobAmt,
      THREE.MathUtils.lerp(this.offset.y, this.adsOffset.y, a) + this.sway.y * (1 - a * 0.7) + Math.abs(Math.cos(this.bob)) * bobAmt - lower * 0.12,
      THREE.MathUtils.lerp(this.offset.z, this.adsOffset.z, a) + this.kick * (0.035 - a * 0.02),
    )
    this.root.rotation.set(THREE.MathUtils.lerp(this.rot.x, this.adsRot.x, a) + this.kick * 0.04 * (1 - a * 0.6) - lower * 0.6, THREE.MathUtils.lerp(this.rot.y, this.adsRot.y, a), 0)
    this.root.scale.setScalar(this.scale)
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 120)
    if (this.muzzleSprite.visible && this.flash.intensity < 1) this.muzzleSprite.visible = false
  }

  warm(renderer: THREE.WebGLRenderer) {
    const hidden: THREE.Object3D[] = []
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
    renderer.compile(this.scene, this.camera)
    for (const o of hidden) o.visible = false
  }

  render(renderer: THREE.WebGLRenderer, aspect: number) {
    if (Math.abs(this.camera.aspect - aspect) > 1e-3) { this.camera.aspect = aspect; this.camera.fov = aspect < 1 ? 80 : 58; this.camera.updateProjectionMatrix() }
    const auto = renderer.autoClear
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = auto
  }

  /** The muzzle in the world: camera space shared by both cameras, through the world camera. */
  muzzleWorld(worldCam: THREE.Camera, out: THREE.Vector3) {
    return out.lerpVectors(this.hipMuzzle, this.adsMuzzle, this.aim).applyMatrix4(worldCam.matrixWorld)
  }
}
