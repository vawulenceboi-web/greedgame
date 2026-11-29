# The Will of Martins (TWM)

**A first-person zombie heist told as a comic book.** Made for OpenGame Jam #1.

> Zombies took Blackwater City. **$100,000** sits in a bunker under the old Reserve Bank.
> Pick three people to get it out with you. Then decide: **split it 50/50, or betray them and keep it all.**

- Plays in the browser. No download, no sign-up, no login.
- Desktop (mouse + keyboard) and phones/tablets (on-screen touch controls).
- Your progress saves in your own browser and survives a refresh.
- The story is told in inked comic panels over music. Sound is kept for what matters: gunfire, the dead, the money.

---

## Contents
1. [How to play](#how-to-play)
2. [Controls](#controls)
3. [The crew](#the-crew)
4. [Greed and loyalty](#greed-and-loyalty)
5. [The zombies](#the-zombies)
6. [Money: what you gain and lose](#money-what-you-gain-and-lose)
7. [The eight endings](#the-eight-endings)
8. [Saving](#saving)
9. [Tips](#tips)
10. [Run it locally](#run-it-locally)
11. [Deploy it](#deploy-it)
12. [Project layout](#project-layout)
13. [Debug views and testing](#debug-views-and-testing)
14. [Performance notes](#performance-notes)
15. [Credits and licences](#credits-and-licences)

---

## How to play

The run has four acts, each opened with an inked comic panel.

1. **Pick your crew.** Six survivors, you take three. Each has a perk, a gun, and two hidden motives you
   can see on their card: **GREED** and **LOYALTY**.
2. **Reach the vault.** Fight down the avenue to the bunker. The closer you get, the thicker and angrier
   the horde. Press **E / USE** at the door: the *CRACKING THE VAULT* bar fills (12–20 s, faster with
   Twitch or Vivian) while you hold the line. Then the blast doors open, and the vault is **full of the dead**.
   *Vault open = MISSION COMPLETE* (and a checkpoint).
3. **Take the bag and run for the van.** You carry the money. Every bite tears the bag and bills fly out.
4. **Decide at the van.** *Split it*, and anyone whose greed outweighs their loyalty may turn on you.
   *Betray them*, and you fight all of them for every dollar.

If the zombies eat you, you are **ELIMINATED**, and that run is over. **RETRY** starts again from picking your crew: no checkpoint, no second chance.

The end screen is a ledger: it counts what you found, what the bites cost you, what you paid the crew
and what you kept, with coin and cash-counter sounds, and submits your take to the jam leaderboard.

## Controls

### Desktop
| Action | Key |
|---|---|
| Move | **W A S D** (↑ ↓ also move, ← → turn) |
| Sprint | **Shift** |
| Look | **Mouse** (click the game first to capture the mouse) |
| Aim down sights | **Right mouse** |
| Fire | **Left mouse** |
| Reload | **R** |
| Use / crack vault / take money / load van | **E** |
| Revive a downed crewmate | **Hold E** next to them |
| Pause | **Esc** |

### Phone / tablet
Hold the phone **sideways** (landscape). If held upright, a rotate-device prompt appears; rotating upright during play pauses the game. Phones are for playing for fun: the jam judges the desktop version.

| Action | Touch |
|---|---|
| Move | Put your **left thumb** in the lower-left of the screen and drag (a stick appears under it) |
| Look | **Drag** anywhere else on the screen |
| Fire | Hold **FIRE**. Keep dragging on it to steer while you shoot |
| Aim | Tap **AIM** (tap again to stop) |
| Sprint | Tap **RUN** (tap again to stop) |
| Reload | **R** |
| Use / revive | **USE** (hold it to revive) |
| Pause | **II**, top right |

Settings (from the title or pause screen): master volume, music, look sensitivity, subtitles.

## The crew

| | Role | Gun | Perk | Greed | Loyalty |
|---|---|---|---|---|---|
| **Raven** | Marksman | AK-47 | Headshots from long range, clears the street ahead | 58 | 52 |
| **Colonel Ade** | Leader | AK-47 | Whole crew deals +20% damage while he stands | 35 | 70 |
| **Dr. Nkem** | Medic | SMG | Patches you up when you bleed, revives faster | 18 | 74 |
| **Twitch** | Hacker | SMG | Cracks the vault twice as fast | 76 | 40 |
| **Big Mike** | Heavy | Shotgun | Double health, walls the horde | 52 | 58 |
| **Vivian** | Banker | SMG | Opens the vault fast and finds **+$20,000** more | 94 | 30 |

The crew talk in subtitles (no synthetic voices) about what is happening: contact, reloads, kills, the bag,
being shot by you, deciding to leave. They move up a step ahead of you on either side, never in your line of
fire, and your gun hits harder than theirs: they help, you carry the fight. They take real damage: when one
goes down you have 22 seconds to revive them, and zombies feeding on a downed crewmate finish them faster.

## Greed and loyalty

The numbers aren't just for show: they decide what each crewmate does, moment to moment.

- **Loyal crew** stay close, guard you when you're hurt, shoot the zombies going for *you*, and go back to
  revive a fallen friend.
- **Greedy crew** run ahead to scout, grab ammo and medkits before you, shadow the bag once you carry it,
  and save themselves when it gets bad. Push their loyalty low enough and they **desert**.

Loyalty moves with what you do:

| Raises loyalty | Lowers loyalty |
|---|---|
| Reviving them | Shooting them ("Watch your fire!") |
| Killing the zombie that's biting them | Catching them in a fuel-drum blast |
| Fighting at their side | Taking the medkit while they bleed |
| | Pointing your gun at them |
| | A crewmate dies, or you kill one |
| | Just carrying the bag (it works on the greedy) |

**Pointing your gun at a crewmate** gets a warning first. Hold it there and it becomes a **standoff**:
they draw, the world slows down, and fate decides who is faster. Hitting the same crewmate three times
does the same.

## The zombies

- **Walkers** stagger fast, **runners** sprint nearly as fast as you can, **hazmat brutes** soak bullets,
  scream when they spot you and hit hard. Half the horde are runners.
- They **multiply**: they arrive in packs, from ahead, the sides and behind, and the longer you take the more
  there are. Standing still doesn't hide you: they catch your scent, and a roar brings the rest of the pack.
- They **leap** at you from a few metres away, **vault over cars** instead of walking round them, and
  **break sideways** when they see your barrel on them.
- Gunfire is noise: shots draw them from far away.
- They flank, surround you, lunge from a few metres away and slide around cars to reach you.
- Near the bunker there are more of them, they spawn faster, and there are more runners and brutes.
- Red fuel drums explode, and the blast chains to other drums. It hurts the crew too.

## Money: what you gain and lose

| | |
|---|---|
| The vault | **$100,000** (+$20,000 with Vivian) |
| A bite while carrying the bag | −$1,200 |
| A brute hit while carrying the bag | −$3,000 |
| Split | Half goes to the surviving crew |
| Betray | You keep it all, if you win the firefight |

The leaderboard (**take**) records the money you drive away with.

## The eight endings

| Ending | How |
|---|---|
| **NOBODY LEFT BEHIND** | Everyone survives and you split |
| **HONOUR AMONG THIEVES** | You split with whoever is left |
| **THE KNIFE IN THE BACK** | You offered a split, someone drew on you, you won |
| **BLOOD MONEY** | You betrayed them and won |
| **LONE WOLF** | Your crew didn't make it; you did, with the bag |
| **GREED KILLS** | You betrayed them and lost |
| **TRUST NO ONE** | You offered a fair split and they killed you for it |
| **OVERRUN** | The horde got you |

Endings you've found are remembered on the title screen.

## Saving

Everything is saved **in your browser only** (localStorage). There is no account and nothing is sent to a server.

- **Run checkpoints**: leaving the start, vault open, money taken. Saved with crew health, loyalty and
  state, your ammo, the bag, pickups used and drums blown. **CONTINUE** on the title screen picks it up
  after a closed tab, a refresh or QUIT TO TITLE. Dying, reaching the van or a save older than two days wipes it.
- **Settings**: volume, music, sensitivity, subtitles.
- **Profile**: runs, kills, headshots, deaths, best take, total taken, endings found.

A private window, or clearing site data, starts fresh. The game still plays fine if storage is blocked.

## Tips
- Headshots do triple damage (double on brutes). Every 12th kill you scavenge a magazine; ammo crates give 120 rounds.
- Keep the medic alive. Keep the greedy ones in front of you, not behind.
- Don't fight inside the bunker door with fuel drums next to your crew.
- Want to keep all the money? Keep your loyal crew's loyalty high: the more of them stand with you, the
  fewer turn on you at the van.

---

## Run it locally

Requires **Node 20+** and **pnpm** (`npm i -g pnpm`, or `corepack enable`).

```bash
git clone https://github.com/vawulenceboi-web/greedgame.git
cd greedgame
pnpm install
pnpm dev        # http://localhost:5173  (also on your LAN, so you can open it from a phone)
pnpm build      # type-check + static build into dist/
pnpm preview    # serve the built dist/ at http://localhost:4173
```

`dist/` is a plain static site: `index.html` at the root, relative paths, no server code.
You can open it with any static file server, for example `python3 -m http.server -d dist 4173`.

## Deploy it

### OpenGame (the jam)
```bash
npm i -g @opengamehq/cli
opengame login                  # approve the device code in your browser
opengame check . --build        # validates opengame.json, builds, checks size and first frame
opengame deploy                 # uploads dist/ and gives you the game's URL
```
`opengame.json` declares the title and the **take** leaderboard. The game calls the OpenGame SDK for
readiness (`og.ready()` on the first frame), host pause and mute, and leaderboard submit/top/me. Outside
OpenGame these calls simply do nothing.

### Vercel
Import the repo in Vercel. `vercel.json` already sets the right options, so there's nothing to configure:

```json
{ "framework": "vite", "installCommand": "pnpm install", "buildCommand": "pnpm run build", "outputDirectory": "dist" }
```
If an old project was created with another framework preset, set **Framework Preset → Vite** in
Project Settings → Build & Development, then redeploy.

### Anywhere else (Netlify, GitHub Pages, itch.io, S3…)
Run `pnpm build` and upload the **contents** of `dist/`. Because paths are relative, it also works from a
sub-folder (GitHub Pages project sites) and from a zip (itch.io HTML5 upload: zip the contents of `dist/`,
not the folder itself).

## Project layout

```
index.html            page shell
opengame.json         OpenGame title + leaderboard (also copied to public/)
vercel.json           Vercel build settings
src/
  main.ts             boot, OpenGame SDK hookup, pause/mute, leaderboard
  game.ts             the game loop and phases (title → story → select → street → hack → loot → escape → choice → ending)
  world.ts            the city: streets, buildings, bunker and vault, wrecks, lights, fires, smoke, drums, collision
  zombies.ts          the horde: spawning director, hunting, flanking, lunges, roars, attacks
  crew.ts             crew AI: intents driven by greed/loyalty, combat, revives, desertion, standoffs
  actor.ts            animated characters (Rocketbox + Sketchfab), gun holding with IK and finger curl
  viewmodel.ts        first-person arms and rifle
  input.ts            mouse/keyboard, pointer lock, touch controls
  comic.ts            comic-book renderer (ink lines, flat colours, halftone) for story panels and portraits
  fx.ts               muzzle flashes, tracers, blood, sparks, flying banknotes, blood pools
  audio.ts            Web Audio mixer, positional sound, streamed music
  ui.ts / ui.css      menus, HUD, story pages, crew select, stamps, pause, settings, ending ledger
  save.ts             localStorage: run checkpoints, settings, profile
  data.ts             crew, story, subtitle lines, endings
  debug.ts            developer camera views (see below)
public/assets/        models, animations, textures, sounds, music, fx (see CREDITS.md)
```

## Debug views and testing

Add these to the URL:

| URL | Shows |
|---|---|
| `?debug=chars` | the six crew and zombies lined up in the street |
| `?debug=bunker` | the bunker exterior |
| `?debug=inside` | inside the vault |
| `?debug=street`, `?debug=aerial`, `?debug=van` | the avenue, the whole map from above, the escape van |
| `?debug=vm` | the first-person arms |
| `?debug=gun`, `?debug=gunfront` | crew gun-hold close-ups |
| `?skip` | jump straight to crew select |

For automated tests, the running game is exposed as `window.__game`, with a frame counter in
`window.__frames`. The game was tested with Playwright (desktop and an emulated iPhone upright and sideways):
crew select, the street, vault, loot, escape, both choices at the van, the ledger, save and continue, and
touch movement, look, fire and pause.

## Performance notes
- About 36 MB of assets (music streams in after the first frame). Textures are WebP, 512 px (256 px on the bunker), deduplicated.
- Meshes decimated with gltf-transform; the walker zombie was joined into a single mesh in Blender.
- Few real lights, an instanced skyline, shadows only on characters close to the camera, and zombies
  culled beyond 58 m.
- Phones render at 1× pixel ratio, desktop at up to 1.5×.
- Every shader (zombies, crew, blood, sparks, explosions) is compiled behind the loading screen, and the
  number of lights never changes during play, so nothing compiles mid-fight (that is what makes phones freeze).
- Particles and tracers are pooled; a lost WebGL context saves and reloads at the last checkpoint.

## Made with
Claude and Codex (code), ChatGPT (planning), ElevenLabs (sound effects), Google Flow (gunshot audio),
Blender (model prep), three.js and Vite.

## Credits and licences

All code, the level and the gameplay were made for OpenGame Jam #1. Third-party models, textures and
effects are used under CC BY 4.0, CC0, MIT and the Sketchfab Free Standard licence. Music by Kevin MacLeod
(incompetech.com, CC BY 4.0); zombie recordings from OpenGameArt (CC0 / CC BY 3.0); the gunshots are the creator's
own, cloned from rapid-fire footage they generated with Google Flow; foley generated with ElevenLabs. Full list with links: **[CREDITS.md](CREDITS.md)**, and in
game under **CREDITS**.
