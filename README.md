# GREED: The Last Fortune

A first-person zombie survival shooter told as a comic book. Made for OpenGame Jam #1.

Zombies took Blackwater City. $100,000 sits in a bunker under the old Reserve Bank.
Pick three people to get it out with you — then decide: **split it 50/50, or betray them and keep it all.**

## How it plays
- **Pick a crew of three** from six survivors. Each has a perk (marksman, leader, medic, hacker, heavy, banker)
  and two numbers that matter: **greed** and **loyalty**.
- **Fight to the vault**, hold off the horde while it is cracked, take the bag, and run for the van.
  Every bite tears the bag open and costs you money.
- **The crew act on who they are.** Loyal crewmates guard you, stay close and go back for a fallen friend.
  Greedy ones run ahead, grab the ammo and medkits before you, shadow the bag once you carry it, and save
  themselves when it gets bad. Push loyalty low enough and they desert.
- **Loyalty moves with what you do**: reviving (+), saving them from a bite (+), fighting at their side (+),
  shooting them or catching them in a fuel-drum blast (−), taking the medkit while they bleed (−).
  The bag itself slowly works on the greedy.
- **At the van you choose.** Split it, and anyone whose greed outweighs their loyalty turns on you.
  Betray them, and you fight all of them. Eight endings.

## Controls
WASD move · Shift sprint · Mouse look · RMB aim down sights · LMB fire · R reload · E use / hold to revive · Esc pause

## Run it
```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # static build in dist/ (index.html at the root)
```

Built with three.js and Vite; OpenGame SDK for pause, mute, readiness and the "biggest take" leaderboard.
No sign-up, no login. Asset credits: [CREDITS.md](CREDITS.md).
