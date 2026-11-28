import * as THREE from 'three'
import type { Game } from './game'
import type { CrewMate } from './crew'
import { CREW, ENDINGS, STORY, type Ending } from './data'

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US')
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

function loadEndings(): string[] { try { return JSON.parse(localStorage.getItem('greed.endings') || '[]') } catch { return [] } }
function saveEnding(id: string) { try { const s = new Set(loadEndings()); s.add(id); localStorage.setItem('greed.endings', JSON.stringify([...s])) } catch { /* private mode */ } }
function loadBest(): number { try { return +(localStorage.getItem('greed.best') || 0) } catch { return 0 } }
function saveBest(n: number) { try { if (n > loadBest()) localStorage.setItem('greed.best', String(n)) } catch { /* */ } }

export class UI {
  root: HTMLElement
  onSubmitScore: ((take: number, ending: string) => Promise<{ rank?: string } | void>) | null = null
  onTopScores: (() => Promise<{ name: string; score: number; me: boolean }[] | null>) | null = null
  private toastsEl!: HTMLElement
  private subEl!: HTMLElement
  private subT = 0
  private hudEl!: HTMLElement
  private promptEl!: HTMLElement
  private lastHud = 0
  private storyI = 0

  constructor(private g: Game) {
    this.root = document.getElementById('app')!
    this.root.insertAdjacentHTML('beforeend', `
      <div id="vignette"></div><div id="dmg"></div><div id="slowmo"></div>
      <div id="toasts"></div>
      <div id="subtitle" class="hide"></div>
      <div id="screen"></div>`)
    this.toastsEl = $('#toasts'); this.subEl = $('#subtitle')
    setInterval(() => { if (this.subT && performance.now() > this.subT) { this.subEl.classList.add('hide'); this.subT = 0 } }, 200)
  }

  private screen(html: string, cls = '') {
    const s = $('#screen')
    s.className = cls
    s.innerHTML = html
    s.querySelectorAll('button').forEach((b) => {
      b.addEventListener('mouseenter', () => this.g.audio.ui('hover'))
      b.addEventListener('click', () => this.g.audio.ui('click'))
    })
    return s
  }

  loading(msg: string, p: number) {
    let el = $('#loading')
    if (!el) {
      this.root.insertAdjacentHTML('beforeend', `<div id="loading"><div class="ld-title">GREED<span>THE LAST FORTUNE</span></div><div class="ld-bar"><i></i></div><div class="ld-msg"></div></div>`)
      el = $('#loading')
    }
    $('.ld-msg', el).textContent = msg
    ;($('.ld-bar i', el) as HTMLElement).style.width = `${Math.round(p * 100)}%`
  }
  doneLoading() { $('#loading')?.classList.add('gone'); setTimeout(() => $('#loading')?.remove(), 900) }

  title() {
    const ends = loadEndings()
    const best = loadBest()
    const s = this.screen(`
      <div class="title-wrap">
        <div class="cover-tag">ISSUE #1 · BLACKWATER CITY</div>
        <h1 class="logo">GREED<small>THE LAST FORTUNE</small></h1>
        <p class="tagline">Zombies took the city. <b>$100,000</b> waits in a bunker.<br/>Pick three. Escape. <em>Split it… or keep it all.</em></p>
        <div class="menu">
          <button class="btn big" data-a="play">PLAY</button>
          <button class="btn" data-a="how">HOW TO PLAY</button>
          <button class="btn" data-a="credits">CREDITS</button>
        </div>
        <div class="meta"><span>ENDINGS FOUND <b>${ends.length}/${Object.keys(ENDINGS).length}</b></span>${best ? `<span>BEST TAKE <b>${money(best)}</b></span>` : ''}<span>NO SIGN-UP · JUST PLAY</span></div>
        <div id="board" class="board hide"></div>
      </div>`, 'title')
    s.querySelector('[data-a=play]')!.addEventListener('click', () => this.story())
    s.querySelector('[data-a=how]')!.addEventListener('click', () => this.how())
    s.querySelector('[data-a=credits]')!.addEventListener('click', () => this.credits())
    this.onTopScores?.().then((rows) => {
      if (!rows || !rows.length) return
      const b = $('#board'); if (!b) return
      b.innerHTML = `<h4>BIGGEST TAKES</h4>` + rows.slice(0, 5).map((r, i) => `<div class="${r.me ? 'me' : ''}"><span>${i + 1}. ${esc(r.name)}</span><b>${money(r.score)}</b></div>`).join('')
      b.classList.remove('hide')
    }).catch(() => {})
  }

