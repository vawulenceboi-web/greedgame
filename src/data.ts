import type { GunKind } from './actor'

export type Perk = 'marksman' | 'leader' | 'medic' | 'hacker' | 'heavy' | 'banker'

export interface CrewDef {
  id: string
  name: string
  role: string
  model: string
  gun: GunKind
  perk: Perk
  perkText: string
  greed: number   // 0-100: how much the money pulls at them
  loyalty: number // 0-100: starting trust in you
  skill: number   // 0-1 accuracy
  hp: number
  color: string
  pitch: number
  bio: string
  lines: { pick: string; vault: string; money: string; split: string; betray: string; betrayed: string; revive: string; down: string; contact: string; reload: string; kill: string; bag: string; leave: string; grab: string; warn: string }
}

export const CREW: CrewDef[] = [
  {
    id: 'raven', name: 'RAVEN', role: 'Marksman', model: 'f_soldier', gun: 'ak47', perk: 'marksman',
    perkText: 'Headshots from 40m. Clears the street ahead.', greed: 58, loyalty: 52, skill: 0.85, hp: 110, color: '#7fb0d8', pitch: 1.1,
    bio: 'Ex-army. Says she only shoots what bites. Nobody has seen her miss.',
    lines: { pick: 'Point me at them.', vault: 'Hurry. Rooftops are moving.', money: 'That is a lot of zeros.', split: 'Fair is fair.', betray: 'I saw that coming three blocks ago.', betrayed: 'Nothing personal. It is just math.', revive: 'Owe you one.', down: 'I\'m hit! I\'m hit!', contact: 'Movement ahead!', reload: 'Reloading!', kill: 'Got him.', bag: 'Heavy bag. Want me to take a turn?', leave: 'I am done covering for you.', grab: 'Mine.', warn: 'Lower it. Now.' },
  },
  {
    id: 'ade', name: 'COLONEL ADE', role: 'Leader', model: 'm_army_officer', gun: 'ak47', perk: 'leader',
    perkText: 'The crew deals +20% damage while he stands.', greed: 35, loyalty: 70, skill: 0.7, hp: 130, color: '#c9b37a', pitch: 0.85,
    bio: 'Commanded the evacuation that failed. Wants one thing in this city to go right.',
    lines: { pick: 'On me. We move together.', vault: 'Hold this line! Nobody breaks!', money: 'Enough to start over. For all of us.', split: 'You honour us.', betray: 'So this is who you are.', betrayed: 'Forgive me. I have a family to feed.', revive: 'Good soldier.', down: 'Man down! Man down!', contact: 'Contact front! Weapons free!', reload: 'Changing mags!', kill: 'Target down.', bag: 'Keep that bag close, soldier.', leave: 'I will not die for a coward.', grab: 'I will hold on to this.', warn: 'Point that somewhere else, soldier!' },
  },
  {
    id: 'nkem', name: 'DR. NKEM', role: 'Medic', model: 'f_doctor', gun: 'smg', perk: 'medic',
    perkText: 'Patches you up when you bleed. Revives the crew faster.', greed: 18, loyalty: 74, skill: 0.55, hp: 95, color: '#9ed6b4', pitch: 1.2,
    bio: 'Stayed at the hospital until the hospital was gone. Still carries the bag.',
    lines: { pick: 'Somebody has to keep you alive.', vault: 'Stay close to me!', money: 'Medicine. Food. Think what this buys.', split: 'Thank you. Truly.', betray: 'I patched you up!', betrayed: 'I\'m sorry. I can\'t go back to nothing.', revive: 'Hold still... there.', down: 'Help me!', contact: 'They are coming!', reload: 'Reloading, cover me!', kill: 'Stay down.', bag: 'Is it worth all this?', leave: 'I cannot trust you anymore.', grab: 'I need these more than you.', warn: 'Please, put the gun down!' },
  },
  {
    id: 'twitch', name: 'TWITCH', role: 'Hacker', model: 'm_hoodie', gun: 'smg', perk: 'hacker',
    perkText: 'Cracks the vault twice as fast.', greed: 76, loyalty: 40, skill: 0.5, hp: 90, color: '#c79ef0', pitch: 1.05,
    bio: 'Nineteen. Talks fast, types faster. Already counting what his cut buys.',
    lines: { pick: 'Finally, someone with taste.', vault: 'Cracking. Cover me, cover me!', money: 'Ohhh. Oh that is beautiful.', split: 'Wait, seriously? Okay. Okay!', betray: 'Are you insane?!', betrayed: 'Sorry! Fifty percent is fifty percent too little!', revive: 'Not today, zombie.', down: 'It bit me! It bit me!', contact: 'Oh no no no, here they come!', reload: 'Reloading, reloading!', kill: 'Headshot! Did you see that?', bag: 'So how heavy is it? Like, roughly?', leave: 'Forget this. I am taking my chances alone.', grab: 'Finders keepers!', warn: 'Whoa whoa whoa, not at me!' },
  },
  {
    id: 'mike', name: 'BIG MIKE', role: 'Heavy', model: 'm_afro', gun: 'shotgun', perk: 'heavy',
    perkText: 'Shotgun, double health. Walls the horde.', greed: 52, loyalty: 58, skill: 0.6, hp: 220, color: '#e39a6b', pitch: 0.78,
    bio: 'Bouncer at a club that does not exist anymore. Still checks everyone at the door.',
    lines: { pick: 'Let\'s go knock some heads.', vault: 'Come get some!', money: 'I could buy a whole island.', split: 'Respect, boss.', betray: 'Big mistake.', betrayed: 'Should have taken the shotgun from me.', revive: 'Back on your feet.', down: 'Agh! Get them off!', contact: 'Fresh meat incoming!', reload: 'Loading shells!', kill: 'Night night.', bag: 'I could carry that, boss. Easy.', leave: 'You are on your own, boss.', grab: 'Big man needs big ammo.', warn: 'You aiming at me, boss?' },
  },
  {
    id: 'vivian', name: 'VIVIAN', role: 'Banker', model: 'f_suit', gun: 'smg', perk: 'banker',
    perkText: 'Knows the vault. Opens it fast and finds +$20,000 more.', greed: 94, loyalty: 30, skill: 0.55, hp: 90, color: '#e7c86e', pitch: 1.0,
    bio: 'Managed the Reserve. Knows exactly what is in the bunker. Says she wants a fair share.',
    lines: { pick: 'Smart choice. I know where they keep the rest.', vault: 'Code is 7-1-4... I think.', money: 'All of it. Look at all of it.', split: 'Fifty percent. How generous.', betray: 'You think you\'re the first to try?', betrayed: 'I never planned to share with any of you.', revive: 'Took you long enough.', down: 'Don\'t leave me here!', contact: 'Company.', reload: 'Reloading.', kill: 'Messy.', bag: 'Careful with my retirement.', leave: 'This partnership is over.', grab: 'Consider it a fee.', warn: 'Think very carefully.' },
  },
]

