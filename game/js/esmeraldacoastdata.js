// Costa Esmeralda additions: positions and map drawing (no imports, so world.js can use it without a cycle)
export const BOARDWALK = { x0: -1460, x1: -630, z0: -746, z1: -742.6 };          // Paseo Marítimo, between the hotels and the sand
export const COURT = { x: -1225, z: -771, w: 16, d: 8 };                         // beach volleyball, long axis along x
export const BUOY_Z = -835;
export const BUOY_RUNS = [[-1460, -1425], [-1315, -1045], [-995, -630]];          // gaps for the overwater villas and the pier
export const CART = { x: -1100, z: -749.2, kiosk: [-1100, -746.2] };              // Helados La Ola
export const PARASAIL = { kiosk: [-1141, -765], loop: { x: -1200, z: -900, rx: 170, rz: 40 } };
export const TOWERS = [-1260, -1060, -860, -680];                                // the existing lifeguard towers (z -770)
export const BEACH_HOTELS = [   // the beach in front of each resort plot: [x0, x1, name, towel colour]
  [-1411, -1329, 'Laguna Azul Villas', 0x0b5d6b], [-1311, -1229, 'Sol y Arena', 0xc2632a], [-1211, -1129, 'Hotel Atalaya', 0x1d3a5a],
  [-1111, -1029, 'Torre Vela', 0x0f2d4a], [-1011, -929, 'Mar de Jade', 0x1f6b5a], [-911, -829, 'Hotel Coral Azul', 0x1d5fa8], [-811, -729, 'Gran Hotel Esmeralda', 0x2f5a46],
];
export function drawEsCoastMap(ctx, P, s) {
  const r = (c, x0, z0, w, d) => { ctx.fillStyle = c; const [a, b] = P(x0, z0); ctx.fillRect(a, b, Math.max(1, w * s), Math.max(1, d * s)); };
  r('#b08a5a', BOARDWALK.x0, BOARDWALK.z0, BOARDWALK.x1 - BOARDWALK.x0, BOARDWALK.z1 - BOARDWALK.z0);
  r('#e9c46a', COURT.x - COURT.w / 2, COURT.z - COURT.d / 2, COURT.w, COURT.d);
  ctx.fillStyle = '#ff7a1a';
  for (const [x0, x1] of BUOY_RUNS) for (let x = x0; x <= x1; x += 15) { const [a, b] = P(x, BUOY_Z); ctx.fillRect(a - 1, b - 1, 2, 2); }
}
