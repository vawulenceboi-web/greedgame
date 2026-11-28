import * as THREE from 'three'
import { loadGLB, loadTexture } from './assets'

export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; h: number }
export interface Circle { x: number; z: number; r: number; h: number }

export const BUNKER_Z = -86
export const BOUNDS = { minX: -58, maxX: 58, minZ: -99, maxZ: 86 }
export const POINTS = {
  start: new THREE.Vector3(0, 0, 72),
  bunker: new THREE.Vector3(0, 0, -76.6),
  vaultInside: new THREE.Vector3(0, 0, -88),
  van: new THREE.Vector3(-49, 0, 0),
  lineup: new THREE.Vector3(0, 0, 60),
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function rand(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

export class World {
  scene = new THREE.Scene()
  boxes: Box[] = []
  circles: Circle[] = []
  fires: { light: THREE.PointLight; flames: THREE.Sprite[]; base: number; pos: THREE.Vector3 }[] = []
  doorsStarted = false
  vaultOpen = 0
  money = new THREE.Group()
  van?: THREE.Object3D
  moon!: THREE.DirectionalLight
  ash!: THREE.Points
  flameTex!: THREE.Texture
  explosionTex!: THREE.Texture
  burstTex!: THREE.Texture
  explosives: { pos: THREE.Vector3; obj: THREE.Object3D; circle: Circle; alive: boolean }[] = []
  flashers: { light: THREE.PointLight; bars: THREE.Mesh[]; phase: number }[] = []
  lamps: { light: THREE.SpotLight | null; bulb: THREE.Mesh; flicker: boolean; base: number }[] = []
  groundFog: THREE.Sprite[] = []
  neon: { mat: THREE.MeshStandardMaterial; flicker: boolean }[] = []
  smokeTex!: THREE.Texture
  bunkerDoorBox!: Box
  time = 0

  async build(onStep?: () => void) {
    const s = this.scene
    s.background = new THREE.Color(0x1b2230)
    s.fog = new THREE.FogExp2(0x2a3242, 0.0115)
    this.sky()
    this.lights()
    this.ground()
    this.flameTex = loadTexture('fx/flame-sprite.webp')
    this.smokeTex = loadTexture('fx/smoke.webp')
    this.flameTex.wrapS = this.flameTex.wrapT = this.smokeTex.wrapS = this.smokeTex.wrapT = THREE.ClampToEdgeWrapping
    this.flameTex.colorSpace = this.smokeTex.colorSpace = THREE.SRGBColorSpace
    this.explosionTex = loadTexture('fx/explosion-flipbook.webp')
    this.explosionTex.wrapS = this.explosionTex.wrapT = THREE.ClampToEdgeWrapping
    this.explosionTex.colorSpace = THREE.SRGBColorSpace
    this.burstTex = loadTexture('fx/fireburst-sprite.webp')
    this.burstTex.colorSpace = THREE.SRGBColorSpace
    if (false) canvasTex(64, 128, (g) => {
      const grd = g.createRadialGradient(32, 92, 2, 32, 80, 60)
      grd.addColorStop(0, 'rgba(255,240,190,1)'); grd.addColorStop(0.25, 'rgba(255,160,50,0.95)'); grd.addColorStop(0.6, 'rgba(200,60,10,0.5)'); grd.addColorStop(1, 'rgba(80,10,0,0)')
      g.fillStyle = grd; g.beginPath(); g.ellipse(32, 78, 26, 50, 0, 0, Math.PI * 2); g.fill()
    })
    if (false) canvasTex(64, 64, (g) => {
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32)
      grd.addColorStop(0, 'rgba(40,38,36,0.55)'); grd.addColorStop(1, 'rgba(20,20,20,0)')
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64)
    })
    onStep?.()
    await Promise.all([this.buildings(), this.bunker(), this.props(), this.plazaBuildings()])
    onStep?.()
    this.skyline()
    this.dressing()
    this.ashParticles()
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffa040, 0, 26, 1.6); this.scene.add(l); this.blastLights.push(l) }
    this.edges()
  }

  private sky() {
    const geo = new THREE.SphereGeometry(400, 32, 16)
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          float y = vP.y;
          vec3 top = vec3(0.02,0.03,0.06);
          vec3 mid = vec3(0.07,0.07,0.1);
          vec3 glow = vec3(0.55,0.2,0.06);
          float burn = smoothstep(0.35, -0.02, y) * (0.55 + 0.45*sin(atan(vP.x, vP.z)*3.0));
          vec3 c = mix(mid, top, smoothstep(0.0, 0.6, y));
          c += glow * burn * 0.6;
          // stars through smoke
          vec2 sp = floor(vP.xz / (y+1.2) * 300.0);
          float st = step(0.997, h(sp)) * smoothstep(0.25, 0.8, y);
          c += vec3(st*0.6);
          gl_FragColor = vec4(c,1.);
        }`,
    })
    const sky = new THREE.Mesh(geo, mat)
    sky.renderOrder = -1
    this.scene.add(sky)
    // the moon
    const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xd9e2ff, fog: false }))
    moon.position.set(-150, 180, -260)
    moon.lookAt(0, 0, 0)
    this.scene.add(moon)
  }

  private lights() {
    const hemi = new THREE.HemisphereLight(0x9fb2dc, 0x3a2e26, 1.35)
    this.scene.add(hemi)
    const moon = new THREE.DirectionalLight(0xb7c6f0, 2.1)
    moon.position.set(-30, 60, -40)
    moon.castShadow = true
    moon.shadow.mapSize.set(2048, 2048)
    const sc = moon.shadow.camera
    sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 160
    moon.shadow.bias = -0.0006
    moon.shadow.normalBias = 0.04
    this.scene.add(moon, moon.target)
    this.moon = moon
  }

  followShadow(p: THREE.Vector3) {
    this.moon.position.set(p.x - 30, 60, p.z - 40)
    this.moon.target.position.set(p.x, 0, p.z)
  }

  private ground() {
    const asphalt = loadTexture('tex/asphalt_02_diff.jpg', 1)
    const asphaltN = loadTexture('tex/asphalt_02_nor_gl.jpg', 1)
    asphalt.colorSpace = THREE.SRGBColorSpace
    const concrete = loadTexture('tex/concrete_pavement_diff.jpg', 1)
    const concreteN = loadTexture('tex/concrete_pavement_nor_gl.jpg', 1)
    concrete.colorSpace = THREE.SRGBColorSpace
    const plaza = loadTexture('tex/rough_concrete_diff.jpg', 1)
    plaza.colorSpace = THREE.SRGBColorSpace

    const mk = (tex: THREE.Texture, nor: THREE.Texture | null, w: number, d: number, rep: number, color = 0xffffff) => {
      const t = tex.clone(); t.repeat.set(w / rep, d / rep); t.needsUpdate = true
      let n: THREE.Texture | null = null
      if (nor) { n = nor.clone(); n.repeat.copy(t.repeat); n.needsUpdate = true }
      return new THREE.MeshStandardMaterial({ map: t, normalMap: n, color, roughness: 0.92, metalness: 0 })
    }
    // base: dirt lots
    const base = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mk(plaza, null, 260, 260, 6, 0x5d5853))
    base.rotation.x = -Math.PI / 2
    base.receiveShadow = true
    this.scene.add(base)
    // roads
    const roadMat = mk(asphalt, asphaltN, 18, 190, 6, 0x9a9a9a)
    const avenue = new THREE.Mesh(new THREE.PlaneGeometry(18, 190), roadMat)
    avenue.rotation.x = -Math.PI / 2; avenue.position.set(0, 0.01, -5); avenue.receiveShadow = true
    const crossMat = mk(asphalt, asphaltN, 120, 18, 6, 0x9a9a9a)
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(120, 18), crossMat)
    cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.012, 0); cross.receiveShadow = true
    this.scene.add(avenue, cross)
    // lane markings
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xc9c2a8, roughness: 0.8 })
    const dashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.18, 3), lineMat, 60)
    let i = 0
    const dm = new THREE.Matrix4()
    for (let z = -95; z < 85; z += 7) {
      if (Math.abs(z) < 10) continue
      dm.makeRotationX(-Math.PI / 2).setPosition(0, 0.02, z); dashes.setMatrixAt(i++, dm)
    }
    for (let x = -58; x < 58; x += 7) {
      if (Math.abs(x) < 10 || i >= 60) continue
      dm.makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).setPosition(x, 0.021, 0); dashes.setMatrixAt(i++, dm)
    }
    dashes.count = i
    dashes.receiveShadow = true
    this.scene.add(dashes)
    // sidewalks (raised curbs)
    const swMat = mk(concrete, concreteN, 4, 4, 4, 0xa8a39a)
    const sw = (cx: number, cz: number, w: number, d: number) => {
      const m = swMat.clone(); (m.map as THREE.Texture) = concrete.clone(); m.map!.repeat.set(w / 3, d / 3); m.map!.needsUpdate = true
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), m)
      mesh.position.set(cx, 0.08, cz); mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    // four corner blocks of sidewalk
    for (const sx of [-1, 1]) {
      sw(sx * 11, 47.5, 4, 75)
      sw(sx * 11, -52, 4, 78)
      sw(sx * 34.5, 11, 43, 4)
      sw(sx * 34.5, -11, 43, 4)
    }
    // north plaza
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(64, 30), mk(plaza, null, 64, 30, 5, 0x8b8680))
    pl.rotation.x = -Math.PI / 2; pl.position.set(0, 0.015, -82); pl.receiveShadow = true
    this.scene.add(pl)
  }

  private place(obj: THREE.Object3D, targetSize: number, axis: 'x' | 'y' | 'z' | 'max', x: number, z: number, rotY: number, y = 0, maxH = Infinity) {
    obj.rotation.set(0, 0, 0); obj.position.set(0, 0, 0); obj.scale.setScalar(1)
    obj.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(obj)
    const size = box.getSize(new THREE.Vector3())
    const ref = axis === 'max' ? Math.max(size.x, size.z) : size[axis]
    const k = Math.min(targetSize / ref, maxH / size.y)
    obj.scale.setScalar(k)
    const center = box.getCenter(new THREE.Vector3()).multiplyScalar(k)
    const pivot = new THREE.Group()
    obj.position.set(-center.x, -box.min.y * k + y, -center.z)
    pivot.add(obj)
    pivot.rotation.y = rotY
    pivot.position.set(x, 0, z)
    this.scene.add(pivot)
    const w = size.x * k, d = size.z * k
    const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY))
    return { pivot, w: w * c + d * s, d: w * s + d * c, h: size.y * k }
  }

  private shade(obj: THREE.Object3D, opts: { cast?: boolean; receive?: boolean; darken?: number; burnt?: boolean; tint?: THREE.Color } = {}) {
    obj.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = opts.cast ?? true
      m.receiveShadow = opts.receive ?? true
      if (opts.darken !== undefined || opts.burnt || opts.tint) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        const next = mats.map((mm) => {
          const c = (mm as THREE.MeshStandardMaterial).clone()
          if (c.color) c.color.multiplyScalar(opts.darken ?? 1)
          if (opts.tint && c.color) c.color.multiply(opts.tint)
          if (opts.burnt && c.color) { c.color.lerp(new THREE.Color(0x1a1512), 0.55); c.roughness = 0.95; c.metalness = 0.2 }
          return c
        })
        m.material = Array.isArray(m.material) ? next : next[0]
      }
    })
  }

  private async buildings() {
    const models = ['office_block', 'oldbuilding', 'office_midrise', 'abandoned_block', 'marina_tower', 'soviet', 'apapa_hall', 'towerblock', 'office_stone', 'ruin']
    const srcs = await Promise.all(models.map((m) => loadGLB(`buildings/${m}.glb`)))
    // rows: [side, z start, z end]; facades face the avenue
    const rows: { x0: number; dir: number; z0: number; z1: number }[] = [
      { x0: 13.2, dir: 1, z0: 14, z1: 84 },
      { x0: 13.2, dir: 1, z0: -60, z1: -14 },
      { x0: -13.2, dir: -1, z0: 14, z1: 84 },
      { x0: -13.2, dir: -1, z0: -60, z1: -14 },
    ]
    const widths = [17, 14, 15, 13, 20, 22, 22, 13, 16, 16]
    const depths = [16, 14, 16, 13, 18, 14, 20, 13, 16, 14]
    let k = 0
    for (const row of rows) {
      let z = row.z0
      while (z < row.z1 - 8) {
        const idx = k++ % models.length
        const w = Math.min(widths[idx], row.z1 - z)
        const obj = srcs[idx].clone(true)
        // Face the street: models' fronts are +z, turn them to face the avenue.
        const rot = row.dir > 0 ? -Math.PI / 2 : Math.PI / 2
        const res = this.place(obj, w, 'max', 0, 0, rot, 0, 38)
        const d = Math.min(res.d, depths[idx] + 6)
        res.pivot.position.set(row.x0 + row.dir * d / 2, 0, z + w / 2)
        this.shade(obj, { darken: 0.75, tint: this.buildingTint(k) })
        this.boxes.push({ minX: Math.min(row.x0, row.x0 + row.dir * d), maxX: Math.max(row.x0, row.x0 + row.dir * d), minZ: z, maxZ: z + w, h: res.h })
        this.storefront(row.x0 - row.dir * 0.06, z + w / 2, w - 0.6, row.dir > 0 ? -Math.PI / 2 : Math.PI / 2, k)
        z += w + 0.6
      }
    }
    // Cross-street rows (facing north/south), between x 14..56
    const crossRows = [{ z0: 13.2, dir: 1 }, { z0: -13.2, dir: -1 }]
    for (const row of crossRows) {
      for (const sx of [-1, 1]) {
        let x = 14
        while (x < 54) {
          const idx = k++ % models.length
          const w = Math.min(widths[idx], 56 - x)
          if (w < 8) break
          if (sx < 0 && x > 40 && row.dir < 0) { x += w; continue } // leave the van lot open on the west
          const obj = srcs[idx].clone(true)
          const rot = row.dir > 0 ? Math.PI : 0
          const res = this.place(obj, w, 'max', 0, 0, rot, 0, 30)
          const d = Math.min(res.d, 14)
          const cx = sx * (x + w / 2)
          if (x + w / 2 < 14) { x += w; continue }
          res.pivot.position.set(cx, 0, row.z0 + row.dir * d / 2)
          this.shade(obj, { darken: 0.75, tint: this.buildingTint(k) })
          this.storefront(cx, row.z0 - row.dir * 0.06, w - 0.6, row.dir > 0 ? Math.PI : 0, k)
          this.boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: Math.min(row.z0, row.z0 + row.dir * d), maxZ: Math.max(row.z0, row.z0 + row.dir * d), h: res.h })
          x += w + 0.6
        }
      }
    }
  }

  /** Real buildings boxing in the bunker plaza, so the last stand happens somewhere. */
  private async plazaBuildings() {
    const names = ['soviet', 'abandoned_block', 'oldbuilding', 'towerblock', 'ruin', 'office_stone']
    const srcs = await Promise.all(names.map((n) => loadGLB(`buildings/${n}.glb`)))
    const put = (i: number, w: number, cx: number, cz: number, rot: number, faceX: number, faceZ: number, maxH: number) => {
      const obj = srcs[i % srcs.length].clone(true)
      const res = this.place(obj, w, 'max', 0, 0, rot, 0, maxH)
      // push it back so its face sits on the plaza edge
      const x = cx + faceX * res.w / 2, z = cz + faceZ * res.d / 2
      res.pivot.position.set(x, 0, z)
      this.shade(obj, { darken: 0.8, tint: this.buildingTint(i + 40) })
      this.boxes.push({ minX: x - res.w / 2, maxX: x + res.w / 2, minZ: z - res.d / 2, maxZ: z + res.d / 2, h: res.h })
    }
    // east and west of the plaza, facing in
    put(0, 15, 20, -75, -Math.PI / 2, 1, 0, 34)
    put(1, 14, 20, -91, -Math.PI / 2, 1, 0, 30)
    put(2, 14, -20, -75, Math.PI / 2, -1, 0, 18)
    put(3, 13, -20, -91, Math.PI / 2, -1, 0, 40)
    // behind the bunker, facing the street
    put(4, 16, -22, -101, 0, 0, -1, 16)
    put(5, 18, 22, -101, 0, 0, -1, 30)
    put(0, 14, 0, -104, 0, 0, -1, 38)
  }

  private skyline() {
    // Distant towers with a few lit windows: the dead city on every horizon.
    const tex = canvasTex(128, 256, (g) => {
      g.fillStyle = '#15171b'; g.fillRect(0, 0, 128, 256)
      const r = rand(7)
      for (let y = 6; y < 250; y += 12) for (let x = 6; x < 124; x += 12) {
        const v = r()
        g.fillStyle = v > 0.93 ? '#e0a25a' : v > 0.88 ? '#7a6a52' : v > 0.4 ? '#1f2328' : '#0c0e11'
        g.fillRect(x, y, 7, 8)
      }
    })
    const r = rand(42)
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const ring: [number, number][] = []
    for (let x = -120; x <= 120; x += 16) { ring.push([x, -125]); ring.push([x, 120]) }
    for (let z = -110; z <= 110; z += 16) { ring.push([-90, z]); ring.push([90, z]) }
    const skyMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, color: 0x6a6f78, roughness: 1 })
    const towers = new THREE.InstancedMesh(geo, skyMat, ring.length)
    const tm = new THREE.Matrix4()
    ring.forEach(([x, z], i) => {
      const h = 18 + r() * 55
      tm.compose(new THREE.Vector3(x + (r() - 0.5) * 6, h / 2, z + (r() - 0.5) * 6), new THREE.Quaternion(), new THREE.Vector3(12 + r() * 6, h, 12 + r() * 6))
      towers.setMatrixAt(i, tm)
    })
    this.scene.add(towers)
    // Inner fill blocks behind building rows (keep the play space closed)
    const fill = (minX: number, maxX: number, minZ: number, maxZ: number) => {
      const h = 14 + r() * 20
      const m = new THREE.MeshStandardMaterial({ map: tex, color: 0x77746f, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 })
      m.map = tex.clone(); m.map.repeat.set((maxX - minX) / 12, h / 24); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.needsUpdate = true
      m.emissiveMap = m.map
      const b = new THREE.Mesh(geo, m)
      b.scale.set(maxX - minX, h, maxZ - minZ)
      b.position.set((minX + maxX) / 2, h / 2, (minZ + maxZ) / 2)
      b.castShadow = true; b.receiveShadow = true
      this.scene.add(b)
      this.boxes.push({ minX, maxX, minZ, maxZ, h })
    }
    fill(36, 60, 28, 90); fill(-60, -36, 28, 90)
    fill(36, 60, -66, -28); fill(-60, -36, -66, -28)
    fill(44, 62, -100, -66); fill(-62, -44, -100, -66)
    fill(-36, 36, -130, -118)
    fill(-12, 12, 86, 92)
    fill(58, 64, -14, 14)
  }

  private edges() {
    // invisible walls keep everyone inside
    const t = 2
    this.boxes.push({ minX: BOUNDS.minX - t, maxX: BOUNDS.minX, minZ: -200, maxZ: 200, h: 50 })
    this.boxes.push({ minX: BOUNDS.maxX, maxX: BOUNDS.maxX + t, minZ: -200, maxZ: 200, h: 50 })
    this.boxes.push({ minX: -200, maxX: 200, minZ: BOUNDS.minZ - t, maxZ: BOUNDS.minZ, h: 50 })
    this.boxes.push({ minX: -200, maxX: 200, minZ: BOUNDS.maxZ, maxZ: BOUNDS.maxZ + t, h: 50 })
  }

  private async bunker() {
    // "Military Style Building (with animations)" by TampaJoey (CC BY): walk-in, blast doors that open.
    const src = await loadGLB('bunker/bunker.glb')
    const b = src
    b.traverse((o) => {
      const m = o as THREE.Mesh
      if (/icosphere/i.test(o.name)) o.visible = false
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true }
    })
    const pivot = new THREE.Group()
    pivot.add(b)
    pivot.rotation.y = Math.PI
    pivot.position.set(0, 0, BUNKER_Z)
    this.scene.add(pivot)
    // doors: every take starts at its first key, held closed until the vault is cracked
    this.bunkerMixer = new THREE.AnimationMixer(b)
    const clips: THREE.AnimationClip[] = b.userData.animations ?? []
    for (const clip of clips) {
      const c = clip.clone()
      let t0 = Infinity
      for (const t of c.tracks) t0 = Math.min(t0, t.times[0])
      for (const t of c.tracks) t.shift(-t0)
      c.resetDuration()
      const act = this.bunkerMixer.clipAction(c)
      act.setLoop(THREE.LoopOnce, 1)
      act.clampWhenFinished = true
      if (/Blast_Doors|Garage_Door|Camera/i.test(c.name)) { act.play(); act.paused = !/Camera/i.test(c.name) }
      if (/Camera/i.test(c.name)) act.setLoop(THREE.LoopPingPong, Infinity)
      this.bunkerDoors.push(act)
    }
    this.bunkerMixer.update(0)
    // walls (world): the street face is at BUNKER_Z + 7.72, the back at BUNKER_Z - 8.66
    const front = BUNKER_Z + 7.75, back = BUNKER_Z - 8.7, half = 5.7, gap = 3.5
    const wall = (minX: number, maxX: number, minZ: number, maxZ: number) => this.boxes.push({ minX, maxX, minZ, maxZ, h: 6 })
    wall(-half - 0.3, -half, back, front)
    wall(half, half + 0.3, back, front)
    wall(-half, half, back - 0.3, back)
    wall(-half, -gap, front - 0.35, front)
    wall(gap, half, front - 0.35, front)
    this.bunkerDoorBox = { minX: -gap, maxX: gap, minZ: front - 0.35, maxZ: front, h: 4 }
    this.boxes.push(this.bunkerDoorBox)
    // inside: emergency red and a sick fluorescent hum
    const inner = new THREE.PointLight(0xff3020, 9, 16, 1.5)
    inner.position.set(0, 4.4, BUNKER_Z)
    this.scene.add(inner)
    this.fires.push({ light: inner, flames: [], base: 9, pos: inner.position.clone() })
    const tube = new THREE.PointLight(0xd8f0ff, 5, 12, 1.8)
    tube.position.set(0, 4.6, BUNKER_Z - 4)
    this.scene.add(tube)
    // hazard stripes at the door
    const stripes = canvasTex(256, 64, (g) => {
      g.fillStyle = '#d6a21f'; g.fillRect(0, 0, 256, 64)
      g.fillStyle = '#141414'
      for (let x = -64; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 80, 0); g.lineTo(x + 64, 0); g.fill() }
    })
    const st = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.2), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9 }))
    st.rotation.x = -Math.PI / 2; st.position.set(0, 0.2, front + 1.6)
    this.scene.add(st)
    // the money: "Cash Pile and Money Stacks" by 3D Crackhouse (CC BY)
    const cash = (await loadGLB('props/cashpile.glb')).clone(true)
    this.shade(cash)
    const res = this.place(cash, 2.2, 'max', 0, 0, 0.4)
    res.pivot.removeFromParent()
    this.money.add(res.pivot)
    this.money.position.copy(POINTS.vaultInside)
    this.scene.add(this.money)
    const glow = new THREE.PointLight(0x9bffb0, 3, 6, 2)
    glow.position.set(0, 2, 0)
    this.money.add(glow)
  }
  bunkerMixer!: THREE.AnimationMixer
  bunkerDoors: THREE.AnimationAction[] = []

  private fire(x: number, z: number, y = 0.9, size = 1, light = true) {
    const flames: THREE.Sprite[] = []
    const mat = new THREE.SpriteMaterial({ map: this.flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true })
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(mat.clone())
      s.position.set(x + (Math.random() - 0.5) * 0.5 * size, y + 0.3 * size, z + (Math.random() - 0.5) * 0.5 * size)
      s.scale.set(1.1 * size, 2 * size, 1)
      s.userData.base = s.position.y
      s.userData.phase = Math.random() * 10
      s.userData.size = size
      this.scene.add(s)
      flames.push(s)
    }
    const smokeMat = new THREE.SpriteMaterial({ map: this.smokeTex, depthWrite: false, transparent: true, opacity: 0.6 })
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Sprite(smokeMat.clone())
      s.userData.smoke = true; s.userData.phase = Math.random(); s.userData.size = size
      s.userData.x = x; s.userData.z = z; s.userData.y0 = y + 1.5 * size
      this.scene.add(s)
      flames.push(s)
    }
    let pl: THREE.PointLight
    if (light) {
      pl = new THREE.PointLight(0xff7a2a, 14 * size, 22 * size, 1.7)
      pl.position.set(x, y + 1.2, z)
      this.scene.add(pl)
    } else pl = new THREE.PointLight(0, 0, 0)
    this.fires.push({ light: pl, flames, base: pl.intensity, pos: new THREE.Vector3(x, y, z) })
  }

  private async props() {
    const [barrier, barrel, crate, trash, gen, sedan, suv, camry, cop, danfo, hiace, ab1, ab2] = await Promise.all([
      loadGLB('props/concrete_road_barrier.glb'), loadGLB('props/barrel_03.glb'), loadGLB('props/wooden_crate_01.glb'),
      loadGLB('props/metal_trash_can.glb'), loadGLB('props/portable_generator.glb'),
      loadGLB('cars/sedan.glb'), loadGLB('cars/suv.glb'), loadGLB('cars/camry.glb'), loadGLB('cars/police_crownvic.glb'),
      loadGLB('cars/danfo_wreck.glb'), loadGLB('cars/hiace.glb'), loadGLB('cars/abandoned1.glb'), loadGLB('cars/abandoned2.glb'),
    ])
    const car = (src: THREE.Object3D, x: number, z: number, rot: number, len = 4.6, burnt = false) => {
      const o = src.clone(true)
      this.shade(o, { burnt, darken: burnt ? 0.6 : 0.85, cast: false })
      this.place(o, len, 'max', x, z, rot)
      // three circles along its length
      const fx = Math.sin(rot), fz = Math.cos(rot)
      const box = new THREE.Box3().setFromObject(o)
      const sz = box.getSize(new THREE.Vector3())
      const along = Math.max(sz.x, sz.z) / 2 - 0.9
      const alongX = sz.x > sz.z
      const ax = alongX ? 1 : fx, az = alongX ? 0 : fz
      for (const k of [-1, 0, 1]) this.circles.push({ x: x + ax * along * k, z: z + az * along * k, r: 1.05, h: 1.5 })
      return o
    }
    // Start: the crash where it all went wrong
    car(cop, 3.5, 66, 0.5, 5)
    this.fire(4.5, 64.2, 0.9, 1.1)
    car(sedan, -5, 52, -0.3, 4.6, true)
    this.fire(-5, 52, 1.0, 0.9)
    car(ab1, 5.5, 40, 1.4, 4.6)
    car(danfo, -3, 24, 1.1, 6, true)
    this.fire(-3.3, 24, 1.6, 1.4)
    car(camry, 6, 18, 2.7, 4.6)
    car(ab2, -6.5, -20, 0.2, 4.7)
    car(suv, 4, -32, -0.6, 4.8, true)
    this.fire(4, -32, 1.1, 1)
    car(camry, -5, -46, 2.2, 4.6)
    car(cop, 6, -58, 1.8, 5)
    car(sedan, 22, 4, 1.57, 4.6, true)
    this.fire(22, 4, 1.0, 1)
    car(suv, 34, -4, 1.3, 4.8)
    car(ab1, -24, -3, 1.6, 4.6)
    // Escape van in the west lot, the police cordon around it
    const van = hiace.clone(true)
    this.shade(van)
    this.place(van, 5.2, 'max', POINTS.van.x, POINTS.van.z, Math.PI / 2)
    this.van = van
    this.circles.push({ x: POINTS.van.x - 1.6, z: POINTS.van.z, r: 1.2, h: 2 }, { x: POINTS.van.x + 1.6, z: POINTS.van.z, r: 1.2, h: 2 }, { x: POINTS.van.x, z: POINTS.van.z, r: 1.2, h: 2 })
    car(cop, -44, 7.5, 0.25, 5)
    // barricades
    const prop = (src: THREE.Object3D, size: number, x: number, z: number, rot: number, r: number, axis: 'x' | 'y' | 'max' = 'max') => {
      const o = src.clone(true); this.shade(o); this.place(o, size, axis, x, z, rot)
      if (r > 0) this.circles.push({ x, z, r, h: 1 })
    }
    for (let i = 0; i < 4; i++) prop(barrier, 2.2, -7 + i * 2.4, -64, 0, 0.7)
    for (let i = 0; i < 3; i++) prop(barrier, 2.2, 10 - i * 2.4 - 7, -64.8 + (i % 2) * 0.3, 0.1, 0.7)
    prop(barrier, 2.2, -38, -6, Math.PI / 2, 0.7); prop(barrier, 2.2, -38, -3, Math.PI / 2 + 0.2, 0.7)
    prop(barrier, 2.2, -38, 4, Math.PI / 2, 0.7)
    // burning barrels
    const barrels: [number, number][] = [[9.5, 30], [-9.6, 8], [9.2, -12], [-9.5, -38], [7, -72], [-7, -72], [-44, -4]]
    for (const [x, z] of barrels) { prop(barrel, 0.95, x, z, 0, 0.4, 'y'); this.fire(x, z, 0.95, 0.55, (x === -44) || (x === 7 && z === -72) || z === 30) }
    const crates: [number, number, number][] = [[10, 58, 0.3], [-10, 34, 0.1], [11, 2, 0.7], [-11, -28, 0.4], [10, -50, 0.1], [-12, -66, 0.5], [12, -70, 0.2], [-40, 9, 0.3]]
    for (const [x, z, r] of crates) prop(crate, 1.1, x, z, r, 0.6, 'y')
    const trashes: [number, number][] = [[12, 46], [-12, 20], [-12, -54], [12, -24]]
    for (const [x, z] of trashes) prop(trash, 1.0, x, z, Math.random() * 6, 0.4, 'y')
    prop(gen, 1.2, 8, -76, 0.4, 0.6)
    // more of the evacuation that never made it out
    car(camry, -6, 61, 2.9, 4.6, true); this.fire(-6, 61, 0.8, 0.6, false)
    car(ab2, 6.5, 30, -0.2, 4.7)
    car(sedan, -5.5, 12, 1.2, 4.6)
    car(cop, -4, -10, -0.9, 5)
    car(danfo, 30, 5, 1.62, 6, true); this.fire(30, 5, 1.6, 1.2, false)
    car(ab2, 46, -3, 1.4, 4.7)
    car(ab1, 11, -62, 2.6, 4.6)
    car(ab2, -12, 70, 0.3, 4.7)
    car(sedan, -32, 4, -1.5, 4.6, true)
    car(suv, -5, -76, 0.8, 4.8)
    car(camry, 14, -82, 1.9, 4.6, true); this.fire(14, -82, 0.9, 0.8)
    car(sedan, -15, -86, 0.4, 4.6)
    // red fuel drums: shoot them
    const drum = barrel.clone(true)
    drum.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mm = (m.material as THREE.MeshStandardMaterial).clone(); mm.color.setRGB(0.85, 0.16, 0.1); mm.emissive = new THREE.Color(0x330404); m.material = mm } })
    const drums: [number, number][] = [[-7, 44], [7.5, 22], [-8, 2.5], [4.5, -16], [-7.5, -40], [7, -52], [-3, -66], [3.5, -66.5], [-26, 6], [-42, -7], [24, -6], [10, -80]]
    for (const [x, z] of drums) {
      const o = drum.clone(true); this.shade(o)
      const res = this.place(o, 1.0, 'y', x, z, Math.random() * 6)
      const circle = { x, z, r: 0.42, h: 1 }
      this.circles.push(circle)
      this.explosives.push({ pos: new THREE.Vector3(x, 0.5, z), obj: res.pivot, circle, alive: true })
    }
  }

  private buildingTint(k: number) {
    const r = rand(k * 97 + 13)
    const palette = [0xb8b0a6, 0x9aa3ad, 0xc4a98c, 0x8f9a8a, 0xa89a9a, 0xd0c8b8, 0x7f8794]
    return new THREE.Color(palette[Math.floor(r() * palette.length)]).multiplyScalar(0.9 + r() * 0.35)
  }

  /** Street-level shopfronts: shutters, smashed windows, signs, graffiti, posters. */
  private storefront(x: number, z: number, w: number, rotY: number, k: number) {
    const r = rand(k * 31 + 7)
    const shops = ['PHARMACY', 'LIQUOR', 'PAWN & GOLD', 'DINER', 'HARDWARE', 'LAUNDRY', 'MOBILE REPAIR', 'BAKERY', 'GUNS & AMMO', 'GROCERY', 'BLACKWATER BANK', 'HOTEL']
    const name = shops[Math.floor(r() * shops.length)]
    const neonCol = ['#ff3b5c', '#3bd1ff', '#ffd23b', '#7bff6a', '#ff8a2a'][Math.floor(r() * 5)]
    const tex = canvasTex(1024, 256, (g) => {
      const W = 1024, H = 256
      g.fillStyle = ['#2b2826', '#30302e', '#3a332c', '#2a2f33'][Math.floor(r() * 4)]; g.fillRect(0, 0, W, H)
      // sign band
      g.fillStyle = '#141414'; g.fillRect(0, 0, W, 54)
      g.font = 'bold 40px Impact, Arial Black, sans-serif'; g.textAlign = 'center'
      g.shadowColor = neonCol; g.shadowBlur = 16; g.fillStyle = neonCol; g.fillText(name, W / 2, 42); g.shadowBlur = 0
      const bays = 3 + Math.floor(r() * 2)
      const bw = W / bays
      for (let i = 0; i < bays; i++) {
        const x0 = i * bw + 14, y0 = 70, ww = bw - 28, hh = H - 78
        const kind = r()
        if (kind < 0.38) { // rolling shutter
          g.fillStyle = '#5d5d58'; g.fillRect(x0, y0, ww, hh)
          for (let y = y0; y < y0 + hh; y += 7) { g.fillStyle = y % 14 ? '#6a6a64' : '#4a4a46'; g.fillRect(x0, y, ww, 3) }
          if (r() < 0.6) { g.save(); g.translate(x0 + ww / 2, y0 + hh / 2); g.rotate(-0.12); g.font = 'bold 34px Impact, sans-serif'; g.fillStyle = ['#d43a2a', '#e8e8e8', '#33c46a', '#e8c23a'][Math.floor(r() * 4)]; g.fillText(['THEY HEAR YOU', 'NO LOOTING', 'GOD HELP US', 'DEAD INSIDE', 'RUN', 'EVAC → NORTH', 'B.W.C.'][Math.floor(r() * 7)], 0, 10); g.restore() }
        } else if (kind < 0.72) { // smashed window, dark interior
          const grd = g.createLinearGradient(x0, y0, x0 + ww, y0 + hh); grd.addColorStop(0, '#10161a'); grd.addColorStop(1, '#1c262c')
          g.fillStyle = grd; g.fillRect(x0, y0, ww, hh)
          g.strokeStyle = 'rgba(200,220,230,0.35)'; g.lineWidth = 2
          const cx = x0 + ww * (0.3 + r() * 0.4), cy = y0 + hh * (0.3 + r() * 0.4)
          for (let j = 0; j < 9; j++) { const a = r() * 6.28; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * ww, cy + Math.sin(a) * hh); g.stroke() }
          g.fillStyle = '#0a0d0f'; g.beginPath(); g.ellipse(cx, cy, ww * 0.18, hh * 0.22, r(), 0, 7); g.fill()
          g.strokeStyle = '#4a4440'; g.lineWidth = 8; g.strokeRect(x0, y0, ww, hh)
        } else { // boarded up
          g.fillStyle = '#16191b'; g.fillRect(x0, y0, ww, hh)
          for (let j = 0; j < 4; j++) { g.save(); g.translate(x0 + ww / 2, y0 + 20 + j * hh / 4); g.rotate((r() - 0.5) * 0.3); g.fillStyle = ['#7a5a3a', '#8a6a46', '#6a4d32'][j % 3]; g.fillRect(-ww / 2 - 6, -12, ww + 12, 26); g.restore() }
          g.fillStyle = '#d43a2a'; g.font = 'bold 26px Impact, sans-serif'; g.fillText(r() < 0.5 ? 'SURVIVORS INSIDE' : 'KEEP OUT', x0 + ww / 2, y0 + hh / 2)
        }
      }
      // posters and a bloody handprint
      for (let j = 0; j < 2; j++) {
        const px = r() * (W - 80), py = 80 + r() * 90
        g.fillStyle = '#d8cfb6'; g.fillRect(px, py, 60, 80); g.fillStyle = '#9b1d16'; g.fillRect(px + 4, py + 4, 52, 16)
        g.fillStyle = '#222'; g.font = 'bold 11px Arial'; g.textAlign = 'left'; g.fillText('EVACUATION', px + 5, py + 34); g.fillText('ZONE 7', px + 5, py + 48); g.fillText('STAY INDOORS', px + 5, py + 62)
      }
      if (r() < 0.5) { g.fillStyle = 'rgba(110,10,8,0.85)'; const hx = r() * W, hy = 120 + r() * 80; g.beginPath(); g.ellipse(hx, hy, 14, 18, 0, 0, 7); g.fill(); for (let f = 0; f < 4; f++) { g.fillRect(hx - 14 + f * 8, hy - 40, 5, 24); g.fillRect(hx - 12 + f * 8, hy + 10, 3, 30 + r() * 40) } }
      // grime
      for (let j = 0; j < 220; j++) { g.fillStyle = `rgba(0,0,0,${r() * 0.18})`; g.fillRect(r() * W, r() * H, 4 + r() * 30, 2 + r() * 12) }
    })
    const emiss = canvasTex(8, 8, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 8, 8) })
    void emiss
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, emissive: new THREE.Color(neonCol), emissiveIntensity: 0.0 })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 4.4), mat)
    mesh.position.set(x, 2.2, z)
    mesh.rotation.y = rotY
    mesh.receiveShadow = true
    this.scene.add(mesh)
    // neon glow strip over the sign
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(neonCol), emissiveIntensity: 1.6, transparent: true, opacity: 0.0 })
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.5, 0.5), glowMat)
    strip.position.set(0, 1.97, 0.01)
    mesh.add(strip)
    this.neon.push({ mat: glowMat, flicker: r() < 0.4 })
    // awning on some
    if (r() < 0.45) {
      const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.12, 1.4), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(r(), 0.45, 0.28), roughness: 0.9 }))
      aw.position.set(0, 1.85, 0.7)
      aw.rotation.x = 0.18
      aw.castShadow = true
      mesh.add(aw)
    }
  }

  /** Lamps, flashers, flares, debris, ground fog and smoke columns over the skyline. */
  private dressing() {
    const r = rand(2024)
    // street lamps (a few still lit, some flickering)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.5 })
    const bulbOn = new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffb860, emissiveIntensity: 3 })
    const bulbOff = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 })
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6.5, 8)
    const armGeo = new THREE.BoxGeometry(1.4, 0.1, 0.12)
    const headGeo = new THREE.BoxGeometry(0.5, 0.14, 0.26)
    let lit = 0
    for (let z = 76; z > -78; z -= 19) {
      for (const sx of [-1, 1]) {
        if (Math.abs(z) < 12) continue
        const x = sx * 9.6
        const g = new THREE.Group()
        const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.y = 3.25; pole.castShadow = true
        const arm = new THREE.Mesh(armGeo, poleMat); arm.position.set(-sx * 0.6, 6.4, 0)
        const on = r() < 0.55
        const head = new THREE.Mesh(headGeo, on ? bulbOn.clone() : bulbOff); head.position.set(-sx * 1.2, 6.3, 0)
        g.add(pole, arm, head)
        g.position.set(x, 0, z + sx * 6)
        if (sx > 0 && Math.random() < 0.3) g.rotation.z = 0.12 // knocked crooked
        this.scene.add(g)
        this.circles.push({ x, z: z + sx * 6, r: 0.18, h: 6 })
        let light: THREE.SpotLight | null = null
        if (on && lit < 3) {
          lit++
          light = new THREE.SpotLight(0xffc27a, 70, 26, 0.85, 0.6, 1.2)
          light.position.set(x - sx * 1.2, 6.2, z + sx * 6)
          light.target.position.set(x - sx * 3, 0, z + sx * 6)
          this.scene.add(light, light.target)
        }
        if (on) this.lamps.push({ light, bulb: head, flicker: r() < 0.35, base: 70 })
      }
    }
    // emergency lights: a flasher bar on every police car and the cordon
    const barGeo = new THREE.BoxGeometry(0.35, 0.12, 0.2)
    const flasherAt: [number, number][] = [[3.5, 66], [6, -58], [-44, 7.5], [-4, -10]]
    for (const [x, z] of flasherAt) {
      const red = new THREE.Mesh(barGeo, new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 3 }))
      const blue = new THREE.Mesh(barGeo, new THREE.MeshStandardMaterial({ color: 0x000033, emissive: 0x2a5cff, emissiveIntensity: 3 }))
      red.position.set(x - 0.2, 1.62, z); blue.position.set(x + 0.2, 1.62, z)
      this.scene.add(red, blue)
      const light = new THREE.PointLight(0xff2020, 16, 16, 1.8)
      light.position.set(x, 2.2, z)
      this.scene.add(light)
      this.flashers.push({ light, bars: [red, blue], phase: r() * 6 })
    }
    // road flares: red glow and hiss along the escape route
    const flareTex = this.burstTex
    const flares: [number, number][] = [[-14, 1], [-20, -2], [-28, 1.5], [-36, -1], [-46, 4], [0, -62], [-3, -70]]
    for (const [x, z] of flares) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: 0xff3020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
      s.position.set(x, 0.15, z); s.scale.setScalar(0.9)
      s.userData.flare = true
      this.scene.add(s)
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x881010, emissive: 0xff2010, emissiveIntensity: 2 }))
      stick.rotation.z = Math.PI / 2; stick.position.set(x, 0.04, z)
      this.scene.add(stick)
      this.fires.push({ light: new THREE.PointLight(0, 0, 0), flames: [s], base: 0, pos: new THREE.Vector3(x, 0, z) })
    }
    // debris: rubble chunks along the curbs and scattered paper
    const rubble = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1 }), 320)
    const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 1, side: THREE.DoubleSide }), 260)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
    for (let i = 0; i < 320; i++) {
      const onAvenue = r() < 0.7
      const x = onAvenue ? (r() < 0.5 ? -1 : 1) * (7 + r() * 2.5) : -56 + r() * 112
      const z = onAvenue ? -90 + r() * 170 : (r() < 0.5 ? -1 : 1) * (6.5 + r() * 3)
      const sc = 0.4 + r() * 1.6
      q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3))
      m.compose(new THREE.Vector3(x, 0.05 * sc, z), q, new THREE.Vector3(sc, sc * 0.6, sc))
      rubble.setMatrixAt(i, m)
    }
    for (let i = 0; i < 260; i++) {
      q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.3, 0, r() * 6))
      m.compose(new THREE.Vector3(-12 + r() * 24, 0.03, -92 + r() * 175), q, new THREE.Vector3(1, 1, 1))
      paper.setMatrixAt(i, m)
    }
    rubble.receiveShadow = true; rubble.castShadow = true
    this.scene.add(rubble, paper)
    // ground fog drifting through the street
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color: 0x8a94a6, transparent: true, depthWrite: false, opacity: 0.22 }))
      s.position.set((r() - 0.5) * 20, 0.9, -85 + r() * 160)
      s.scale.set(9 + r() * 6, 3 + r() * 2, 1)
      s.userData.vx = 0.2 + r() * 0.4
      this.scene.add(s)
      this.groundFog.push(s)
    }
    // smoke columns over the city
    const cols: [number, number][] = [[-70, -60], [65, 30], [40, -110], [-50, 100], [90, -40]]
    for (const [x, z] of cols) {
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color: 0x2a2624, transparent: true, depthWrite: false, opacity: 0.85, fog: false }))
        s.position.set(x + i * 3, 25 + i * 14, z + i * 2)
        s.scale.setScalar(18 + i * 9)
        s.userData.column = i
        this.scene.add(s)
        this.groundFog.push(s)
      }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.burstTex, color: 0xff6a20, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.8 }))
      glow.position.set(x, 12, z); glow.scale.setScalar(26)
      this.scene.add(glow)
    }
  }

  /** Blow a fuel drum: returns its position, or null if it was already gone. */
  explode(i: number) {
    const ex = this.explosives[i]
    if (!ex.alive) return null
    ex.alive = false
    ex.obj.visible = false
    const ci = this.circles.indexOf(ex.circle)
    if (ci >= 0) this.circles.splice(ci, 1)
    // flipbook fireball
    const tex = this.explosionTex.clone()
    tex.repeat.set(1 / 6, 1 / 6)
    tex.needsUpdate = true
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    s.position.copy(ex.pos).add(new THREE.Vector3(0, 1.4, 0))
    s.scale.setScalar(6.5)
    s.userData.flip = 0
    this.scene.add(s)
    const light = this.blastLights[this.blastI++ % this.blastLights.length]
    light.position.copy(s.position)
    this.blasts.push({ s, light, t: 0 })
    this.fire(ex.pos.x, ex.pos.z, 0.1, 0.7, false)
    return ex.pos
  }
  /** One explosion sprite, so its material is compiled at load. */
  warmBlast() {
    const tex = this.explosionTex.clone(); tex.repeat.set(1 / 6, 1 / 6)
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    s.position.set(0, -50, 0); this.scene.add(s); this.blasts.push({ s, light: this.blastLights[0], t: 1.2 })
  }
  blasts: { s: THREE.Sprite; light: THREE.PointLight; t: number }[] = []
  private blastLights: THREE.PointLight[] = []
  private blastI = 0

  private ashParticles() {
    const n = 1400
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 18; pos[i * 3 + 2] = (Math.random() - 0.5) * 60 }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const tex = canvasTex(16, 16, (g) => { const grd = g.createRadialGradient(8, 8, 0, 8, 8, 8); grd.addColorStop(0, 'rgba(255,190,140,1)'); grd.addColorStop(1, 'rgba(255,120,60,0)'); g.fillStyle = grd; g.fillRect(0, 0, 16, 16) })
    const mat = new THREE.PointsMaterial({ size: 0.09, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffb080, opacity: 0.8 })
    this.ash = new THREE.Points(geo, mat)
    this.ash.frustumCulled = false
    this.scene.add(this.ash)
  }

  update(dt: number, focus: THREE.Vector3) {
    this.time += dt
    const t = this.time
    for (const f of this.fires) {
      f.light.intensity = f.base * (0.75 + 0.25 * Math.sin(t * 13 + f.pos.x) * Math.sin(t * 7.3 + f.pos.z) + 0.08 * Math.random())
      for (const s of f.flames) {
        const size = s.userData.size as number
        if (s.userData.smoke) {
          const ph = (s.userData.phase + t * 0.18) % 1
          s.position.set(s.userData.x + Math.sin(ph * 6 + t) * 0.4, s.userData.y0 + ph * 6 * size, s.userData.z + ph * 1.5)
          const sc = (1 + ph * 4) * size
          s.scale.set(sc, sc, 1)
          s.material.opacity = 0.55 * (1 - ph) * Math.min(1, ph * 6)
        } else if (s.userData.flare) {
          s.scale.setScalar(0.8 + Math.random() * 0.35)
        } else {
          const ph = s.userData.phase + t * 9
          s.scale.set((1 + 0.18 * Math.sin(ph)) * size, (1.8 + 0.4 * Math.sin(ph * 1.3)) * size, 1)
          s.position.y = s.userData.base + 0.1 * Math.sin(ph * 0.7) * size
          s.material.rotation = Math.sin(ph * 0.5) * 0.15
        }
      }
    }
    for (const f of this.flashers) {
      const on = Math.floor((t + f.phase) * 4) % 2 === 0
      f.light.color.setHex(on ? 0xff2020 : 0x2050ff)
      f.light.intensity = 10 + Math.abs(Math.sin((t + f.phase) * 12.5)) * 18
      ;(f.bars[0].material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 5 : 0.3
      ;(f.bars[1].material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 0.3 : 5
    }
    for (const l of this.lamps) {
      if (!l.flicker) continue
      const dead = Math.sin(t * 13 + l.base) > 0.86 || Math.random() < 0.02
      if (l.light) l.light.intensity = dead ? 0 : l.base
      ;(l.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = dead ? 0.1 : 3
    }
    for (const n of this.neon) { const on = !n.flicker || Math.sin(t * 9 + n.mat.id) > -0.6 || Math.random() < 0.5; n.mat.opacity = on ? 0.45 : 0.05 }
    for (const s of this.groundFog) {
      if (s.userData.column !== undefined) { s.material.rotation = Math.sin(t * 0.05 + s.userData.column) * 0.4; continue }
      s.position.x += s.userData.vx * dt
      if (s.position.x > 14) s.position.x = -14
    }
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]
      b.t += dt
      const frame = Math.min(35, Math.floor(b.t * 30))
      const map = b.s.material.map!
      map.offset.set((frame % 6) / 6, 1 - (Math.floor(frame / 6) + 1) / 6)
      b.s.scale.setScalar(6.5 + b.t * 3)
      b.light.intensity = Math.max(0, 120 * (1 - b.t * 2.5))
      if (b.t > 1.25) { b.s.removeFromParent(); b.light.intensity = 0; b.s.material.dispose(); this.blasts.splice(i, 1) }
    }
    // ash drifts around the focus point
    const arr = this.ash.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= dt * (0.35 + (i % 7) * 0.05)
      arr[i] += Math.sin(t * 0.7 + i) * dt * 0.3 + dt * 0.4
      if (arr[i + 1] < 0) arr[i + 1] += 18
      if (arr[i] - focus.x > 30) arr[i] -= 60
      if (arr[i] - focus.x < -30) arr[i] += 60
      if (arr[i + 2] - focus.z > 30) arr[i + 2] -= 60
      if (arr[i + 2] - focus.z < -30) arr[i + 2] += 60
    }
    this.ash.geometry.attributes.position.needsUpdate = true
    // vault door swings open (inward-left)
    if (this.vaultOpen > 0 && !this.doorsStarted) {
      this.doorsStarted = true
      for (const a of this.bunkerDoors) if (/Blast_Doors|Garage_Door/i.test(a.getClip().name)) { a.paused = false; a.timeScale = a.getClip().duration / 3 }
    }
    if (this.doorsStarted && this.vaultOpen >= 0.5) { const i = this.boxes.indexOf(this.bunkerDoorBox); if (i >= 0) this.boxes.splice(i, 1) }
    this.bunkerMixer?.update(dt)
  }

  /** Push a circle (x,z,r) out of every collider. */
  /** Something knee-to-chest high right there (a car, a barrier): a zombie can clamber over it. */
  lowObstacleNear(p: THREE.Vector3, r: number) {
    for (const c of this.circles) if (c.h <= 2.1 && Math.hypot(p.x - c.x, p.z - c.z) < r + c.r) return true
    for (const b of this.boxes) if (b.h <= 2.1 && p.x > b.minX - r && p.x < b.maxX + r && p.z > b.minZ - r && p.z < b.maxZ + r) return true
    return false
  }

  collide(p: THREE.Vector3, r: number) {
    for (const b of this.boxes) {
      if (p.x + r < b.minX || p.x - r > b.maxX || p.z + r < b.minZ || p.z - r > b.maxZ) continue
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX))
      const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ))
      let dx = p.x - cx, dz = p.z - cz
      const d2 = dx * dx + dz * dz
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2)
        if (d < r) { p.x += dx / d * (r - d); p.z += dz / d * (r - d) }
      } else {
        // centre inside: push out the nearest face
        const l = p.x - b.minX, rr = b.maxX - p.x, t = p.z - b.minZ, bt = b.maxZ - p.z
        const m = Math.min(l, rr, t, bt)
        if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r; else if (m === t) p.z = b.minZ - r; else p.z = b.maxZ + r
      }
    }
    for (const c of this.circles) {
      const dx = p.x - c.x, dz = p.z - c.z
      const d = Math.hypot(dx, dz), min = r + c.r
      if (d < min && d > 1e-5) { p.x += dx / d * (min - d); p.z += dz / d * (min - d) }
    }
  }

  /** Distance along a ray to the first solid, or null. */
  raycast(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): number | null {
    let best: number | null = null
    for (const b of this.boxes) {
      const t = rayBox(o, d, b.minX, 0, b.minZ, b.maxX, b.h, b.maxZ)
      if (t !== null && t < maxDist && (best === null || t < best)) best = t
    }
    for (const c of this.circles) {
      const t = rayBox(o, d, c.x - c.r * 0.8, 0, c.z - c.r * 0.8, c.x + c.r * 0.8, c.h, c.z + c.r * 0.8)
      if (t !== null && t < maxDist && (best === null || t < best)) best = t
    }
    // ground
    if (d.y < -1e-4) { const t = -o.y / d.y; if (t < maxDist && (best === null || t < best)) best = t }
    return best
  }

  lineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    const d = new THREE.Vector3().subVectors(b, a)
    const len = d.length()
    d.divideScalar(len)
    const t = this.raycast(a, d, len)
    return t === null || t > len - 0.3
  }
}

export function rayBox(o: THREE.Vector3, d: THREE.Vector3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number | null {
  let tmin = 0, tmax = Infinity
  const ax = [o.x, o.y, o.z], ad = [d.x, d.y, d.z], lo = [x0, y0, z0], hi = [x1, y1, z1]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ad[i]) < 1e-9) { if (ax[i] < lo[i] || ax[i] > hi[i]) return null; continue }
    let t1 = (lo[i] - ax[i]) / ad[i], t2 = (hi[i] - ax[i]) / ad[i]
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2)
    if (tmin > tmax) return null
  }
  return tmin
}
