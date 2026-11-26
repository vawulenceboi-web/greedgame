'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair, Heart, Radio, Shield, Volume2, VolumeX, Zap } from 'lucide-react'

type Teammate = { name: string; role: string; icon: string; color: string; greed: number; loyalty: number; fear: number; quip: string }
const roster: Teammate[] = [
  { name: 'MARA VOSS', role: 'FIELD MEDIC', icon: 'M', color: '#90baa0', greed: 32, loyalty: 86, fear: 44, quip: 'Stay close. I can patch you up.' },
  { name: 'DAX MERCER', role: 'BREACHER', icon: 'D', color: '#d1a873', greed: 72, loyalty: 48, fear: 38, quip: 'One hundred million. Try not to think about it.' },
  { name: 'SABLE', role: 'RECON', icon: 'S', color: '#9ca9bf', greed: 54, loyalty: 64, fear: 28, quip: 'Movement on the rooftops. Three of them.' },
  { name: 'ELI NAVARRO', role: 'DRIVER', icon: 'E', color: '#c38b7c', greed: 43, loyalty: 91, fear: 67, quip: 'The truck is still running. For now.' },
  { name: 'KNOX', role: 'GUNNER', icon: 'K', color: '#aba18b', greed: 86, loyalty: 30, fear: 52, quip: 'I didn’t come all this way to split it.' },
  { name: 'JUNE PARK', role: 'ENGINEER', icon: 'J', color: '#91b3b7', greed: 25, loyalty: 77, fear: 59, quip: 'Bunker door is wired. Give me a minute.' },
]
type Encounter = { title: string; body: string; options: { label: string; detail: string; effect: string }[] }
const encounters: Encounter[] = [
  { title: 'THE CHECKPOINT', body: 'A family is trapped behind the overturned bus. Their shouting carries down the block. Dax checks his watch. The horde is getting closer.', options: [{ label: 'Help them', detail: 'Lose time. Earn loyalty.', effect: 'The family gets clear. Mara gives you a quiet nod.' }, { label: 'Keep moving', detail: 'Stay on schedule.', effect: 'You move on. Nobody looks back.' }, { label: 'Send Knox', detail: 'Let him decide.', effect: 'A shot cracks through the rain. Knox is already walking.' }] },
  { title: 'THE ARMORY', body: 'An open service hatch spills warm light onto the street. There is ammo inside, and room for one person to slip through.', options: [{ label: 'Take point', detail: 'Secure the ammo cache.', effect: 'You grab ammunition. Something stirs below.' }, { label: 'Send Sable', detail: 'Trust your recon.', effect: 'Sable is back in seconds. Her hands are shaking.' }, { label: 'Leave it', detail: 'Don’t risk the noise.', effect: 'The hatch slams shut in the wind.' }] },
  { title: 'THE SPLIT', body: 'In the vault glow, Knox holds a pistol at Dax’s back. Nobody is looking at you. Three seconds to pick a side.', options: [{ label: 'Back Dax', detail: 'Protect the crew. Lose your share.', effect: 'Knox lowers the weapon. The crew closes ranks.' }, { label: 'Let it happen', detail: 'Stay out of the way.', effect: 'The shot is deafening. The money changes hands.' }, { label: 'Draw first', detail: 'Put it all on the line.', effect: 'A heartbeat. Then chaos. You make it out alone.' }] },
]

