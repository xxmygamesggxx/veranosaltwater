// Wanted level: crimes add heat -> stars; police must see you or the stars fade
import { G } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { losClear } from './physics.js';

const TH = [0, 10, 70, 170, 300, 480];
const PTS = { assault: 12, hitPed: 18, kill: 40, carjack: 30, stealCar: 15, copCarjack: 80, gunshot: 5, robbery: 100, shootCop: 45, killCop: 110, shoplift: 12, mug: 25, explosion: 40, ramCop: 20, theft: 70, stealAircraft: 90 };
const MIN = { stealAircraft: 2,assault: 1, hitPed: 1, kill: 1, carjack: 1, stealCar: 1, copCarjack: 2, robbery: 2, shootCop: 2, killCop: 3, shoplift: 1, mug: 1, explosion: 1, ramCop: 1, theft: 2 };
const LABEL = { stealAircraft: 'Aircraft theft',carjack: 'Carjacking', stealCar: 'Car theft', copCarjack: 'Stole a police car', robbery: 'Armed robbery', killCop: 'Killed an officer', shootCop: 'Assaulted an officer', kill: 'Murder', assault: 'Assault', hitPed: 'Hit-and-run', shoplift: 'Shoplifting', mug: 'Mugging', explosion: 'Explosion', theft: 'Weapon theft', gunshot: 'Shots fired' };

export const Wanted = {
  heat: 0, stars: 0, seenAt: 0, lastCrime: {}, evading: false, checkT: 0,
  crime(type) {
    const P = G.player;
    if (!P || P.dead) return;
    const now = G.time;
    if (type === 'gunshot') {
      if (now - (this.lastCrime.gunshot || -9) < 2.5) return;
      const pp = P.vehicle ? P.vehicle.pos : P.pos;
      const witness = G.people.some((p) => p !== P && !p.dead && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) < (p.kind === 'cop' ? 50 : 30));
      if (!witness) return;
    }
    if (now - (this.lastCrime[type] || -9) < 0.5 && type !== 'kill' && type !== 'killCop') return;
    this.lastCrime[type] = now;
    this.heat += PTS[type] || 10;
    let s = 0;
    for (let i = 1; i < TH.length; i++) if (this.heat >= TH[i]) s = i;
    s = Math.min(5, Math.max(s, MIN[type] || 0, this.stars));
    if (this.heat < TH[s]) this.heat = TH[s];
    if (s > this.stars) {
      SFX.star();
      UI.flashStars();
      if (LABEL[type]) UI.notify(`<b>${LABEL[type]}</b> — wanted level ${'★'.repeat(s)}`);
    }
    this.stars = s;
    this.seenAt = now;
  },
  update(dt) {
    if (!this.stars) { this.evading = false; return; }
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.4;
      const P = G.player;
      const pp = P.vehicle ? P.vehicle.pos : P.pos;
      for (const p of G.people) {
        if (p.kind !== 'cop' || p.dead) continue;
        const cp = p.vehicle ? p.vehicle.pos : p.pos;
        const d = Math.hypot(cp.x - pp.x, cp.z - pp.z);
        if (d < 22 || (d < 85 && losClear(G.static, cp.x, cp.y + 1.5, cp.z, pp.x, pp.y + 1.2, pp.z))) { this.seenAt = G.time; break; }
      }
    }
    const since = G.time - this.seenAt;
    this.evading = since > 2.5;
    if (since > 7 + this.stars * 3.5) this.clear(true);
  },
  setStars(n) {
    n = Math.max(0, Math.min(5, n | 0));
    if (!n) { this.clear(false); return; }
    this.stars = n; this.heat = TH[n]; this.seenAt = G.time;
  },
  clear(msg) {
    if (msg && this.stars) UI.notify('You lost the cops.');
    this.stars = 0; this.heat = 0; G.bustT = 0;
  },
};
