import * as THREE from 'three'
import { loadGLB, loadTexture } from './assets'

export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; h: number }
export interface Circle { x: number; z: number; r: number; h: number }

export const BOUNDS = { minX: -58, maxX: 58, minZ: -96, maxZ: 86 }
export const POINTS = {
  start: new THREE.Vector3(0, 0, 72),
  bunker: new THREE.Vector3(0, 0, -80.5),
  vaultInside: new THREE.Vector3(0, 0, -87),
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
  vaultPivot = new THREE.Group()
  vaultOpen = 0
  money = new THREE.Group()
  van?: THREE.Object3D
  moon!: THREE.DirectionalLight
  ash!: THREE.Points
  flameTex!: THREE.Texture
  smokeTex!: THREE.Texture
  bunkerDoorBox!: Box
  time = 0

  async build(onStep?: () => void) {
    const s = this.scene
    s.background = new THREE.Color(0x0b0f14)
    s.fog = new THREE.FogExp2(0x151a20, 0.018)
    this.sky()
    this.lights()
    this.ground()
    this.flameTex = canvasTex(64, 128, (g) => {
      const grd = g.createRadialGradient(32, 92, 2, 32, 80, 60)
      grd.addColorStop(0, 'rgba(255,240,190,1)'); grd.addColorStop(0.25, 'rgba(255,160,50,0.95)'); grd.addColorStop(0.6, 'rgba(200,60,10,0.5)'); grd.addColorStop(1, 'rgba(80,10,0,0)')
      g.fillStyle = grd; g.beginPath(); g.ellipse(32, 78, 26, 50, 0, 0, Math.PI * 2); g.fill()
    })
    this.smokeTex = canvasTex(64, 64, (g) => {
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32)
      grd.addColorStop(0, 'rgba(40,38,36,0.55)'); grd.addColorStop(1, 'rgba(20,20,20,0)')
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64)
    })
    onStep?.()
    await Promise.all([this.buildings(), this.bunker(), this.props()])
    onStep?.()
    this.skyline()
    this.ashParticles()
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
    const hemi = new THREE.HemisphereLight(0x6d7ea8, 0x1a1410, 0.55)
    this.scene.add(hemi)
    const moon = new THREE.DirectionalLight(0xa9b8e8, 1.1)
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

  private shade(obj: THREE.Object3D, opts: { cast?: boolean; receive?: boolean; darken?: number; burnt?: boolean } = {}) {
    obj.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = opts.cast ?? true
      m.receiveShadow = opts.receive ?? true
      if (opts.darken !== undefined || opts.burnt) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        const next = mats.map((mm) => {
          const c = (mm as THREE.MeshStandardMaterial).clone()
          if (c.color) c.color.multiplyScalar(opts.darken ?? 1)
          if (opts.burnt && c.color) { c.color.lerp(new THREE.Color(0x1a1512), 0.55); c.roughness = 0.95; c.metalness = 0.2 }
          return c
        })
        m.material = Array.isArray(m.material) ? next : next[0]
      }
    })
  }

  private async buildings() {
    const models = ['office_block', 'office_midrise', 'marina_tower', 'apapa_hall', 'office_stone']
    const srcs = await Promise.all(models.map((m) => loadGLB(`buildings/${m}.glb`)))
    // rows: [side, z start, z end]; facades face the avenue
    const rows: { x0: number; dir: number; z0: number; z1: number }[] = [
      { x0: 13.2, dir: 1, z0: 14, z1: 84 },
      { x0: 13.2, dir: 1, z0: -60, z1: -14 },
      { x0: -13.2, dir: -1, z0: 14, z1: 84 },
      { x0: -13.2, dir: -1, z0: -60, z1: -14 },
    ]
    const widths = [17, 15, 20, 22, 16]
    const depths = [16, 16, 18, 20, 16]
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
        this.shade(obj, { darken: 0.75 })
        this.boxes.push({ minX: Math.min(row.x0, row.x0 + row.dir * d), maxX: Math.max(row.x0, row.x0 + row.dir * d), minZ: z, maxZ: z + w, h: res.h })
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
          this.shade(obj, { darken: 0.75 })
          this.boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: Math.min(row.z0, row.z0 + row.dir * d), maxZ: Math.max(row.z0, row.z0 + row.dir * d), h: res.h })
          x += w + 0.6
        }
      }
    }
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
    fill(32, 62, -100, -66); fill(-62, -32, -100, -66)
    fill(-20, 20, -104, -96)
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
    const conc = loadTexture('tex/rough_concrete_diff.jpg', 2)
    conc.colorSpace = THREE.SRGBColorSpace
    const concN = loadTexture('tex/rough_concrete_nor_gl.jpg', 2)
    const wallMat = new THREE.MeshStandardMaterial({ map: conc, normalMap: concN, color: 0x9a958c, roughness: 0.95 })
    const z0 = -82, w = 16, d = 12, h = 6
    const wall = (cx: number, cz: number, sx: number, sz: number, sy = h) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wallMat)
      m.position.set(cx, sy / 2, cz); m.castShadow = true; m.receiveShadow = true
      this.scene.add(m)
      this.boxes.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2, h: sy })
    }
    const gap = 2.6
    wall(-(w / 2 + gap / 2) / 2, z0, w / 2 - gap / 2, 0.8) // front left
    wall((w / 2 + gap / 2) / 2, z0, w / 2 - gap / 2, 0.8)  // front right
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(gap, h - 3.3, 0.8), wallMat)
    lintel.position.set(0, 3.3 + (h - 3.3) / 2, z0)
    lintel.castShadow = true
    this.scene.add(lintel)
    wall(-w / 2, z0 - d / 2, 0.8, d)
    wall(w / 2, z0 - d / 2, 0.8, d)
    wall(0, z0 - d, w + 0.8, 0.8)
    // roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.8, d + 2), wallMat)
    roof.position.set(0, h + 0.4, z0 - d / 2); roof.castShadow = true; roof.receiveShadow = true
    this.scene.add(roof)
    // interior: dim emergency light
    const inner = new THREE.PointLight(0xff3020, 6, 14, 1.6)
    inner.position.set(0, 4.6, z0 - d / 2)
    this.scene.add(inner)
    this.fires.push({ light: inner, flames: [], base: 6, pos: inner.position.clone() })
    // sign over the door
    const sign = canvasTex(512, 128, (g) => {
      g.fillStyle = '#d9c9a0'; g.fillRect(0, 0, 512, 128)
      g.fillStyle = '#1b1b1b'; g.font = 'bold 64px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('RESERVE VAULT 07', 256, 86)
      g.strokeStyle = '#7a1f12'; g.lineWidth = 14; g.beginPath(); g.moveTo(20, 110); g.lineTo(490, 20); g.stroke()
    })
    const signM = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.9 }))
    signM.position.set(0, 4.9, z0 + 0.42)
    this.scene.add(signM)
    // hazard stripes on the ground
    const stripes = canvasTex(256, 64, (g) => {
      g.fillStyle = '#d6a21f'; g.fillRect(0, 0, 256, 64)
      g.fillStyle = '#141414'
      for (let x = -64; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 80, 0); g.lineTo(x + 64, 0); g.fill() }
    })
    const st = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9 }))
    st.rotation.x = -Math.PI / 2; st.position.set(0, 0.03, z0 + 1.6)
    this.scene.add(st)

    // vault door on a hinge
    const vault = await loadGLB('props/vault.glb')
    const v = vault.clone(true)
    this.shade(v)
    const res = this.place(v, 3.2, 'y', 0, 0, 0)
    // place() added a pivot to the scene; re-parent under the hinge group
    const doorPivot = res.pivot
    doorPivot.removeFromParent()
    doorPivot.position.set(gap / 2, 0, 0)
    this.vaultPivot.add(doorPivot)
    this.vaultPivot.position.set(-gap / 2, 0, z0 + 0.42)
    this.scene.add(this.vaultPivot)
    this.bunkerDoorBox = { minX: -gap / 2, maxX: gap / 2, minZ: z0 - 0.4, maxZ: z0 + 0.4, h: 3.3 }
    this.boxes.push(this.bunkerDoorBox)

    // the money: pallet of bricks of $100 bills
    const bill = canvasTex(128, 64, (g) => {
      g.fillStyle = '#5f7a55'; g.fillRect(0, 0, 128, 64)
      g.strokeStyle = '#2f4429'; g.lineWidth = 3; g.strokeRect(4, 4, 120, 56)
      g.fillStyle = '#c9d7b8'; g.fillRect(0, 26, 128, 12)
      g.fillStyle = '#23331f'; g.font = 'bold 20px Georgia'; g.fillText('100', 10, 24); g.fillText('100', 82, 58)
      g.beginPath(); g.arc(64, 32, 14, 0, Math.PI * 2); g.fillStyle = '#4a6142'; g.fill()
    })
    const brick = new THREE.BoxGeometry(0.32, 0.14, 0.16)
    const brickMat = new THREE.MeshStandardMaterial({ map: bill, roughness: 0.8 })
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.1), new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1 }))
    pallet.position.y = 0.07
    this.money.add(pallet)
    const inst = new THREE.InstancedMesh(brick, brickMat, 4 * 6 * 5)
    let n = 0
    const mm = new THREE.Matrix4()
    for (let y = 0; y < 5; y++) for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 6; iz++) {
      mm.makeRotationY((Math.random() - 0.5) * 0.06).setPosition(-0.5 + ix * 0.33, 0.21 + y * 0.145, -0.42 + iz * 0.17)
      inst.setMatrixAt(n++, mm)
    }
    inst.castShadow = true
    this.money.add(inst)
    this.money.position.copy(POINTS.vaultInside)
    this.scene.add(this.money)
    const glow = new THREE.PointLight(0x9bffb0, 2.2, 5, 2)
    glow.position.set(0, 2, 0)
    this.money.add(glow)
  }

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
    const [barrier, barrel, crate, trash, gen, sedan, suv, camry, cop, danfo, hiace] = await Promise.all([
      loadGLB('props/concrete_road_barrier.glb'), loadGLB('props/barrel_03.glb'), loadGLB('props/wooden_crate_01.glb'),
      loadGLB('props/metal_trash_can.glb'), loadGLB('props/portable_generator.glb'),
      loadGLB('cars/sedan.glb'), loadGLB('cars/suv.glb'), loadGLB('cars/camry.glb'), loadGLB('cars/police_crownvic.glb'),
      loadGLB('cars/danfo_wreck.glb'), loadGLB('cars/hiace.glb'),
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
    car(suv, 5.5, 40, 1.4, 4.8)
    car(danfo, -3, 24, 1.1, 6, true)
    this.fire(-3.3, 24, 1.6, 1.4)
    car(camry, 6, 18, 2.7, 4.6)
    car(sedan, -6.5, -20, 0.2, 4.6)
    car(suv, 4, -32, -0.6, 4.8, true)
    this.fire(4, -32, 1.1, 1)
    car(camry, -5, -46, 2.2, 4.6)
    car(cop, 6, -58, 1.8, 5)
    car(sedan, 22, 4, 1.57, 4.6, true)
    this.fire(22, 4, 1.0, 1)
    car(suv, 34, -4, 1.3, 4.8)
    car(camry, -24, -3, 1.6, 4.6)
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
  }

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
        } else {
          const ph = s.userData.phase + t * 9
          s.scale.set((1 + 0.18 * Math.sin(ph)) * size, (1.8 + 0.4 * Math.sin(ph * 1.3)) * size, 1)
          s.position.y = s.userData.base + 0.1 * Math.sin(ph * 0.7) * size
          s.material.rotation = Math.sin(ph * 0.5) * 0.15
        }
      }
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
    if (this.vaultOpen > 0) {
      this.vaultPivot.rotation.y = -Math.min(1, this.vaultOpen) * 1.75
      if (this.vaultOpen >= 0.3) { const i = this.boxes.indexOf(this.bunkerDoorBox); if (i >= 0) this.boxes.splice(i, 1) }
    }
  }

  /** Push a circle (x,z,r) out of every collider. */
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
