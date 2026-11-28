import * as THREE from 'three'
import { Actor, GUNS } from './actor'
import type { CrewDef } from './data'
import type { Game } from './game'
import { turnTo, type Zombie } from './zombies'

export type CrewState = 'follow' | 'hack' | 'downed' | 'dead' | 'hostile' | 'aboard' | 'idle' | 'gone'
/** What a standing crewmate has decided to do right now, from who they are. */
type Intent = 'follow' | 'guard' | 'scout' | 'scavenge' | 'revive' | 'retreat' | 'desert'

const SLOTS = [new THREE.Vector3(-2.3, 0, 3.4), new THREE.Vector3(2.4, 0, 3.0), new THREE.Vector3(-4.4, 0, 4.2)]
const Y = new THREE.Vector3(0, 1, 0)

/**
 * A crewmate. Greed and loyalty are not labels: they decide where this person walks,
 * who they shoot first, whether they come back for a fallen friend, whether they take
 * the medkit before you can, and in the end whether they share.
 */
export class CrewMate {
  state: CrewState = 'follow'
  intent: Intent = 'follow'
  loyalty: number
  fireT = 0
  burst = 0
  aimT = 0
  thinkT = Math.random() * 0.5
  target: Zombie | null = null
  intentMate: CrewMate | null = null
  intentPickup: { pos: THREE.Vector3; taken: boolean; kind: string; mesh: THREE.Object3D } | null = null
  intentT = 0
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
  aimedT = 0
  warnCool = 0
  /** Luck in a standoff: how fast they draw and how true they shoot. */
  fate = 1
  hitsFromPlayer = 0
  shots = 0
  reloadT = 0
  quietT = 20
  bagBarkT = 25 + Math.random() * 30
  private _v = new THREE.Vector3()
  private _w = new THREE.Vector3()

  constructor(public def: CrewDef, public a: Actor, index: number) {
    this.loyalty = def.loyalty
    this.slot = SLOTS[index % SLOTS.length].clone()
    a.maxHp = a.hp = def.hp
    a.name = def.name
  }

  get standing() { return this.state !== 'downed' && this.state !== 'dead' && this.state !== 'gone' && this.a.alive }
  /** 0…1: how far they'd go for you. */
  get trust() { return this.loyalty / 100 }
  /** 0…1: how much more they want the money than they care about you. */
  get selfish() { return THREE.MathUtils.clamp((this.def.greed - this.loyalty) / 100, 0, 1) }
  /** What the HUD shows about their mood. */
  mood(carrying: boolean) {
    if (this.intent === 'desert') return 'LEAVING'
    if (this.intent === 'scavenge') return 'LOOTING'
    if (this.intent === 'revive') return 'REVIVING'
    if (this.intent === 'retreat') return 'FALLING BACK'
    if (this.intent === 'guard') return 'COVERING YOU'
    if (carrying && this.selfish > 0.15) return 'EYES ON THE BAG'
    if (this.intent === 'scout') return 'RUNNING AHEAD'
    return ''
  }

  bark(g: Game, key: keyof CrewDef['lines'], force = true) {
    if (!force && !g.canBark()) return
    g.say(this.def, this.def.lines[key], `${this.def.id}_${key}`)
  }

  setLoyalty(g: Game, delta: number, why?: string) {
    const before = this.loyalty
    this.loyalty = THREE.MathUtils.clamp(this.loyalty + delta, 0, 100)
    if (why && Math.round(before) !== Math.round(this.loyalty)) g.ui.toast(`${this.def.name}: ${why}  Loyalty ${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta))}`, delta > 0 ? this.def.color : '#e05a4a', 2.5)
  }

