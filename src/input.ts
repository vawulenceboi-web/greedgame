export class Input {
  keys = new Set<string>()
  pressed = new Set<string>()
  mouseDX = 0
  mouseDY = 0
  lmb = false
  rmb = false
  lmbPressed = false
  locked = false
  enabled = false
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
    const release = () => { this.keys.clear(); this.lmb = false; this.rmb = false }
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
    el.addEventListener('wheel', (e) => { if (this.enabled) e.preventDefault() }, { passive: false })
  }

  lock() {
    try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}) } catch { /* frame may refuse */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock() }

  endFrame() { this.mouseDX = 0; this.mouseDY = 0; this.pressed.clear(); this.lmbPressed = false }
  down(code: string) { return this.keys.has(code) }
  hit(code: string) { return this.pressed.has(code) }
}
