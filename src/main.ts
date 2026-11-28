import '@fontsource/bangers/latin-400.css'
import '@fontsource/oswald/latin-400.css'
import '@fontsource/oswald/latin-600.css'
import '@fontsource/oswald/latin-700.css'
import './ui.css'
import { og } from '@opengamehq/sdk'
import { Game } from './game'
import { UI } from './ui'
import { onProgress } from './assets'

const q = new URLSearchParams(location.search)

// iOS Safari ignores user-scalable=no: stop pinch and double-tap zoom ourselves
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
let lastTouchEnd = 0
document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 320 && !(e.target as HTMLElement).closest('input')) e.preventDefault(); lastTouchEnd = now }, { passive: false })
document.addEventListener('dblclick', (e) => e.preventDefault())

async function boot() {
  // The platform first: never wait on it, but let it start while we load.
  const started = og.init()
  const app = document.getElementById('app')!
  const game = new Game(app)
  const ui = new UI(game)
  game.ui = ui
  ;(window as any).__game = game
  let msg = 'Loading'
  const stopProgress = onProgress((p) => ui.loading(msg, p))
  ui.loading(msg, 0)
  await game.load((m) => { msg = m; ui.loading(m, 0.95) })

  // Host controls: pause and mute
  og.onPause((paused) => { game.setPaused(paused) })
  og.audio.onHostMute((muted) => game.audio.setHostMuted(muted))

  // Leaderboard (the take): every call answers ok/error, never blocks play.
  ui.onSubmitScore = async (take, ending) => {
    const r = await og.leaderboard('take').submit(take, { label: ending })
    if (!r.ok) return
    const me = await og.leaderboard('take').me()
    if (me.ok && me.value) return { rank: `Leaderboard: your best ${'$' + Math.round((me.value as any).score).toLocaleString('en-US')}` }
  }
  ui.onTopScores = async () => {
    const r = await og.leaderboard('take').top({ limit: 5 })
    if (!r.ok) return null
    return (r.value.entries as any[]).map((e) => ({ name: e.name ?? 'Guest', score: e.score, me: !!e.isMe }))
  }

  // Audio starts on the first click (browsers), only once the host lets it.
  const unlock = async () => {
    await game.audio.init()
    game.audio.resume()
    if (game.phase === 'title' || game.phase === 'story' || game.phase === 'select') game.audio.setMusic('story')
    removeEventListener('pointerdown', unlock)
  }
  addEventListener('pointerdown', unlock)
  started.then(() => { if (!og.env.embedded) game.audio.setHostMuted(false) })

  // Touch: the on-screen II button pauses (there is no pointer lock to lose)
  game.input.onPauseButton = () => {
    game.setPaused(true); game.input.enabled = false
    ui.pause(true, () => { ui.pause(false); game.setPaused(false); game.input.enabled = true })
  }
  // Escape: pause during play
  document.addEventListener('pointerlockchange', () => {
    const playing = ['street', 'hack', 'loot', 'escape', 'showdown'].includes(game.phase)
    if (!document.pointerLockElement && playing && game.input.enabled) {
      game.setPaused(true)
      ui.pause(true, () => { ui.pause(false); game.setPaused(false); game.input.lock() })
    }
  })

  game.firstFrame = () => {
    stopProgress()
    ui.doneLoading()
    started.then(() => og.ready())
  }
  ui.applySettings()
  game.start()
  let auto = false, retry = false
  try {
    auto = sessionStorage.getItem('greed.autocontinue') === '1'; sessionStorage.removeItem('greed.autocontinue')
    retry = sessionStorage.getItem('greed.retry') === '1'; sessionStorage.removeItem('greed.retry')
  } catch { /* */ }
  if (retry) ui.select()
  else if (auto) ui.continueRun()
  else ui.title()
  if (q.has('skip')) { ui.select() }
}

if (q.has('debug')) import('./debug').then((m) => m.debugView(q.get('debug') || 'chars'))
else boot()