  how() {
    const s = this.screen(`
      <div class="panel-card how">
        <h2>HOW TO PLAY</h2>
        <div class="how-grid">
          <div><kbd>W A S D</kbd> move &nbsp; <kbd>Shift</kbd> sprint</div>
          <div><kbd>Mouse</kbd> look &nbsp; <kbd>RMB</kbd> aim &nbsp; <kbd>LMB</kbd> fire</div>
          <div><kbd>R</kbd> reload &nbsp; <kbd>E</kbd> use / hold to revive</div>
          <div><kbd>Esc</kbd> pause</div>
        </div>
        <ol>
          <li><b>Pick three.</b> Each has a perk, and each has a price: <span class="greed">GREED</span> against <span class="loy">LOYALTY</span>.</li>
          <li><b>Reach the vault</b> and hold off the horde while it is cracked.</li>
          <li><b>Carry the bag</b> to the van. Every bite tears it open.</li>
          <li><b>Decide.</b> Split it 50/50, or keep it all. Revive them, save them, and they stay loyal. Shoot them, and they won't.</li>
        </ol>
        <p class="hint">Eight endings. Some crews will betray you even if you play fair.</p>
        <button class="btn" data-a="back">BACK</button>
      </div>`, 'modal')
    s.querySelector('[data-a=back]')!.addEventListener('click', () => this.title())
  }

  credits() {
    const s = this.screen(`
      <div class="panel-card credits">
        <h2>CREDITS</h2>
        <p>Design, code and level made for the OpenGame Jam.</p>
        <ul>
          <li><b>Voices, sound effects & music</b>: generated with <a href="https://elevenlabs.io" target="_blank" rel="noopener">ElevenLabs</a>.</li>
          <li><b>First-person arms & rifle</b>: "Animated FPS hands (rifle animation pack)" by Cransh (Sketchfab, CC BY 4.0).</li>
          <li><b>Zombies</b>: "Zombie" by pxltiger, "Zombie Hazmat" by LxNazarov (Sketchfab, CC BY 4.0).</li>
          <li><b>People</b>: Microsoft Rocketbox Avatar Library (MIT).</li>
          <li><b>Guns</b>: AK-47 by Vlasov Daniil, MP5 by José Luis Ruiz, Remington 870 by Jamie McFarlane (CC BY 4.0).</li>
          <li><b>Vehicles</b>: arcoma330, Alvin.Woodly, Armored Wave, Merc_TV, tonielpro520, Polyowlstudios (CC BY 4.0).</li>
          <li><b>Buildings</b>: rajibkc, Robal, aitortilla01 (CC BY 4.0), abhayexe.</li>
          <li><b>Props & textures</b>: Poly Haven (CC0), CommonSpence (vault, CC BY), AMINE (duffel, CC BY).</li>
          <li>Built with three.js.</li>
        </ul>
        <button class="btn" data-a="back">BACK</button>
      </div>`, 'modal')
    s.querySelector('[data-a=back]')!.addEventListener('click', () => this.title())
  }

  // ---------------------------------------------------------------- story pages
  story() {
    this.g.phase = 'story'
    this.g.audio.resume()
    this.storyI = 0
    this.storyPage()
  }

