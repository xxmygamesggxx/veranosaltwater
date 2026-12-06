// The Maravilla phone app (built in, like AppCove): Parque Maravilla's live ride board (status and queue times,
// tap a ride to pin it on the map), your passes, how to get there (Línea 2 departures, the water shuttle, taxis),
// and the Oceanario Boreal and Marina Submarina across the strait.
import { G } from './game.js';
import { UI } from './ui.js';
import { phoneAPI } from './phone.js';
import { gameClock } from './weather.js';
import { ATTRS, PARK_HOURS, parkOpenNow } from './attractions.js';
import { GATE, PK_SPOTS } from './park.js';
import { OC_ST, OC_HOURS, SPECIES } from './oceanarium.js';

const money = (n) => '$' + Math.round(n).toLocaleString();
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
const PINS = [];   // [name, x, z]: the tap targets of the last render
function pin(name, x, z) { PINS.push([name, x, z]); return `data-pin="${PINS.length - 1}" style="cursor:pointer"`; }
// minutes until the next Línea 2 bus reaches a stop (the buses run at ~10 m/s, 12 s at each stop)
function busEta(stopName) {
  const L = G.boLife && G.boLife.LINES.find((l) => l.key === 'L2'); if (!L) return null;
  const st = L.stops.find((s) => s.name === stopName); if (!st) return null;
  let best = 1e9; for (const b of L.buses) best = Math.min(best, ((st.s - b.s) % L.L + L.L) % L.L);
  const passed = L.stops.filter((s) => { const d = ((st.s - s.s) % L.L + L.L) % L.L; return d > 1 && d < best; }).length;
  return Math.max(0, Math.round((best / 10 + passed * 12) / 60 * 10) / 10);
}
function view() {
  PINS.length = 0;
  const P = G.parkDbg, h = gameClock().h, open = parkOpenNow();
  const pass = P && P.S.annual ? '🎟️ Annual pass' : P && nowMin() < P.PARK.ticketExp ? `🎟️ Day pass until ${PARK_HOURS.close}:00` : 'No pass yet: $65 day • $45 kids • $390 annual at the gate';
  const rides = [...ATTRS].sort((a, b) => a.name.localeCompare(b.name)).map((a) => {
    const st = a.status === 'open' ? `<b style="color:#5be37d">${a.waitMin()} min</b>` : a.status === 'broken' ? '<b style="color:#ff6b5a">technical stop</b>' : '<span class="mute">closed</span>';
    const [x, z] = a.entry || [GATE.x, GATE.z];
    return `<div class="card" ${pin(a.name, x, z)}><div style="display:flex;justify-content:space-between"><b>${a.status === 'broken' ? '🔴' : a.status === 'open' ? '🟢' : '⚪'} ${esc(a.name)}</b>${st}</div>${a.kids ? '<div class="mute">family ride</div>' : ''}</div>`;
  }).join('');
  const eta = busEta('Parque Maravilla'), etaOc = busEta('Oceanario Boreal'), etaC = busEta('Puerto Aurora Centro');
  const seen = Object.keys(SPECIES).filter((k) => OC_ST.seen[k]).length, owed = Object.keys(SPECIES).filter((k) => OC_ST.seen[k] && !OC_ST.paid[k]).reduce((n, k) => n + SPECIES[k][1], 0);
  const ocOpen = h >= OC_HOURS.open && h < OC_HOURS.close, ocTicket = OC_ST.annual ? 'member' : nowMin() < OC_ST.ticketExp ? 'ticket valid today' : '$35 entry';
  const own = G.subDbg ? [...G.subDbg.OWN].map((k) => G.subDbg.SUBS[k].def.name) : [];
  return `<div class="card" ${pin('Parque Maravilla (gate)', GATE.x + 20, GATE.z)}><div style="font:800 20px 'Segoe UI'">🎢 Parque Maravilla</div>
      <div>${open ? `<b style="color:#5be37d">OPEN</b> until ${PARK_HOURS.close}:00` : `<b style="color:#ff6b5a">CLOSED</b> • opens ${PARK_HOURS.open}:00`}</div><div class="mute">${pass}</div></div>
    <div class="mute" style="margin:4px 2px">RIDES • queue times now • tap to pin on your map</div>${rides}
    <div class="mute" style="margin:4px 2px">GETTING THERE</div>
    <div class="card" ${pin('Línea 2 stop (Puerto Aurora Centro)', ...(stopPos('Puerto Aurora Centro') || [0, 0]))}>🚌 <b>Línea 2 • Parque Maravilla</b> ($4)<div class="mute">Oceanario → Puerto Aurora Centro → Puente Maravilla → park gate</div>
      <div>${eta === null ? 'not running' : `Next at the park gate: <b>${eta} min</b> • Puerto Aurora Centro: <b>${etaC} min</b> • Oceanario: <b>${etaOc} min</b>`}</div></div>
    <div class="card" ${pin('Water shuttle pier', ...PK_SPOTS.pier)}>⛴️ <b>Water shuttle</b> ($8) from the Terminal de Ferris Aurora to the park pier</div>
    <div class="card" ${pin('Park taxi stand', ...PK_SPOTS.taxi)}>🚕 <b>Taxis</b>: from any Isla Boreal taxi stand, ask for "Parque Maravilla" (drops you at the gate)</div>
    <div class="mute" style="margin:4px 2px">ACROSS THE STRAIT • ISLA BOREAL</div>
    <div class="card" ${pin('Oceanario Boreal', 796, -1690)}>🐋 <b>Oceanario Boreal</b> • ${ocOpen ? `<b style="color:#5be37d">open</b> until ${OC_HOURS.close}:00` : `<b style="color:#ff6b5a">closed</b> • opens ${OC_HOURS.open}:00`}<div class="mute">${ocTicket} • feeding: sharks 11:00, penguins 13:00, great tank 16:00</div></div>
    <div class="card" ${pin('Marina Submarina', 1029, -1694)}>🛥️ <b>Marina Submarina</b> • tours $45 • rentals from $150<div class="mute">Logbook ${seen}/${Object.keys(SPECIES).length}${owed ? ` • ${money(owed)} to collect at the research desk` : ''}${own.length ? ` • your subs: ${own.join(', ')}` : ''}</div></div>`;
}
function stopPos(name) { const L = G.boLife && G.boLife.LINES.find((l) => l.key === 'L2'); const st = L && L.stops.find((s) => s.name === name); return st ? [st.kx, st.kz] : null; }
function bind(root) {
  root.querySelectorAll('[data-pin]').forEach((c) => (c.onclick = () => {
    const p = PINS[+c.dataset.pin]; if (!p) return;
    G.waypoint = [p[1], p[2]]; UI.notify(`📍 Pinned <b>${esc(p[0])}</b> on your map`); phoneAPI.go('map');
  }));
}
export function initParkApp() {
  phoneAPI.addApp({ id: 'maravilla', name: 'Maravilla', ic: '🎢', bg: '#7a1f5c' }, view, bind);
}
