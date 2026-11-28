import * as THREE from 'three'
import { Actor } from './actor'
import type { Game } from './game'

export type ZType = 'walker' | 'runner' | 'brute' | 'turned'

const TURNED_MODELS = ['m_prisoner', 'm_tee', 'm_denim', 'm_shorts', 'm_track', 'f_dress', 'f_skirt', 'm_hawker', 'm_doctor']
const SPAWNS: [number, number][] = [
  [0, 84], [-6, 84], [6, 84], [0, -98.5], [-20, -92], [20, -92], [-56, 0], [56, 0], [56, -5], [-56, 6],
  [0, 30], [0, -30], [26, 0], [-26, 0], [44, 2], [-44, -6], [0, 50], [0, -50], [-24, -82], [24, -82], [0, 10], [0, -12],
  // the bunker plaza: they come out of every alley
  [-12, -70], [12, -70], [-12, -96], [12, -96], [-10, -64], [10, -64], [-8, -80], [8, -82],
]

export class Zombie {
  type: ZType
  speed = 1.2
  damage = 12
  state: 'pool' | 'idle' | 'chase' | 'attack' | 'dead' = 'pool'
  target: Actor | null = null
  attackT = 0
  hitPending = -1
  groanT = Math.random() * 5
  deadT = 0
  screamed = false
  wanderT = 0
  wanderDir = new THREE.Vector3()
  pitch = 1
  staggerT = 0
  topple = 0
  /** Which side this one circles to: a pack surrounds instead of queueing. */
  flank = Math.random() * 2 - 1
  lungeT = 0
  lungeCD = 0
  sideT = 0
  sideDir = 1
  checkT = 0
  checkPos = new THREE.Vector3()
  noiseGoal: THREE.Vector3 | null = null
  scentT = 8
  hopT = 0
  hopDir = new THREE.Vector3()
  dodgeCD = 1
  constructor(public a: Actor, type: ZType) { this.type = type }
}

export class Horde {
  list: Zombie[] = []
  spawnT = 0
  target = 0
  kills = 0
  nearBunker = false
  rage = 0
  frozen = false
  private _v = new THREE.Vector3()
  private _w = new THREE.Vector3()
  private _u = new THREE.Vector3()
  private _f = new THREE.Vector3()

  constructor(private g: Game) {}

  async create(counts: { walker: number; brute: number; turned: number }) {
    const jobs: Promise<Zombie>[] = []
    const walker = { walk: 'Walk_InPlace', walk2: 'Walk1_InPlace', run: 'Run_InPlace', attack: 'Attack', idle: 'Idle', dieB: 'FallingBack', dieF: 'FallingForward' }
    const brute = { walk: 'Zombie_Walk_Root', run: 'Zombie_Walk_Root', idle: 'Zombie_Idle', attack: 'Zombie_Skill', scream: 'Zombie_EnemySpotted' }
    const turned = { walk: 'walk', run: 'run', attack: 'jab', idle: 'idle', dieB: 'dying', dieF: 'fall' }
    for (let i = 0; i < counts.walker; i++) {
      const tint = new THREE.Color().setHSL(0.25 + Math.random() * 0.08, 0.15, 0.75 + Math.random() * 0.25)
      jobs.push(Actor.createCustom('zombies/walker.glb', 'zombie', walker, { height: 1.72 + Math.random() * 0.14, tint }).then((a) => new Zombie(a, i % 2 === 1 ? 'runner' : 'walker')))
    }
    for (let i = 0; i < counts.brute; i++) jobs.push(Actor.createCustom('zombies/hazmat.glb', 'zombie', brute, { height: 1.95, inPlace: ['Zombie_Walk_Root'] }).then((a) => new Zombie(a, 'brute')))
    for (let i = 0; i < counts.turned; i++) {
      const m = TURNED_MODELS[i % TURNED_MODELS.length]
      jobs.push(Actor.create(m, 'zombie', { tint: new THREE.Color(0.52, 0.62, 0.46), zombie: true }).then((a) => { a.alias = turned; return new Zombie(a, 'turned') }))
    }
    this.list = await Promise.all(jobs)
    for (const z of this.list) {
      z.a.root.visible = false
      z.a.alive = false
      this.g.world.scene.add(z.a.root)
    }
  }

