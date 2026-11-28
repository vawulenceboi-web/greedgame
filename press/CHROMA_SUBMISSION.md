# Chroma Awards Season 2: submission sheet

Everything to paste into **submit.chromaawards.com** for *The Will of Martins (TWM)*.
Submissions close **7 January 2027, 11:45 pm PT**. One category only.

---

## 1. Requirements check

| Chroma rule (Game division) | Status |
|---|---|
| "Playable on web without requiring a download" | ✅ Static web build, nothing to install, no sign-in |
| Judging link "publicly accessible, not unlisted, private, nor password protected" | ✅ **https://greedgame-three.vercel.app** (production domain; Vercel password protection off). Open it once in a private window before submitting. The OpenGame page link works too. |
| "Must include a download link [to] a gameplay video" | ✅ `press/twm-gameplay.mp4` (1280×720, 20 fps, H.264 + AAC, 56 s): title, story panel, crew pick, street fight, cracking the vault, the horde inside, the bag, the van choice, the BLOOD MONEY ledger, end card with the play link. Captured from the real game with its own music and sound effects. Upload it to YouTube (public or unlisted) or Google Drive (anyone with the link) and paste that link. |
| In-game text in English | ✅ All text, subtitles and story panels are English |
| Submitter over 18, not from a sanctioned country | Submitter to confirm |
| "Original work… only Code, Art, Music, IP, Footage and Likenesses that the submitter has explicit permissions to use" | ✅ Code, level, story and design are original. Every third-party asset carries a licence that allows it (CC BY 4.0, CC0, MIT, Sketchfab Free Standard, Kevin MacLeod CC BY 4.0) and is credited in-game under CREDITS and in `CREDITS.md`. |
| Made after 1 Feb 2026 | ✅ Made November 2026 (first commit 26 Nov 2026) |
| "Can only be submitted once to a single category" | See section 3 |
| Community Awards | List **OpenGame** (entered in OpenGame Jam #1) to be fast-tracked |

---

## 2. Form fields

**Title:** The Will of Martins (TWM)

**Tagline (short):** A first-person zombie heist told as a comic book. Split the money, or betray your crew and keep it all.

**Play link:** https://greedgame-three.vercel.app

**Description:**

> Zombies took Blackwater City. $100,000 sits in a bunker under the old Reserve Bank, and you can't carry it out alone.
>
> Pick three survivors from six. Each one has a gun, a perk and two numbers on their card: GREED and LOYALTY. Those numbers drive what they do. Loyal crew cover you, revive you and shoot what's biting you. Greedy crew scout ahead, grab the medkits first, shadow the bag and walk out on you when it gets bad. Everything you do moves their loyalty: reviving them, shooting near them, taking the medkit while they bleed, pointing your gun at them. Hold your aim on a crewmate and it becomes a slow-motion standoff.
>
> Fight down the avenue through a horde that hunts by sound and scent, flanks, lunges and vaults over cars. Hold the line while the vault is cracked. Then the doors open and the vault is full of the dead. Every bite on the run to the van tears the bag and the bills fly out.
>
> At the van you choose: split it 50/50, and anyone whose greed outweighs their loyalty may draw on you, or betray them and fight all of them for every dollar. Eight endings. A ledger counts what you found, what the bites cost you and what you kept.
>
> The story is told in inked comic panels rendered live from the game's own 3D scenes. Desktop (mouse and keyboard); also plays on phones and tablets with touch controls. No download, no sign-up.

**How to play:** WASD move · Mouse look (click the game first) · Left mouse fire · Right mouse aim · Shift sprint · R reload · E use (crack the vault, take the money, load the van; hold to revive) · Esc pause.

**Gameplay video:** (link to the uploaded `press/twm-gameplay.mp4`)

**Thumbnail / cover:** `press/thumbnail.jpg` (1920×1080). Extra stills: `press/shots/`.

---

## 3. Category

Pick **one**:

- **Interactive Narrative** *(recommended)*: the run is a story with a moral choice at its centre. The crew's greed and loyalty respond to what you do, the van decision branches into eight endings, and the story is told in comic panels.
- **Arcade & Party** *(alternative)*: judged on "game feel, mechanics, art direction, audio and overall polish", with "easy to pick up" and replayability as themes. It fits the shooting and the short, replayable runs, but it is aimed at fast party games.

---

## 4. Tools used (tag these)

Tagging a sponsor's tool **with proof** makes the entry eligible for that tool's extra cash prize.

| Tool | What it made | Tag? | Proof to attach |
|---|---|---|---|
| **ElevenLabs** (Sound Effects) | The game's foley: reload, shotgun pump, empty click, bullet impacts (flesh and concrete), coins, cash counter, stamp, vault door, bag zip, van start, fire loop, heartbeat. 14 sounds in `public/assets/sfx/el/` | **Yes: ElevenLabs is a Chroma Season 2 sponsor** | Screenshots of your ElevenLabs **Sound Effects history** showing those generations (elevenlabs.io → Sound Effects → History). Two or three screenshots where the prompts are readable are enough. |
| Google Flow | Rapid-fire footage whose audio became the rifle and pistol shots | Tag if Google appears in the tool list on the form | A screenshot of the Flow project or generation |
| Claude (Anthropic), Codex (OpenAI) | Programming with the creator: game code, AI behaviour, rendering, UI | Tag if listed | Not needed unless the form asks |
| ChatGPT | Planning | Tag if listed | Not needed |
| three.js, Vite, Blender | Engine, build, model prep | Not AI tools | n/a |

Do **not** list ElevenLabs voices. Crew voice lines were generated during development but cut: the shipped game uses subtitles only. Only tag what is in the build.

**Process note (if the form asks how AI was used):**

> AI helped build the game, but the game is not a one-shot generation. I designed the heist, the crew, the greed and loyalty system and the eight endings, and built the game in three.js with Claude and Codex as programming partners over many iterations: zombie hunting and flanking, crew AI driven by greed and loyalty, the standoff, the comic-panel renderer, touch controls and performance work for phones. ElevenLabs Sound Effects generated the foley, and the gunshots come from footage I generated with Google Flow. Characters, zombies, vehicles and buildings are licensed 3D models (Microsoft Rocketbox, Sketchfab CC BY), prepared in Blender and credited in game.

---

## 5. Before you press submit

1. Open https://greedgame-three.vercel.app in a private / incognito window and play to the first zombie.
2. Upload `press/twm-gameplay.mp4` to YouTube or Drive with public / anyone-with-the-link access and paste that link.
3. Take the ElevenLabs Sound Effects history screenshots and attach them under the ElevenLabs tag.
4. Choose one category (section 3) and add OpenGame under Community Awards.