  update(dt: number, g: Game) {
    const a = this.a
    const p = g.player
    if (this.state === 'dead' || this.state === 'gone') { if (a.root.visible) a.update(dt); return }
    if (this.state === 'aboard') return
    if (this.state === 'downed') {
      this.downT += dt
      if (!a.busy && a.current !== 'writhe') a.play('writhe', 0.6)
      if (this.downT > 22) this.die(g)
      a.update(dt)
      return
    }
    if (this.state === 'hostile') { this.hostile(dt, g); return }
    this.savedT -= dt
    const gun = GUNS[a.gunKind ?? 'ak47']
    this.fireT -= dt
    this.quietT += dt

    // medic: patch the player up (only if they still care)
    if (this.def.perk === 'medic' && this.trust > 0.3) {
      this.healT -= dt
      if (this.healT <= 0 && p.hp < 60 && a.position.distanceTo(p.position) < 8) {
        this.healT = 22
        p.hp = Math.min(p.maxHp, p.hp + 35)
        g.ui.toast(`${this.def.name} patched you up  +35`, this.def.color)
        g.audio.ui('good')
      }
    }
    // the bag works on them
    if (g.carrying && this.state === 'follow') {
      if (this.def.greed > 60) this.loyalty = Math.max(0, this.loyalty - dt * 0.09 * (this.def.greed / 100))
      this.bagBarkT -= dt
      if (this.bagBarkT <= 0 && this.selfish > 0.05) { this.bagBarkT = 40 + Math.random() * 40; this.bark(g, 'bag', false) }
    }

    this.thinkT -= dt
    if (this.thinkT <= 0) { this.thinkT = 0.5; this.think(g) }
    if (this.intent === 'desert') { this.deserting(dt, g); return }

    // choose a zombie to shoot: the loyal guard you, the selfish guard themselves
    const range = this.def.perk === 'marksman' ? 38 : gun.kind === 'shotgun' ? 14 : 24
    this.aimT -= dt
    if (this.aimT <= 0 && this.intent !== 'revive' && this.intent !== 'scavenge') {
      this.aimT = 0.35
      let best: Zombie | null = null, bestScore = Infinity
      const eye = a.chestWorld(this._v)
      const forYou = 3 + 9 * this.trust, forMe = 3 + 9 * (1 - this.trust)
      for (const z of g.horde.list) {
        if (!z.a.alive || z.state === 'pool' || z.state === 'dead') continue
        const d = z.a.position.distanceTo(a.position)
        if (d > range) continue
        const score = d - (z.target === p ? forYou : 0) - (z.target === a ? forMe : 0)
        if (score < bestScore && g.world.lineOfSight(eye, z.a.chestWorld(this._w))) { best = z; bestScore = score }
      }
      if (best && !this.target && this.quietT > 14 && Math.random() < 0.5) this.bark(g, 'contact', false)
      if (best) this.quietT = 0
      this.target = best
    }

    // where to stand
    const goal = this.goal(g)
    const toGoal = this._v.subVectors(goal, a.position).setY(0)
    const dist = toGoal.length()
    const playerDist = a.position.distanceTo(p.position)
    let speed = 0
    const urgent = this.intent === 'revive' || this.intent === 'retreat' || this.intent === 'scavenge'
    if (this.state === 'hack') speed = dist > 0.4 ? 3.4 : 0
    else if (dist > (this.intent === 'guard' ? 0.6 : 1.2)) speed = urgent ? 4.4 : playerDist > 9 ? 4.6 : dist > 4 ? 3.2 : 1.6
    const shooting = !!this.target && this.target.a.alive && this.reloadT <= 0 && !urgent
    if (shooting && speed > 3.4 && playerDist < 14) speed = 1.6
    if (speed > 0) { toGoal.normalize(); a.position.addScaledVector(toGoal, speed * dt) }
    this.unstick(dt, g, playerDist)
    g.world.collide(a.position, a.radius)
    for (const o of [p, ...g.crew.map((c) => c.a)]) {
      if (o === a || !o.root.visible && o !== p) continue
      const dx = a.position.x - o.position.x, dz = a.position.z - o.position.z
      const d = Math.hypot(dx, dz)
      if (d < 0.8 && d > 1e-4) { a.position.x += dx / d * (0.8 - d) * 0.6; a.position.z += dz / d * (0.8 - d) * 0.6 }
    }

    // acts that happen on arrival
    if (this.intent === 'revive' && this.intentMate && dist < 1.4) {
      this.intentT += dt
      a.play('acknowledge', 0.3)
      if (this.intentT > 3.2) {
        const m = this.intentMate
        if (m.state === 'downed') {
          m.revive(g, this)
          this.bark(g, 'revive', false)
          g.ui.toast(`${this.def.name} pulled ${m.def.name} back up`, this.def.color, 3)
        }
        this.intent = 'follow'; this.intentMate = null
      }
      a.update(dt)
      return
    }
    if (this.intent === 'scavenge' && this.intentPickup && dist < 1.3) {
      const k = this.intentPickup
      if (!k.taken) {
        k.taken = true; k.mesh.visible = false
        if (k.kind === 'med') a.hp = Math.min(a.maxHp, a.hp + 45)
        this.bark(g, 'grab', false)
        g.ui.toast(`${this.def.name} took the ${k.kind === 'med' ? 'medkit' : 'ammo'} for ${this.def.model.startsWith('f_') ? 'herself' : 'himself'}`, '#e8a33a', 3)
      }
      this.intent = 'follow'; this.intentPickup = null
    }

    // reloading is its own beat: they lower the gun and you have to cover them
    if (this.reloadT > 0) {
      this.reloadT -= dt
      a.play('rifleReload', 0.2, { once: true })
      a.stanceYaw *= 1 - Math.min(1, dt * 4)
      if (speed > 0.3) a.yaw = turnTo(a.yaw, Math.atan2(toGoal.x, toGoal.z), dt * 8)
      a.update(dt)
      return
    }

    if (shooting) {
      const tp = this.target!.a.position
      const yawT = Math.atan2(tp.x - a.position.x, tp.z - a.position.z)
      a.yaw = turnTo(a.yaw, yawT, dt * 7)
      // tilt the rifle onto the target's chest
      const tc = this.target!.a.chestWorld(this._w), mc = a.chestWorld(new THREE.Vector3())
      const pitch = Math.atan2(tc.y - mc.y, Math.hypot(tc.x - mc.x, tc.z - mc.z))
      a.aimPitch += (THREE.MathUtils.clamp(pitch, -0.6, 0.5) - a.aimPitch) * Math.min(1, dt * 8)
      this.alignStance(dt)
      const facing = Math.abs(angleDiff(a.yaw, yawT)) < 0.25
      if (speed > 0.5) {
        const local = this._w.copy(toGoal).applyAxisAngle(Y, -a.yaw)
        a.play(Math.abs(local.x) > Math.abs(local.z) ? (local.x > 0 ? 'rifleStrafeL' : 'rifleStrafeR') : 'rifleWalk', 0.25, { timeScale: local.z < -0.3 ? -1 : 1 })
      } else a.play('rifleAim', 0.25)
      if (facing && this.fireT <= 0) this.shoot(g, gun)
    } else {
      a.stanceYaw *= 1 - Math.min(1, dt * 4)
      a.aimPitch *= 1 - Math.min(1, dt * 4)
      if (speed > 0.3) {
        a.yaw = turnTo(a.yaw, Math.atan2(toGoal.x, toGoal.z), dt * 8)
        a.play(speed > 3.5 ? 'rifleRun' : 'rifleWalk', 0.3, { timeScale: speed > 3.5 ? speed / 4.8 : speed / 1.3 })
      } else {
        if (this.state === 'hack') a.yaw = turnTo(a.yaw, Math.PI, dt * 4)
        // idle: the greedy keep glancing at the bag
        else if (g.carrying && this.selfish > 0.1) a.yaw = turnTo(a.yaw, Math.atan2(p.position.x - a.position.x, p.position.z - a.position.z), dt * 3)
        a.play(this.state === 'hack' ? 'yell' : 'rifleIdle', 0.4)
      }
    }
    a.update(dt)
  }