export const STORY = [
  { cap: 'DAY 1. They said it was a flu.', sfx: '' },
  { cap: 'DAY 9. Blackwater City fell in one night.', sfx: 'GRRRAAAH!' },
  { cap: 'Under the old Reserve Bank, a bunker nobody evacuated. $100,000 in cash, waiting.', sfx: '' },
  { cap: 'You can\'t carry it out alone. You need a crew. Three of them. You trust none.', sfx: '' },
]

export interface Ending { id: string; title: string; text: string; tone: 'gold' | 'red' | 'grey' }
export const ENDINGS: Record<string, Ending> = {
  together: { id: 'together', title: 'NOBODY LEFT BEHIND', text: 'Four of you drove out of Blackwater. The money was split down the middle and nobody counted twice.', tone: 'gold' },
  honor: { id: 'honor', title: 'HONOUR AMONG THIEVES', text: 'You kept your word, even with empty seats in the van. Half the money. All of your soul.', tone: 'gold' },
  knife: { id: 'knife', title: 'THE KNIFE IN THE BACK', text: 'You offered them half. Someone wanted all of it. You were faster.', tone: 'red' },
  blood: { id: 'blood', title: 'BLOOD MONEY', text: 'Every last dollar. Three bodies by a white van. You drive alone, and you never stop checking the mirror.', tone: 'red' },
  lonewolf: { id: 'lonewolf', title: 'LONE WOLF', text: 'The city took your crew. It did not take the bag. Clean hands. Full pockets. Nobody to tell.', tone: 'grey' },
  greedkills: { id: 'greedkills', title: 'GREED KILLS', text: 'You went for all of it. They went for you. The bag lies in the road, and the dead are coming for the change.', tone: 'red' },
  betrayed: { id: 'betrayed', title: 'TRUST NO ONE', text: 'You offered a fair split. They put you in the ground for it.', tone: 'red' },
  overrun: { id: 'overrun', title: 'OVERRUN', text: 'Blackwater keeps its secrets. And now it keeps you.', tone: 'grey' },
}