  get alive() { return this.list.filter((z) => z.state !== 'pool' && z.state !== 'dead') }

  spawn(x: number, z: number, state: 'idle' | 'chase' = 'chase', prefer?: ZType) {
    let pool = this.list.filter((q) => q.state === 'pool')
    if (prefer) { const p = pool.filter((q) => q.type === prefer); if (p.length) pool = p }
    if (!pool.length) return null
    const q = pool[Math.floor(Math.random() * pool.length)]
    const a = q.a
    q.state = state
    a.alive = true
    a.root.visible = true
    a.position.set(x + (Math.random() - 0.5) * 2, 0, z + (Math.random() - 0.5) * 2)
    a.root.rotation.x = 0
    a.body.position.y = 0
    a.yaw = Math.random() * Math.PI * 2
    q.topple = 0
    q.screamed = false
    q.deadT = 0
    q.staggerT = 0
    q.pitch = 0.85 + Math.random() * 0.35
    q.flank = Math.random() * 2 - 1
    q.lungeT = 0; q.lungeCD = 1 + Math.random() * 2; q.sideT = 0; q.hopT = 0; q.noiseGoal = null; q.scentT = 4 + Math.random() * 8
    const diff = this.g.difficulty
    if (q.type === 'walker') { a.maxHp = 90; q.speed = 1.5 + Math.random() * 0.8; q.damage = 11 }
    if (q.type === 'runner') { a.maxHp = 70; q.speed = 4.3 + Math.random() * 0.9; q.damage = 9 }
    if (q.type === 'brute') { a.maxHp = 320; q.speed = 1.6; q.damage = 24 }
    if (q.type === 'turned') { a.maxHp = 75; q.speed = 1.1 + Math.random() * 0.5; q.damage = 10 }
    a.maxHp *= diff
    a.hp = a.maxHp
    a.zombieArms = q.type === 'turned' ? 0.85 : 0
    a.play(state === 'idle' ? 'idle' : q.type === 'runner' ? 'run' : 'walk', 0.01, { restart: true })
    if (state === 'chase' && Math.random() < 0.3) setTimeout(() => this.roar(q), 400)
    a.mixer.setTime(Math.random() * 3)
    return q
  }

  /** Bring a zombie in from a spawn point the player cannot see, at a distance. */
  spawnOffscreen(prefer?: ZType) {
    const p = this.g.player.position
    const cam = this.g.camera
    const fwd = this._v.set(0, 0, -1).applyQuaternion(cam.quaternion)
    const options = SPAWNS.filter(([x, z]) => {
      if (Math.abs(x) < 6.5 && z > -95.5 && z < -77.5) return false // the bunker
      const d = Math.hypot(x - p.x, z - p.z)
      if (d < (this.nearBunker ? 18 : 26) || d > 70) return false
      const dir = this._w.set(x - p.x, 0, z - p.z).normalize()
      return dir.dot(fwd) < 0.55 || d > 30
    })
    if (!options.length) return null
    const [x, z] = options[Math.floor(Math.random() * options.length)]
    return this.spawn(x, z, 'chase', prefer)
  }

  damage(q: Zombie, amount: number, from: THREE.Vector3, head: boolean, byPlayer: boolean) {
    const a = q.a
    if (!a.alive) return
    a.hp -= amount * (head ? (q.type === 'brute' ? 2 : 3) : 1)
    a.hitFlash = 1
    if (q.state === 'idle') q.state = 'chase'
    if (q.type !== 'brute' && (head || amount > 30)) q.staggerT = 0.1
    if (a.hp <= 0) this.kill(q, from, byPlayer, head)
  }