  private storyPage() {
    const i = this.storyI
    const st = STORY[i]
    const img = this.g.storyPanels[i]
    const s = this.screen(`
      <div class="comic-page">
        <div class="comic-panel p${i}" style="background-image:url(${img})">
          <div class="caption">${esc(st.cap)}</div>
          ${st.sfx ? `<div class="sfx">${esc(st.sfx)}</div>` : ''}
        </div>
        <div class="page-foot"><span>${i + 1} / ${STORY.length}</span><button class="btn" data-a="skip">SKIP</button><button class="btn big" data-a="next">${i === STORY.length - 1 ? 'CHOOSE YOUR CREW' : 'NEXT'} →</button></div>
      </div>`, 'story')
    this.g.audio.ui('page')
    this.g.audio.voice(`story_${i}`)
    const next = () => { if (this.storyI < STORY.length - 1) { this.storyI++; this.storyPage() } else this.select() }
    s.querySelector('[data-a=next]')!.addEventListener('click', next)
    s.querySelector('[data-a=skip]')!.addEventListener('click', () => this.select())
  }

  // ---------------------------------------------------------------- crew select
  select() {
    this.g.showSelect()
    this.g.selected = []
    const cards = CREW.map((c) => `
      <button class="crew-card" data-id="${c.id}" style="--c:${c.color}">
        <div class="portrait" style="background-image:url(${this.g.portraits.get(c.id) ?? ''})"></div>
        <div class="cc-body">
          <div class="cc-name">${esc(c.name)}</div>
          <div class="cc-role">${esc(c.role)} · ${c.gun.toUpperCase()}</div>
          <div class="cc-perk">${esc(c.perkText)}</div>
          <div class="bars">
            <label>GREED</label><div class="bar greed"><i style="width:${c.greed}%"></i></div>
            <label>LOYALTY</label><div class="bar loy"><i style="width:${c.loyalty}%"></i></div>
          </div>
          <div class="cc-bio">${esc(c.bio)}</div>
        </div>
        <div class="check">✓</div>
      </button>`).join('')
    const s = this.screen(`
      <div class="select-wrap">
        <h2>PICK YOUR CREW <span id="pick-count">0 / 3</span></h2>
        <p class="sub">The money gets split at the end. Choose who you would trust with half of it.</p>
        <div class="crew-grid">${cards}</div>
        <div class="select-foot"><button class="btn big" id="deploy" disabled>DEPLOY →</button></div>
      </div>`, 'select')
    s.querySelectorAll<HTMLElement>('.crew-card').forEach((el) => {
      el.addEventListener('mouseenter', () => { this.g.lineupFocus = el.dataset.id! })
      el.addEventListener('mouseleave', () => { this.g.lineupFocus = null })
      el.addEventListener('click', () => {
        const n = this.g.toggleCandidate(el.dataset.id!)
        s.querySelectorAll<HTMLElement>('.crew-card').forEach((c) => c.classList.toggle('picked', this.g.selected.includes(c.dataset.id!)))
        $('#pick-count').textContent = `${n} / 3`
        ;($('#deploy') as HTMLButtonElement).disabled = n !== 3
      })
    })
    $('#deploy').addEventListener('click', () => {
      if (this.g.selected.length !== 3) return
      this.screen('', 'play')
      this.g.beginMission()
      this.buildHud()
      this.objective('Reach the Reserve Vault')
    })
  }