  /** Decide what to do, from greed and loyalty and what's happening. */
  private think(g: Game) {
    const a = this.a
    const p = g.player
    if (this.state === 'hack') { this.intent = 'follow'; return }
    if (this.loyalty < 12 && ['street', 'loot', 'escape'].includes(g.phase)) {
      if (this.intent !== 'desert') { this.intent = 'desert'; this.bark(g, 'leave'); g.ui.toast(`${this.def.name} has had enough of you and is leaving`, '#e05a4a', 4) }
      return
    }
    const nearZombie = (pos: THREE.Vector3, r: number) => g.horde.list.some((z) => z.a.alive && z.state !== 'pool' && z.a.position.distanceTo(pos) < r)
    // a friend is down: the loyal go back for them
    const downed = g.crew.find((c) => c !== this && c.state === 'downed' && c.a.position.distanceTo(a.position) < 28)
    if (downed && this.trust >= 0.42 && !nearZombie(downed.a.position, 4)) {
      if (this.intent !== 'revive') { this.intentT = 0; this.intentMate = downed }
      this.intent = 'revive'
      return
    }
    if (this.intent === 'revive' && (!this.intentMate || this.intentMate.state !== 'downed')) this.intent = 'follow'
    // hurt: the ones who don't trust you save themselves
    if (a.hp < a.maxHp * 0.35 && this.trust < 0.55 && nearZombie(a.position, 7)) { this.intent = 'retreat'; return }
    // a free pickup and nobody watching: the greedy take it
    if (this.selfish > 0.12 && !nearZombie(a.position, 9)) {
      const k = g.pickups.find((k) => !k.taken && k.pos.distanceTo(a.position) < 14 && (k.kind === 'ammo' || a.hp < a.maxHp * 0.9))
      if (k) { this.intent = 'scavenge'; this.intentPickup = k; return }
    }
    if (this.intent === 'scavenge' && (!this.intentPickup || this.intentPickup.taken)) this.intent = 'follow'
    // you're bleeding: the loyal close in around you
    if (p.hp < 45 && this.trust > 0.6) { this.intent = 'guard'; return }
    // the greedy walk out front, closer to the money than to you
    this.intent = this.def.greed > 60 && !g.carrying ? 'scout' : 'follow'
  }

