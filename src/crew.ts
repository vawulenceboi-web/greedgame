import * as THREE from 'three'
import { Actor, GUNS } from './actor'
import type { CrewDef } from './data'
import type { Game } from './game'
import { turnTo, type Zombie } from './zombies'

export type CrewState = 'follow' | 'hack' | 'downed' | 'dead' | 'hostile' | 'aboard' | 'idle'

const SLOTS = [new THREE.Vector3(-1.7, 0, -1.3), new THREE.Vector3(1.8, 0, -1.6), new THREE.Vector3(0.2, 0, -3.0)]

export class CrewMate {
  state: CrewState = 'follow'
  loyalty: number
  fireT = 0
  burst = 0
  aimT = 0
  target: Zombie | null = null
  downT = 0
  reviveProgress = 0
  stuckT = 0
  lastPos = new THREE.Vector3()
  slot: THREE.Vector3
  strafeT = 0
  strafeDir = 1
  savedT = 0
  healT = 12
  kills = 0
  traitor = false
  private _v = new THREE.Vector3()
  private _w = new THREE.Vector3()

  constructor(public def: CrewDef, public a: Actor, index: number) {
    this.loyalty = def.loyalty
    this.slot = SLOTS[index % SLOTS.length]
    a.maxHp = a.hp = def.hp
    a.name = def.name
  }

  get standing() { return this.state !== 'downed' && this.state !== 'dead' && this.a.alive }

  bark(g: Game, key: keyof CrewDef['lines']) {
    g.say(this.def, this.def.lines[key], `${this.def.id}_${key}`)
  }

