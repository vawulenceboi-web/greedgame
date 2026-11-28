import * as THREE from 'three'
import { loadTexture } from './assets'

function tex(draw: (g: CanvasRenderingContext2D) => void, w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Muzzle flash flipbook (6x6 grid, real frames in columns 0/2/4): each shot shows a random frame. */
const flashSheet = loadTexture('fx/muzzle-flash-sheet.webp')
flashSheet.wrapS = flashSheet.wrapT = THREE.ClampToEdgeWrapping
flashSheet.colorSpace = THREE.SRGBColorSpace
export function muzzleFlashTexture() { const t = flashSheet.clone(); t.repeat.set(1 / 6, 1 / 6); return t }
export function randomFlashFrame(t: THREE.Texture) {
  const col = [0, 2, 4][Math.floor(Math.random() * 3)], row = Math.floor(Math.random() * 5)
  t.offset.set(col / 6, 1 - (row + 1) / 6)
}
function realTex(path: string) { const t = loadTexture(path); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.SRGBColorSpace; return t }

interface Particle { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number; grav: number; spin: number; grow: number }

/** Muzzle flashes, tracers, blood, sparks and flying banknotes, all pooled. */
export class FX {
  private parts: Particle[] = []
  private spritePool: THREE.Sprite[] = []
  private tracers: { line: THREE.Line; life: number }[] = []
  private flashLights: THREE.PointLight[] = []
  private flashSprites: THREE.Sprite[] = []
  private li = 0
  private bloodTex: THREE.Texture
  private sprayTex: THREE.Texture
  private poolTex: THREE.Texture
  private flashTexs: THREE.Texture[] = []
  private sparkTex: THREE.Texture
  private billTex: THREE.Texture
  private tracerMat = new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  private bloodPool: THREE.Mesh[] = []
  private poolMat: THREE.MeshStandardMaterial
  private poolGeo = new THREE.PlaneGeometry(1, 1)

  constructor(private scene: THREE.Scene) {
    this.bloodTex = tex((g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(120,8,6,1)'); r.addColorStop(0.6, 'rgba(80,4,3,0.8)'); r.addColorStop(1, 'rgba(40,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
    // real hand-painted splats (raydev, CC BY): sprays fly, pools stay
    this.sprayTex = realTex('fx/blood1.webp')
    this.poolTex = realTex('fx/blood2.webp')
    this.sparkTex = tex((g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(0.3, 'rgba(255,190,90,0.8)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
    this.billTex = tex((g) => { g.fillStyle = '#6f8c62'; g.fillRect(0, 0, 64, 30); g.strokeStyle = '#2f4429'; g.lineWidth = 2; g.strokeRect(2, 2, 60, 26); g.fillStyle = '#23331f'; g.font = 'bold 12px Georgia'; g.fillText('100', 6, 14); g.beginPath(); g.arc(32, 15, 8, 0, 7); g.fill() }, 64, 30)
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffb860, 0, 9, 2)
      scene.add(l); this.flashLights.push(l)
      const ft = muzzleFlashTexture(); this.flashTexs.push(ft)
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
      s.visible = false; scene.add(s); this.flashSprites.push(s)
    }
    this.poolMat = new THREE.MeshStandardMaterial({ map: this.poolTex, color: 0xb0b0b0, transparent: true, depthWrite: false, roughness: 0.2, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 })
  }

  muzzle(pos: THREE.Vector3, big = 1) {
    const i = this.li++ % this.flashLights.length
    const l = this.flashLights[i]
    l.position.copy(pos); l.intensity = 30 * big
    const s = this.flashSprites[i]
    s.position.copy(pos); s.visible = true; s.scale.setScalar(0.55 * big * (0.8 + Math.random() * 0.4))
    s.material.rotation = Math.random() * 6
    randomFlashFrame(this.flashTexs[i])
    s.userData.life = 0.05
  }

  private tracerPool: { line: THREE.Line; life: number }[] = []
  tracer(a: THREE.Vector3, b: THREE.Vector3) {
    let t = this.tracerPool.pop()
    if (!t) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
      t = { line: new THREE.Line(g, this.tracerMat.clone()), life: 0 }
      t.line.frustumCulled = false
      this.scene.add(t.line)
    }
    const pos = t.line.geometry.attributes.position as THREE.BufferAttribute
    const s = this._t.copy(a).lerp(b, 0.05)
    pos.setXYZ(0, s.x, s.y, s.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true
    t.line.visible = true; t.life = 0.06
    this.tracers.push(t)
  }
  private _t = new THREE.Vector3()

  private spawn(map: THREE.Texture, pos: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grav: number, additive = false, grow = 0) {
    let s = this.spritePool.pop()
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); this.scene.add(s) }
    const mat = s.material
    if (mat.map !== map) { mat.map = map }
    const blend = additive ? THREE.AdditiveBlending : THREE.NormalBlending
    if (mat.blending !== blend) { mat.blending = blend; mat.needsUpdate = true }
    mat.rotation = 0; mat.opacity = 1
    s.visible = true
    s.position.copy(pos); s.scale.set(size, map === this.billTex ? size * 0.47 : size, 1)
    this.parts.push({ s, v, life, max: life, grav, spin: (Math.random() - 0.5) * 8, grow })
  }

  blood(pos: THREE.Vector3, dir: THREE.Vector3, amount = 1) {
    for (let i = 0; i < 6 * amount; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2).addScaledVector(dir, 2.5)
      this.spawn(Math.random() < 0.5 ? this.sprayTex : this.poolTex, pos, v, 0.1 + Math.random() * 0.16, 0.5 + Math.random() * 0.3, 9)
    }
    // the burst where the round goes in
    this.spawn(this.poolTex, pos, new THREE.Vector3(0, 0.3, 0), 0.5 * amount, 0.3, 0, false, 2.4)
    this.spawn(this.sprayTex, pos, dir.clone().multiplyScalar(1.2), 0.4 * amount, 0.35, 2, false, 1.6)
  }

  bloodPoolAt(pos: THREE.Vector3, size = 1.6) {
    const m = new THREE.Mesh(this.poolGeo, this.poolMat)
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6
    m.position.set(pos.x, 0.025, pos.z)
    m.scale.setScalar(0.2 * size)
    m.userData.size = size
    m.userData.grow = 0.2
    this.scene.add(m)
    this.bloodPool.push(m)
    if (this.bloodPool.length > 30) { const o = this.bloodPool.shift()!; o.removeFromParent() }
  }

  sparks(pos: THREE.Vector3, normal?: THREE.Vector3) {
    for (let i = 0; i < 5; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4)
      if (normal) v.addScaledVector(normal, 3)
      this.spawn(this.sparkTex, pos, v, 0.08, 0.25 + Math.random() * 0.2, 9, true)
    }
    this.spawn(this.sparkTex, pos, new THREE.Vector3(), 0.3, 0.06, 0, true)
  }

  bills(pos: THREE.Vector3, n = 6) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3)
      this.spawn(this.billTex, pos.clone().add(new THREE.Vector3(0, 0.4, 0)), v, 0.22, 2.2 + Math.random(), 1.6)
    }
  }

  /** Spawn one of everything far below the map, so the first real shot never builds a shader. */
  warm() {
    const p = new THREE.Vector3(0, -50, 0), d = new THREE.Vector3(0, 1, 0)
    this.blood(p, d, 0.3); this.sparks(p, d); this.bills(p, 1); this.tracer(p, p.clone().add(d)); this.bloodPoolAt(p, 0.5); this.muzzle(p, 0.1)
  }

  update(dt: number) {
    for (let i = 0; i < this.flashLights.length; i++) {
      const l = this.flashLights[i]
      l.intensity = Math.max(0, l.intensity - dt * 600)
      const s = this.flashSprites[i]
      if (s.visible) { s.userData.life -= dt; if (s.userData.life <= 0) s.visible = false }
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]
      t.life -= dt
      ;(t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / 0.06)
      if (t.life <= 0) { t.line.visible = false; this.tracers.splice(i, 1); this.tracerPool.push(t) }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]
      p.life -= dt
      p.v.y -= p.grav * dt
      if (p.s.material.map === this.billTex) { p.v.multiplyScalar(1 - dt * 1.5); p.v.x += Math.sin(p.life * 5) * dt * 2 }
      p.s.position.addScaledVector(p.v, dt)
      if (p.s.position.y < 0.03) { p.s.position.y = 0.03; p.v.set(0, 0, 0) }
      p.s.material.rotation += p.spin * dt
      if (p.grow) p.s.scale.multiplyScalar(1 + p.grow * dt)
      p.s.material.opacity = Math.min(1, p.life / p.max * 2)
      if (p.life <= 0) { p.s.visible = false; this.parts.splice(i, 1); this.spritePool.push(p.s) }
    }
    for (const m of this.bloodPool) if (m.userData.grow > 0) { const t = Math.min(1, m.userData.grow + dt * 0.8); m.scale.setScalar(t * m.userData.size); m.userData.grow = t >= 1 ? 0 : t }
  }
}