  private goal(g: Game): THREE.Vector3 {
    const a = this.a
    const p = g.player
    if (this.state === 'hack') return g.hackSpot
    if (this.state === 'idle') return a.position
    if (this.intent === 'revive' && this.intentMate) return this.intentMate.a.position
    if (this.intent === 'scavenge' && this.intentPickup) return this.intentPickup.pos
    if (this.intent === 'retreat') {
      // away from the nearest infected, towards the player's back
      let nz: THREE.Vector3 | null = null, nd = Infinity
      for (const z of g.horde.list) { if (!z.a.alive || z.state === 'pool') continue; const d = z.a.position.distanceTo(a.position); if (d < nd) { nd = d; nz = z.a.position } }
      if (nz) return this._w.subVectors(a.position, nz).setY(0).normalize().multiplyScalar(6).add(a.position)
    }
    if (this.intent === 'guard') return this._w.set(Math.sin(p.yaw + Math.PI) * 1.6, 0, Math.cos(p.yaw + Math.PI) * 1.6).applyAxisAngle(Y, this.slot.x * 0.5).add(p.position)
    // formation: the loyal stay close; the rest drift; with the bag up the greedy shadow it
    const spread = g.carrying && this.selfish > 0.1 ? 0.55 : 1 + (1 - this.trust) * 0.9
    const slot = this._w.copy(this.slot).multiplyScalar(spread)
    if (g.camera.aspect < 1) { slot.x *= 0.62; slot.z += 1.6 } // portrait: tighter, further up, still in view
    if (this.intent === 'scout') slot.z = 4 + this.slot.x
    const goal = slot.applyAxisAngle(Y, p.yaw).add(p.position)
    // never stand in your line of fire: out to the side of where the camera points
    const fx = Math.sin(g.camYaw), fz = Math.cos(g.camYaw)
    const rx = goal.x - p.position.x, rz = goal.z - p.position.z
    const ahead = rx * fx + rz * fz, side = rx * fz - rz * fx
    const narrow = g.camera.aspect < 1
    const cone = narrow ? 0.2 : 0.36, pad = narrow ? 0.8 : 1.2
    if (ahead > 0 && Math.abs(side) < ahead * cone + pad) {
      const s = (side >= 0 ? 1 : -1) * (ahead * cone + pad + 0.4)
      goal.x = p.position.x + fx * ahead + fz * s
      goal.z = p.position.z + fz * ahead - fx * s
    }
    return goal
  }

