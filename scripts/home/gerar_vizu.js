/* Gera os dados das três prévias da home (webapp/static/home/*.json) para UM lote de amostra.
   Usa os mesmos motores e dados da ficha. Rodar na raiz do repo: node scripts/home/gerar_vizu.js [transporte] [perto] [mercado] (sem nada = os três) */
"use strict";
const fs = require("fs"), path = require("path");
const RAIZ = path.resolve(__dirname, "..", ".."), EST = path.join(RAIZ, "webapp", "static");
const SAIDA = path.join(EST, "home");
const LOTE = { nome: "Rua Célio de Castro, 777", lat: -19.912494, lon: -43.931667 };
const ler = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const grava = (nome, obj) => { const s = JSON.stringify(obj); fs.writeFileSync(path.join(SAIDA, nome), s); console.log(nome, (Buffer.byteLength(s) / 1024).toFixed(1) + " KB"); };
const KX = 111320 * Math.cos((LOTE.lat * Math.PI) / 180), KY = 110540;
const xy = (lon, lat) => [Math.round((lon - LOTE.lon) * KX), Math.round((lat - LOTE.lat) * KY)];   // metros a partir do lote; y para o norte
const h = (p) => Math.hypot(p[0], p[1]);

/* Douglas-Peucker */
function simplifica(P, tol) {
  if (P.length < 3) return P;
  const [a, b] = [P[0], P[P.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  let m = 0, k = 0;
  for (let i = 1; i < P.length - 1; i++) {
    const t = L ? Math.max(0, Math.min(1, ((P[i][0] - a[0]) * dx + (P[i][1] - a[1]) * dy) / L)) : 0;
    const d = Math.hypot(P[i][0] - a[0] - t * dx, P[i][1] - a[1] - t * dy);
    if (d > m) { m = d; k = i; }
  }
  return m <= tol ? [a, b] : [...simplifica(P.slice(0, k + 1), tol), ...simplifica(P.slice(k), tol).slice(1)];
}

async function transporte() {
  globalThis.fetch = async (u) => ({ ok: true, json: async () => ler(path.join(RAIZ, "webapp", u)) });
  require(path.join(EST, "perto", "transporte.js"));
  const M = globalThis.TransporteMotor, R = await M.carrega();
  const P = ler(path.join(EST, "perto", "poi.json"));
  let hosp = null, dm = Infinity;   // mesma regra da ficha para o hospital mais perto
  for (let k = 0; k < P.c.length; k++) {
    if (P.cats[P.c[k]] !== "saude" || !/hosp|santa casa|maternidade/i.test(P.n[k] || "") || /veterin/i.test(P.n[k])) continue;
    const x = P.x0 + P.x[k] / 1e5, y = P.y0 + P.y[k] / 1e5, d = h(xy(x, y));
    if (d < dm) { dm = d; hosp = { n: P.n[k], lon: x, lat: y }; }
  }
  const res = M.analisa(LOTE.lon, LOTE.lat, "p", hosp);
  const tracos = (r) => M.tracado([r]).features.map((f) => f.geometry.coordinates.map((c) => xy(c[0], c[1])));
  const perto = (L, q) => { let i = 0, d = Infinity; L.forEach((p, j) => { const v = Math.hypot(p[0] - q[0], p[1] - q[1]); if (v < d) { d = v; i = j; } }); return [i, d]; };
  const corta = (L, i, j) => (i <= j ? L.slice(i, j + 1) : L.slice(j, i + 1).reverse());
  /* pedaço do traçado real: do lote ao destino (ou ao ponto de troca) */
  function caminho(viaR, alvo) {
    if (!viaR.length) return [];
    if (viaR.length === 1) {
      let best = null;
      for (const L of tracos(viaR[0])) {
        const [i0, di0] = perto(L, [0, 0]), [j, dj] = perto(L, alvo);
        /* linha que passa duas vezes perto do lote: embarca na passagem com o caminho mais curto, sem desenhar a volta inteira */
        for (let i = 0; i < L.length; i++) {
          const di = h(L[i]);
          if (i !== i0 && (di > di0 + 200 || i >= j)) continue;
          let len = 0; for (let a = Math.min(i, j); a < Math.max(i, j); a++) len += Math.hypot(L[a + 1][0] - L[a][0], L[a + 1][1] - L[a][1]);
          const s = (di + dj) * 4 + len + (j < i ? 1e5 : 0);
          if (!best || s < best.s) best = { s, seg: [corta(L, i, j)] };
        }
      }
      return best.seg;
    }
    let best = null;
    for (const A of tracos(viaR[0])) for (const B of tracos(viaR[1])) {
      const [i, di] = perto(A, [0, 0]), [j, dj] = perto(B, alvo);
      let t = null; A.forEach((p, a) => { const [b, d] = perto(B, p); const s = d * 4 + Math.abs(a - i) + Math.abs(b - j); if (d < 200 && (!t || s < t.s)) t = { s, a, b }; });
      if (!t) continue;
      const s = di + dj; if (!best || s < best.s) best = { s, seg: [corta(A, i, t.a), corta(B, t.b, j)] };
    }
    return best ? best.seg : [];
  }
  const destinos = res.destinos.filter((d) => d.min != null && d.k !== "hospital").map((d) => {
    const alvo = xy(d.lon, d.lat);
    return { n: d.n.replace(" (Praça Sete)", ""), k: d.k, p: alvo, min: d.min, via: d.via, seg: caminho(d.viaR, alvo).map((s) => simplifica(s, 45)) };
  });
  const onibus = res.linhas.filter((l) => l.tipo !== "metro").length;
  grava("transporte.json", { lote: LOTE.nome, versao: R.feed.versao, linhas: onibus, parada: res.parada && { m: res.parada.d }, destinos });
}

function porPerto() {
  const E = require(path.join(EST, "perto", "entorno.js")), P = ler(path.join(EST, "perto", "poi.json"));
  const por = E.analisa(P, LOTE.lon, LOTE.lat);
  const cats = E.CATS.map((c) => {
    const L = por[c.k].filter((x) => x.min <= 15);
    return L.length && { k: c.k, t: c.t, cor: c.cor, n: E.conta(L), p: L.map((x) => [...xy(x.lon ?? x.x, x.lat ?? x.y), x.min, x.nome || ""]) };
  }).filter(Boolean);
  grava("perto.json", { lote: LOTE.nome, baixado: P.baixado, cats });
}

function mercado() {
  const G = ler(path.join(EST, "onde-bairros.json"));
  const chave = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const aneis = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((p) => p[0].map((c) => xy(c[0], c[1])));
  const dentro = (A) => { let r = false; for (let i = 0, j = A.length - 1; i < A.length; j = i++) if ((A[i][1] > 0) !== (A[j][1] > 0) && 0 < ((A[j][0] - A[i][0]) * -A[i][1]) / (A[j][1] - A[i][1]) + A[i][0]) r = !r; return r; };
  const tipos = {}, J = {};
  for (const t of ["apartamento", "casa", "terreno"]) { J[t] = ler(path.join(RAIZ, "data", "mercado", t + "_itbi_bairro.json")); tipos[t] = { periodo: J[t].periodo, cidade: J[t].cidade.r_m2.mediana }; }
  const bairros = [];
  let meu = null;
  for (const [nome, g] of Object.entries(G)) {
    const A = aneis(g);
    if (!A.some((a) => a.some((p) => Math.abs(p[0]) < 2500 && Math.abs(p[1]) < 1900))) continue;
    if (A.some(dentro)) meu = nome;
    const v = {};
    for (const t in J) { const r = J[t].bairros[chave(nome)]?.r_m2; v[t] = r && r.n ? [r.mediana, r.n, r.poucos_casos ? 1 : 0] : null; }
    bairros.push({ n: nome, v, a: A.map((a) => simplifica(a, 18)) });
  }
  grava("mercado.json", { lote: LOTE.nome, meu, tipos, bairros });
}

const so = process.argv.slice(2), quer = (n) => !so.length || so.includes(n);
(async () => { if (quer("transporte")) await transporte(); if (quer("perto")) porPerto(); if (quer("mercado")) mercado(); })();
