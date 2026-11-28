import * as THREE from 'three'

function tex(draw: (g: CanvasRenderingContext2D) => void, w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Particle { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number; grav: number; spin: number; grow: number }

/** Muzzle flashes, tracers, blood, sparks and flying banknotes, all pooled. */
export class FX {
  private parts: Particle[] = []
  private tracers: { line: THREE.Line; life: number }[] = []
  private flashLights: THREE.PointLight[] = []
  private flashSprites: THREE.Sprite[] = []
  private li = 0
  private bloodTex: THREE.Texture
  private sparkTex: THREE.Texture
  private billTex: THREE.Texture
  private flashTex: THREE.Texture
  private tracerMat = new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  private bloodPool: THREE.Mesh[] = []
  private poolMat: THREE.MeshStandardMaterial

  constructor(private scene: THREE.Scene) {
    this.bloodTex = tex((g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(120,8,6,1)'); r.addColorStop(0.6, 'rgba(80,4,3,0.8)'); r.addColorStop(1, 'rgba(40,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
    this.sparkTex = tex((g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(0.3, 'rgba(255,190,90,0.8)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
    this.flashTex = tex((g) => {
      g.translate(32, 32)
      for (let i = 0; i < 7; i++) { g.rotate(Math.PI * 2 / 7); const r = g.createLinearGradient(0, 0, 30, 0); r.addColorStop(0, 'rgba(255,245,200,1)'); r.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(0, -4); g.lineTo(30, 0); g.lineTo(0, 4); g.fill() }
      const c = g.createRadialGradient(0, 0, 0, 0, 0, 14); c.addColorStop(0, 'rgba(255,255,240,1)'); c.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = c; g.fillRect(-16, -16, 32, 32)
    })
    this.billTex = tex((g) => { g.fillStyle = '#6f8c62'; g.fillRect(0, 0, 64, 30); g.strokeStyle = '#2f4429'; g.lineWidth = 2; g.strokeRect(2, 2, 60, 26); g.fillStyle = '#23331f'; g.font = 'bold 12px Georgia'; g.fillText('100', 6, 14); g.beginPath(); g.arc(32, 15, 8, 0, 7); g.fill() }, 64, 30)
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffb860, 0, 9, 2)
      scene.add(l); this.flashLights.push(l)
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
      s.visible = false; scene.add(s); this.flashSprites.push(s)
    }
    this.poolMat = new THREE.MeshStandardMaterial({ map: this.bloodTex, transparent: true, depthWrite: false, roughness: 0.2, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 })
  }

  muzzle(pos: THREE.Vector3, big = 1) {
    const i = this.li++ % this.flashLights.length
    const l = this.flashLights[i]
    l.position.copy(pos); l.intensity = 30 * big
    const s = this.flashSprites[i]
    s.position.copy(pos); s.visible = true; s.scale.setScalar(0.55 * big * (0.8 + Math.random() * 0.4))
    s.material.rotation = Math.random() * 6
    s.userData.life = 0.05
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3) {
    const g = new THREE.BufferGeometry().setFromPoints([a.clone().lerp(b, 0.05), b])
    const line = new THREE.Line(g, this.tracerMat.clone())
    this.scene.add(line)
    this.tracers.push({ line, life: 0.06 })
  }

  private spawn(map: THREE.Texture, pos: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grav: number, additive = false, grow = 0) {
    const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending })
    const s = new THREE.Sprite(mat)
    s.position.copy(pos); s.scale.set(size, map === this.billTex ? size * 0.47 : size, 1)
    this.scene.add(s)
    this.parts.push({ s, v, life, max: life, grav, spin: (Math.random() - 0.5) * 8, grow })
  }

  blood(pos: THREE.Vector3, dir: THREE.Vector3, amount = 1) {
    for (let i = 0; i < 6 * amount; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2).addScaledVector(dir, 2.5)
      this.spawn(this.bloodTex, pos, v, 0.12 + Math.random() * 0.18, 0.5 + Math.random() * 0.3, 9)
    }
    this.spawn(this.bloodTex, pos, new THREE.Vector3(0, 0.3, 0), 0.35 * amount, 0.25, 0, false, 2)
  }

  bloodPoolAt(pos: THREE.Vector3, size = 1.6) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 16), this.poolMat)
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6
    m.position.set(pos.x, 0.025, pos.z)
    m.scale.setScalar(0.2)
    m.userData.grow = 1
    this.scene.add(m)
    this.bloodPool.push(m)
    if (this.bloodPool.length > 30) { const o = this.bloodPool.shift()!; o.removeFromParent(); o.geometry.dispose() }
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
      if (t.life <= 0) { t.line.removeFromParent(); t.line.geometry.dispose(); (t.line.material as THREE.Material).dispose(); this.tracers.splice(i, 1) }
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
      if (p.life <= 0) { p.s.removeFromParent(); p.s.material.dispose(); this.parts.splice(i, 1) }
    }
    for (const m of this.bloodPool) if (m.userData.grow > 0) { const s = Math.min(1, m.scale.x + dt * 0.8); m.scale.setScalar(s); if (s >= 1) m.userData.grow = 0 }
  }
}
