import * as THREE from 'three'
import { Actor, GUNS, type GunSpec } from './actor'
import { Audio } from './audio'
import { ComicRenderer } from './comic'
import { CrewMate } from './crew'
import { CREW, ENDINGS, STORY, type CrewDef } from './data'
import { FX } from './fx'
import { Input } from './input'
import { Horde, turnTo, type Zombie } from './zombies'
import { World, POINTS } from './world'
import { loadGLB } from './assets'
import type { UI } from './ui'
import { Viewmodel } from './viewmodel'
import { save, type Checkpoint, type RunSave } from './save'

export type Phase = 'boot' | 'title' | 'story' | 'select' | 'street' | 'hack' | 'loot' | 'escape' | 'choice' | 'showdown' | 'dead' | 'ending'

interface Pickup { kind: 'ammo' | 'med'; mesh: THREE.Object3D; pos: THREE.Vector3; taken: boolean }

const UP = new THREE.Vector3(0, 1, 0)
function raySphereT(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - cc
  if (disc < 0) return null
  const t = -b - Math.sqrt(disc)
  return t >= 0 ? t : null
}

export class Game {
  renderer: THREE.WebGLRenderer
  camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 260)
  world = new World()
  audio = new Audio()
  fx!: FX
  input: Input
  horde = new Horde(this)
  comic: ComicRenderer
  ui!: UI
  player!: Actor
  candidates: { def: CrewDef; a: Actor }[] = []
  crew: CrewMate[] = []
  phase: Phase = 'boot'
  difficulty = 1
  dangerBoost = 0
  crewAccuracy = 1
  crewDamage = 1
  hostileAccuracy = 1
  timeScale = 1
  slowmoT = 0
  hackSpot = new THREE.Vector3(1.4, 0, -77.0)
  hacker: CrewMate | null = null
  hackProgress = 0
  private hurtT = 0
  private vaultHorde = false
  hackTime = 45
  bag = 0
  bagStart = 0
  carrying = false
  duffel?: THREE.Object3D
  mode: 'knife' | 'blood' | '' = ''
  storyPanels: string[] = []
  portraits = new Map<string, string>()
  stats = { kills: 0, headshots: 0, shots: 0, hits: 0, time: 0, lost: 0, revives: 0 }
  // player state
  gun: GunSpec = { ...GUNS.ak47, name: 'M4 CARBINE', reload: 1.9 }
  vm = new Viewmodel()
  fpsActive = false
  private bobT = 0
  mag = 30
  reserve = 150
  fireT = 0
  reloadT = 0
  camYaw = Math.PI
  camPitch = -0.05
  camDist = 2.9
  aimBlend = 0
  spread = 0
  recoil = 0
  shake = 0
  deadT = 0
  interactT = 0
  private noises: { pos: THREE.Vector3; r: number; t: number }[] = []
  pickups: Pickup[] = []
  private barkT = 0
  canBark() { const now = performance.now(); if (now - this.barkT < 4500) return false; this.barkT = now; return true }
  private beacon!: THREE.Mesh
  private clock = new THREE.Timer()
  private titleT = 0
  private cinematic: ((t: number) => void) | null = null
  private cineT = 0
  private _v = new THREE.Vector3()
  private _w = new THREE.Vector3()
  private _u = new THREE.Vector3()
  private _t = new THREE.Vector3()
  private _s = new THREE.Vector3()
  private _q = new THREE.Quaternion()
  private flash!: THREE.SpotLight
  firstFrame: (() => void) | null = null
  killedByCrew = false
  bunkerPos = POINTS.bunker
  sensitivity = 1
  debugCounts() {
    const c: Record<string, number> = {}
    this.world.scene.traverseVisible((o) => { const k = (o as any).isSprite ? 'sprite' : (o as any).isSkinnedMesh ? 'skinned' : (o as any).isInstancedMesh ? 'inst' : (o as any).isMesh ? 'mesh' : (o as any).isLight ? 'light' : ''; if (k) c[k] = (c[k] ?? 0) + 1 })
    return c
  }

  private input0Touch() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window }

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    const r = this.renderer
    r.setPixelRatio(Math.min(devicePixelRatio, this.input0Touch() ? 1 : 1.5))
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 2.15
    r.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(r.domElement)
    r.domElement.id = 'game-canvas'
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      try { if (this.phase !== 'title' && this.phase !== 'select' && this.phase !== 'story') sessionStorage.setItem('greed.autocontinue', '1') } catch { /* */ }
      setTimeout(() => location.reload(), 300)
    })
    this.input = new Input(r.domElement)
    this.comic = new ComicRenderer(r)
    this.resize()
    addEventListener('resize', () => this.resize())
  }

  resize() {
    const w = innerWidth, h = innerHeight
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // ---------------------------------------------------------------- loading
  async load(progress: (msg: string) => void) {
    progress('Building Blackwater City')
    await this.world.build()
    this.fx = new FX(this.world.scene)
    this.world.scene.add(this.camera)
    // the player's weapon light
    this.flash = new THREE.SpotLight(0xfff1d6, 0, 30, 0.5, 0.7, 2)
    this.flash.castShadow = false
    this.world.scene.add(this.flash, this.flash.target)
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 60, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc15a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.beacon.visible = false
    this.world.scene.add(this.beacon)
    progress('Waking the dead')
    await this.vm.load()
    const [player] = await Promise.all([
      Actor.create('m_soldier', 'player', {}, 'ak47'),
      this.horde.create({ walker: 42, brute: 6, turned: 0 }),
      Promise.all(CREW.map(async (def) => { const a = await Actor.create(def.model, 'crew', {}, def.gun); this.candidates.push({ def, a }) })),
      loadGLB('props/duffel.glb').then((d) => { this.duffel = d.clone(true) }),
    ])
    this.candidates.sort((x, y) => CREW.indexOf(x.def) - CREW.indexOf(y.def))
    this.player = player
    player.maxHp = player.hp = 100
    player.name = 'YOU'
    this.world.scene.add(player.root)
    player.root.visible = false
    for (const c of this.candidates) { this.world.scene.add(c.a.root); c.a.root.visible = false }
    this.placePickups()
    progress('Inking the story')
    this.renderStory()
    this.renderPortraits()
    // Build every shader now, behind the loading screen: hidden things (the horde, the crew,
    // blood, sparks, the explosion) would otherwise compile the first time they appear, and on
    // a phone that is a visible freeze in the middle of a fight.
    const hidden: THREE.Object3D[] = []
    this.world.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
    this.fx.warm()
    this.world.warmBlast()
    this.renderer.compile(this.world.scene, this.camera)
    this.vm.warm(this.renderer)
    for (const o of hidden) o.visible = false
  }

  private placePickups() {
    const ammoMat = new THREE.MeshStandardMaterial({ color: 0x4d5a2c, roughness: 0.7, emissive: 0x2a3310, emissiveIntensity: 0.6 })
    const medMat = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.6, emissive: 0x661111, emissiveIntensity: 0.4 })
    const crossMat = new THREE.MeshBasicMaterial({ color: 0xd42a2a })
    const spots: [Pickup['kind'], number, number][] = [
      ['ammo', 10.2, 57.5], ['med', -9.8, 33.5], ['ammo', 11, 1.5], ['ammo', -11, -27.6], ['med', 10, -49.5], ['ammo', -11.6, -65.6], ['ammo', 11.7, -69.6], ['med', -40, 8.5], ['ammo', -30, 10.5], ['med', 30, -10.4],
    ]
    for (const [kind, x, z] of spots) {
      const g = new THREE.Group()
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 0.32), kind === 'ammo' ? ammoMat : medMat)
      g.add(box)
      if (kind === 'med') { const c1 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.06), crossMat); c1.position.z = 0.161; const c2 = c1.clone(); c2.rotation.z = Math.PI / 2; g.add(c1, c2) }
      else { const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.08), new THREE.MeshBasicMaterial({ color: 0xd8b440 })); tag.position.z = 0.161; g.add(tag) }
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex(), color: kind === 'ammo' ? 0xffd27a : 0xff6060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }))
      halo.scale.setScalar(1.4); g.add(halo)
      const y = Math.abs(x) > 9 && Math.abs(x) < 13 ? 1.27 : 0.15
      g.position.set(x, y, z)
      this.world.scene.add(g)
      this.pickups.push({ kind, mesh: g, pos: new THREE.Vector3(x, 0, z), taken: false })
    }
  }

  private _halo?: THREE.Texture
  private haloTex() {
    if (this._halo) return this._halo
    const c = document.createElement('canvas'); c.width = c.height = 64
    const x = c.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64)
    return (this._halo = new THREE.CanvasTexture(c))
  }

  // ---------------------------------------------------------------- comic renders
  private renderStory() {
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.1, 400)
    const shots: (() => void)[] = [
      () => { cam.position.set(-2.5, 0.6, 70.5); cam.lookAt(4, 1.2, 63) },
      () => {
        for (let i = 0; i < 11; i++) { const z = this.horde.spawn((Math.random() - 0.5) * 12, 30 + Math.random() * 14, 'chase'); if (z) { z.a.yaw = 0; z.a.update(0.6 + Math.random()) } }
        cam.position.set(0.5, 1.1, 48); cam.lookAt(0, 1.6, 34)
      },
      () => { this.horde.clearAround(new THREE.Vector3(0, 0, 37), 30); cam.position.set(-4.5, 1.6, -72); cam.lookAt(0, 2.2, -82) },
      () => {
        this.layoutLineup(true)
        cam.position.set(0, 1.5, 65.5); cam.lookAt(0, 1.3, 60)
      },
    ]
    this.storyPanels = []
    this.comic.resize(960, 600)
    shots.forEach((shot, i) => {
      shot()
      this.world.update(0.016, cam.position)
      this.world.followShadow(cam.position)
      this.storyPanels.push(this.comic.panel(this.world.scene, cam, { exposure: i === 1 ? 1.7 : 1.9, red: i === 1 ? 0.25 : 0 }))
    })
    for (const c of this.candidates) c.a.root.visible = false
  }

  private layoutLineup(visible: boolean) {
    this.candidates.forEach((c, i) => {
      const a = c.a
      a.root.visible = visible
      a.position.set(-5 + i * 2, 0, 60)
      a.yaw = 0
      a.play('rifleIdle', 0.01, { restart: true })
      a.mixer.setTime(i * 1.3)
      a.update(0.01)
    })
  }

  private renderPortraits() {
    this.layoutLineup(true)
    const cam = new THREE.PerspectiveCamera(30, 0.85, 0.1, 100)
    this.comic.resize(340, 400)
    for (const c of this.candidates) {
      const h = c.a.headWorld(new THREE.Vector3())
      cam.position.set(h.x + 0.35, h.y - 0.05, h.z + 1.6)
      cam.lookAt(h.x, h.y - 0.18, h.z)
      // hide the neighbours
      for (const o of this.candidates) o.a.root.visible = o === c
      this.portraits.set(c.def.id, this.comic.panel(this.world.scene, cam, { exposure: 2.2 }))
    }
    for (const o of this.candidates) o.a.root.visible = false
    this.comic.resize(960, 600)
  }

  /** A full-width comic panel of the live scene, for beats in play. */
  snap(eye: THREE.Vector3, at: THREE.Vector3, red = 0) {
    const cam = new THREE.PerspectiveCamera(48, 1.6, 0.1, 400)
    cam.position.copy(eye); cam.lookAt(at)
    return this.comic.panel(this.world.scene, cam, { red, exposure: 1.9 })
  }

  // ---------------------------------------------------------------- flow
  start() {
    this.phase = 'title'
    this.horde.target = 0
    this.horde.frozen = false
    for (let i = 0; i < 9; i++) {
      const z = this.horde.spawn((Math.random() - 0.5) * 14, 8 + Math.random() * 30, 'idle')
      void z
    }
    const loop = (now: number) => { this.frame(now); requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
  }

  showSelect() {
    this.phase = 'select'
    this.layoutLineup(true)
    this.horde.clearAround(new THREE.Vector3(0, 0, 60), 18)
  }

  lineupFocus: string | null = null
  selected: string[] = []
  toggleCandidate(id: string) {
    const i = this.selected.indexOf(id)
    if (i >= 0) this.selected.splice(i, 1)
    else if (this.selected.length < 3) {
      this.selected.push(id)
      const c = this.candidates.find((c) => c.def.id === id)!
      c.a.play('acknowledge', 0.3, { once: true, restart: true })
      this.say(c.def, c.def.lines.pick, `${c.def.id}_pick`)
    }
    return this.selected.length
  }

  beginMission() {
    // the chosen three join, the rest walk away into the dark
    this.crew = []
    this.selected.forEach((id, i) => {
      const c = this.candidates.find((c) => c.def.id === id)!
      const m = new CrewMate(c.def, c.a, i)
      this.crew.push(m)
    })
    for (const c of this.candidates) if (!this.selected.includes(c.def.id)) c.a.root.visible = false
    const p = this.player
    p.root.visible = false
    this.fpsActive = true
    this.vm.draw()
    p.position.copy(POINTS.start)
    p.yaw = Math.PI
    this.camYaw = Math.PI
    this.camPitch = -0.08
    p.play('rifleIdle', 0.01)
    this.crew.forEach((m, i) => { m.a.position.set(-2 + i * 2, 0, 74.5); m.a.yaw = Math.PI; m.a.root.visible = true })
    this.crewDamage = this.crew.some((c) => c.def.perk === 'leader') ? 1.2 : 1
    this.horde.clearAround(p.position, 100)
    // the street: sleepers along the avenue, and more on the way
    const sleepers: [number, number][] = [[-3, 46], [4, 38], [-6, 30], [2, 14], [6, 8], [-4, -4], [0, -18], [5, -26], [-6, -36], [2, -44], [-3, -54], [6, -62], [-2, -70]]
    for (const [x, z] of sleepers) this.horde.spawn(x, z, 'idle')
    this.horde.target = 20
    this.horde.spawnT = 4
    this.phase = 'street'
    this.stats = { kills: 0, headshots: 0, shots: 0, hits: 0, time: 0, lost: 0, revives: 0 }
    this.mag = this.gun.mag; this.reserve = 300
    this.audio.setMusic('tension')
    this.audio.setTension(0.3)
    this.input.enabled = true
    this.input.lock()
    this.ui.objective('Reach the Reserve Vault')
    this.ui.toast(this.input.touch ? 'Left thumb: move · drag right side: look · FIRE (drag it to aim while shooting) · AIM · R reload · USE' : 'Click to aim the camera · WASD move · Shift sprint · RMB aim · LMB fire · R reload · E use', '#d8c9a0', 7)
    this.checkpoint('street')
  }

  /** Save the run here (this browser only). */
  checkpoint(cp: Checkpoint) {
    const r: RunSave = {
      v: 2, checkpoint: cp,
      crew: this.crew.map((c) => ({ id: c.def.id, hp: Math.max(0, c.a.hp), loyalty: c.loyalty, state: c.state })),
      player: { hp: Math.max(1, this.player.hp), mag: this.mag, reserve: this.reserve },
      bag: this.bag, bagStart: this.bagStart, stats: { ...this.stats },
      pickups: this.pickups.map((k) => k.taken), drums: this.world.explosives.map((e) => e.alive), savedAt: Date.now(),
    }
    save.saveRun(r)
    if (cp !== 'street') this.ui.toast('Checkpoint saved', '#9ad0a0', 2)
  }

  /** Pick up a saved run where it was left. */
  continueRun(r: RunSave) {
    this.selected = r.crew.map((c) => c.id)
    this.beginMission()
    const p = this.player
    this.stats = { ...r.stats }
    p.hp = r.player.hp; this.mag = r.player.mag; this.reserve = r.player.reserve
    r.pickups.forEach((t, i) => { const k = this.pickups[i]; if (t && k) { k.taken = true; k.mesh.visible = false } })
    r.drums.forEach((alive, i) => { const ex = this.world.explosives[i]; if (ex && !alive) { ex.alive = false; ex.obj.visible = false; const ci = this.world.circles.indexOf(ex.circle); if (ci >= 0) this.world.circles.splice(ci, 1) } })
    for (const s of r.crew) {
      const c = this.crew.find((m) => m.def.id === s.id)
      if (!c) continue
      c.loyalty = s.loyalty
      c.a.hp = Math.max(1, s.hp)
      if (s.state === 'dead' || s.state === 'gone') { c.state = s.state as 'dead' | 'gone'; c.a.alive = false; c.a.root.visible = false }
    }
    if (r.checkpoint !== 'street') {
      this.horde.clearAround(p.position, 400)
      this.world.vaultOpen = 1
      this.world.doorsStarted = true
      for (const a of this.world.bunkerDoors) if (/Blast_Doors|Garage_Door/i.test(a.getClip().name)) { a.paused = false; a.time = a.getClip().duration }
      const i = this.world.boxes.indexOf(this.world.bunkerDoorBox); if (i >= 0) this.world.boxes.splice(i, 1)
      p.position.set(0, 0, -70); p.yaw = this.camYaw = Math.PI
      this.crew.forEach((m, i) => m.a.position.set(-2 + i * 2, 0, -67.5))
      this.phase = 'loot'
      this.horde.target = 6
      this.ui.objective('Take the money')
      if (r.checkpoint === 'escape') { p.position.set(0, 0, -74); this.takeMoney({ bag: r.bag, bagStart: r.bagStart }) }
    }
    this.ui.toast(`Checkpoint loaded: ${r.checkpoint === 'street' ? 'the street' : r.checkpoint === 'loot' ? 'the open vault' : 'the escape'}`, '#9ad0a0', 3)
  }

  objectivePos(): THREE.Vector3 | null {
    if (this.phase === 'street' || this.phase === 'hack') return POINTS.bunker
    if (this.phase === 'loot') return POINTS.vaultInside
    if (this.phase === 'escape') return POINTS.van
    return null
  }

  private startHack() {
    this.phase = 'hack'
    const order = ['hacker', 'banker']
    this.hacker = this.crew.filter((c) => c.standing && order.includes(c.def.perk)).sort((a, b) => order.indexOf(a.def.perk) - order.indexOf(b.def.perk))[0] ?? null
    this.hackTime = this.hacker ? (this.hacker.def.perk === 'hacker' ? 12 : 16) : 20
    this.hackProgress = 0
    this.vaultHorde = false
    if (this.hacker) { this.hacker.state = 'hack'; this.hacker.bark(this, 'vault') }
    else this.ui.toast('No hacker in the crew. Stay at the panel and crack it yourself.', '#d8c9a0', 5)
    const lead = this.crew.find((c) => c.def.perk === 'leader' && c.standing)
    if (lead) setTimeout(() => lead.bark(this, 'vault'), 2600)
    this.horde.target = 20
    this.dangerBoost = 0.6
    this.horde.spawnT = 2
    this.audio.setMusic('action')
    this.audio.setTension(0.8)
    this.ui.objective(this.hacker ? `Defend ${this.hacker.def.name} while the vault is cracked` : 'Crack the vault (stay near the panel)')
  }

  private vaultCracked() {
    this.phase = 'loot'
    if (this.hacker && this.hacker.standing) this.hacker.state = 'follow'
    this.world.vaultOpen = 0.001
    this.audio.play('vault_open', { volume: 1 })
    this.audio.ui('sting')
    this.horde.target = 6
    this.horde.spawnT = 8
    this.ui.objective('Take the money')
    this.audio.setTension(0.4)
    this.ui.stamp('MISSION COMPLETE', 'The vault is open', 'gold')
    this.audio.play('stamp', { volume: 1 })
    this.checkpoint('loot')
    setTimeout(() => {
      const img = this.snap(new THREE.Vector3(-1.4, 1.5, -82.5), new THREE.Vector3(0.2, 0.6, -88))
      this.ui.flashPanel(img, 'THE MONEY.', 'One hundred thousand dollars. Nobody says a word.')
      this.audio.ui('page')
    }, 1800)
  }

  private takeMoney(restore?: { bag: number; bagStart: number }) {
    this.carrying = true
    const banker = this.crew.find((c) => c.def.perk === 'banker' && c.standing)
    this.bag = this.bagStart = 100000 + (banker ? 20000 : 0)
    if (restore) { this.bag = restore.bag; this.bagStart = restore.bagStart }
    this.world.money.visible = false
    this.audio.play('bag_zip', { volume: 0.9 })
    this.audio.ui('cash')
    const b = this.player.bones.spine2
    if (b && this.duffel) {
      b.add(this.duffel)
      this.duffel.scale.setScalar(0.011)
      this.duffel.position.set(0, 0.05, -0.22)
      this.duffel.rotation.set(0, Math.PI / 2, Math.PI / 2)
      this.fitDuffel()
    }
    if (banker && !restore) this.ui.toast('VIVIAN knew about the second safe: +$20,000', '#e7c86e', 4)
    const greedy = this.crew.filter((c) => c.standing).sort((a, b) => b.def.greed - a.def.greed)[0]
    if (greedy) greedy.bark(this, 'money')
    this.phase = 'escape'
    this.horde.target = 28
    this.dangerBoost = 1
    this.horde.spawnT = 1.5
    for (let i = 0; i < 6; i++) this.horde.spawnOffscreen('runner')
    this.audio.setMusic('action')
    this.audio.setTension(1)
    this.ui.objective('Get the money to the van (west lot)')
    this.ui.toast('Every bite tears the bag. Keep them off you.', '#e0c060', 5)
    if (!restore) this.checkpoint('escape')
  }

  private fitDuffel() {
    // scale the bag to ~0.6m long, whatever the source units
    const d = this.duffel!
    d.scale.setScalar(1)
    d.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(d)
    const size = box.getSize(new THREE.Vector3())
    const parentScale = d.parent!.getWorldScale(new THREE.Vector3()).x
    d.scale.setScalar(0.62 / Math.max(size.x, size.y, size.z) / parentScale * parentScale)
    d.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
  }

  private reachVan() {
    const standing = this.crew.filter((c) => c.standing)
    for (const c of this.crew) if (c.state === 'downed') { c.die(this); this.ui.toast(`${c.def.name} was left behind`, '#9a9a9a') }
    this.horde.frozen = true
    this.horde.clearAround(POINTS.van, 40)
    this.input.enabled = false
    this.input.unlock()
    this.audio.footsteps('')
    this.fpsActive = false
    this.player.root.visible = true
    this.ui.stamp('ESCAPED', 'You made it to the van', 'gold')
    this.audio.play('stamp', { volume: 1 })
    if (!standing.length) { this.ending('lonewolf'); return }
    this.phase = 'choice'
    save.clearRun() // at the van the run is decided: nothing left to continue
    this.audio.setMusic('tension')
    this.audio.setTension(0.2)
    // gather at the van door
    const p = this.player
    p.position.set(POINTS.van.x + 4.5, 0, POINTS.van.z + 0.5)
    p.yaw = -Math.PI / 2
    standing.forEach((c, i) => {
      c.state = 'idle'
      c.a.position.set(POINTS.van.x + 2.5 - i * 0.2, 0, POINTS.van.z + 3.2 - i * 1.6 + (standing.length - 1) * 0.8 - 0.4)
      c.a.yaw = Math.atan2(p.position.x - c.a.position.x, p.position.z - c.a.position.z)
      c.a.stanceYaw = 0
      c.a.play('rifleIdle', 0.3)
    })
    p.play('rifleIdle', 0.3)
    this.cineT = 0
    this.cinematic = (t) => {
      const ang = -0.9 + Math.sin(t * 0.15) * 0.35
      const c = new THREE.Vector3(POINTS.van.x + 3.3, 0, POINTS.van.z + 0.6)
      this.camera.position.set(c.x + Math.sin(ang) * 6.5, 1.75, c.z + Math.cos(ang) * 6.5)
      this.camera.lookAt(c.x, 1.25, c.z)
    }
    this.ui.choice(standing, this.bag)
  }

  choose(kind: 'split' | 'betray') {
    const standing = this.crew.filter((c) => c.standing)
    this.cinematic = null
    this.input.enabled = true
    this.input.lock()
    this.fpsActive = true
    this.player.root.visible = false
    this.camYaw = this.player.yaw
    this.camPitch = 0
    this.vm.draw()
    this.audio.setMusic('action')
    this.audio.setTension(1)
    this.audio.ui('sting')
    if (kind === 'split') {
      const traitors = standing.filter((c) => c.def.greed > c.loyalty + 10)
      standing.forEach((c, i) => { if (!traitors.includes(c)) setTimeout(() => c.bark(this, 'split'), i * 1500) })
      if (!traitors.length) { this.ending(standing.length === 3 ? 'together' : 'honor'); return }
      this.mode = 'knife'
      for (const t of traitors) { t.traitor = true; t.state = 'hostile'; t.a.maxHp = t.a.hp = Math.max(t.a.hp, 110) }
      for (const c of standing) if (!c.traitor) c.state = 'hostile'
      traitors[0].bark(this, 'betrayed')
      this.ui.toast(`${traitors.map((t) => t.def.name).join(' & ')} wants it all!`, '#e05a4a', 4)
    } else {
      this.mode = 'blood'
      for (const c of standing) { c.traitor = true; c.state = 'hostile'; c.a.maxHp = c.a.hp = Math.max(c.a.hp, 110) }
      standing[0].bark(this, 'betray')
      this.ui.toast('You draw first. Make it count.', '#e05a4a', 4)
    }
    this.phase = 'showdown'
    this.slowmoT = 1.6
    this.ui.objective(this.mode === 'blood' ? 'Kill your crew' : 'Survive the betrayal')
  }

  hostileTargetFor(c: CrewMate): Actor | null {
    if (c.traitor) {
      if (!this.player.alive) return null
      // a traitor shoots at whoever is closest of you and your loyal crew
      let best: Actor = this.player, bd = c.a.position.distanceTo(this.player.position)
      for (const o of this.crew) if (!o.traitor && o.standing && o !== c) { const d = o.a.position.distanceTo(c.a.position); if (d < bd * 0.7) { bd = d; best = o.a } }
      return best
    }
    const t = this.crew.filter((o) => o.traitor && o.standing).sort((a, b) => a.a.position.distanceTo(c.a.position) - b.a.position.distanceTo(c.a.position))[0]
    return t ? t.a : null
  }

  ending(id: keyof typeof ENDINGS) {
    if (this.phase === 'ending') return
    const standingLoyal = this.crew.filter((c) => c.standing && !c.traitor)
    let take = 0
    if (id === 'together' || id === 'honor') take = Math.round(this.bag * 0.5)
    if (id === 'knife') {
      const sharers = this.crew.filter((c) => (c.standing && !c.traitor) || c.traitor)
      const each = (this.bag * 0.5) / Math.max(1, sharers.length)
      take = Math.round(this.bag * 0.5 + each * this.crew.filter((c) => c.traitor).length)
      if (!standingLoyal.length) take = this.bag
    }
    if (id === 'blood' || id === 'lonewolf') take = this.bag
    // the ledger: every gain and loss on the way out
    const rows: { label: string; amount: number }[] = []
    if (this.bagStart > 0) {
      rows.push({ label: 'Found in the vault', amount: 100000 })
      if (this.bagStart > 100000) rows.push({ label: "Vivian's second safe", amount: this.bagStart - 100000 })
      if (this.stats.lost > 0) rows.push({ label: 'Torn out of the bag by bites', amount: -this.stats.lost })
      const dead = id === 'overrun' || id === 'greedkills' || id === 'betrayed'
      if (dead) rows.push({ label: 'Left in the street with your body', amount: -this.bag })
      else if (id === 'together' || id === 'honor') rows.push({ label: `Crew's half (${standingLoyal.length} way${standingLoyal.length > 1 ? 's' : ''})`, amount: -(this.bag - take) })
      else if (id === 'knife') { if (this.bag - take > 0) rows.push({ label: "Loyal crew's share", amount: -(this.bag - take) }); rows.push({ label: "Traitors' cut, now yours", amount: 0 }) }
      else rows.push({ label: 'Nobody left to pay', amount: 0 })
    }
    const deathEnd = id === 'overrun' || id === 'greedkills' || id === 'betrayed'
    const profile = save.updateProfile((pr) => {
      pr.runs++; pr.kills += this.stats.kills; pr.headshots += this.stats.headshots; pr.taken += take
      pr.best = Math.max(pr.best, take)
      if (!pr.endings.includes(id)) pr.endings.push(id)
      if (deathEnd) pr.deaths++
    })
    save.clearRun()
    this.phase = 'ending'
    this.fpsActive = false
    this.player.root.visible = this.player.alive || true
    this.input.enabled = false
    this.input.unlock()
    this.audio.footsteps('')
    this.horde.frozen = true
    this.audio.setTension(0)
    this.audio.setMusic('ending')
    if (take > 0) this.audio.play('van_start', { volume: 0.8 })
    const e = ENDINGS[id]
    const eye = id === 'overrun' ? this.player.position.clone().add(new THREE.Vector3(2.5, 2.2, 2.5)) : new THREE.Vector3(POINTS.van.x + 9, 1.6, POINTS.van.z + 5)
    const at = id === 'overrun' ? this.player.position.clone().add(new THREE.Vector3(0, 0.4, 0)) : new THREE.Vector3(POINTS.van.x + 2, 1, POINTS.van.z)
    const img = this.snap(eye, at, e.tone === 'red' ? 0.35 : 0)
    this.ui.ending(e, take, this.stats, img, standingLoyal.length, rows, profile, deathEnd)
    this.audio.voice(`end_${e.id}`)
    this.cinematic = (t) => {
      this.camera.position.lerpVectors(eye, at, Math.min(0.4, t * 0.02))
      this.camera.position.y = eye.y + t * 0.15
      this.camera.lookAt(at)
    }
    this.cineT = 0
  }

  // ---------------------------------------------------------------- systems used by AI
  targetsForZombies(): Actor[] {
    if (this.phase === 'title' || this.phase === 'select' || this.phase === 'story' || this.phase === 'boot') return []
    const out: Actor[] = []
    if (this.player.alive) out.push(this.player)
    for (const c of this.crew) if (c.state !== 'dead' && c.state !== 'aboard' && c.state !== 'gone') out.push(c.a)
    return out
  }

  makeNoise(pos: THREE.Vector3, r: number) {
    if (this.noises.length > 20) this.noises.shift()
    this.noises.push({ pos: pos.clone(), r, t: 0.6 })
  }
  noiseAt(pos: THREE.Vector3) {
    let n = 0
    for (const s of this.noises) if (s.pos.distanceToSquared(pos) < s.r * s.r) n = 1
    return n
  }

  zombieHits(target: Actor, q: Zombie) {
    if (target === this.player) {
      if (!this.player.alive) return
      this.player.hp -= q.damage * (this.difficulty * 0.9 + 0.1)
      this.hurtT = 0
      this.player.hitFlash = 1
      this.ui.damage()
      this.shake = 0.35
      this.audio.hurt()
      if (this.carrying && this.bag > 0) {
        const lost = Math.min(this.bag, q.type === 'brute' ? 3000 : 1200)
        this.bag -= lost
        this.stats.lost += lost
        this.fx.bills(this.player.position, q.type === 'brute' ? 12 : 6)
        this.ui.cashLost(lost)
      }
      if (this.player.hp <= 0) this.playerDown()
      return
    }
    const c = this.crew.find((m) => m.a === target)
    if (c) c.takeDamage(this, q.damage * 1.5, false)
  }

  shootActor(target: Actor, dmg: number, from: Actor) {
    if (target === this.player) {
      if (!this.player.alive) return
      this.player.hp -= dmg
      this.player.hitFlash = 1
      this.killedByCrew = this.player.hp <= 0
      this.ui.damage(from.position)
      this.shake = 0.25
      this.audio.impact(this.player.position, true)
      if (this.player.hp <= 0) this.playerDown()
      return
    }
    const c = this.crew.find((m) => m.a === target)
    if (c) { c.takeDamage(this, dmg, false); this.fx.blood(c.a.chestWorld(new THREE.Vector3()), new THREE.Vector3(0, 0.3, 0), 0.6) }
  }

  onZombieKilled(q: Zombie, byPlayer: boolean, head: boolean) {
    if (!byPlayer) return
    this.stats.kills++
    if (head) this.stats.headshots++
    // the dead were people once: some of them were carrying
    if (this.stats.kills % 12 === 0) { this.reserve += 30; this.ui.toast('+30 rounds scavenged', '#d8b440', 1.5) }
    const saved = this.crew.find((c) => c.a === q.target && c.standing)
    if (saved && saved.savedT <= 0 && q.a.position.distanceTo(saved.a.position) < 3) {
      saved.savedT = 8
      saved.setLoyalty(this, 4, 'you saved them')
    }
  }

  onCrewDied(c: CrewMate) {
    this.ui.toast(`${c.def.name} is dead`, '#9a9a9a', 3)
    if (this.phase !== 'showdown' && c.traitor) for (const o of this.crew) if (o !== c && o.standing) o.setLoyalty(this, -12, `you killed ${c.def.name}`)
    if (this.phase === 'showdown') {
      const hostiles = this.crew.filter((o) => o.traitor && o.standing)
      if (!hostiles.length) setTimeout(() => this.ending(this.mode === 'blood' ? 'blood' : 'knife'), 3400)
    }
  }

  say(def: CrewDef, text: string, voice?: string) {
    this.ui.subtitle(def.name, def.color, text)
    if (voice) this.audio.voice(voice)
  }

  private playerDown() {
    const p = this.player
    p.alive = false
    p.hp = 0
    p.gunVisible = false
    p.stanceYaw = 0
    p.aimPitch = 0
    p.play('dying', 0.15, { once: true })
    save.clearRun() // no refreshing your way out of it
    // the long fall: slow motion, the colour drains, the sound sinks, then the word
    this.slowmoT = 3.2
    this.ui.eliminated(this.killedByCrew ? 'Shot by your own crew' : this.carrying ? 'The dead got you. And the money.' : 'The dead got you')
    this.audio.eliminated()
    p.root.visible = true
    this.fpsActive = false
    this.phase = 'dead'
    this.deadT = 0
    this.input.enabled = false
    this.audio.footsteps('')
    if (this.carrying) this.fx.bills(p.position, 20)
  }

  // ---------------------------------------------------------------- frame
  private frame(now: number) {
    this.clock.update(now)
    const real = Math.min(0.05, this.clock.getDelta())
    if (this.paused) { this.renderer.render(this.world.scene, this.camera); return }
    if (this.slowmoT > 0) { this.slowmoT -= real; this.timeScale = 0.3 } else this.timeScale += (1 - this.timeScale) * Math.min(1, real * 4)
    const dt = real * this.timeScale
    const playing = this.phase === 'street' || this.phase === 'hack' || this.phase === 'loot' || this.phase === 'escape' || this.phase === 'showdown'
    if (playing) { this.stats.time += real; this.updatePlayer(dt, real); this.updatePhase(dt) }
    if (this.phase === 'dead') {
      this.deadT += real
      this.player.update(dt)
      const p = this.player.position
      this.camera.position.lerp(this._v.set(p.x + 1.5, 4 + this.deadT * 0.6, p.z + 2.5), real * 1.5)
      this.camera.lookAt(p.x, 0.5, p.z)
      if (this.deadT > 5.4) this.ending(this.mode === 'blood' ? 'greedkills' : this.mode === 'knife' || this.killedByCrew ? 'betrayed' : 'overrun')
    }
    for (const c of this.crew) if (this.phase !== 'title' && this.phase !== 'select') c.update(dt, this)
    if (this.phase === 'choice' || this.phase === 'ending') {
      this.player.update(dt)
      for (const c of this.crew) if (c.state === 'idle') c.a.update(dt)
    }
    if (this.phase === 'title' || this.phase === 'story') this.titleCamera(real)
    if (this.phase === 'select') this.selectCamera(real)
    if (this.cinematic) { this.cineT += real; this.cinematic(this.cineT) }
    this.horde.update(dt)
    for (const n of this.noises) n.t -= real
    this.noises = this.noises.filter((n) => n.t > 0)
    this.fx.update(dt)
    const focus = this.player.root.visible ? this.player.position : this.camera.position
    this.world.update(dt, focus)
    this.world.followShadow(focus)
    // audio listener
    this.audio.listener.copy(this.camera.position)
    this.camera.getWorldDirection(this._v)
    this.audio.listenerYaw = Math.atan2(this._v.x, this._v.z)
    let fireD = 99
    for (const f of this.world.fires) fireD = Math.min(fireD, f.pos.distanceTo(this.camera.position))
    this.audio.update(real, this.player ? Math.max(0, this.player.hp) / this.player.maxHp : 1, fireD)
    if (playing || this.phase === 'dead') this.ui.hud(this)
    this.renderer.render(this.world.scene, this.camera)
    if (this.fpsActive && this.player.alive) this.vm.render(this.renderer, this.camera.aspect)
    this.input.endFrame()
    ;(window as any).__frames = ((window as any).__frames ?? 0) + 1
    ;(window as any).__info = this.renderer.info.render
    if (this.firstFrame) { const f = this.firstFrame; this.firstFrame = null; f() }
  }

  paused = false
  setPaused(p: boolean) { this.paused = p; this.audio.setPaused(p) }

  private titleCamera(dt: number) {
    this.titleT += dt
    const t = this.titleT * 0.05
    this.camera.position.set(Math.sin(t) * 4, 2.2 + Math.sin(t * 0.7) * 0.4, 58 - Math.cos(t) * 6)
    this.camera.lookAt(0, 2.4, 20)
    for (const c of this.candidates) if (c.a.root.visible) c.a.update(dt)
  }

  private selectCamera(dt: number) {
    const focus = this.lineupFocus ? this.candidates.find((c) => c.def.id === this.lineupFocus) : null
    const tx = focus ? focus.a.position.x * 0.6 : 0
    this._v.set(tx, 1.55, focus ? 64.6 : 66.6)
    this.camera.position.lerp(this._v, Math.min(1, dt * 3))
    this._w.set(tx, 1.25, 60)
    this.camera.lookAt(this._w)
    for (const c of this.candidates) {
      const sel = this.selected.includes(c.def.id)
      c.a.position.z += ((sel ? 60.8 : 60) - c.a.position.z) * Math.min(1, dt * 4)
      if (!c.a.busy) c.a.play('rifleIdle', 0.4)
      c.a.update(dt)
    }
  }

  private updatePlayer(dt: number, real: number) {
    const p = this.player
    const inp = this.input
    if (!p.alive) return
    // look
    this.camYaw -= inp.mouseDX * inp.sensitivity * this.sensitivity * (this.aimBlend > 0.5 ? 0.6 : 1)
    this.camPitch = THREE.MathUtils.clamp(this.camPitch - inp.mouseDY * inp.sensitivity * this.sensitivity * (this.aimBlend > 0.5 ? 0.6 : 1), -0.75, 0.55)
    if (inp.down('ArrowLeft')) this.camYaw += real * 2.2
    if (inp.down('ArrowRight')) this.camYaw -= real * 2.2
    // catch your breath: out of their reach for 5 s, you come back to 70
    this.hurtT += real
    if (this.hurtT > 5 && p.hp < 70) p.hp = Math.min(70, p.hp + real * 7)
    // touch aim assist: the crosshair leans onto a zombie close to it (phones only)
    if (inp.touch && (inp.lmb || inp.rmb)) {
      const cam = this.camera, f = cam.getWorldDirection(this._u)
      let best: Zombie | null = null, bestDot = Math.cos(0.12)
      for (const z of this.horde.list) {
        if (!z.a.alive || !z.a.root.visible) continue
        const c = z.a.chestWorld(this._t)
        const d = c.distanceTo(cam.position)
        if (d > 38) continue
        const dot = this._s.subVectors(c, cam.position).divideScalar(d).dot(f)
        if (dot > bestDot) { bestDot = dot; best = z }
      }
      if (best) {
        const c = best.a.chestWorld(this._t).sub(cam.position)
        const wantYaw = Math.atan2(c.x, c.z), wantPitch = Math.atan2(c.y, Math.hypot(c.x, c.z))
        let dy = wantYaw - this.camYaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2
        const k = Math.min(1, real * 6)
        this.camYaw += dy * k; this.camPitch += (wantPitch - this.camPitch) * k * 0.7
      }
    }
    // recoil recovers
    this.camPitch += this.recoil * real * 10
    this.recoil *= Math.max(0, 1 - real * 12)
    // move
    let mx = 0, mz = 0
    if (inp.down('KeyW') || inp.down('ArrowUp')) mz += 1
    if (inp.down('KeyS') || inp.down('ArrowDown')) mz -= 1
    if (inp.down('KeyA')) mx += 1
    if (inp.down('KeyD')) mx -= 1
    if (inp.moveX || inp.moveZ) { mx = -inp.moveX; mz = inp.moveZ }
    const moving = Math.abs(mx) > 0.05 || Math.abs(mz) > 0.05
    const reloading = this.reloadT > 0
    const aiming = inp.rmb && !reloading
    const sprint = (inp.down('ShiftLeft') || inp.down('ShiftRight')) && mz > 0 && !aiming
    const firing = inp.lmb && !sprint
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * Math.min(1, real * 10)
    const fwd = this._v.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw))
    const right = this._w.set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw))
    const dir = new THREE.Vector3().addScaledVector(fwd, mz).addScaledVector(right, -mx)
    if (dir.lengthSq() > 0) dir.normalize()
    let speed = sprint ? 5.7 : aiming ? 2.1 : 3.3
    if (this.carrying) speed *= 0.92
    if (!moving) speed = 0
    speed *= Math.min(1, Math.hypot(mx, mz))
    p.position.addScaledVector(dir, speed * dt)
    this.world.collide(p.position, p.radius)
    p.speedNow = speed
    // facing
    p.yaw = this.camYaw
    // stance: square the rifle to the crosshair when it matters
    if (aiming || firing) {
      const gd = p.gunDirWorld(new THREE.Vector3())
      const gy = Math.atan2(gd.x, gd.z)
      let d = gy - p.yaw
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      p.stanceYaw = THREE.MathUtils.clamp(p.stanceYaw - d * Math.min(1, dt * 8), -1.2, 1.2)
    } else p.stanceYaw *= 1 - Math.min(1, dt * 5)
    p.aimPitch = this.camPitch * (aiming || firing ? 1 : 0.35)
    // animation
    if (reloading) {
      p.play('rifleReload', 0.2, { once: true, timeScale: 3.27 / this.gun.reload })
    } else if (moving) {
      const local = new THREE.Vector3(mx, 0, mz)
      if (sprint) p.play('rifleRun', 0.2, { timeScale: speed / 4.8 })
      else if (Math.abs(mx) > 0 && mz === 0) p.play(mx > 0 ? 'rifleStrafeL' : 'rifleStrafeR', 0.2, { timeScale: speed / 1.6 })
      else p.play('rifleWalk', 0.2, { timeScale: (mz < 0 ? -1 : 1) * speed / 1.3 })
      void local
    } else p.play(aiming || firing ? 'rifleAim' : 'rifleIdle', 0.25)
    this.audio.footsteps(!moving ? '' : sprint ? 'run' : 'walk')
    // reload / fire
    this.fireT -= dt
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 0) { const n = Math.min(this.gun.mag - this.mag, this.reserve); this.mag += n; this.reserve -= n }
    } else if ((inp.hit('KeyR') && this.mag < this.gun.mag && this.reserve > 0) || (this.mag === 0 && this.reserve > 0 && inp.lmbPressed)) {
      this.reloadT = this.gun.reload
      p.play('rifleReload', 0.15, { once: true, restart: true, timeScale: 3.27 / this.gun.reload })
      this.vm.reload(this.gun.reload)
      this.audio.reload()
    } else if (firing && this.fireT <= 0) {
      if (this.mag > 0) this.firePlayer()
      else if (inp.lmbPressed) this.audio.empty()
    }
    this.spread = Math.max(0, this.spread - real * 0.08)
    p.update(dt)
    // pickups
    for (const k of this.pickups) {
      if (k.taken) { k.mesh.rotation.y += real; continue }
      k.mesh.rotation.y += real * 1.5
      if (k.pos.distanceTo(p.position) < 1.7) {
        if (k.kind === 'med' && p.hp >= p.maxHp) continue
        k.taken = true
        k.mesh.visible = false
        if (k.kind === 'ammo') { this.reserve += 120; this.ui.toast('+120 rounds', '#d8b440', 2) }
        else {
          p.hp = Math.min(p.maxHp, p.hp + 45); this.ui.toast('+45 health', '#e06060', 2)
          // taking the medkit while a friend bleeds next to you is noticed
          for (const c of this.crew) if (c.standing && c.a.hp < c.a.maxHp * 0.5 && c.a.position.distanceTo(p.position) < 10) c.setLoyalty(this, -5, 'saw you take the medkit')
        }
        this.audio.ui('good')
      }
    }
    this.vm.update(real, { moving, sprint, aiming, lookDX: inp.mouseDX, lookDY: inp.mouseDY })
    this.updateCamera(real, moving ? (sprint ? 12 : 8) : 0)
    this.aimAtCrew(real, aiming)
    // the weapon light rides under the barrel
    this.flash.position.copy(this._v.set(0.12, -0.12, -0.3).applyMatrix4(this.camera.matrixWorld))
    this.flash.target.position.copy(this._w.set(0.02, -0.03, -10).applyMatrix4(this.camera.matrixWorld))
    this.flash.intensity = 13
  }

  /** Point a gun at a crewmate and they notice. Keep it there and they answer in kind. */
  private aimAtCrew(real: number, aiming: boolean) {
    if (this.phase === 'showdown') return
    let held: CrewMate | null = null
    if (aiming) {
      const o = this.camera.position, d = this.camera.getWorldDirection(new THREE.Vector3())
      const wall = this.world.raycast(o, d, 30) ?? 30
      let best = Infinity
      for (const c of this.crew) {
        if (!c.standing || c.state === 'hostile') continue
        const h = c.a.rayHit(o, d, Math.min(30, wall))
        if (h && h.t < best) { best = h.t; held = c }
      }
    }
    for (const c of this.crew) {
      if (c === held) c.aimedT += real
      else c.aimedT = Math.max(0, c.aimedT - real * 0.5)
      c.warnCool -= real
      if (c !== held || !c.standing || c.state === 'hostile') continue
      if (c.aimedT > 0.45 && c.warnCool <= 0) {
        c.warnCool = 8
        c.bark(this, 'warn')
        c.setLoyalty(this, -4, 'you pointed a gun at them')
      }
      if (c.aimedT > 1.7) c.standoff(this)
    }
  }

  private updateCamera(real: number, bobRate: number) {
    const p = this.player
    const yaw = this.camYaw, pitch = this.camPitch
    const f = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    if (bobRate) this.bobT += real * bobRate
    const bob = bobRate ? Math.abs(Math.sin(this.bobT)) * 0.035 * (1 - this.aimBlend * 0.7) : 0
    const cam = this.camera
    cam.position.set(p.position.x, 1.62 + bob, p.position.z)
    if (this.shake > 0) { this.shake -= real; cam.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shake * 0.12, (Math.random() - 0.5) * this.shake * 0.12, 0)) }
    cam.lookAt(cam.position.clone().add(f))
    cam.updateMatrixWorld()
    // portrait phones: keep a usable side-to-side view instead of a letterbox slit
    const asp = cam.aspect
    const mobileLandscape = this.input.touch && asp >= 1 && innerHeight <= 600
    const base = asp < 1 ? Math.min(96, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(31)) / asp))) : mobileLandscape ? 82 : 72
    const fov = THREE.MathUtils.lerp(base, base * 0.72, this.aimBlend)
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix() }
  }

  private firePlayer() {
    const p = this.player
    const gun = this.gun
    this.mag--
    this.fireT = 60 / gun.rpm
    this.stats.shots++
    const cam = this.camera
    const muzzle = this.vm.muzzleWorld(cam, new THREE.Vector3())
    this.vm.fire()
    this.fx.muzzle(muzzle, 0.6)
    this.audio.gun(gun.kind, undefined, true)
    this.makeNoise(p.position, 40)
    this.recoil += gun.kind === 'shotgun' ? 0.045 : 0.012
    this.shake = Math.max(this.shake, 0.06)
    const baseSpread = gun.spread * (this.aimBlend > 0.5 ? 0.35 : 1) + this.spread + (p.speedNow > 0.5 ? 0.012 : 0)
    this.spread = Math.min(0.06, this.spread + 0.008)
    const f = cam.getWorldDirection(new THREE.Vector3())
    let anyHit = false, anyHead = false
    for (let k = 0; k < gun.pellets; k++) {
      const dir = f.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2).multiplyScalar(baseSpread)).normalize()
      const origin = cam.position.clone()
      const skip = 0.25
      const wt = this.world.raycast(origin.clone().addScaledVector(dir, skip), dir, gun.range)
      const worldT = wt === null ? gun.range + skip : wt + skip
      let best: { t: number; head: boolean; z?: Zombie; c?: CrewMate } | null = null
      for (const z of this.horde.list) {
        if (!z.a.alive || !z.a.root.visible) continue
        const h = z.a.rayHit(origin, dir, worldT)
        if (h && h.t > skip && (!best || h.t < best.t)) best = { ...h, z }
      }
      for (const c of this.crew) {
        if (!c.a.alive || c.state === 'dead' || c.state === 'downed') continue
        // spraying at the horde past a friend doesn't hit them; aiming at them on purpose does
        if (c.state !== 'hostile' && c.aimedT < 0.25) continue
        const h = c.a.rayHit(origin, dir, worldT)
        if (h && h.t > skip && (!best || h.t < best.t)) best = { ...h, c }
      }
      let drum = -1
      for (let i = 0; i < this.world.explosives.length; i++) {
        const ex = this.world.explosives[i]
        if (!ex.alive) continue
        const th = raySphereT(origin, dir, ex.pos, 0.55)
        if (th !== null && th > skip && th < worldT + 0.6 && (!best || th < best.t)) { best = null; drum = i; break }
      }
      if (drum >= 0) { this.blowDrum(drum, true); anyHit = true; continue }
      const t = best ? best.t : worldT
      const end = origin.clone().addScaledVector(dir, t)
      if (k < 3) this.fx.tracer(muzzle, end)
      const dmgFall = gun.kind === 'shotgun' ? Math.max(0.3, 1 - t / 25) : 1
      if (best?.z) {
        this.horde.damage(best.z, gun.damage * 1.6 * dmgFall, p.position, best.head, true)
        this.fx.blood(end, dir, best.head ? 1.5 : 0.8)
        this.audio.impact(end, true)
        anyHit = true; anyHead ||= best.head
      } else if (best?.c) {
        const c = best.c
        c.takeDamage(this, gun.damage * dmgFall * (c.state === 'hostile' && c.traitor ? (best.head ? 2.2 : 1) : 0.5), true)
        this.fx.blood(end, dir, 1)
        this.audio.impact(end, true)
        anyHit = true; anyHead ||= best.head
      } else if (wt !== null) {
        this.fx.sparks(end)
        if (k === 0) this.audio.impact(end, false)
      }
    }
    if (anyHit) { this.stats.hits++; this.ui.hitmarker(anyHead) }
  }

  blowDrum(i: number, byPlayer: boolean) {
    const pos = this.world.explode(i)
    if (!pos) return
    this.audio.play('explosion', { pos, volume: 1.2, range: 120 })
    this.shake = Math.max(this.shake, Math.max(0, 1 - pos.distanceTo(this.player.position) / 25))
    this.makeNoise(pos, 70)
    this.fx.sparks(pos.clone().setY(1))
    for (const z of this.horde.list) {
      if (!z.a.alive) continue
      const d = z.a.position.distanceTo(pos)
      if (d < 6.5) this.horde.damage(z, 450 * (1 - d / 6.5) + 30, pos, false, byPlayer)
    }
    for (const c of this.crew) {
      if (!c.standing) continue
      const d = c.a.position.distanceTo(pos)
      if (d < 5) {
        c.takeDamage(this, 70 * (1 - d / 5), false)
        if (byPlayer && c.state !== 'hostile') { c.loyalty = Math.max(0, c.loyalty - 10); this.ui.toast(`${c.def.name} got caught in your blast  Loyalty −10`, '#e05a4a') }
      }
    }
    const dp = this.player.position.distanceTo(pos)
    if (dp < 5 && this.player.alive) { this.player.hp -= 55 * (1 - dp / 5); this.ui.damage(); if (this.player.hp <= 0) this.playerDown() }
    // chain reaction
    this.world.explosives.forEach((ex, j) => { if (ex.alive && ex.pos.distanceTo(pos) < 4.5) setTimeout(() => this.blowDrum(j, byPlayer), 180) })
  }

  private updatePhase(dt: number) {
    const p = this.player
    const inp = this.input
    let prompt: string | null = null
    let progress: number | null = null
    // revive a downed crewmate (hold E)
    const downed = this.crew.find((c) => c.state === 'downed' && c.a.position.distanceTo(p.position) < 2)
    if (downed) {
      prompt = `Hold ${this.input.touch ? 'USE' : 'E'} · Revive ${downed.def.name}`
      const medic = this.crew.some((c) => c.def.perk === 'medic' && c.standing)
      if (inp.down('KeyE')) {
        downed.reviveProgress += dt / (medic ? 1.5 : 2.8)
        progress = downed.reviveProgress
        if (downed.reviveProgress >= 1) { downed.revive(this); this.stats.revives++ }
      } else downed.reviveProgress = Math.max(0, downed.reviveProgress - dt)
    }
    if (this.phase === 'street') {
      this.dangerBoost = Math.max(0, (20 - p.position.z) / 120)
      this.audio.setTension(0.3 + this.dangerBoost)
      if (!prompt && p.position.distanceTo(POINTS.bunker) < 5) {
        prompt = `${this.input.touch ? 'USE' : 'E'} · Crack the vault`
        if (inp.hit('KeyE')) this.startHack()
      }
    } else if (this.phase === 'hack') {
      const working = this.hacker ? this.hacker.state === 'hack' && this.hacker.a.position.distanceTo(this.hackSpot) < 1.2 : p.position.distanceTo(this.hackSpot) < 4
      if (working) this.hackProgress += dt / this.hackTime
      if (this.hacker && this.hacker.state === 'downed') this.ui.objective(`Revive ${this.hacker.def.name} to keep cracking`)
      else if (this.hacker) this.ui.objective(`Defend ${this.hacker.def.name} while the vault is cracked`)
      if (!this.hacker && !working) this.ui.objective('Get back to the panel to keep cracking')
      this.ui.hack(this.hackProgress)
      if (this.hackProgress >= 1) { this.ui.hack(null); this.vaultCracked() }
    } else if (this.phase === 'loot') {
      if (this.world.vaultOpen > 0 && this.world.vaultOpen < 1) this.world.vaultOpen = Math.min(1, this.world.vaultOpen + dt * 0.4)
      // the doors part and the vault is packed with the dead: they were guarding it the whole time
      if (this.world.vaultOpen >= 0.5 && !this.vaultHorde) {
        this.vaultHorde = true
        for (let i = 0; i < 9; i++) {
          const z = this.horde.spawn(-4 + (i % 3) * 4, -91 + Math.floor(i / 3) * 3, 'chase', i === 4 ? 'brute' : i % 3 === 0 ? 'runner' : undefined)
          if (z) z.a.yaw = 0
        }
        this.ui.toast('THE VAULT IS FULL OF THEM', '#e05a4a', 3)
      }
      if (!prompt && p.position.distanceTo(POINTS.vaultInside) < 2.4) {
        prompt = `${this.input.touch ? 'USE' : 'E'} · Take the money`
        if (inp.hit('KeyE')) this.takeMoney()
      }
    } else if (this.phase === 'escape') {
      if (!prompt && p.position.distanceTo(POINTS.van) < 5.5) {
        prompt = `${this.input.touch ? 'USE' : 'E'} · Load the van`
        if (inp.hit('KeyE')) { this.ui.prompt(null); this.reachVan(); return }
      }
    }
    this.ui.prompt(prompt, progress)
    // beacon over the objective
    const obj = this.objectivePos()
    this.beacon.visible = !!obj
    if (obj) { this.beacon.position.set(obj.x, 30, obj.z); (this.beacon.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.06 * Math.sin(performance.now() * 0.004) }
  }

  storyCaption(i: number) { return STORY[i] }
  objectiveScreen(): { x: number; y: number; dist: number; behind: boolean } | null {
    const obj = this.objectivePos()
    if (!obj) return null
    const v = obj.clone().setY(2.5).project(this.camera)
    const toObj = obj.clone().sub(this.camera.position)
    const behind = toObj.dot(this.camera.getWorldDirection(new THREE.Vector3())) < 0
    return { x: v.x, y: v.y, dist: obj.distanceTo(this.player.position), behind }
  }
  crewScreen(c: CrewMate) {
    const v = c.a.headWorld(new THREE.Vector3()).add(new THREE.Vector3(0, 0.35, 0)).project(this.camera)
    const toC = c.a.position.clone().sub(this.camera.position)
    return { x: v.x, y: v.y, visible: toC.dot(this.camera.getWorldDirection(new THREE.Vector3())) > 0 && toC.length() < 40 }
  }
}

void UP
