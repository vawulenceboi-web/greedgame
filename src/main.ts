import { og } from '@opengamehq/sdk'
import { Game } from './game'
import { UI } from './ui'
import { onProgress } from './assets'

const q = new URLSearchParams(location.search)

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
    removeEventListener('pointerdown', unlock)
  }
  addEventListener('pointerdown', unlock)
  started.then(() => { if (!og.env.embedded) game.audio.setHostMuted(false) })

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
  let auto = false
  try { auto = sessionStorage.getItem('greed.autocontinue') === '1'; sessionStorage.removeItem('greed.autocontinue') } catch { /* */ }
  if (auto) ui.continueRun()
  else ui.title()
  if (q.has('skip')) { ui.select() }
}

/** Phones and tablets: GREED needs a mouse and keyboard, so don't load 40MB of 3D they can't play. */
const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches
function desktopOnly() {
  const app = document.getElementById('app')!
  app.innerHTML = `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#120d0a;color:#f3e6c8;font-family:Impact,'Arial Black',sans-serif;text-align:center">
    <div style="max-width:420px;border:4px solid #f3e6c8;padding:28px 22px;background:#1d1510;box-shadow:8px 8px 0 #b3261e">
      <div style="font-size:44px;letter-spacing:2px;color:#e8b830">GREED</div>
      <div style="font-size:18px;margin:4px 0 18px">THE LAST FORTUNE</div>
      <div style="font-family:Georgia,serif;font-size:17px;line-height:1.5">A first-person zombie heist for <b>desktop</b>.<br>You'll need a mouse and keyboard.<br><br>Open this link on a laptop or PC to play.</div>
      <button id="anyway" style="margin-top:22px;background:none;border:0;color:#a99a80;font:14px Georgia,serif;text-decoration:underline">Try anyway</button>
    </div></div>`
  document.getElementById('anyway')!.onclick = () => { app.innerHTML = ''; boot() }
}

if (q.has('debug')) import('./debug').then((m) => m.debugView(q.get('debug') || 'chars'))
else if (touchOnly && !q.has('force')) desktopOnly()
else boot()
