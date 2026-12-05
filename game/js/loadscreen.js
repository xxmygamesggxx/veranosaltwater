// The loading screen: full-screen shots of the islands (crossfading), the place's name bottom left, a progress bar.
// It covers the asset load and world build, a warm-up pass (main.js runs the simulation for a moment and compiles
// shaders / uploads textures behind it), and the first moments after PLAY until the frame rate has settled.
const SHOTS = [
  { img: 'img/loading/celeste-sea-bridge.jpg', name: 'Celeste Sea Bridge', where: 'Ciudad Celeste' },
  { img: 'img/loading/westwood.jpg', name: 'Westwood', where: 'Gran Solana' },
];
const $ = (id) => document.getElementById(id);
let idx = window.__lsIdx ?? Math.floor(Math.random() * SHOTS.length), layer = 0, cycleT = null, shown = window.__lsIdx != null;   // index.html already shows a shot on layer 0
for (const s of SHOTS) { const im = new Image(); im.src = s.img; }   // preload both

function showShot(i) {
  const s = SHOTS[i], layers = document.querySelectorAll('#loadscreen .ls-img');
  if (!layers.length) return;
  layer = 1 - layer;
  const inL = layers[layer];
  inL.style.backgroundImage = `url("${s.img}")`;
  inL.style.opacity = 1; layers[1 - layer].style.opacity = 0;
  // the place name changes only once its picture is on screen: fade the old name out now, the new one in when the
  // crossfade ends (a timer backs that up; a hidden page never ends a CSS transition)
  const pl = $('lsplace'), my = ++swap;
  pl.style.opacity = 0;
  const label = () => {
    if (my !== swap) return; swap++;
    $('lsname').textContent = s.name; $('lsisland').textContent = s.where; pl.style.opacity = 1;
  };
  inL.addEventListener('transitionend', label, { once: true });
  setTimeout(label, 1500);
}
let swap = 0;
export const LoadScreen = {
  show(text = 'Loading…') {
    const el = $('loadscreen'); if (!el) return;
    el.style.transition = 'none'; el.style.opacity = 1; el.style.display = 'block'; el.style.pointerEvents = 'auto';
    if (text) $('lstext').textContent = text;
    if (!shown) { shown = true; showShot(idx); }
    if (!cycleT) cycleT = setInterval(() => { idx = (idx + 1) % SHOTS.length; showShot(idx); }, 6500);
  },
  progress(f, text) {
    const fill = $('lsfill'); if (fill) fill.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%';
    if (text) $('lstext').textContent = text;
  },
  hide() {
    const el = $('loadscreen'); if (!el) return;
    el.style.transition = 'opacity .8s'; el.style.opacity = 0; el.style.pointerEvents = 'none';
    setTimeout(() => { if (el.style.opacity === '0') { el.style.display = 'none'; clearInterval(cycleT); cycleT = null; } }, 850);
  },
  get visible() { const el = $('loadscreen'); return !!el && el.style.display !== 'none' && el.style.opacity !== '0'; },
};
LoadScreen.show(null);
