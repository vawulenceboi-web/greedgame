import * as THREE from 'three'
import { World, POINTS } from './world'
import { Actor } from './actor'
import { Viewmodel } from './viewmodel'

// Dev-only viewer: index.html?debug=<shot>
export async function debugView(shot: string) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(innerWidth, innerHeight)
  renderer.shadowMap.enabled = true
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.7
  document.body.appendChild(renderer.domElement)
  const world = new World()
  await world.build()
  const cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 600)
  if (shot.startsWith('gun')) {
    if (new URLSearchParams(location.search).get('curl') === '-1') (await import('./actor')).setCurlSign(-1)
    const poses = ['rifleIdle', 'rifleAim', 'rifleWalk']
    const models: [string, 'ak47' | 'smg' | 'shotgun'][] = [['f_soldier', 'ak47'], ['f_suit', 'smg'], ['m_afro', 'shotgun']]
    const actors: Actor[] = []
    for (let i = 0; i < 3; i++) {
      const a = await Actor.create(models[i][0], 'crew', {}, models[i][1])
      a.position.set(0, 0, 58.3 + i * 1.7); a.yaw = shot === 'gunfront' ? -Math.PI / 2 : 0
      a.play(poses[i], 0); world.scene.add(a.root); actors.push(a)
    }
    if (shot === 'gunfront') { cam.position.set(-4.2, 1.35, 60); cam.lookAt(0, 1.15, 60); const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(-6, 4, 62); world.scene.add(key) } else { cam.position.set(-4.2, 1.35, 60); cam.lookAt(0, 1.15, 60)
    const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(-6, 4, 62); world.scene.add(key) }
    cam.fov = 40; cam.updateProjectionMatrix()
    const clock = new THREE.Timer()
    const loop = (now: number) => { clock.update(now); const dt = Math.min(0.05, clock.getDelta()); for (const a of actors) a.update(dt); world.update(dt, cam.position); renderer.render(world.scene, cam); (window as any).__frames = ((window as any).__frames ?? 0) + 1; requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    return
  }
  if (shot === 'vm') {
    const vm = new Viewmodel(); await vm.load()
    ;(window as any).__vm = vm
    vm.model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(vm.model)
    console.log('VMBOX', JSON.stringify(box.min), JSON.stringify(box.max))
    cam.position.set(0, 1.6, 70); cam.lookAt(0, 1.5, 40)
    const clock = new THREE.Timer()
    const loop = (now: number) => { clock.update(now); const dt = Math.min(0.05, clock.getDelta()); vm.update(dt, { moving: false, sprint: false, aiming: (window as any).__aim ?? false, lookDX: 0, lookDY: 0 }); world.update(dt, cam.position); renderer.render(world.scene, cam); vm.render(renderer, innerWidth / innerHeight); (window as any).__frames = ((window as any).__frames ?? 0) + 1; requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    return
  }
  const actors: Actor[] = []
  const p = await Actor.create('m_soldier', 'player', {}, 'ak47')
  p.position.set(0, 0, 60); p.play('rifleIdle'); actors.push(p)
  const c = await Actor.create('f_doctor', 'crew', {}, 'smg')
  c.position.set(1.5, 0, 60); c.play('rifleWalk'); actors.push(c)
  const z = await Actor.create('m_prisoner', 'zombie', { tint: new THREE.Color(0.55, 0.7, 0.5), zombie: true })
  z.position.set(-1.5, 0, 60); z.play('walk', 0, { timeScale: 0.6 }); z.zombieArms = 0.85; actors.push(z)
  const z2 = await Actor.create('m_tee', 'zombie', { tint: new THREE.Color(0.55, 0.7, 0.5), zombie: true })
  z2.position.set(-3, 0, 61); z2.play('dying', 0, { once: true }); actors.push(z2)
  const w = await Actor.createCustom('zombies/walker.glb', 'zombie', { walk: 'Walk_InPlace', idle: 'Idle', attack: 'Attack', dieB: 'FallingBack' }, { height: 1.78 })
  w.position.set(3, 0, 61.5); w.yaw = Math.PI; w.play('walk'); actors.push(w)
  const h = await Actor.createCustom('zombies/hazmat.glb', 'zombie', { walk: 'Zombie_Walk_Root', idle: 'Zombie_Idle', attack: 'Zombie_Skill' }, { height: 1.85, inPlace: ['Zombie_Walk_Root'] })
  h.position.set(-4.5, 0, 59); h.yaw = 0.5; h.play('walk'); actors.push(h)
  for (const a of actors) world.scene.add(a.root)
  const shots: Record<string, [number[], number[]]> = {
    chars: [[0, 1.6, 65], [0, 1.0, 60]],
    street: [[0, 2, 78], [0, 1, 40]],
    bunker: [[7, 2.5, -64], [0, 2.5, -80]], inside: [[0, 1.7, -79.5], [0, 1, -88]],
    aerial: [[0, 230, 30], [0, 0, -5]],
    van: [[-30, 3, 6], [-49, 1, 0]],
  }
  const [eye, at] = shots[shot] ?? shots.chars
  cam.position.fromArray(eye); cam.lookAt(new THREE.Vector3().fromArray(at))
  const clock = new THREE.Clock()
  let t = 0
  const loop = () => {
    const dt = Math.min(0.05, clock.getDelta()); t += dt
    for (const a of actors) a.update(dt)
    world.update(dt, cam.position)
    world.followShadow(new THREE.Vector3(at[0], 0, at[2]))
    renderer.render(world.scene, cam)
    ;(window as any).__t = t
    requestAnimationFrame(loop)
  }
  loop()
  ;(window as any).__ready = true
  void POINTS
}