  private unstick(dt: number, g: Game, playerDist: number) {
    const a = this.a
    const p = g.player
    this.stuckT += dt
    if (this.stuckT > 2) {
      if (a.position.distanceTo(this.lastPos) < 0.6 && playerDist > 12) {
        a.position.copy(this._w.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)).multiplyScalar(-4).add(p.position))
      }
      this.stuckT = 0
      this.lastPos.copy(a.position)
    }
  }

  private deserting(dt: number, g: Game) {
    const a = this.a
    const p = g.player
    const away = this._v.subVectors(a.position, p.position).setY(0)
    if (away.lengthSq() < 0.01) away.set(1, 0, 0)
    away.normalize()
    a.position.addScaledVector(away, 4.6 * dt)
    g.world.collide(a.position, a.radius)
    a.yaw = turnTo(a.yaw, Math.atan2(away.x, away.z), dt * 6)
    a.stanceYaw = 0
    a.play('rifleRun', 0.3)
    a.update(dt)
    if (a.position.distanceTo(p.position) > 32) {
      this.state = 'gone'
      a.root.visible = false
      g.ui.toast(`${this.def.name} is gone. Their share goes with them.`, '#9a9a9a', 4)
    }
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
    this.shots++
    // the loyal fire faster when you're in trouble
    const urgency = g.player.hp < 45 && this.trust > 0.6 ? 0.75 : 1
    this.fireT = 60 / gun.rpm * (gun.kind === 'shotgun' ? 2 : 2.2) * urgency
    if (this.burst > (gun.kind === 'shotgun' ? 1 : 3)) { this.burst = 0; this.fireT += 0.9 + Math.random() * 0.8 }
    if (this.shots >= gun.mag) {
      this.shots = 0
      this.reloadT = gun.reload
      a.play('rifleReload', 0.15, { once: true, restart: true, timeScale: 3.27 / gun.reload })
      g.audio.play('gun_reload', { pos: a.position, volume: 0.5 })
      if (Math.random() < 0.45) this.bark(g, 'reload', false)
    }
    const muzzle = a.muzzleWorld(new THREE.Vector3())
    const aim = z.a.chestWorld(new THREE.Vector3())
    const d = aim.distanceTo(muzzle)
    const head = this.def.perk === 'marksman' && Math.random() < 0.2
    if (head) z.a.headWorld(aim)
    const hit = Math.random() < this.def.skill * 0.5 * (1 - d / 40) * g.crewAccuracy
    const end = hit ? aim : aim.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.3) * 1, (Math.random() - 0.5) * 1.5))
    g.fx.muzzle(muzzle, gun.kind === 'shotgun' ? 1.3 : 0.8)
    g.fx.tracer(muzzle, end)
    g.audio.gun(gun.kind, muzzle)
    g.makeNoise(a.position, 30)
    if (hit) {
      const falloff = gun.kind === 'shotgun' ? Math.max(0.25, 1 - d / 18) * gun.pellets * 0.7 : 1
      g.horde.damage(z, gun.damage * 0.45 * falloff * g.crewDamage, a.position, head, false)
      g.fx.blood(end, new THREE.Vector3().subVectors(end, muzzle).normalize(), 0.6)
      if (!z.a.alive) {
        this.kills++
        if (Math.random() < 0.2) this.bark(g, 'kill', false)
        // fighting at your side builds trust both ways
        if (a.position.distanceTo(g.player.position) < 12) this.loyalty = Math.min(100, this.loyalty + 0.4)
      }
    }
  }

  /** Turned on someone: strafe and fire. */
  private hostile(dt: number, g: Game) {
    const a = this.a
    const p = g.player
    const gun = GUNS[a.gunKind ?? 'ak47']
    this.fireT -= dt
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
      const hit = g.world.lineOfSight(muzzle, aim) && Math.random() < (0.34 * this.def.skill + 0.12) * this.fate * (1 - d / 60) * (1 - moving * 0.45) * g.hostileAccuracy
      const end = hit ? aim : aim.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.4) * 1.2, (Math.random() - 0.5) * 2))
      g.fx.muzzle(muzzle, 0.9); g.fx.tracer(muzzle, end); g.audio.gun(gun.kind, muzzle)
      if (hit) g.shootActor(target, gun.kind === 'shotgun' ? Math.max(8, 40 * (1 - d / 15)) : gun.damage * 0.32, a)
    }
    a.update(dt)
  }

  takeDamage(g: Game, amount: number, fromPlayer: boolean) {
    const a = this.a
    if (!this.standing) {
      if (this.state === 'downed') { a.hp -= amount; this.downT += fromPlayer ? 0 : amount * 0.35; if (a.hp < -30 || this.downT > 22) this.die(g) }
      return
    }
    a.hp -= amount
    a.hitFlash = 1
    if (fromPlayer && this.state !== 'hostile') {
      this.setLoyalty(g, -6, '"Watch your fire!"')
      if (++this.hitsFromPlayer >= 3 && a.hp > 0) { this.standoff(g); return }
    }
    if (a.hp <= 0) {
      if (this.state === 'hostile') this.die(g)
      else this.down(g)
    }
  }

  /** They've had a gun on them long enough: they draw, and fate decides who's faster. */
  standoff(g: Game) {
    if (this.state === 'hostile' || !this.standing) return
    this.state = 'hostile'
    this.traitor = true
    this.intent = 'follow'
    this.fate = 0.55 + Math.random() * 0.9
    this.fireT = 0.2 + Math.random() * 0.8 / this.fate
    this.a.maxHp = this.a.hp = Math.max(this.a.hp, 80)
    this.bark(g, 'betray')
    g.ui.toast(`${this.def.name} draws on you!`, '#e05a4a', 3)
    g.slowmoT = Math.max(g.slowmoT, 0.9)
    g.audio.ui('sting')
  }

  down(g: Game) {
    this.state = 'downed'
    this.intent = 'follow'
    this.downT = 0
    this.reviveProgress = 0
    this.reloadT = 0
    this.a.hp = 0
    this.a.play('dying', 0.2, { once: true })
    this.a.stanceYaw = 0
    this.bark(g, 'down')
    g.ui.toast(`${this.def.name} is down! Hold ${g.input.touch ? 'USE' : 'E'} to revive`, '#e05a4a')
  }

  revive(g: Game, by?: CrewMate) {
    this.state = g.phase === 'hack' && g.hacker === this ? 'hack' : 'follow'
    this.a.hp = this.a.maxHp * 0.5
    this.a.play('rifleIdle', 0.5, { restart: true })
    if (!by) { this.setLoyalty(g, 15, 'you came back for them'); this.bark(g, 'revive') }
    else this.loyalty = Math.min(100, this.loyalty + 3)
  }

  die(g: Game) {
    this.state = 'dead'
    this.intent = 'follow'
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
