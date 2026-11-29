export class Input {
  keys = new Set<string>()
  pressed = new Set<string>()
  mouseDX = 0
  mouseDY = 0
  lmb = false
  rmb = false
  lmbPressed = false
  locked = false
  private _enabled = false
  get enabled() { return this._enabled }
  set enabled(v: boolean) { this._enabled = v; document.body.classList.toggle('playing', v); if (!v) this.release() }
  /** Phone/tablet: on-screen stick, drag-to-look and buttons. */
  readonly touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
  /** Analog move from the touch stick: x right, z forward, each -1..1. */
  moveX = 0
  moveZ = 0
  onPauseButton: (() => void) | null = null
  sensitivity = 0.0022
  /** Without pointer lock (a frame that refuses it), mouse motion still turns the camera. */
  freeLook = true

  constructor(private el: HTMLElement) {
    const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyQ'])
    addEventListener('keydown', (e) => {
      if (!this.enabled) return
      if (GAME_KEYS.has(e.code)) e.preventDefault()
      if (!this.keys.has(e.code)) this.pressed.add(e.code)
      this.keys.add(e.code)
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    const release = () => this.release()
    addEventListener('blur', release)
    document.addEventListener('visibilitychange', () => { if (document.hidden) release() })
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return
      if (!this.locked) this.lock()
      if (e.button === 0) { this.lmb = true; this.lmbPressed = true }
      if (e.button === 2) this.rmb = true
    })
    addEventListener('mouseup', (e) => { if (e.button === 0) this.lmb = false; if (e.button === 2) this.rmb = false })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return
      if (this.locked || this.freeLook) { this.mouseDX += e.movementX; this.mouseDY += e.movementY }
    })
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el })
    if (this.touch) this.buildTouch()
    el.addEventListener('wheel', (e) => { if (this.enabled) e.preventDefault() }, { passive: false })
  }

  release() { this.keys.clear(); this.lmb = false; this.rmb = false; this.moveX = 0; this.moveZ = 0 }

  lock() {
    if (this.touch) return
    try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}) } catch { /* frame may refuse */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock() }

  endFrame() { this.mouseDX = 0; this.mouseDY = 0; this.pressed.clear(); this.lmbPressed = false }
  down(code: string) { return this.keys.has(code) }
  hit(code: string) { return this.pressed.has(code) }

  private buildTouch() {
    document.body.classList.add('touch')
    const rotate = document.createElement('div')
    rotate.id = 'rotate'
    rotate.setAttribute('role', 'status')
    rotate.innerHTML = '<b>ROTATE YOUR DEVICE</b><span>Turn sideways to play in landscape.</span>'
    document.body.appendChild(rotate)
    const portrait = matchMedia('(orientation: portrait)')
    portrait.addEventListener('change', () => {
      if (portrait.matches && this.enabled) this.onPauseButton?.()
    })
    const ui = document.createElement('div')
    ui.id = 'touch'
    ui.innerHTML = `<div class="t-look"></div>
      <div class="t-stick"><i></i></div>
      <button class="t-btn t-fire">FIRE</button><button class="t-btn t-aim">AIM</button>
      <button class="t-btn t-reload">R</button><button class="t-btn t-use">USE</button>
      <button class="t-btn t-sprint">RUN</button><button class="t-btn t-pause">II</button>`
    document.body.appendChild(ui)
    const q = (c: string) => ui.querySelector(c) as HTMLElement
    const stick = q('.t-stick'), knob = q('.t-stick i')
    const R = 52
    let stickId = -1, sx = 0, sy = 0
    const looks = new Map<number, { x: number; y: number }>()
    const lookGain = 2.2
    // Left half: a floating stick that appears where the thumb lands.
    ui.addEventListener('touchstart', (e) => {
      if (!this.enabled) return
      for (const t of Array.from(e.changedTouches)) {
        const target = t.target as HTMLElement
        if (target.closest('.t-btn')) continue
        if (t.clientX < innerWidth * 0.42 && stickId < 0) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY
          stick.style.left = `${sx}px`; stick.style.top = `${sy}px`; stick.classList.add('on')
          knob.style.transform = 'translate(-50%,-50%)'
        } else looks.set(t.identifier, { x: t.clientX, y: t.clientY })
      }
      e.preventDefault()
    }, { passive: false })
    const move = (e: TouchEvent) => {
      if (!this.enabled) return
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy
          const d = Math.hypot(dx, dy)
          if (d > R) { dx *= R / d; dy *= R / d }
          knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
          const dead = (v: number) => Math.abs(v) < 0.15 ? 0 : v
          this.moveX = dead(dx / R); this.moveZ = dead(-dy / R)
        }
        const l = looks.get(t.identifier)
        if (l) { this.mouseDX += (t.clientX - l.x) * lookGain; this.mouseDY += (t.clientY - l.y) * lookGain; l.x = t.clientX; l.y = t.clientY }
      }
      e.preventDefault()
    }
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === stickId) { stickId = -1; this.moveX = 0; this.moveZ = 0; stick.classList.remove('on'); stick.style.left = ''; stick.style.top = '' }
        looks.delete(t.identifier)
      }
    }
    addEventListener('touchmove', move, { passive: false })
    addEventListener('touchend', end); addEventListener('touchcancel', end)
    // Buttons. FIRE also steers: drag your thumb on it to track a target while shooting.
    const hold = (c: string, on: () => void, off: () => void, look = false) => {
      const b = q(c)
      b.addEventListener('touchstart', (e) => {
        if (!this.enabled) return
        e.preventDefault(); e.stopPropagation(); b.classList.add('down'); on()
        if (look) for (const t of Array.from(e.changedTouches)) looks.set(t.identifier, { x: t.clientX, y: t.clientY })
      }, { passive: false })
      const up = () => { b.classList.remove('down'); off() }
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up)
    }
    const key = (code: string) => [() => { if (!this.keys.has(code)) this.pressed.add(code); this.keys.add(code) }, () => this.keys.delete(code)] as const
    hold('.t-fire', () => { this.lmb = true; this.lmbPressed = true }, () => { this.lmb = false }, true)
    const aim = q('.t-aim')
    aim.addEventListener('touchstart', (e) => { if (!this.enabled) return; e.preventDefault(); e.stopPropagation(); this.rmb = !this.rmb; aim.classList.toggle('down', this.rmb) }, { passive: false })
    hold('.t-reload', ...key('KeyR'))
    hold('.t-use', ...key('KeyE'))
    const run = q('.t-sprint')
    run.addEventListener('touchstart', (e) => { if (!this.enabled) return; e.preventDefault(); e.stopPropagation(); const on = !this.keys.has('ShiftLeft'); if (on) this.keys.add('ShiftLeft'); else this.keys.delete('ShiftLeft'); run.classList.toggle('down', on) }, { passive: false })
    q('.t-pause').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (this.enabled) this.onPauseButton?.() }, { passive: false })
    const clear = () => { for (const b of Array.from(ui.querySelectorAll('.t-btn.down'))) b.classList.remove('down') }
    new MutationObserver(() => { if (!document.body.classList.contains('playing')) { clear(); stickId = -1; stick.classList.remove('on'); stick.style.left = ''; stick.style.top = ''; looks.clear() } }).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  }
}
