/* Trajetos do lote de amostra até cada destino, para a maquete de "Como se sai daqui?" (usado por perto3d_gerar.py).
   Mesmo motor e mesmos dados da aba Transporte da ficha. Escreve o JSON na saída: node scripts/home/transporte3d_rotas.js */
"use strict";
const fs = require("fs"), path = require("path");
const RAIZ = path.resolve(__dirname, "..", ".."), EST = path.join(RAIZ, "webapp", "static");
const LOTE = { nome: "R. Célio de Castro, 777", lat: -19.912494, lon: -43.931667 };
const KX = 111320 * Math.cos((LOTE.lat * Math.PI) / 180), KY = 110540, h = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const xy = (lon, lat) => [(lon - LOTE.lon) * KX, (lat - LOTE.lat) * KY];

globalThis.fetch = async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(RAIZ, "webapp", u), "utf8")) });
require(path.join(EST, "perto", "transporte.js"));
const M = globalThis.TransporteMotor;

/* o traçado com um ponto a cada 25 m, para cortar no ponto certo */
function denso(L) {
  const S = [L[0]];
  for (let i = 1; i < L.length; i++) { const n = Math.max(1, Math.ceil(h(L[i - 1], L[i]) / 25)); for (let k = 1; k <= n; k++) S.push([L[i - 1][0] + (L[i][0] - L[i - 1][0]) * k / n, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * k / n]); }
  return S;
}
const tracos = (r) => M.tracado([r]).features.map((f) => denso(f.geometry.coordinates.map((c) => xy(c[0], c[1]))));
const corta = (L, i, j) => (i <= j ? L.slice(i, j + 1) : L.slice(j, i + 1).reverse());
const compr = (L) => L.reduce((s, p, i) => s + (i ? h(L[i - 1], p) : 0), 0);
/* o trecho de A até B: perto das duas pontas, no sentido da viagem, e o mais curto entre os possíveis */
function trecho(L, a, b) {
  const da = L.map((p) => h(p, a)), db = L.map((p) => h(p, b)), ma = Math.min(...da), mb = Math.min(...db);
  const I = [], J = [];
  L.forEach((p, i) => { if (da[i] <= ma + 150) I.push(i); if (db[i] <= mb + 150) J.push(i); });
  let m = null;
  for (const i of I) for (const j of J) { const s = (da[i] + db[j]) * 4 + Math.abs(j - i) * 25 + (j < i ? 1e5 : 0); if (!m || s < m.s) m = { s, i, j }; }
  return { s: m.s, L: corta(L, m.i, m.j) };
}
function caminho(R, alvo) {
  let m = null;
  if (R.length === 1) { for (const L of tracos(R[0])) { const t = trecho(L, [0, 0], alvo); if (!m || t.s < m.s) m = { s: t.s, seg: [t.L] }; } return m.seg; }
  for (const A of tracos(R[0])) for (const B of tracos(R[1])) {
    const T = []; A.forEach((p, i) => { if (i % 4 === 0) { let d = 1e9; for (const q of B) d = Math.min(d, h(p, q)); if (d < 200) T.push([p, d]); } });
    for (const [p, d] of T.filter((_, i) => i % 3 === 0)) { const x = trecho(A, [0, 0], p), y = trecho(B, p, alvo), s = x.s + y.s + d * 4; if (!m || s < m.s) m = { s, seg: [x.L, y.L] }; }
  }
  return m.seg;
}
function simplifica(P, tol) {
  if (P.length < 3) return P;
  const a = P[0], b = P[P.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let m = 0, k = 0;
  for (let i = 1; i < P.length - 1; i++) { const t = L ? Math.max(0, Math.min(1, ((P[i][0] - a[0]) * dx + (P[i][1] - a[1]) * dy) / L)) : 0, d = Math.hypot(P[i][0] - a[0] - t * dx, P[i][1] - a[1] - t * dy); if (d > m) { m = d; k = i; } }
  return m <= tol ? [a, b] : [...simplifica(P.slice(0, k + 1), tol), ...simplifica(P.slice(k), tol).slice(1)];
}
(async () => {
  const R = await M.carrega(), res = M.analisa(LOTE.lon, LOTE.lat, "p", null);
  const destinos = res.destinos.filter((d) => d.min != null && d.k !== "hospital").map((d) => {
    const alvo = xy(d.lon, d.lat), seg = caminho(d.viaR, alvo);
    console.error(d.n, d.min, d.via, seg.map((s) => Math.round(compr(s))), seg.map((s) => [Math.round(h(s[0], [0, 0])), Math.round(h(s[s.length - 1], alvo))]));
    return { n: d.n.replace(" (Praça Sete)", ""), p: alvo.map(Math.round), min: d.min, via: d.via, seg: seg.map((s) => simplifica(s, 6).map((p) => p.map(Math.round))) };
  });
  console.log(JSON.stringify({ lote: LOTE.nome, versao: R.feed.versao, linhas: res.linhas.filter((l) => l.tipo !== "metro").length, parada: res.parada && Math.round(res.parada.d), destinos }));
})();