  update(dt: number, g: Game) {
    const a = this.a
    const p = g.player
    if (this.state === 'dead') { a.update(dt); return }
    if (this.state === 'aboard') return
    if (this.state === 'downed') {
      this.downT += dt
      if (!a.busy && a.current !== 'writhe') a.play('writhe', 0.6)
      if (this.downT > 30) this.die(g)
      a.update(dt)
      return
    }
    this.savedT -= dt
    const gun = GUNS[a.gunKind ?? 'ak47']
    this.fireT -= dt
    // medic: patch the player up
    if (this.def.perk === 'medic' && this.state === 'follow') {
      this.healT -= dt
      if (this.healT <= 0 && p.hp < 60 && a.position.distanceTo(p.position) < 8) {
        this.healT = 22
        p.hp = Math.min(p.maxHp, p.hp + 35)
        g.ui.toast(`${this.def.name} patched you up  +35`, this.def.color)
        g.audio.ui('good')
      }
    }

    if (this.state === 'hostile') { this.hostile(dt, g); return }

    // choose a zombie to shoot
    const range = this.def.perk === 'marksman' ? 45 : gun.kind === 'shotgun' ? 16 : 30
    this.aimT -= dt
    if (this.aimT <= 0) {
      this.aimT = 0.35
      let best: Zombie | null = null, bestScore = Infinity
      const eye = a.chestWorld(this._v)
      for (const z of g.horde.list) {
        if (!z.a.alive || z.state === 'pool' || z.state === 'dead') continue
        const d = z.a.position.distanceTo(a.position)
        if (d > range) continue
        // threats to the player first
        const score = d - (z.target === p ? 6 : 0) - (z.target === a ? 4 : 0)
        if (score < bestScore && g.world.lineOfSight(eye, z.a.chestWorld(this._w))) { best = z; bestScore = score }
      }
      this.target = best
    }

    // movement
    let goal: THREE.Vector3
    if (this.state === 'hack') goal = g.hackSpot.clone()
    else {
      goal = this._w.copy(this.slot).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw).add(p.position)
      if (this.state === 'idle') goal = a.position.clone()
    }
    const toGoal = this._v.subVectors(goal, a.position).setY(0)
    const dist = toGoal.length()
    const playerDist = a.position.distanceTo(p.position)
    let speed = 0
    if (this.state === 'hack') speed = dist > 0.4 ? 3.4 : 0
    else if (dist > 1.2) speed = playerDist > 9 ? 4.6 : dist > 4 ? 3.2 : 1.6
    const shooting = this.target && this.target.a.alive
    if (shooting && speed > 3.4 && playerDist < 14) speed = 1.6
    if (speed > 0) {
      toGoal.normalize()
      a.position.addScaledVector(toGoal, speed * dt)
    }
    // stuck behind something: catch up out of sight
    this.stuckT += dt
    if (this.stuckT > 2) {
      if (a.position.distanceTo(this.lastPos) < 0.6 && playerDist > 12) {
        const behind = this._w.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)).multiplyScalar(-4).add(p.position)
        a.position.copy(behind)
      }
      this.stuckT = 0
      this.lastPos.copy(a.position)
    }
    g.world.collide(a.position, a.radius)
    // separation from the player and each other
    for (const o of [p, ...g.crew.map((c) => c.a)]) {
      if (o === a) continue
      const dx = a.position.x - o.position.x, dz = a.position.z - o.position.z
      const d = Math.hypot(dx, dz)
      if (d < 0.8 && d > 1e-4) { a.position.x += dx / d * (0.8 - d) * 0.6; a.position.z += dz / d * (0.8 - d) * 0.6 }
    }

    // facing and animation
    if (shooting) {
      const tp = this.target!.a.position
      const yawT = Math.atan2(tp.x - a.position.x, tp.z - a.position.z)
      a.yaw = turnTo(a.yaw, yawT, dt * 7)
      this.alignStance(dt)
      const facing = Math.abs(angleDiff(a.yaw, yawT)) < 0.25
      if (speed > 0.5) {
        const local = this._w.copy(toGoal).applyAxisAngle(new THREE.Vector3(0, 1, 0), -a.yaw)
        a.play(Math.abs(local.x) > Math.abs(local.z) ? (local.x > 0 ? 'rifleStrafeL' : 'rifleStrafeR') : 'rifleWalk', 0.25, { timeScale: local.z < -0.3 ? -1 : 1 })
      } else a.play('rifleAim', 0.25)
      if (facing && this.fireT <= 0) this.shoot(g, gun)
    } else {
      a.stanceYaw *= 1 - Math.min(1, dt * 4)
      if (speed > 0.3) {
        a.yaw = turnTo(a.yaw, Math.atan2(toGoal.x, toGoal.z), dt * 8)
        a.play(speed > 3.5 ? 'rifleRun' : 'rifleWalk', 0.3, { timeScale: speed > 3.5 ? speed / 4.8 : speed / 1.3 })
      } else {
        if (this.state === 'hack') a.yaw = turnTo(a.yaw, Math.PI, dt * 4)
        a.play(this.state === 'hack' ? 'yell' : 'rifleIdle', 0.4)
      }
    }
    a.update(dt)
  }

  private alignStance(dt: number) {
    const a = this.a
    if (!a.gun) return
    const d = a.gunDirWorld(this._v)
    const gunYaw = Math.atan2(d.x, d.z)
    a.stanceYaw -= angleDiff(gunYaw, a.yaw) * Math.min(1, dt * 6)
    a.stanceYaw = THREE.MathUtils.clamp(a.stanceYaw, -1.2, 1.2)
  }

  private shoot(g: Game, gun: typeof GUNS[keyof typeof GUNS]) {
    const a = this.a
    const z = this.target!
    this.burst++
    this.fireT = 60 / gun.rpm * (gun.kind === 'shotgun' ? 1.6 : 1.4)
    if (this.burst > (gun.kind === 'shotgun' ? 1 : 4)) { this.burst = 0; this.fireT += 0.45 + Math.random() * 0.4 }
    const muzzle = a.muzzleWorld(new THREE.Vector3())
    const aim = z.a.chestWorld(new THREE.Vector3())
    const d = aim.distanceTo(muzzle)
    const marks = this.def.perk === 'marksman'
    const head = marks && Math.random() < 0.35
    if (head) z.a.headWorld(aim)
    const chance = this.def.skill * (1 - d / 70) * g.crewAccuracy
    const hit = Math.random() < chance
    const end = hit ? aim : aim.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.3) * 1, (Math.random() - 0.5) * 1.5))
    g.fx.muzzle(muzzle, gun.kind === 'shotgun' ? 1.3 : 0.8)
    g.fx.tracer(muzzle, end)
    g.audio.gun(gun.kind, muzzle)
    g.makeNoise(a.position, 30)
    if (hit) {
      const falloff = gun.kind === 'shotgun' ? Math.max(0.25, 1 - d / 18) * gun.pellets * 0.7 : 1
      g.horde.damage(z, gun.damage * falloff * g.crewDamage, a.position, head, false)
      g.fx.blood(end, new THREE.Vector3().subVectors(end, muzzle).normalize(), 0.6)
      if (!z.a.alive) this.kills++
    }
  }

  /** Turned on the player: strafe and fire. */
  private hostile(dt: number, g: Game) {
    const a = this.a
    const p = g.player
    const gun = GUNS[a.gunKind ?? 'ak47']
    const target = g.hostileTargetFor(this)
    if (!target) { a.play('rifleIdle', 0.3); a.update(dt); return }
    const tp = target.position
    const yawT = Math.atan2(tp.x - a.position.x, tp.z - a.position.z)
    a.yaw = turnTo(a.yaw, yawT, dt * 6)
    this.alignStance(dt)
    this.strafeT -= dt
    if (this.strafeT <= 0) { this.strafeT = 1 + Math.random() * 1.6; this.strafeDir = Math.random() < 0.5 ? -1 : 1 }
    const side = this._v.set(Math.cos(a.yaw), 0, -Math.sin(a.yaw)).multiplyScalar(this.strafeDir)
    const dist = a.position.distanceTo(tp)
    if (dist < 6) side.addScaledVector(this._w.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)), -0.8)
    if (dist > 16) side.addScaledVector(this._w.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)), 0.8)
    a.position.addScaledVector(side.normalize(), 2.2 * dt)
    g.world.collide(a.position, a.radius)
    a.play(this.strafeDir > 0 ? 'rifleStrafeL' : 'rifleStrafeR', 0.3)
    if (this.fireT <= 0 && Math.abs(angleDiff(a.yaw, yawT)) < 0.3) {
      this.fireT = gun.kind === 'shotgun' ? 1.1 : 0.16
      this.burst++
      if (this.burst > 5) { this.burst = 0; this.fireT = 0.8 + Math.random() * 0.7 }
      const muzzle = a.muzzleWorld(new THREE.Vector3())
      const aim = target.chestWorld(new THREE.Vector3())
      const d = aim.distanceTo(muzzle)
      const moving = target === p ? Math.min(1, p.speedNow / 4) : 0
      const hit = g.world.lineOfSight(muzzle, aim) && Math.random() < (0.34 * this.def.skill + 0.12) * (1 - d / 60) * (1 - moving * 0.45) * g.hostileAccuracy
      const end = hit ? aim : aim.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.4) * 1.2, (Math.random() - 0.5) * 2))
      g.fx.muzzle(muzzle, 0.9); g.fx.tracer(muzzle, end); g.audio.gun(gun.kind, muzzle)
      if (hit) {
        const dmg = gun.kind === 'shotgun' ? Math.max(8, 40 * (1 - d / 15)) : gun.damage * 0.32
        g.shootActor(target, dmg, a)
      }
    }
    a.update(dt)
  }

  takeDamage(g: Game, amount: number, fromPlayer: boolean) {
    const a = this.a
    if (!this.standing) {
      if (this.state === 'downed' && fromPlayer) { a.hp -= amount; if (a.hp < -30) this.die(g) }
      return
    }
    a.hp -= amount
    a.hitFlash = 1
    if (fromPlayer && this.state !== 'hostile') {
      this.loyalty = Math.max(0, this.loyalty - 6)
      g.ui.toast(`${this.def.name}: "Watch your fire!"  Loyalty −6`, '#e05a4a')
    }
    if (a.hp <= 0) {
      if (this.state === 'hostile') this.die(g)
      else this.down(g)
    }
  }

  down(g: Game) {
    this.state = 'downed'
    this.downT = 0
    this.reviveProgress = 0
    this.a.hp = 0
    this.a.play('dying', 0.2, { once: true })
    this.a.stanceYaw = 0
    this.bark(g, 'down')
    g.ui.toast(`${this.def.name} is down! Hold E to revive`, '#e05a4a')
  }

  revive(g: Game) {
    this.state = g.phase === 'hack' && this.isHacker(g) ? 'hack' : 'follow'
    this.a.hp = this.a.maxHp * 0.5
    this.a.play('rifleIdle', 0.5, { restart: true })
    this.loyalty = Math.min(100, this.loyalty + 15)
    this.bark(g, 'revive')
    g.ui.toast(`${this.def.name} revived  Loyalty +15`, this.def.color)
  }

  isHacker(g: Game) { return g.hacker === this }

  die(g: Game) {
    this.state = 'dead'
    this.a.alive = false
    this.a.gunVisible = false
    if (this.a.current !== 'dying' && this.a.current !== 'writhe') this.a.play('dying', 0.15, { once: true })
    else if (this.a.current === 'writhe') this.a.play('dying', 0.3, { once: true, restart: true })
    g.onCrewDied(this)
  }
}

export function angleDiff(a: number, b: number) {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}