  // ---------------------------------------------------------------- HUD
  private buildHud() {
    const s = $('#screen')
    s.innerHTML = `
      <div id="hud">
        <div class="hud-obj"><span class="dot"></span><b id="obj-text"></b><i id="obj-dist"></i></div>
        <div id="marker" class="marker"><span>▼</span><i></i></div>
        <div class="crosshair" id="xhair"><i></i><i></i><i></i><i></i></div>
        <div id="hitmark" class="hitmark"></div>
        <div class="hud-crew" id="hud-crew"></div>
        <div class="hud-bl">
          <div class="hp"><label>HEALTH</label><div class="bar"><i id="hp-bar"></i></div></div>
          <div class="bagbox" id="bagbox"><label>THE BAG</label><b id="bag">$0</b><em id="bag-lost"></em></div>
        </div>
        <div class="hud-br"><div class="gun-name" id="gun-name">AK-47</div><div class="ammo"><b id="mag">30</b><span>/</span><i id="reserve">180</i></div><div class="kills" id="kills">0 KILLS</div></div>
        <div id="hackbar" class="hackbar hide"><label>CRACKING THE VAULT</label><div class="bar"><i></i></div></div>
        <div id="prompt" class="prompt hide"><span></span><div class="bar"><i></i></div></div>
        <div id="tags"></div>
      </div>`
    this.hudEl = $('#hud')
    this.promptEl = $('#prompt')
    $('#hud-crew').innerHTML = this.g.crew.map((c) => `
      <div class="hc" data-id="${c.def.id}" style="--c:${c.def.color}">
        <div class="pt" style="background-image:url(${this.g.portraits.get(c.def.id)})"></div>
        <div class="hc-b"><b>${esc(c.def.name)}</b><div class="bar hpb"><i></i></div><div class="loy-row"><span>♥</span><div class="bar loy"><i></i></div></div></div>
        <div class="state"></div>
      </div>`).join('')
    $('#tags').innerHTML = this.g.crew.map((c) => `<div class="tag" data-id="${c.def.id}" style="--c:${c.def.color}">${esc(c.def.name)}</div>`).join('')
  }

  hud(g: Game) {
    if (!this.hudEl) return
    const now = performance.now()
    const p = g.player
    ;($('#hp-bar') as HTMLElement).style.width = `${Math.max(0, p.hp) / p.maxHp * 100}%`
    $('#hp-bar').classList.toggle('low', p.hp < 35)
    $('#mag').textContent = String(g.mag)
    $('#reserve').textContent = String(g.reserve)
    $('#mag').classList.toggle('low', g.mag <= 5)
    $('#gun-name').textContent = g.reloadT > 0 ? 'RELOADING…' : g.gun.name
    $('#bagbox').classList.toggle('hide', !g.carrying)
    $('#bag').textContent = money(g.bag)
    $('#kills').textContent = `${g.stats.kills} KILLS`
    document.getElementById('vignette')!.style.opacity = String(Math.min(0.85, (1 - Math.max(0, p.hp) / p.maxHp) * 1.1))
    document.getElementById('slowmo')!.classList.toggle('on', g.timeScale < 0.6)
    // crosshair spread
    const sp = 8 + (g.spread * 600) + (p.speedNow > 0.5 ? 8 : 0) - g.aimBlend * 4
    ;($('#xhair') as HTMLElement).style.setProperty('--s', `${sp}px`)
    ;($('#xhair') as HTMLElement).style.opacity = String(1 - g.aimBlend)
    // objective marker
    const o = g.objectiveScreen()
    const m = $('#marker')
    if (o) {
      m.classList.remove('hide')
      let x = o.x, y = o.y
      if (o.behind) { x = -x; y = -1 }
      x = THREE.MathUtils.clamp(x, -0.92, 0.92); y = THREE.MathUtils.clamp(y, -0.85, 0.85)
      m.style.transform = `translate(${(x + 1) / 2 * innerWidth}px, ${(1 - y) / 2 * innerHeight}px)`
      ;($('i', m) as HTMLElement).textContent = `${Math.round(o.dist)}m`
      $('#obj-dist').textContent = `${Math.round(o.dist)}m`
    } else m.classList.add('hide')
    if (now - this.lastHud > 120) {
      this.lastHud = now
      for (const c of g.crew) {
        const el = $(`.hc[data-id=${c.def.id}]`)
        if (!el) continue
        ;($('.hpb i', el) as HTMLElement).style.width = `${Math.max(0, c.a.hp) / c.a.maxHp * 100}%`
        ;($('.loy i', el) as HTMLElement).style.width = `${c.loyalty}%`
        el.classList.toggle('down', c.state === 'downed')
        el.classList.toggle('dead', c.state === 'dead' || c.state === 'gone')
        el.classList.toggle('hostile', c.state === 'hostile' && c.traitor)
        $('.state', el).textContent = c.state === 'downed' ? `DOWN ${Math.max(0, Math.ceil(30 - c.downT))}s` : c.state === 'dead' ? 'DEAD' : c.state === 'gone' ? 'DESERTED' : c.state === 'hostile' && c.traitor ? 'HOSTILE' : c.state === 'hack' ? 'HACKING' : c.mood(g.carrying)
      }
    }
    for (const c of g.crew) {
      const tag = $(`.tag[data-id=${c.def.id}]`)
      if (!tag) continue
      const s = g.crewScreen(c)
      const show = s.visible && c.state !== 'dead' && c.state !== 'gone'
      tag.classList.toggle('hide', !show)
      tag.classList.toggle('down', c.state === 'downed')
      tag.classList.toggle('hostile', c.traitor && c.state === 'hostile')
      if (show) tag.style.transform = `translate(${(s.x + 1) / 2 * innerWidth}px, ${(1 - s.y) / 2 * innerHeight}px)`
    }
  }

