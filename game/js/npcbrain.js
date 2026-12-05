// Free-text conversations with pedestrians. Type anything in the talk window (T): the NPC answers
// in character, remembers you (your name, how you treated them, what you talked about), has a mood
// that shifts with what you say, and can act on it: give directions (waypoint), walk off, run, call
// the cops, start a fight or slip you a few dollars.
// Replies come from Claude through the local server (tools/serve.py keeps the API key server-side);
// when that is unavailable, slow or refuses, a built-in offline brain answers instead.
import { G, pick, rand } from './game.js';
import { UI } from './ui.js';
import { Wanted } from './wanted.js';
import { SFX } from './audio.js';
import { areaName, spawnPoints } from './world.js';
import { gameClock, WEATHER } from './weather.js';
import { SOL_SPOTS, MONUMENT, TRACK } from './metro.js';

const wxName = () => { const k = G.weather && G.weather.state; return (WEATHER[k] && WEATHER[k].name) || 'Sunny'; };
const MEM = new Map();          // ped.id -> memory
let online = null;              // null = unknown, true/false after /api/npc/status
const JOBS = ['barista', 'nurse at Verano General', 'fisherman', 'student', 'retired teacher', 'bartender', 'tour guide', 'mechanic', 'real-estate agent', 'line cook', 'lifeguard', 'taxi driver', 'boat captain', 'software developer', 'street musician', 'hotel receptionist'];
const EMO = { happy: '😊', neutral: '🙂', annoyed: '😒', angry: '😠', scared: '😨', sad: '😔', flirty: '😏', suspicious: '🤨' };

function mem(p) {
  let m = MEM.get(p.id);
  if (!m) { m = { met: 0, history: [], mood: p.personality === 'rude' ? 'annoyed' : p.personality === 'nervous' ? 'suspicious' : 'neutral', rel: 0, notes: [], insults: 0, playerName: null }; MEM.set(p.id, m); }
  if (!p.job) p.job = pick(JOBS);
  return m;
}