export default function Page() {
  const [selected, setSelected] = useState<string[]>(['MARA VOSS', 'DAX MERCER', 'SABLE', 'ELI NAVARRO'])
  const [playing, setPlaying] = useState(false)
  const [stage, setStage] = useState(0)
  const [encounter, setEncounter] = useState<Encounter | null>(null)
  const [notice, setNotice] = useState('Keep your voice down. They can hear us.')
  const [health, setHealth] = useState(86)
  const [ammo, setAmmo] = useState(12)
  const [noise, setNoise] = useState(16)
  const [cash, setCash] = useState(0)
  const [sound, setSound] = useState(false)
  const [ending, setEnding] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const keys = useRef(new Set<string>())
  const progress = stage >= 3 ? 100 : stage * 27 + 6

  const drawScene = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const horizon = h * .43
    const haze = ctx.createLinearGradient(0, 0, 0, h)
    haze.addColorStop(0, '#101b20'); haze.addColorStop(.47, '#29383a'); haze.addColorStop(.49, '#17201f'); haze.addColorStop(1, '#0b1111')
    ctx.fillStyle = haze; ctx.fillRect(0, 0, w, h)
    const glow = ctx.createRadialGradient(w * .52, horizon * .62, 2, w * .52, horizon * .62, w * .5)
    glow.addColorStop(0, 'rgba(202,157,91,.23)'); glow.addColorStop(1, 'rgba(202,157,91,0)')
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h)
    // Rain-slick avenue and converging lane edges
    ctx.fillStyle = '#151b19'; ctx.beginPath(); ctx.moveTo(w * .32, horizon); ctx.lineTo(w * .68, horizon); ctx.lineTo(w * 1.1, h); ctx.lineTo(-w * .1, h); ctx.fill()
    ctx.strokeStyle = 'rgba(180,151,104,.22)'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(w * .4, horizon); ctx.lineTo(w * .13, h); ctx.moveTo(w * .6, horizon); ctx.lineTo(w * .87, h); ctx.stroke()
    for (let i = 0; i < 8; i++) { const y = horizon + ((i / 8 + (t * .000025) % .12) % 1) * (h - horizon); const spread = (y - horizon) * .42; ctx.strokeStyle = `rgba(182,165,126,${.11 * (y - horizon) / h})`; ctx.beginPath(); ctx.moveTo(w / 2 - spread, y); ctx.lineTo(w / 2 + spread, y); ctx.stroke() }
    // Dense city blocks
    for (let side = 0; side < 2; side++) for (let i = 0; i < 5; i++) {
      const depth = i / 5, near = depth * depth, bx = side ? w * (.72 + near * .26) : w * (.28 - near * .26), bw = w * (.07 + near * .22), bh = h * (.24 + near * .52), by = horizon - bh * .68
      ctx.fillStyle = ['#202927', '#29302d', '#1b2424', '#242b29'][i % 4]; ctx.fillRect(side ? bx : bx - bw, by, bw, bh)
      ctx.fillStyle = 'rgba(6,10,10,.54)'; ctx.fillRect(side ? bx : bx - bw, by, bw, bh * .08)
      for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) { const wx = (side ? bx : bx - bw) + bw * (.15 + col * .29), wy = by + bh * (.18 + row * .18); ctx.fillStyle = (i + row + col) % 5 === 1 ? 'rgba(225,164,87,.32)' : 'rgba(99,135,133,.17)'; ctx.fillRect(wx, wy, Math.max(2, bw * .11), Math.max(3, bh * .035)) }
    }
    // Street lamps
    for (let side = 0; side < 2; side++) { const x = side ? w * .83 : w * .17; const y = horizon + h * .12; ctx.strokeStyle = '#333a35'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y + h * .23); ctx.lineTo(x, y); ctx.lineTo(x + (side ? -w : w) * .025, y - h * .015); ctx.stroke(); ctx.fillStyle = 'rgba(233,174,95,.76)'; ctx.shadowColor = '#e7a85b'; ctx.shadowBlur = 22; ctx.beginPath(); ctx.arc(x + (side ? -w : w) * .025, y - h * .015, 3, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0 }
    // Abandoned car
    ctx.fillStyle = '#172020'; ctx.beginPath(); ctx.moveTo(w * .07, h * .77); ctx.lineTo(w * .12, h * .68); ctx.lineTo(w * .23, h * .67); ctx.lineTo(w * .29, h * .76); ctx.lineTo(w * .31, h * .84); ctx.lineTo(w * .06, h * .84); ctx.fill()
    ctx.fillStyle = '#32413f'; ctx.beginPath(); ctx.moveTo(w * .145, h * .69); ctx.lineTo(w * .22, h * .69); ctx.lineTo(w * .26, h * .76); ctx.lineTo(w * .12, h * .76); ctx.fill()
    ctx.fillStyle = '#ba4c36'; ctx.fillRect(w * .07, h * .78, w * .025, h * .018)
    // Zombies approaching at shifting depths
    const walkers = [{ x: .47, z: .20 }, { x: .57, z: .28 }, { x: .37, z: .13 }, { x: .68, z: .09 }]
    walkers.slice(0, Math.min(4, 2 + stage)).forEach((z, i) => { const bob = Math.sin(t * .003 + i * 2) * 3; const scale = .22 + z.z; const x = w * z.x + Math.sin(t * .0007 + i) * w * .008; const y = horizon + h * (.12 + z.z * .65); const size = h * scale * .23; ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.beginPath(); ctx.ellipse(x, y + size * 1.9, size * .62, size * .15, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#323c38'; ctx.beginPath(); ctx.ellipse(x, y + size, size * .38, size * .68, -.1, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#68746a'; ctx.beginPath(); ctx.arc(x, y + bob, size * .3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#bb5d44'; ctx.fillRect(x - size * .2, y - size * .04, size * .09, size * .035); ctx.fillRect(x + size * .08, y - size * .04, size * .09, size * .035); ctx.strokeStyle = '#323c38'; ctx.lineWidth = size * .21; ctx.beginPath(); ctx.moveTo(x - size * .2, y + size * 1.2); ctx.lineTo(x - size * .5, y + size * 1.65); ctx.moveTo(x + size * .2, y + size * 1.2); ctx.lineTo(x + size * .46, y + size * 1.58); ctx.stroke() })
    // First-person weapon silhouette
    const sway = keys.current.size ? Math.sin(t * .009) * 8 : Math.sin(t * .002) * 3
    ctx.fillStyle = '#101414'; ctx.beginPath(); ctx.moveTo(w * .62 + sway, h); ctx.lineTo(w * .66 + sway, h * .83); ctx.lineTo(w * .79 + sway, h * .82); ctx.lineTo(w * .87 + sway, h); ctx.fill()
    ctx.fillStyle = '#252e2b'; ctx.beginPath(); ctx.moveTo(w * .67 + sway, h * .84); ctx.lineTo(w * .68 + sway, h * .74); ctx.lineTo(w * .79 + sway, h * .74); ctx.lineTo(w * .81 + sway, h * .84); ctx.fill()
    ctx.fillStyle = '#404943'; ctx.fillRect(w * .705 + sway, h * .72, w * .05, h * .08); ctx.fillStyle = '#131918'; ctx.fillRect(w * .69 + sway, h * .69, w * .095, h * .045)
    // Film grain and vignette
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * .22, w / 2, h / 2, h * .8); vignette.addColorStop(0, 'transparent'); vignette.addColorStop(1, 'rgba(0,0,0,.62)'); ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h)
  }, [stage])

  useEffect(() => {
    if (!playing) return
    const canvas = canvasRef.current; const ctx = canvas?.getContext('2d'); if (!canvas || !ctx) return
    let raf = 0
    const render = (time: number) => { const rect = canvas.getBoundingClientRect(); const dpr = Math.min(devicePixelRatio || 1, 1.7); if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) { canvas.width = rect.width * dpr; canvas.height = rect.height * dpr } ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawScene(ctx, rect.width, rect.height, time); raf = requestAnimationFrame(render) }
    raf = requestAnimationFrame(render); return () => cancelAnimationFrame(raf)
  }, [playing, drawScene])

  useEffect(() => {
    if (!playing) return
    const down = (e: KeyboardEvent) => { if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) { e.preventDefault(); keys.current.add(e.key.toLowerCase()) } if (e.key.toLowerCase() === 'e') act() }
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase())
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    const tick = window.setInterval(() => { if (keys.current.size) setNoise(v => Math.min(100, v + 2)); else setNoise(v => Math.max(9, v - 1)) }, 1100)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.clearInterval(tick) }
  })

  const act = () => {
    if (!playing || encounter || ending) return
    if (stage === 0) { setStage(1); setNotice('The service entrance is open. Get inside before the street wakes up.'); setEncounter(encounters[0]); return }
    if (stage === 1) { setStage(2); setCash(100); setNotice('The bunker is open. $100,000,000. And you are not alone.'); setEncounter(encounters[1]); return }
    if (stage === 2) { setStage(3); setCash(100); setNotice('The vault is open. Nobody is talking about an even split.'); setEncounter(encounters[2]); return }
    setEnding('THE LAST FORTUNE'); setNotice('The city keeps its secrets. You keep what you can carry.')
  }
  const resolveEncounter = (index: number) => {
    if (!encounter) return
    const chosen = encounter.options[index]
    setNotice(chosen.effect)
    if (encounter.title === 'THE SPLIT' && index === 2) { setEnding('NO WITNESSES'); setCash(100); setHealth(v => Math.max(8, v - 28)) }
    if (encounter.title === 'THE SPLIT' && index === 1) { setEnding('BLOOD MONEY'); setCash(100) }
    if (encounter.title === 'THE SPLIT' && index === 0) { setEnding('NOBODY LEFT BEHIND'); setCash(25) }
    if (encounter.title === 'THE CHECKPOINT' && index === 0) setHealth(v => Math.min(100, v + 9))
    setEncounter(null)
  }
  const toggleMate = (name: string) => setSelected(current => current.includes(name) ? current.filter(n => n !== name) : current.length < 4 ? [...current, name] : current)
  const startGame = () => { if (selected.length !== 4) return; setPlaying(true); setNotice('Keep your voice down. They can hear us.') }
  const fire = () => { if (ammo > 0 && !encounter && !ending) { setAmmo(v => v - 1); setNoise(v => Math.min(100, v + 34)); setNotice('Shot fired. Something heard that.') } }

  if (!playing) return <main className="launch-screen"><div className="launch-noise"/><header className="brand-row"><div className="brand-mark">G<span>.</span></div><span className="brand-name">BLACKSITE STUDIOS</span><span className="classified">CLASSIFIED // 09.14.24</span></header><section className="launch-content"><div className="eyebrow"><span className="live-dot"/> SINGLE PLAYER · SURVIVAL THRILLER</div><h1>GREED<span>:</span><br/><i>THE LAST</i><br/>FORTUNE</h1><p className="launch-copy">Four enter the dead zone.<br/>One hundred million comes out.<br/><span>If anyone makes it back.</span></p><div className="team-select"><div className="select-heading"><span>SELECT YOUR CREW</span><span className="select-count">{selected.length} / 4 SELECTED</span></div><div className="roster-grid">{roster.map((mate, i) => { const chosen = selected.includes(mate.name); return <button key={mate.name} onClick={() => toggleMate(mate.name)} className={`mate-card ${chosen ? 'chosen' : ''}`} aria-pressed={chosen}><span className="mate-index">0{i + 1}</span><span className="mate-avatar" style={{ '--avatar': mate.color } as React.CSSProperties}>{mate.icon}</span><span className="mate-info"><strong>{mate.name}</strong><small>{mate.role}</small></span><span className={`pick-mark ${chosen ? 'picked' : ''}`}>{chosen ? '✓' : '+'}</span><span className="traits"><span>GREED <b>{mate.greed}</b></span><span>LOYALTY <b>{mate.loyalty}</b></span><span>FEAR <b>{mate.fear}</b></span></span></button> })}</div></div><button className="deploy-button" onClick={startGame}>DEPLOY TO THE CITY <span>→</span></button><div className="mission-meta"><span><b>01</b> ACTIVE MISSION</span><span>BLACKWATER CITY, 02:17 AM</span><span>NO EXTRACTION GUARANTEED</span></div></section><div className="launch-art"><div className="art-sun"/><div className="art-building a1"/><div className="art-building a2"/><div className="art-building a3"/><div className="art-building a4"/><div className="art-road"/><div className="art-person p1"/><div className="art-person p2"/><div className="art-person p3"/><div className="art-caption">BLACKWATER CITY <span>·</span> EVACUATION ZONE</div></div><footer className="launch-footer"><span>AN ORIGINAL SURVIVAL EXPERIENCE</span><span>NO ONE GETS OUT CLEAN.</span></footer></main>

  return <main className="game-screen"><canvas ref={canvasRef} className="game-canvas"/><div className="game-vignette"/><header className="game-top"><div className="game-brand"><span className="brand-mark">G<span>.</span></span><span>BLACKWATER<br/><b>EVAC ZONE</b></span></div><div className="mission-progress"><span>MISSION 01 <b>THE LAST FORTUNE</b></span><div className="progress-track"><i style={{ width: `${progress}%` }}/></div><small>{stage < 1 ? 'REACH THE SERVICE ENTRANCE' : stage < 2 ? 'FIND THE UNDERGROUND BUNKER' : stage < 3 ? 'SECURE THE FORTUNE' : 'GET TO THE EXTRACTION VEHICLE'}</small></div><button className="sound-toggle" onClick={() => setSound(v => !v)} aria-label={sound ? 'Mute sound' : 'Enable sound'}>{sound ? <Volume2/> : <VolumeX/>}</button></header><div className="hud-left"><div className="objective-tag"><span className="live-dot"/> CURRENT OBJECTIVE</div><h2>{stage === 0 ? 'Find a way in.' : stage === 1 ? 'Go underground.' : stage === 2 ? 'Take the money.' : ending || 'Get out alive.'}</h2><p>{notice}</p><div className="crew-hud"><span className="crew-title">SQUAD STATUS <i>● 4 ACTIVE</i></span>{selected.map(name => { const person = roster.find(m => m.name === name)!; return <div className="crew-line" key={name}><span className="crew-avatar" style={{ '--avatar': person.color } as React.CSSProperties}>{person.icon}</span><span>{person.name}<small>{person.role}</small></span><span className="crew-bar"><i style={{ width: `${Math.max(20, person.loyalty - stage * 8)}%` }}/></span><span className="crew-heart">{person.loyalty > 50 ? '●' : '◌'}</span></div> })}</div></div><div className="hud-right"><div className="city-clock"><span>LOCAL TIME</span><b>02:17 <i>AM</i></b><small>RAIN · 6°C</small></div><div className="noise-meter"><span>NOISE LEVEL</span><div className="noise-bars">{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < Math.ceil(noise / 9) ? noise > 62 ? 'hot' : 'active' : ''}/>)}</div><small>{noise > 62 ? 'THEY HEARD THAT' : noise > 35 ? 'ELEVATED' : 'LOW PROFILE'}</small></div></div><div className="crosshair"><span/><i/></div><div className="game-bottom"><div className="vitals"><div className="vital"><Heart/><span>VITALS</span><b>{health}<small>%</small></b><div className="vital-track"><i style={{ width: `${health}%` }}/></div></div><div className="vital ammo"><Crosshair/><span>9MM</span><b>{ammo}<small> / 36</small></b></div><div className="vital cash-vital"><span>THE TAKE</span><b>${cash}<small>M</small></b></div></div><div className="game-controls"><button onClick={act}><span>E</span> INTERACT</button><button onClick={fire}><span>SPACE</span> FIRE</button><span className="move-keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> MOVE</span></div></div><div className="touch-controls"><button aria-label="Move forward" onTouchStart={() => keys.current.add('w')} onTouchEnd={() => keys.current.delete('w')}><ArrowUp/></button><div><button aria-label="Move left" onTouchStart={() => keys.current.add('a')} onTouchEnd={() => keys.current.delete('a')}><ArrowLeft/></button><button aria-label="Move backward" onTouchStart={() => keys.current.add('s')} onTouchEnd={() => keys.current.delete('s')}><ArrowDown/></button><button aria-label="Move right" onTouchStart={() => keys.current.add('d')} onTouchEnd={() => keys.current.delete('d')}><ArrowRight/></button></div><button className="touch-action" onClick={act}><Zap/></button></div>{encounter && <div className="encounter-backdrop"><section className="encounter-card"><div className="encounter-kicker"><Radio/> LIVE ENCOUNTER <span>02:17:34</span></div><div className="encounter-divider"/><h2>{encounter.title}</h2><p>{encounter.body}</p><div className="encounter-options">{encounter.options.map((option, i) => <button key={option.label} onClick={() => resolveEncounter(i)}><span className="choice-index">0{i + 1}</span><span><b>{option.label}</b><small>{option.detail}</small></span><span className="choice-arrow">→</span></button>)}</div><div className="encounter-foot"><Shield/> YOUR CREW IS WATCHING</div></section></div>}{ending && !encounter && <div className="ending-backdrop"><div className="ending-card"><span className="ending-kicker">MISSION OUTCOME · BLACKWATER</span><h2>{ending}</h2><p>You leave the city with <b>${cash},000,000</b> and the sound of the dead behind you.</p><button onClick={() => { setPlaying(false); setStage(0); setEnding(''); setHealth(86); setAmmo(12); setCash(0); setNoise(16) }}>RETURN TO BRIEFING <span>→</span></button></div></div>}<div className="location-label"><Activity/> <span>BLACKWATER · FINANCIAL DISTRICT</span></div></main>
}
