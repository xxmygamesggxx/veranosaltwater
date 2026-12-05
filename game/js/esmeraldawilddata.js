// Parque Natural Cerro Esmeralda: trail data and map drawing (no imports, so world.js can use it without a cycle)
export const SUMMIT = { x: -1214, z: -369, name: 'Cumbre del Cerro Esmeralda' };
export const CAMP = { x: -1300, z: -497, name: 'Campamento La Ceiba' };
export const BAT_CAVE = { x: -1372, z: -340, name: 'Cueva de los Murciélagos' };
// trails: points from the trailhead up to the summit; stamps are waymark posts (index into pts) with names
export const TRAILS = [
  { id: 'cascada', name: 'Sendero de la Cascada', short: 'Cascada', c: '#2f8fd8', hex: 0x2f8fd8, par: 60, pay: 600,
    pts: [[-1131, -218], [-1127, -248], [-1118, -276], [-1116, -293], [-1114, -314], [-1132, -332], [-1160, -350], [-1176, -380], [-1190, -387], [-1206, -380], [SUMMIT.x + 3, SUMMIT.z]],
    stamps: [[0, 'Inicio Norte'], [3, 'Cascada Escondida'], [6, 'Bosque Alto']] },
  { id: 'valle', name: 'Sendero del Valle', short: 'Valle', c: '#e0a020', hex: 0xe0a020, par: 65, pay: 600,
    pts: [[-1003, -326], [-1028, -340], [-1052, -356], [-1072, -366], [-1098, -384], [-1128, -394], [-1158, -392], [-1186, -387], [-1206, -381], [SUMMIT.x + 2, SUMMIT.z - 2]],
    stamps: [[0, 'Inicio Este'], [3, 'Mirador del Valle'], [6, 'Ladera Este']] },
  { id: 'ermitano', name: 'Sendero del Ermitaño', short: 'Ermitaño', c: '#d8452f', hex: 0xd8452f, par: 70, pay: 800,
    pts: [[-1262, -542], [-1272, -518], [CAMP.x + 10, CAMP.z + 4], [-1288, -470], [-1294, -440], [-1300, -414], [-1278, -392], [-1252, -370], [-1236, -352], [-1222, -360], [SUMMIT.x - 2, SUMMIT.z + 1]],
    stamps: [[0, 'Inicio Sur'], [2, 'Campamento La Ceiba'], [5, 'Mirador del Poniente'], [8, 'Cabaña del Ermitaño']] },
  { id: 'murcielagos', name: 'Sendero de los Murciélagos', short: 'Murciélagos', c: '#8a5ad8', hex: 0x8a5ad8, par: 80, pay: 800,
    pts: [[-1489, -372], [-1460, -368], [-1430, -362], [-1400, -352], [BAT_CAVE.x - 9, BAT_CAVE.z - 2], [-1378, -354], [-1346, -354], [-1318, -360], [-1292, -364], [-1264, -364], [-1240, -356], [-1222, -360], [SUMMIT.x - 2, SUMMIT.z + 1]],
    stamps: [[0, 'Inicio Oeste'], [4, 'Cueva de los Murciélagos'], [8, 'Collado Oeste']] },
];
export const MIRADORES = [
  { id: 'valle', name: 'Mirador del Valle', x: -1078, z: -360, face: Math.PI * 0.6 },
  { id: 'poniente', name: 'Mirador del Poniente', x: -1310, z: -410, face: -Math.PI / 2 },
];
export function wildArea(x, z) {
  if (Math.hypot(x - CAMP.x, z - CAMP.z) < 22) return CAMP.name;
  if (Math.hypot(x - BAT_CAVE.x, z - BAT_CAVE.z) < 14) return BAT_CAVE.name;
  return null;
}
export function drawEsWildMap(ctx, Pm, s) {
  ctx.save();
  ctx.lineWidth = Math.max(1, 1.6 * s); ctx.setLineDash([3, 2]);
  for (const t of TRAILS) {
    ctx.strokeStyle = t.c; ctx.beginPath();
    t.pts.forEach(([x, z], i) => { const [a, b] = Pm(x, z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
    ctx.stroke();
  }
  ctx.restore();
}