  objective(text: string) { const el = document.getElementById('obj-text'); if (el && el.textContent !== text) { el.textContent = text; el.parentElement!.classList.remove('flash'); void el.parentElement!.offsetWidth; el.parentElement!.classList.add('flash') } }

  prompt(text: string | null, progress: number | null = null) {
    const el = this.promptEl
    if (!el) return
    el.classList.toggle('hide', !text)
    if (text) { $('span', el).textContent = text; ($('.bar', el) as HTMLElement).style.display = progress === null ? 'none' : 'block'; ($('.bar i', el) as HTMLElement).style.width = `${(progress ?? 0) * 100}%` }
  }

  hack(p: number | null) {
    const el = document.getElementById('hackbar')
    if (!el) return
    el.classList.toggle('hide', p === null)
    if (p !== null) ($('.bar i', el) as HTMLElement).style.width = `${Math.min(1, p) * 100}%`
  }

  hitmarker(head: boolean) {
    const el = document.getElementById('hitmark')
    if (!el) return
    el.className = 'hitmark on' + (head ? ' head' : '')
    clearTimeout((el as any)._t)
    ;(el as any)._t = setTimeout(() => (el.className = 'hitmark'), 120)
  }

  damage(_from?: THREE.Vector3) {
    const el = document.getElementById('dmg')!
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on')
  }

  cashLost(n: number) {
    const el = document.getElementById('bag-lost')
    if (!el) return
    el.textContent = `−${money(n)}`
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on')
  }