  kill(q: Zombie, from: THREE.Vector3, byPlayer: boolean, head: boolean) {
    const a = q.a
    a.alive = false
    q.state = 'dead'
    q.deadT = 0
    q.hopT = 0; q.lungeT = 0; a.body.position.y = 0
    a.zombieArms = 0
    this.kills++
    this.g.onZombieKilled(q, byPlayer, head)
    this.g.audio.groan(a.position, 'die', q.pitch)
    // fall away from the shot
    const toShooter = this._v.subVectors(from, a.position).setY(0).normalize()
    const fwd = this._w.set(Math.sin(a.yaw), 0, Math.cos(a.yaw))
    const facing = fwd.dot(toShooter) > 0
    if (a.has('dieB')) a.play(facing ? 'dieB' : 'dieF', 0.12, { once: true, timeScale: 1.1 })
    else { q.topple = 0.0001; a.play('idle', 0.2) }
    this.g.fx.bloodPoolAt(a.position, q.type === 'brute' ? 2.2 : 1.5)
  }

  update(dt: number) {
    const g = this.g
    // director
    if (!this.frozen) {
      this.spawnT -= dt
      const alive = this.alive.length
      const target = Math.min(this.list.length, this.target + Math.round(this.rage * 8) + Math.min(10, Math.floor(g.stats.time / 50)))
      if (this.spawnT <= 0 && alive < target) {
        this.spawnT = (g.phase === 'escape' ? 0.6 : g.phase === 'hack' ? 0.8 : 1.1) * (1 - this.rage * 0.5)
        // they come in packs
        if (Math.random() < 0.25 && alive + 2 < target) { this.spawnOffscreen('runner'); this.spawnOffscreen() }
        const r = Math.random()
        this.spawnOffscreen(r < 0.08 + g.dangerBoost * 0.08 + this.rage * 0.08 ? 'brute' : r < 0.3 + this.rage * 0.15 ? 'runner' : undefined)
      }
    }
    // the closer to the bunker, the thicker and hungrier they get
    const bz = g.player.position.distanceTo(g.bunkerPos)
    this.nearBunker = bz < 45
    this.rage = THREE.MathUtils.clamp(1 - (bz - 10) / 60, 0, 1)
    const targets = g.targetsForZombies()
    for (const q of this.list) {
      const a = q.a
      if (q.state === 'pool') continue
      if (q.state === 'dead') {
        q.deadT += dt
        if (q.topple > 0 && q.topple < 1) { q.topple = Math.min(1, q.topple + dt * 1.8); a.root.rotation.x = -q.topple * q.topple * 1.5 }
        if (q.deadT > 9) a.body.position.y -= dt * 0.25
        if (q.deadT > 12) { q.state = 'pool'; a.root.visible = false }
        else if (a.root.visible) a.update(dt)
        continue
      }
      if (this.frozen) { a.update(dt * 0.15); continue }
      // pick the nearest living target
      let best: Actor | null = null, bestD = Infinity
      for (const t of targets) {
        // the player is the prey they want: the crew only draw them when much closer
        const d = a.position.distanceToSquared(t.position) * (t === g.player ? 0.62 : 1)
        if (d < bestD) { bestD = d; best = t }
      }
      // anyone they brush past on the way is fair game
      if (best === g.player) for (const t of targets) if (t !== g.player && a.position.distanceToSquared(t.position) < 2.6) { best = t; break }
      q.target = best
      const dist = best ? a.position.distanceTo(best.position) : Infinity
      if (q.state === 'idle') {
        q.wanderT -= dt
        if (q.wanderT <= 0) { q.wanderT = 3 + Math.random() * 4; q.wanderDir.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize() }
        // standing still doesn't hide you: they catch your scent, sooner the closer you are
        q.scentT -= dt * (1 + Math.max(0, 60 - dist) / 15)
        if (best && (dist < 26 || q.scentT <= 0 || g.noiseAt(a.position) > 0.5)) { q.state = 'chase'; this.roar(q) }
        if (q.wanderT > 1.5) {
          a.yaw = turnTo(a.yaw, Math.atan2(q.wanderDir.x, q.wanderDir.z), dt * 1.5)
          a.position.addScaledVector(q.wanderDir, 0.35 * dt)
          a.play('walk', 0.5, { timeScale: 0.45 })
        } else a.play('idle', 0.5)
      }
      q.groanT -= dt
      if (q.groanT <= 0 && dist < 34) { q.groanT = 3 + Math.random() * 6; g.audio.groan(a.position, 'moan', q.pitch) }
      if (q.state === 'chase' && best) {
        if (q.type === 'brute' && !q.screamed && dist < 22) {
          q.screamed = true
          a.play('scream', 0.2, { once: true })
          g.audio.groan(a.position, 'scream', 0.8)
        }
        const dir = this._v.subVectors(best.position, a.position).setY(0)
        if (dist < 3) a.yaw = turnTo(a.yaw, Math.atan2(dir.x, dir.z), dt * 8)
        if (dist < (q.type === 'brute' ? 1.6 : 1.25) && q.attackT <= 0) {
          q.state = 'attack'
          q.attackT = q.type === 'brute' ? 2 : 1.4
          q.hitPending = q.type === 'brute' ? 0.7 : 0.4
          a.play('attack', 0.12, { once: true, restart: true, timeScale: q.type === 'turned' ? 0.8 : 1 })
          g.audio.groan(a.position, 'attack', q.pitch)
        } else if (!a.busy) {
          let speed = q.speed
          // frenzy: once they're close and can see you, they stop shambling
          if (dist < 15) speed *= (q.type === 'brute' ? 1.2 : q.type === 'runner' ? 1.1 : 1.45) + this.rage * 0.25
          if (q.staggerT > 0) { q.staggerT -= dt; speed *= 0.25 }
          q.lungeCD -= dt
          if (q.type !== 'brute' && dist > 1.6 && dist < 4.6 && q.lungeCD <= 0) { q.lungeT = 0.42; q.lungeCD = 2.2 + Math.random() * 1.5; g.audio.groan(a.position, 'attack', q.pitch) }
          if (q.lungeT > 0) { q.lungeT -= dt; speed = 7.5; a.body.position.y = Math.sin(Math.PI * Math.max(0, 1 - q.lungeT / 0.42)) * 0.55 } else if (q.hopT <= 0) a.body.position.y = 0
          // they see the barrel on them and break sideways
          q.dodgeCD -= dt
          if (q.dodgeCD <= 0 && q.type !== 'brute' && dist > 6 && dist < 28 && best === g.player) {
            q.dodgeCD = 1.2 + Math.random()
            const cam = g.camera, to = this._u.subVectors(a.position, cam.position).setY(0).normalize()
            const f = cam.getWorldDirection(this._f).setY(0).normalize()
            if (to.dot(f) > 0.992 && Math.random() < (q.type === 'runner' ? 0.6 : 0.35)) { q.sideT = 0.45; q.sideDir = Math.random() < 0.5 ? -1 : 1; speed *= 1.6 }
          }
          if (dist < 1.05) speed = 0
          // surround: aim for a point beside the target, closing as they get near
          const goal = this._w.copy(best.position)
          if (dist > 3) {
            const side = Math.min(5, dist * 0.35) * q.flank
            goal.x += -dir.z / Math.max(0.001, dir.length()) * side
            goal.z += dir.x / Math.max(0.001, dir.length()) * side
          }
          const mv = goal.sub(a.position).setY(0)
          if (mv.lengthSq() > 1e-4) mv.normalize()
          // blocked by a car or a wall: slide round it
          q.checkT -= dt
          if (q.checkT <= 0) {
            if (speed > 0.5 && a.position.distanceTo(q.checkPos) < speed * 0.25) {
              // a car in the way: over it, not around it
              if (q.type !== 'brute' && q.hopT <= 0 && g.world.lowObstacleNear(a.position, a.radius + 0.6)) { q.hopT = 0.75; q.hopDir.copy(mv) }
              else { q.sideT = 1.1; q.sideDir = Math.random() < 0.5 ? -1 : 1 }
            }
            q.checkT = 0.7; q.checkPos.copy(a.position)
          }
          if (q.sideT > 0) { q.sideT -= dt; const sx = -mv.z * q.sideDir, sz = mv.x * q.sideDir; mv.x = mv.x * 0.3 + sx; mv.z = mv.z * 0.3 + sz; mv.normalize() }
          if (q.hopT > 0) {
            q.hopT -= dt
            a.position.addScaledVector(q.hopDir, Math.max(3.8, speed) * dt)
            a.body.position.y = Math.sin(Math.PI * Math.max(0, 1 - q.hopT / 0.75)) * 1.25
            if (q.hopT <= 0) a.body.position.y = 0
          } else a.position.addScaledVector(mv, speed * dt)
          a.yaw = turnTo(a.yaw, Math.atan2(mv.x, mv.z), dt * (q.type === 'runner' || q.lungeT > 0 ? 8 : 4))
          a.play(q.type === 'runner' || speed > 2.6 ? 'run' : 'walk', 0.3, { timeScale: q.type === 'runner' || speed > 2.6 ? speed / 3.6 : q.type === 'brute' ? 0.9 * speed / q.speed : speed / 1.15 })
          a.zombieArms = q.type === 'turned' ? 0.85 : 0
        }
      }
      // heard a gunshot but nobody's in sight: go and look
      if (q.state === 'chase' && dist > 40) {
        if (!q.noiseGoal && g.noiseAt(a.position) > 0.5) q.noiseGoal = g.player.position.clone()
        if (q.noiseGoal) {
          const v = this._v.subVectors(q.noiseGoal, a.position).setY(0)
          if (v.length() < 2) q.noiseGoal = null
          else { v.normalize(); a.position.addScaledVector(v, q.speed * 1.2 * dt); a.yaw = turnTo(a.yaw, Math.atan2(v.x, v.z), dt * 3) }
        }
      }
      if (q.state === 'attack') {
        if (q.hitPending > 0) {
          q.hitPending -= dt
          if (q.hitPending <= 0 && best && best.position.distanceTo(a.position) < (q.type === 'brute' ? 2.1 : 1.7)) g.zombieHits(best, q)
        }
        if (!a.busy) q.state = 'chase'
      }
      q.attackT -= dt
      // separation
      for (const o of this.list) {
        if (o === q || o.state === 'pool' || o.state === 'dead') continue
        const dx = a.position.x - o.a.position.x, dz = a.position.z - o.a.position.z
        const d2 = dx * dx + dz * dz
        if (d2 < 0.5 && d2 > 1e-6) { const d = Math.sqrt(d2); a.position.x += dx / d * (0.71 - d) * 0.5; a.position.z += dz / d * (0.71 - d) * 0.5 }
      }
      if (q.hopT <= 0) g.world.collide(a.position, a.radius)
      const d2 = a.position.distanceToSquared(g.camera.position)
      const near = d2 < 58 * 58
      a.setShadow(d2 < 24 * 24)
      a.root.visible = near
      if (near) a.update(dt)
      else a.mixer.update(dt)
    }
  }

  private roarT = 0
  /** A roar when one locks on: a warning, and it spreads to the rest. */
  roar(q: Zombie) {
    const now = performance.now()
    if (now - this.roarT < 1400 || Math.random() > 0.55) return
    this.roarT = now
    this.g.audio.play(['z_roar1', 'z_roar2', 'z_roar3'][Math.floor(Math.random() * 3)], { pos: q.a.position, volume: 0.9, rate: q.pitch, range: 60 })
    for (const o of this.list) if (o.state === 'idle' && o.a.position.distanceTo(q.a.position) < 14) o.state = 'chase'
  }

  clearAround(p: THREE.Vector3, r: number) {
    for (const q of this.list) if (q.state !== 'pool' && q.state !== 'dead' && q.a.position.distanceTo(p) < r) { q.state = 'pool'; q.a.alive = false; q.a.root.visible = false }
  }
}

export function turnTo(cur: number, target: number, step: number) {
  let d = target - cur
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return cur + Math.max(-step, Math.min(step, d))
}