// ------------------------------------------------------------------ places NPCs can direct you to
function places() {
  const L = [];
  for (const s of G.shops || []) L.push({ name: s.info.title.replace(/\s+/g, ' '), keys: [s.info.title.toLowerCase(), s.type, ...(s.info.sub || '').toLowerCase().split(/[•\s]+/)], at: s.door.out });
  if (spawnPoints.hospital) L.push({ name: 'Verano General Hospital', keys: ['hospital', 'doctor', 'medic'], at: spawnPoints.hospital });
  if (spawnPoints.police) L.push({ name: 'the police station', keys: ['police', 'cops', 'station'], at: spawnPoints.police });
  if (G.showroom) L.push({ name: 'Prestige Autohaus', keys: ['supercar', 'prestige', 'luxury car', 'ferrari', 'lamborghini'], at: G.showroom.door });
  const S = SOL_SPOTS;
  L.push({ name: 'Monument Plaza', keys: ['monument', 'plaza', 'statue'], at: [MONUMENT.x, MONUMENT.z + 34] },
    { name: 'the Solana Motor Circuit', keys: ['race', 'racetrack', 'track', 'circuit'], at: TRACK.entry },
    { name: 'the cruise terminal', keys: ['cruise', 'ship', 'terminal'], at: S.cruiseKiosk },
    { name: 'Marina Solana', keys: ['yacht', 'marina', 'boat'], at: S.marinaKiosk },
    { name: 'Gran Playa beach', keys: ['beach', 'swim', 'playa'], at: [560, 1395] },
    { name: 'the national park visitor centre', keys: ['park', 'animals', 'wildlife', 'hiking'], at: S.visitor },
    { name: 'the Cueva del Eco cave', keys: ['cave', 'waterfall'], at: S.caveBooth },
    { name: 'Sawgrass Landing', keys: ['sawgrass', 'swamp', 'everglades', 'glades', 'airboat'], at: [-100, -330] },
    { name: 'Puerto Ceniza', keys: ['ceniza', 'volcano', 'port'], at: [690, 0] },
    { name: 'Coral Beach', keys: ['coral', 'surf'], at: [40, -636] },
    { name: 'the ferry to Isla Esmeralda (Westgate Beach)', keys: ['ferry', 'esmeralda', 'island resort'], at: [-205, -131] },
    { name: 'Villa Esmeralda, the old town on Isla Esmeralda', keys: ['villa esmeralda', 'old town', 'historic', 'fort', 'church'], at: [-562, -392] },
    { name: 'the Costa Esmeralda hotels', keys: ['resort', 'hotel', 'casino', 'torre vela', 'luxury', 'golf'], at: [-1070, -664] });
  for (const p of G.extraPlaces || []) L.push(p);   // places added by other modules (the Esmeralda venues)
  return L;
}
function findPlace(text, x, z) {
  const t = text.toLowerCase();
  let best = null, score = 0;
  for (const p of places()) {
    let s = 0; for (const k of p.keys) if (k && k.length > 2 && t.includes(k)) s = Math.max(s, k.length);
    if (s > score || (s === score && s > 0 && best && Math.hypot(p.at[0] - x, p.at[1] - z) < Math.hypot(best.at[0] - x, best.at[1] - z))) { best = p; score = s; }
  }
  return best;
}
function dirTo(ped, at) {
  const dx = at[0] - ped.pos.x, dz = at[1] - ped.pos.z, d = Math.hypot(dx, dz);
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const dir = dirs[((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 8];
  return d < 60 ? 'just over there, ' + dir : d < 900 ? `about ${Math.round(d / 10) * 10} meters ${dir}` : `a long way ${dir}, you'll want a car`;
}

// ------------------------------------------------------------------ offline brain
const RX = {
  bye: /\b(bye|goodbye|see (ya|you)|later|adios|adiós|cya|gotta go)\b/,
  threat: /(kill you|shoot you|hurt you|stab|i('| wi)ll (end|hurt|kill)|give me your (money|wallet|cash)|hand (it )?over|this is a robbery|empty your pockets)/,
  insult: /\b(idiot|stupid|ugly|dumb|loser|shut up|hate you|moron|jerk|trash|clown|weirdo|creep|useless)\b/,
  greet: /^\s*(hi|hey|hello|yo|hola|sup|howdy|good (morning|afternoon|evening)|buenas)\b/,
  how: /(how (are|r) (you|u|ya)|how'?s it going|what'?s up|qu[eé] tal|how you doing)/,
  name: /(what'?s your name|what is your name|who are you|your name)/,
  myname: /(?:my name is|my name's|call me|i am called)\s+([a-záéíóúñ'-]{2,20})/i,
  job: /(what do you do|your job|for work|for a living|where do you work)/,
  doing: /(what('?re| are) you (doing|up to)|where('?re| are) you (going|headed|heading|off to)|what('?s| is) your plan|you busy)/,
  where: /(where('?s| is| are| can i)|how do i get to|directions|nearest|looking for|take me to|way to)/,
  time: /(what time|the time|what'?s the hour)/,
  weather: /(weather|rain|storm|hot today|sunny|forecast)/,
  thanks: /\b(thanks|thank you|thx|gracias|cheers)\b/,
  compliment: /(nice (shirt|hat|look|outfit|day|smile)|you look (great|nice|good)|beautiful|pretty|handsome|love your|cool (shirt|hat|style)|you'?re (nice|cool|awesome|great|kind))/,
  money: /((lend|give|spare) me (some )?(money|cash|change|\$|bucks|dollars)|spare (some )?change|need (some )?money|got any cash)/,
  joke: /(joke|make me laugh|something funny)/,
  fun: /(what should i do|bored|anything fun|recommend|things to do|what'?s good around)/,
  food: /(hungry|food|eat|restaurant|drink|coffee|bar)/,
  cops: /\b(cops?|police|feds|heat)\b/,
  lore: /\b(volcano|gator|alligator|swamp|race|cruise|yacht|supercar|cave|monument|beach|hurricane|bridge)\b/,
  yes: /^\s*(yes|yeah|yep|sure|ok(ay)?|s[ií])\b/, no: /^\s*(no|nope|nah)\b/,
  flirt: /(date|single|your number|go out with me|cute|kiss)/,
};
const LORE = {
  volcano: ['The volcano on Cayo Ceniza is "dormant". The scientists up at the station keep saying that a little too often.', 'You can drive right up to the research station on the rim. The road is a corkscrew, take it slow.'],
  gator: ['Rule one in the Glades: if a log has eyes, it is not a log.', 'Gators are lazy until they are not. Keep your distance.'],
  alligator: ['Rule one in the Glades: if a log has eyes, it is not a log.'],
  swamp: ['Take an airboat tour from Glades Outfitters in Sawgrass Landing. Loud, wet, worth it.'],
  race: ['They run races at the Solana Motor Circuit all day. You can enter at race control if you have the guts.'],
  cruise: ['The cruise ship leaves Gran Solana in the morning and comes back after lunch. Buffet is legendary.'],
  yacht: ['Marina Solana sells yachts. If you have to ask the price, you can charter one instead.'],
  supercar: ['Prestige Autohaus in Commerce Park only gets one of each car a day. Someone bought a Belmonte last week, paid cash.'],
  cave: ['The Cueva del Eco tour in the national park is worth the ticket. Bring a jacket, it is cold in there.'],
  monument: ['Monument Plaza is where everybody takes their photos. Go at sunset.'],
  beach: ['Gran Playa has the best sand, Coral Beach has the best waves.'],
  hurricane: ['Every year they say the big one is coming. Every year I buy too much water.'],
  bridge: ['Three bridges onto Gran Solana and somehow there is always traffic on all of them.'],
};
const JOKES = ['Why did the gator cross the road? To get to the tourists on the other side.', 'Rent in Verano is so high even the pigeons have roommates.', 'I asked the volcano how it was doing. It said "can\'t complain, just venting".', 'My cousin bought a supercar. Now he drives fast to work and slow to everything else, because he\'s broke.'];

function moodShift(m, d) {
  m.rel = Math.max(-6, Math.min(6, m.rel + d));
  m.mood = m.rel >= 3 ? 'happy' : m.rel >= 0 ? (m.mood === 'scared' ? 'suspicious' : 'neutral') : m.rel >= -2 ? 'annoyed' : 'angry';
}
function localReply(ped, m, text) {
  const t = text.toLowerCase().trim(), P = ped.personality, who = m.playerName ? m.playerName : null;
  const R = (o) => ({ mood: m.mood, action: 'none', remember: '', ...o });
  const nm = t.match(RX.myname);
  if (RX.threat.test(t)) {
    m.notes.push('threatened me');
    if (P === 'tough') { m.mood = 'angry'; return R({ reply: pick(['You picked the wrong person, pal.', 'Try it. I dare you.', 'Big mistake.']), action: 'fight' }); }
    m.mood = 'scared';
    return R({ reply: pick(['Okay, okay! Don\'t hurt me!', 'Somebody help! Police!', 'Please, I have kids!']), action: P === 'nervous' || Math.random() < 0.5 ? 'call_police' : 'flee' });
  }
  if (RX.insult.test(t)) {
    m.insults++; moodShift(m, -2); m.notes.push('insulted me');
    if (m.insults >= 3 || P === 'tough') return R({ reply: pick(['That\'s it. You want to go?', 'Say that again. Go on.', 'Okay, you\'re done.']), action: P === 'tough' ? 'fight' : 'walk_away' });
    return R({ reply: P === 'rude' ? pick(['Look in a mirror, genius.', 'Wow. Original. Did you think of that yourself?']) : P === 'nervous' ? pick(['W-why would you say that?', 'I... I didn\'t do anything to you.']) : pick(['Hey, there\'s no need for that.', 'Rude. Really rude.', 'Wow, okay.']) });
  }
  if (nm) {
    m.playerName = nm[1][0].toUpperCase() + nm[1].slice(1); moodShift(m, 1);
    return R({ reply: pick([`Nice to meet you, ${m.playerName}. I'm ${ped.name.split(' ')[0]}.`, `${m.playerName}, huh? I'll remember that.`, `Hey ${m.playerName}! ${ped.name.split(' ')[0]}. Good to meet you.`]), remember: `the player is called ${m.playerName}` });
  }
  if (RX.bye.test(t)) return R({ reply: m.rel < -1 ? pick(['Good riddance.', 'Finally.']) : pick([`See you around${who ? ', ' + who : ''}!`, 'Take care out there.', 'Later!', '¡Hasta luego!']), action: 'walk_away' });
  if (RX.doing.test(t)) {
    if (!ped.doing) return R({ reply: pick(['Just walking. Getting some air.', 'Nothing much, wandering around.', 'Killing time, honestly.']) });
    const d = ped.doing.replace(/^I'm /, '');
    return R({ reply: (P === 'rude' ? 'Not that it\'s your business, but I\'m ' : P === 'nervous' ? 'Oh, um, I\'m ' : 'I\'m ') + d + '.' + (P === 'chatty' ? ' Every day the same, but I like it.' : '') });
  }
  if (RX.where.test(t) || /\b(gun shop|hospital|bank|store|shop|diner|bakery|pharmacy|garage)\b/.test(t)) {
    const pl = findPlace(t, ped.pos.x, ped.pos.z);
    if (pl) return R({ reply: (P === 'rude' ? 'Ugh, fine. ' : P === 'nervous' ? 'Um... ' : '') + `${pl.name}? That's ${dirTo(ped, pl.at)}.` + (P === 'chatty' ? ' Tell them I sent you, they won\'t know who I am but still.' : ''), action: 'give_directions', place: pl });
    return R({ reply: pick(['Not sure I know that one. Try asking at a shop.', 'Never heard of it, sorry.', 'Hmm, no idea. Check your phone?']) });
  }
  if (RX.name.test(t)) return R({ reply: P === 'rude' ? `Why do you care? ...Fine, it's ${ped.name.split(' ')[0]}.` : P === 'nervous' ? `I-it's ${ped.name.split(' ')[0]}. Why?` : `I'm ${ped.name.split(' ')[0]}. ${who ? 'And you\'re ' + who + ', right?' : 'And you are?'}` });
  if (RX.job.test(t)) return R({ reply: `I'm a ${ped.job}. ` + pick(['Pays the bills. Mostly.', 'It\'s alright.', 'Don\'t get me started.', 'Love it, honestly.']) + (ped.doing && /work/.test(ped.doing) ? ` ${ped.doing[0].toUpperCase() + ped.doing.slice(1)}, actually.` : '') });
  if (RX.how.test(t)) { moodShift(m, 0.5); return R({ reply: m.mood === 'happy' ? pick(['Great, actually! Beautiful day.', 'Can\'t complain. Sun\'s out.']) : m.mood === 'angry' || m.mood === 'annoyed' ? pick(['Was better before you showed up.', 'Fine. Why?']) : P === 'chatty' ? `Oh you know, busy busy. Work at the ${ped.job.split(' ')[0]} job, then traffic on the bridge, then my cousin calls... how about you?` : pick(['Not bad. You?', 'Hanging in there.', 'Same old, same old.']) }); }
  if (RX.greet.test(t)) { moodShift(m, 0.5); return R({ reply: m.met > 1 ? pick([`Oh, hey${who ? ' ' + who : ''}! You again.`, 'Back so soon?', `${who || 'Hey'}! What's up?`]) : P === 'rude' ? 'What.' : P === 'nervous' ? 'Oh! H-hi.' : pick(['Hey there!', 'Hi! Need something?', 'Hola!']) }); }
  if (RX.thanks.test(t)) { moodShift(m, 1); return R({ reply: pick(['No problem!', 'Anytime.', 'De nada.']) }); }
  if (RX.compliment.test(t)) { moodShift(m, 2); m.notes.push('was nice to me'); return R({ reply: P === 'rude' ? 'Uh... thanks, I guess.' : P === 'nervous' ? 'Oh! Th-thank you!' : pick(['Aw, thanks! You made my day.', 'Well aren\'t you sweet.', 'Ha, thank you!']), mood: 'happy' }); }
  if (RX.flirt.test(t)) { if (m.rel >= 3 && P !== 'rude') return R({ reply: pick(['Ha! Buy me a coffee at Café Cráter first.', 'Maybe. Ask me again tomorrow.']), mood: 'flirty' }); moodShift(m, -1); return R({ reply: pick(['We just met.', 'Nope.', 'Smooth. Not working though.']) }); }
  if (RX.money.test(t)) {
    if (m.rel >= 3 && P !== 'rude' && !m.gave) { m.gave = true; return R({ reply: 'Here, take this. Get yourself something to eat.', action: 'give_money' }); }
    moodShift(m, -0.5); return R({ reply: P === 'rude' ? 'Get a job.' : pick(['Sorry, I\'m broke too.', 'I don\'t carry cash, sorry.', 'Not today, friend.']) });
  }
  if (RX.time.test(t)) return R({ reply: `It's ${gameClock().text}.` + (gameClock().h >= 22 || gameClock().h < 5 ? ' You should be in bed. So should I.' : '') });
  if (RX.weather.test(t)) { const w = wxName().toLowerCase(); return R({ reply: `Looks ${w} to me. ` + pick(['Typical.', 'Could be worse.', 'Hurricane season though, keep an eye on the sky.']) }); }
  if (RX.joke.test(t)) { moodShift(m, 1); return R({ reply: pick(JOKES), action: 'laugh' }); }
  if (RX.cops.test(t)) return R({ reply: Wanted.stars ? 'Cops? They\'re looking for YOU! Get away from me!' : pick(['Saw a cruiser by the bridge earlier.', 'Haven\'t seen any. Why, what did you do?', 'They hang around the donut place on the corner.']), action: Wanted.stars ? 'flee' : 'none', mood: Wanted.stars ? 'scared' : m.mood });
  const lore = t.match(RX.lore);
  if (lore && LORE[lore[1]]) return R({ reply: pick(LORE[lore[1]]) });
  if (RX.fun.test(t) || RX.food.test(t)) {
    const opts = RX.food.test(t) ? ["Mama Lou's in Sawgrass Landing does a killer shrimp and grits.", 'Café Cráter in Puerto Ceniza. Get the volcano wings.', 'Big Bun downtown if you just want a burger.', 'Panadería La Ceniza, before noon, trust me.']
      : ['Catch a race at the Solana Motor Circuit.', 'Take the cave tour in the national park.', 'Rent a jet ski at Coral Beach.', 'Drive up the volcano road at sunset.', 'Go window shopping at Prestige Autohaus. Window only, for me.'];
    return R({ reply: pick(opts) });
  }
  if (RX.yes.test(t) || RX.no.test(t)) return R({ reply: pick(['Okay then.', 'Fair enough.', 'Mm-hm.']) });
  // nothing matched: answer by personality / mood, sometimes pick up on what was said
  const words = t.replace(/[^a-záéíóúñ ]/g, '').split(' ').filter((w) => w.length > 4);
  const topic = words.length ? pick(words) : null;
  return R({ reply: m.mood === 'angry' ? pick(['I\'m not talking to you.', 'Leave me alone.']) :
    P === 'chatty' ? (topic ? `${topic[0].toUpperCase() + topic.slice(1)}? Funny you say that, my neighbour was just going on about ${topic} yesterday.` : 'Ha! You remind me of my brother-in-law. He never makes sense either.') :
    P === 'rude' ? pick(['Whatever you say.', 'Are you done?', 'Cool story.']) :
    P === 'nervous' ? pick(['I-I\'m not sure what you mean.', 'Sorry, I should really get going...']) :
    P === 'tough' ? pick(['Uh huh.', 'Get to the point.']) :
    pick([topic ? `Hm, ${topic}... I don't know much about that.` : 'Ha, okay.', 'Interesting.', 'If you say so!', 'Sorry, I didn\'t catch that.']) });
}

// ------------------------------------------------------------------ talking
async function askClaude(ped, m, text) {
  if (online === false) return null;
  const w = wxName();
  const body = {
    npc: ped.name, personality: ped.personality, mood: m.mood, job: ped.job, doing: ped.doing || '', place: areaName(ped.pos.x, ped.pos.z), time: gameClock().text, weather: w,
    playerWanted: Wanted.stars, memory: { timesMet: m.met, playerName: m.playerName, relationship: Math.round(m.rel), notes: m.notes.slice(-8) },
    nearby: G.shops ? G.shops.filter((s) => Math.hypot(s.door.out[0] - ped.pos.x, s.door.out[1] - ped.pos.z) < 250).slice(0, 6).map((s) => s.info.title) : [],
    history: m.history.slice(-10), say: text,
  };
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch('/api/npc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    clearTimeout(to);
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
function act(ped, m, out) {
  const P = G.player;
  if (out.mood && EMO[out.mood]) m.mood = out.mood;
  if (out.remember) m.notes.push(out.remember.slice(0, 120));
  const a = out.action;
  if (a === 'give_directions') {
    const pl = out.place || findPlace(out.reply + ' ' + (m.history.at(-2)?.text || ''), ped.pos.x, ped.pos.z);
    if (pl) { G.waypoint = pl.at; UI.notify(`📍 <b>${pl.name}</b> marked on your map.`); }
  } else if (a === 'give_money') { const n = Math.round(rand(5, 25)); G.money += n; SFX.cash(); UI.notify(`${ped.name.split(' ')[0]} gave you <b>$${n}</b>.`); }
  else if (a === 'flee' || a === 'call_police') { setTimeout(() => { if (G.dialogPed === ped) UI.closeDialog(); ped.flee(P); }, 1300); if (a === 'call_police') { setTimeout(() => { if (!ped.dead) { ped.say('Police? Someone is threatening me!'); Wanted.crime('mug'); } }, 2500); } }
  else if (a === 'fight') { setTimeout(() => { if (G.dialogPed === ped) UI.closeDialog(); ped.startFight(P); }, 1000); }
  else if (a === 'walk_away') { setTimeout(() => { if (G.dialogPed === ped) UI.closeDialog(); }, 1600); }
  else if (a === 'laugh') SFX.tone(520, 0.08, 0.05, 'triangle');
}
async function say(text) {
  const ped = G.dialogPed; text = text.trim();
  if (!ped || !text) return;
  const m = mem(ped);
  m.history.push({ who: 'player', text });
  UI.el.dtext.innerHTML = `<i style="opacity:.6">“${esc(text)}”</i><br>…`;
  let out = await askClaude(ped, m, text);
  if (out && out.reply) { online = true; out.place = null; }
  else out = localReply(ped, m, text);
  if (G.dialogPed !== ped) return;          // walked off while waiting
  m.history.push({ who: 'npc', text: out.reply });
  UI.pedLine(ped, out.reply);
  UI.el.dtext.innerHTML = `<i style="opacity:.6">“${esc(text)}”</i><br>${esc(out.reply)}`;
  act(ped, m, out);
  header(ped, m, out.source === 'claude');
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function header(ped, m, ai) {
  UI.el.dname.innerHTML = `${esc(ped.name)} <span style="font-weight:400;opacity:.8">${EMO[m.mood] || ''} ${m.mood} • ${esc(ped.job)}${m.met > 1 ? ' • knows you' : ''}</span>${ai ? ' <span title="Claude is voicing this character" style="font-size:11px;opacity:.6">AI</span>' : ''}`;
}

export function initNPCBrain() {
  fetch('/api/npc/status').then((r) => r.ok ? r.json() : null).then((j) => { online = !!(j && j.online); }).catch(() => { online = false; });
  const open = UI.openDialog.bind(UI), opts = UI.dialogOptions.bind(UI);
  UI.openDialog = (ped) => {
    const m = mem(ped); m.met++;
    open(ped);
    if (m.met > 1) {
      const line = m.rel <= -2 ? pick(['You again. What do you want now?', `Oh great, it's ${m.playerName || 'you'}.`]) : m.playerName ? pick([`${m.playerName}! Good to see you again.`, `Hey ${m.playerName}, back again?`]) : pick(['Oh hey, I remember you.', 'You again! Hi.']);
      UI.pedLine(ped, line);
    }
    header(ped, m, false);
  };
  UI.dialogOptions = () => {
    opts();
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;margin-top:8px';
    row.innerHTML = '<input id="npcsay" maxlength="200" placeholder="Say anything… (Enter)" style="flex:1;padding:7px 9px;border-radius:6px;border:1px solid #556;background:#0d1016;color:#eee;font:14px Segoe UI,system-ui"><button id="npcsend" style="padding:6px 12px;border-radius:6px;border:0;background:#e8b13a;color:#111;font-weight:700;cursor:pointer">Say</button>';
    UI.el.dopts.appendChild(row);
    const inp = row.querySelector('input');
    const send = () => { const v = inp.value; inp.value = ''; say(v); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); if (e.key === 'Escape') { inp.blur(); UI.closeDialog(); } });
    inp.addEventListener('keyup', (e) => e.stopPropagation());
    row.querySelector('button').onclick = send;
    setTimeout(() => { if (document.pointerLockElement) document.exitPointerLock(); inp.focus(); }, 50);
  };
  G.npcSay = say; G.npcMemory = MEM;
}