  toast(text: string, color = '#ddd', secs = 3) {
    const el = document.createElement('div')
    el.className = 'toast'
    el.style.setProperty('--c', color)
    el.textContent = text
    this.toastsEl.appendChild(el)
    while (this.toastsEl.children.length > 4) this.toastsEl.firstChild!.remove()
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500) }, secs * 1000)
  }

  subtitle(name: string, color: string, text: string) {
    this.subEl.innerHTML = `<b style="color:${color}">${esc(name)}</b> ${esc(text)}`
    this.subEl.classList.remove('hide')
    this.subT = performance.now() + 2600 + text.length * 45
  }

  flashPanel(img: string, title: string, text: string) {
    const el = document.createElement('div')
    el.className = 'flash-panel'
    el.innerHTML = `<div class="fp-img" style="background-image:url(${img})"><div class="fp-title">${esc(title)}</div><div class="caption">${esc(text)}</div></div>`
    this.root.appendChild(el)
    setTimeout(() => el.classList.add('out'), 3200)
    setTimeout(() => el.remove(), 3900)
  }

  // ---------------------------------------------------------------- the choice
  choice(standing: CrewMate[], bag: number) {
    const split = Math.round(bag * 0.5)
    const each = Math.round(bag * 0.5 / standing.length)
    const cards = standing.map((c) => {
      const tell = c.def.greed > c.loyalty + 10 ? 'Eyes on the bag. Finger near the trigger.' : c.loyalty > 75 ? 'Would take a bullet for you.' : 'Hard to read.'
      return `<div class="ch-card" style="--c:${c.def.color}"><div class="portrait" style="background-image:url(${this.g.portraits.get(c.def.id)})"></div>
        <b>${esc(c.def.name)}</b>
        <div class="bars"><label>GREED</label><div class="bar greed"><i style="width:${c.def.greed}%"></i></div><label>LOYALTY</label><div class="bar loy"><i style="width:${c.loyalty}%"></i></div></div>
        <em>${tell}</em></div>`
    }).join('')
    const s = this.screen(`
      <div class="choice-wrap">
        <div class="cover-tag">THE VAN · 03:41 AM</div>
        <h2 class="big-q">THE BAG HOLDS <span>${money(bag)}</span></h2>
        <div class="ch-cards">${cards}</div>
        <div class="ch-btns">
          <button class="btn choice split" data-a="split"><b>SPLIT IT</b><small>You keep ${money(split)} · they share ${money(bag - split)} (${money(each)} each)</small></button>
          <button class="btn choice betray" data-a="betray"><b>BETRAY THEM</b><small>Draw first. Keep all ${money(bag)}. If you live.</small></button>
        </div>
      </div>`, 'choice')
    this.g.audio.ui('sting')
    s.querySelector('[data-a=split]')!.addEventListener('click', () => { this.screen('', 'play'); this.buildHud(); this.g.choose('split') })
    s.querySelector('[data-a=betray]')!.addEventListener('click', () => { this.screen('', 'play'); this.buildHud(); this.g.choose('betray') })
  }

  // ---------------------------------------------------------------- ending page
  ending(e: Ending, take: number, bag: number, st: Game['stats'], img: string, survivors: number) {
    saveEnding(e.id)
    saveBest(take)
    const found = loadEndings()
    const acc = st.shots ? Math.round(st.hits / st.shots * 100) : 0
    const mm = Math.floor(st.time / 60), ss = Math.floor(st.time % 60)
    const s = this.screen(`
      <div class="ending-wrap tone-${e.tone}">
        <div class="end-panel" style="background-image:url(${img})"><div class="caption">${esc(e.text)}</div></div>
        <div class="end-side">
          <div class="cover-tag">ENDING ${found.indexOf(e.id) + 1 || ''} · ${found.length}/${Object.keys(ENDINGS).length} FOUND</div>
          <h2>${esc(e.title)}</h2>
          <div class="take"><label>YOUR TAKE</label><b>${money(take)}</b>${bag && take < bag && take > 0 ? `<small>of ${money(bag)} carried out</small>` : ''}</div>
          <div class="stats">
            <div><b>${st.kills}</b><span>kills</span></div><div><b>${st.headshots}</b><span>headshots</span></div>
            <div><b>${acc}%</b><span>accuracy</span></div><div><b>${mm}:${String(ss).padStart(2, '0')}</b><span>time</span></div>
            <div><b>${money(st.lost)}</b><span>lost to bites</span></div><div><b>${survivors}</b><span>crew alive</span></div>
          </div>
          <div id="rank" class="rank"></div>
          <div class="end-list">${Object.values(ENDINGS).map((x) => `<span class="${found.includes(x.id) ? 'got' : ''}">${found.includes(x.id) ? esc(x.title) : '? ? ?'}</span>`).join('')}</div>
          <div class="menu"><button class="btn big" data-a="again">PLAY AGAIN</button></div>
        </div>
      </div>`, 'ending')
    s.querySelector('[data-a=again]')!.addEventListener('click', () => location.reload())
    if (take > 0) this.onSubmitScore?.(take, e.id).then((r) => { if (r && r.rank) $('#rank').textContent = r.rank }).catch(() => {})
  }

  pause(on: boolean, resume: () => void = () => {}) {
    let el = document.getElementById('pause')
    if (!on) { el?.remove(); return }
    if (el) return
    this.root.insertAdjacentHTML('beforeend', `<div id="pause"><div class="panel-card"><h2>PAUSED</h2><p>Click to keep running.</p><button class="btn big" id="resume">RESUME</button><button class="btn" id="quit">QUIT TO TITLE</button></div></div>`)
    el = document.getElementById('pause')!
    $('#resume', el).addEventListener('click', resume)
    $('#quit', el).addEventListener('click', () => location.reload())
  }
}
