/* Cópia de dados-bh/site/js/transporte.js (Gabarito Radar). A interface vem depois, na segunda parte deste arquivo. */
/* Motor de TRANSPORTE PÚBLICO do Radar: dado um ponto (o lote), diz quais linhas passam perto, com que frequência, quanto tempo leva
   até alguns destinos (Centro, polos regionais, hospital) e que área se alcança em 30/45/60 minutos.

   Dados: site/data/transporte.json (GTFS da PBH/BHTRANS, dia útil) e site/data/metro.json (Linha 1; tempos modelados, ver docs/ESTUDO_TRANSPORTE.md).
   Método (simplificação deliberada do tipo "RAPTOR"): a pé até as paradas num raio de ~10 min, espera média = metade do intervalo entre ônibus,
   viagem pelo horário programado (mediana dos horários do GTFS) e até UMA baldeação (a pé até 150 m + 2 min + nova espera).
   Traçados: cada itinerário traz a linha encaixada nas ruas (g) e o vértice de cada parada (k), então dá para cortar só o trecho usado
   (scripts/perto/gerar_transporte.py e gerar_tracados.py).
   NÃO considera trânsito, atrasos nem lotação: é o horário programado, em dia normal. A pé: linha reta x 1,25 a 80 m/min. */
(() => {
  "use strict";
  const PASSO = 80, TORTO = 1.25, RAIO_PARADA = 640, RAIO_BALDEACAO = 150, PENAL = 2, LIMITE = 75;
  const aPe = (d) => (d * TORTO) / PASSO;
  const dist = (ax, ay, bx, by) => Math.hypot((ax - bx) * 111320 * Math.cos((ay * Math.PI) / 180), (ay - by) * 110540);
  let rede = null, promessa = null;

  async function monta() {
    let [T, M] = await Promise.all([fetch("/static/perto/transporte.json").then(okJson), fetch("/static/perto/metro.json").then(okJson).catch(() => null)]);
    if (!T.ruas) T = await fetch("/static/perto/transporte.json", { cache: "reload" }).then(okJson);   // versão antiga guardada no navegador
    const n0 = T.px.length, lon = T.px.map((v) => T.x0 + v / 1e5), lat = T.py.map((v) => T.y0 + v / 1e5);
    const rotas = T.rotas.map((r) => ({ ...r, tipo: "onibus" })), padroes = T.padroes.map((p) => ({ ...p }));
    const nomeParada = new Map(), pf = [...T.pf], pm = [...T.pm];
    if (M) {                                              // metrô entra na mesma rede: estações viram paradas e a linha vira dois itinerários
      const base = lon.length, ri = rotas.length; rotas.push({ n: "Metrô", l: "Linha 1 (Eldorado–Vilarinho)", c: "b91c1c", a: 0, tipo: "metro" });
      M.est.forEach((e, i) => { lon.push(M.x0 + e.x / 1e5); lat.push(M.y0 + e.y / 1e5); pf.push(80); pm.push(40); nomeParada.set(base + i, e.n); });
      const s = M.est.map((_, i) => base + i), t = M.est.map((e) => Math.round(e.t * 10)), tot = t[t.length - 1];
      padroes.push({ r: ri, d: 0, s, t, fp: Math.round(600 / M.pico_min), fo: Math.round(600 / M.fora_min), n: 0, g: T.mg, k: T.mk });
      padroes.push({ r: ri, d: 1, s: [...s].reverse(), t: t.map((v) => tot - v).reverse(), fp: Math.round(600 / M.pico_min), fo: Math.round(600 / M.fora_min), n: 0, g: T.mg, k: T.mk, volta: true });
      if (!T.mg) padroes.slice(-2).forEach((p) => { p.reta = p.s.map((q) => [lon[q], lat[q]]); });
    }
    const N = lon.length, porParada = Array.from({ length: N }, () => []);
    padroes.forEach((p, pi) => p.s.forEach((s, pos) => { if (pos < p.s.length - 1) porParada[s].push([pi, pos]); }));
    const grade = new Map(), cel = (x, y) => Math.floor(x / 0.004) + "," + Math.floor(y / 0.004);
    for (let i = 0; i < N; i++) { const k = cel(lon[i], lat[i]); (grade.get(k) || grade.set(k, []).get(k)).push(i); }
    const perto = (x, y, raio) => { const out = [], cx = Math.floor(x / 0.004), cy = Math.floor(y / 0.004), r = Math.ceil(raio / 330) + 1;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of grade.get((cx + a) + "," + (cy + b)) || []) { const d = dist(x, y, lon[i], lat[i]); if (d <= raio) out.push([i, d]); }
      return out; };
    rede = { T, M, N, lon, lat, rotas, padroes, porParada, perto, pf, pm, nomeParada, hubs: T.hubs, feed: T.feed };
    return rede;
  }
  const carrega = () => (promessa ||= monta().catch((e) => { promessa = null; throw e; }));
  function okJson(r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }

  /* paradas onde dá para trocar saindo de q (guardadas: não mudam) */
  function vizinhas(q) { const v = rede.troca || (rede.troca = []); return v[q] || (v[q] = rede.perto(rede.lon[q], rede.lat[q], RAIO_BALDEACAO)); }
  /* de um ponto para todas as paradas: tempo mínimo (min) com até uma baldeação; per = "p" (pico) ou "m" (meio do dia) */
  function propaga(x, y, per) {
    const R = rede, N = R.N, tempo = new Float32Array(N).fill(Infinity), leg = new Array(N), freq = (p) => (per === "p" ? p.fp : p.fo) / 10;
    const embarca = (s, t0, base, rodada) => {
      for (const [pi, pos] of R.porParada[s]) { const p = R.padroes[pi], f = freq(p); if (!f) continue;
        const espera = Math.min(30, 30 / f), t = p.t;
        for (let j = pos + 1; j < p.s.length; j++) { const tt = t0 + espera + (t[j] - t[pos]) / 10, q = p.s[j];
          if (tt < tempo[q]) { tempo[q] = tt; leg[q] = { r: p.r, de: s, rodada, antes: base, p: pi, i: pos, j }; } } }
    };
    for (const [s, d] of R.perto(x, y, RAIO_PARADA)) embarca(s, aPe(d), null, 1);
    const r1 = []; for (let i = 0; i < N; i++) if (tempo[i] < LIMITE) r1.push([i, tempo[i], leg[i]]);
    /* para cada parada de troca basta a chegada mais cedo nela: a espera do segundo ônibus não depende de onde se veio */
    const cedo = new Float64Array(N).fill(Infinity), vem = new Array(N);
    for (const [q, A, l1] of r1) for (const [q2, d2] of vizinhas(q)) { const t0 = A + aPe(d2) + PENAL; if (t0 < LIMITE && t0 < cedo[q2]) { cedo[q2] = t0; vem[q2] = [q, l1]; } }
    for (let q2 = 0; q2 < N; q2++) if (vem[q2]) { const [q, l1] = vem[q2]; embarca2(q2, cedo[q2], { r: l1.r, de: l1.de, ate: q, p: l1.p, i: l1.i, j: l1.j }); }
    function embarca2(s, t0, base) {
      for (const [pi, pos] of R.porParada[s]) { const p = R.padroes[pi], f = freq(p); if (!f) continue; const espera = Math.min(30, 30 / f), t = p.t;
        for (let j = pos + 1; j < p.s.length; j++) { const tt = t0 + espera + (t[j] - t[pos]) / 10, q = p.s[j];
          if (tt < tempo[q]) { tempo[q] = tt; leg[q] = { r: p.r, de: s, rodada: 2, antes: base, p: pi, i: pos, j }; } } }
    }
    return { tempo, leg };
  }
  /* a viagem que deu o tempo mínimo até a parada q, em etapas de minutos (a soma bate com o total mostrado) */
  function viagem(x, y, q, leg, dFim, per, total) {
    const R = rede, l = leg[q], legs = l.rodada === 2 ? [l.antes, l] : [l], etapas = [];
    legs.forEach((g, n) => { const p = R.padroes[g.p], s = p.s[g.i], f = (per === "p" ? p.fp : p.fo) / 10;
      const a = n ? R.padroes[legs[0].p].s[legs[0].j] : -1, d = n ? dist(R.lon[a], R.lat[a], R.lon[s], R.lat[s]) : dist(x, y, R.lon[s], R.lat[s]);
      etapas.push({ t: "pe", v: aPe(d) }, { t: "espera", v: Math.min(30, 30 / f) + (n ? PENAL : 0) }, { t: "via", r: g.r, v: (p.t[g.j] - p.t[g.i]) / 10 }); });
    etapas.push({ t: "pe", v: aPe(dFim) });
    etapas.forEach((e) => { e.min = Math.floor(e.v); });
    let falta = total - etapas.reduce((s, e) => s + e.min, 0);
    [...etapas].sort((a, b) => (b.v - b.min) - (a.v - a.min)).forEach((e) => { if (falta > 0) { e.min++; falta--; } });
    return { pernas: legs.map((g) => ({ r: g.r, p: g.p, i: g.i, j: g.j })), etapas };
  }
  /* so: só as paradas do ponto que a pessoa escolheu */
  /* o trecho de uma linha que interessa ao lote: do ponto perto dele até o polo (hub) ou, sem polo, os próximos 20 min de viagem */
  function trechoLinha(x, y, r, hub, per, so) {
    const R = rede, perto = new Map(so ? so.map((s) => [s, dist(x, y, R.lon[s], R.lat[s])]) : R.perto(x, y, 380)), fim = hub ? new Map(R.perto(hub.lon, hub.lat, 450)) : null; let m = null;
    R.padroes.forEach((p, pi) => { if (p.r !== r) return; const semSaida = (per === "p" ? p.fp : p.fo) ? 0 : 500;
      p.s.forEach((s, i) => { if (!perto.has(s) || i > p.s.length - 2) return;
        if (fim) { for (let j = i + 1; j < p.s.length; j++) if (fim.has(p.s[j])) { const c = semSaida + aPe(perto.get(s)) + (p.t[j] - p.t[i]) / 10 + aPe(fim.get(p.s[j])); if (!m || c < m.c) m = { c, p: pi, i, j }; } }
        else { let j = i + 1; while (j + 1 < p.s.length && p.t[j + 1] - p.t[i] <= 200) j++; const c = semSaida + aPe(perto.get(s)) - Math.min(20, (p.t[j] - p.t[i]) / 10) / 4; if (!m || c < m.c) m = { c, p: pi, i, j }; } }); });
    return m && { r, p: m.p, i: m.i, j: m.j, min: Math.max(1, Math.round((R.padroes[m.p].t[m.j] - R.padroes[m.p].t[m.i]) / 10)) };
  }
  const nomeRota = (r) => (r.tipo === "metro" ? "Metrô" : r.n);

  function analisa(lon, lat, per = "p", hospital = null, meu = null) {
    const R = rede, { tempo, leg } = propaga(lon, lat, per);
    // linhas perto (parada a até ~6 min a pé = 380 m)
    const porRota = new Map();
    // frequência de pico e fora de pico guardadas separadas: a ordem/seleção das linhas usa a melhor das duas
    // (senão as 6 que aparecem trocam ao mudar o período, mesmo sendo as mesmas linhas físicas — só o horário muda)
    for (const [s, d] of R.perto(lon, lat, 380)) for (const [pi] of R.porParada[s]) { const p = R.padroes[pi], fp = p.fp / 10, fo = p.fo / 10;
      const o = porRota.get(p.r) || { r: p.r, d: 1e9, fp: 0, fo: 0 }; o.d = Math.min(o.d, d); o.fp = Math.max(o.fp, fp); o.fo = Math.max(o.fo, fo); porRota.set(p.r, o); }
    const linhas = [...porRota.values()].map((o) => ({ r: o.r, n: nomeRota(R.rotas[o.r]), l: R.rotas[o.r].l, cor: R.rotas[o.r].c, tipo: R.rotas[o.r].tipo, d: Math.round(o.d), f: per === "p" ? o.fp : o.fo, fOrdem: Math.max(o.fp, o.fo) }))
      .sort((a, b) => (a.tipo === "metro" ? -1 : b.tipo === "metro" ? 1 : b.fOrdem - a.fOrdem || a.d - b.d));
    // parada mais perto e quantos ônibus passam nela
    const ps = R.perto(lon, lat, 640).sort((a, b) => a[1] - b[1]);
    const par = ps.length ? { i: ps[0][0], d: Math.round(ps[0][1]), f: (per === "p" ? R.pf : R.pm)[ps[0][0]] / 10, nome: R.nomeParada.get(ps[0][0]) || null } : null;
    // destinos
    const alvo = [];
    const dh = (h) => dist(lon, lat, h.lon, h.lat);
    const centros = R.hubs.filter((h) => h.k === "centro"), reg = R.hubs.filter((h) => h.k === "regional").sort((a, b) => dh(a) - dh(b)).slice(0, 2);
    centros.forEach((h) => alvo.push(h)); reg.forEach((h) => alvo.push(h)); if (hospital) alvo.push({ ...hospital, k: "hospital" }); if (meu) alvo.push({ ...meu, k: "meu" });
    const destinos = alvo.map((h) => { let melhor = Infinity, q = -1;
      for (const [s, d] of R.perto(h.lon, h.lat, 450)) { const tt = tempo[s] + aPe(d); if (tt < melhor) { melhor = tt; q = s; } }
      const l2 = q >= 0 ? leg[q] : null, esquema = [], viaR = [];
      if (l2) { if (l2.rodada === 2) { esquema.push(nomeRota(R.rotas[l2.antes.r]), nomeRota(R.rotas[l2.r])); viaR.push(l2.antes.r, l2.r); } else { esquema.push(nomeRota(R.rotas[l2.r])); viaR.push(l2.r); } }
      return { n: h.n, k: h.k, lon: h.lon, lat: h.lat, d: Math.round(dh(h)), min: isFinite(melhor) ? Math.round(melhor) : null, via: esquema, viaR, baldeacao: l2 ? l2.rodada === 2 : false,
        viagem: l2 ? viagem(lon, lat, q, leg, dist(R.lon[q], R.lat[q], h.lon, h.lat), per, Math.round(melhor)) : null }; });
    return { linhas, parada: par, destinos, tempo };
  }

  /* pontos alcançáveis em até T minutos (para o mapa de alcance) */
  function alcance(tempo, limites = [30, 45, 60]) {
    const R = rede, out = []; for (let i = 0; i < R.N; i++) { const t = tempo[i]; if (t > limites[limites.length - 1]) continue;
      out.push({ x: R.lon[i], y: R.lat[i], b: t <= limites[0] ? 1 : t <= limites[1] ? 2 : 3 }); } return out;
  }
  /* linha do itinerário: coordenadas e o vértice de cada parada */
  function decodifica(txt) { const o = []; let v = 0, b = 0; for (let i = 0; i < txt.length; i++) { const c = txt.charCodeAt(i) - 63; v |= (c & 31) << b; if (c >= 32) b += 5; else { o.push(v & 1 ? ~(v >> 1) : v >> 1); v = b = 0; } } return o; }
  function geometria(pi) {
    const R = rede, p = R.padroes[pi]; if (p.geo) return p.geo;
    if (p.reta) return (p.geo = { c: p.reta, k: p.s.map((_, i) => i) });
    const n = decodifica(p.g), c = [], k = []; let x = 0, y = 0, a = 0;
    for (let i = 0; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; c.push([R.T.x0 + x / 1e5, R.T.y0 + y / 1e5]); }
    for (const d of decodifica(p.k)) k.push(a += d);
    if (p.volta) { c.reverse(); const u = c.length - 1; k.reverse().forEach((v, i) => { k[i] = u - v; }); }
    return (p.geo = { c, k });
  }
  /* esquina arredondada: no máximo 9 m de cada lado, para a linha continuar em cima da rua */
  function arredonda(c) {
    if (c.length < 3) return c;
    const out = [c[0]], kx = 111320 * Math.cos((c[0][1] * Math.PI) / 180);
    for (let i = 1; i < c.length - 1; i++) { const a = c[i - 1], b = c[i], d = c[i + 1], l1 = Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110540), l2 = Math.hypot((d[0] - b[0]) * kx, (d[1] - b[1]) * 110540);
      if (l1 < 0.5 || l2 < 0.5) { out.push(b); continue; }
      const t1 = Math.min(0.45, 9 / l1), t2 = Math.min(0.45, 9 / l2), p = [b[0] + (a[0] - b[0]) * t1, b[1] + (a[1] - b[1]) * t1], q = [b[0] + (d[0] - b[0]) * t2, b[1] + (d[1] - b[1]) * t2];
      for (const t of [0, 0.33, 0.67, 1]) out.push([(1 - t) * (1 - t) * p[0] + 2 * t * (1 - t) * b[0] + t * t * q[0], (1 - t) * (1 - t) * p[1] + 2 * t * (1 - t) * b[1] + t * t * q[1]]); }
    out.push(c[c.length - 1]); return out;
  }
  /* só o pedaço entre a parada i e a parada j do itinerário, no sentido da viagem */
  const trecho = (pi, i, j) => { const g = geometria(pi); return arredonda(g.c.slice(g.k[i], g.k[j] + 1)); };
  /* linha inteira das rotas pedidas (o itinerário mais usado de cada sentido): só para os desenhos da página inicial */
  function tracado(idxRotas) {
    const R = rede, f = [];
    for (const r of idxRotas) { const m = new Map(); R.padroes.forEach((p, pi) => { if (p.r === r && (!m.has(p.d) || R.padroes[m.get(p.d)].n < p.n)) m.set(p.d, pi); });
      for (const pi of m.values()) f.push({ type: "Feature", geometry: { type: "LineString", coordinates: geometria(pi).c }, properties: { r, n: nomeRota(R.rotas[r]), metro: R.rotas[r].tipo === "metro" ? 1 : 0 } }); }
    return { type: "FeatureCollection", features: f };
  }
  globalThis.TransporteMotor = { carrega, analisa, alcance, tracado, trecho, trechoLinha, info: () => rede && { feed: rede.feed, fonte: rede.T.fonte, metro: rede.M && rede.M.fonte } };
})();

/* ================= Aba Transporte da ficha ================= */
/* O que o mapa mostra é sempre UMA vista: os pontos perto do lote (a de abertura), uma viagem (só o trecho usado) ou a mancha de até onde dá para chegar.
   E guarda o que está escolhido; E.prev é a espiada do mouse, que some quando ele sai. aplica() compara com o que está na tela e troca com transparência. */
(() => {
  "use strict";
  if (typeof document === "undefined") return;
  const ficha = document.querySelector(".ficha"), elMapa = document.getElementById("mapa-lote");
  const painel = ficha && ficha.querySelector(".aba-transporte");
  if (!painel || !elMapa) return;
  const M = globalThis.TransporteMotor;
  const LON = parseFloat(elMapa.dataset.lon), LAT = parseFloat(elMapa.dataset.lat);
  const NV = "Não verificado", RAIO = 560;                       // pontos desenhados: uns 9 min a pé
  const COR_METRO = "#b91c1c", COR_VIA = ["#1f5fa6", "#b8631a"], COR_ALC = { claro: { 1: "#8f2f1f", 2: "#d0664e", 3: "#efb5a3" }, escuro: { 1: "#ffb8a3", 2: "#d8674c", 3: "#8a3a29" } }, G = 0.0036, OPAC = 0.62;
  const POR_LADO = ["ape", "halo", "via", "num", "pt", "nome"], LADOS = ["a", "b"];
  const CAMADAS = [...LADOS.map((l) => "tp-alcance-" + l), ...LADOS.flatMap((l) => POR_LADO.map((c) => `tp-${c}-${l}`)), "tp-pontos", "tp-pontos-nome", "tp-pontos-alvo"];
  const FONTES = ["tp-alc-a", "tp-alc-b", "tp-v-a", "tp-v-b", "tp-pt"], GESTOS = ["dragPan", "scrollZoom", "touchZoomRotate", "doubleClickZoom"], FADE = 420;

  const corAlc = (b) => COR_ALC[escuro() ? "escuro" : "claro"][b];
  const E = { per: "p", dest: null, sel: null, metro: false, alc: 0, ponto: null, prev: null, todas: false, notas: false, grupo: "", busca: "", mais: false, meu: null };
  const NO_PONTO = "@ponto", CURTA = 10;                             // a lista abre com as 10 linhas que mais passam
  let ativa = false, vez = 0, res = null, hosp = null, pontos = [], abaAntes = ficha.getAttribute("data-aba") || "lei";
  let mapa = null, marcador = null, gestosAntes = null, minAntes = null, relogio = 0, relogioRedim = 0, ligado = [];
  let lado = "a", ladoAlc = "a", volta = null, faixa = null, naTela = "", mostra = { pontos: false, via: false, alc: false }, poseAntes = null, relogioPrev = 0, relogioVazio = 0, calado = null, etiqueta = null, perto1 = null, seta = null, rede = null, largura = window.innerWidth;

  const escuro = () => document.documentElement.getAttribute("data-tema") === "escuro";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const metros = (ax, ay, bx, by) => Math.hypot((ax - bx) * 111320 * Math.cos((ay * Math.PI) / 180), (ay - by) * 110540);
  const fmtD = (d) => (d < 950 ? Math.round(d / 10) * 10 + " m" : (d / 1000).toFixed(1).replace(".", ",") + " km");
  const aPe = (d) => Math.max(1, Math.round((d * 1.25) / 80));
  const horario = () => (E.per === "p" ? "no pico da manhã" : "no meio do dia");
  const ehMetro = (r) => rede.rotas[r].tipo === "metro";
  const corPerna = (r, n) => (ehMetro(r) ? COR_METRO : COR_VIA[n % 2]);
  const nomeLinha = (r) => (ehMetro(r) ? "Metrô" : rede.rotas[r].n);
  const semPraca = (n) => n.replace(/^Centro \((.*)\)$/, "$1");

  /* ---------- dados ---------- */
  /* a camada da Prefeitura mistura hospital e clínica no mesmo tipo: separa pelo nome (fora hospital-dia, clínica e especialidade única) */
  const hospitalGeral = (n) => /\bhospital\b|santa casa|complexo hospitalar/i.test(n) && !/\bdia\b|^cl[ií]nica|infantil|maternidade|olhos|oftalm|otorrino|ortoped|coluna|pl[aá]stica|psiq|veterin|ambulat/i.test(n);
  async function hospitalPerto() {
    try {
      const r = await fetch("/static/perto/poi.json"); if (!r.ok) return null;
      const P = await r.json(); let melhor = null, dm = Infinity;
      if (!P || !Array.isArray(P.c) || !Array.isArray(P.cats)) return null;
      for (let k = 0; k < P.c.length; k++) {
        if (P.cats[P.c[k]] !== "saude" || !hospitalGeral(P.n[k] || "")) continue;
        const x = P.x0 + P.x[k] / 1e5, y = P.y0 + P.y[k] / 1e5, d = metros(x, y, LON, LAT);
        if (d < dm) { dm = d; melhor = { n: P.n[k], lon: x, lat: y }; }
      }
      return melhor;
    } catch (e) { return null; }
  }
  /* polos por onde a linha passa DEPOIS do ponto de embarque perto do lote (no sentido da viagem) */
  function vaiPara(R, r, perto, hubs) {
    const achou = new Set();
    for (const p of R.padroes) {
      if (p.r !== r) continue;
      const i = p.s.findIndex((s) => perto.has(s)); if (i < 0) continue;
      for (let j = i + 1; j < p.s.length; j++) hubs.forEach((h) => { if (h.s.has(p.s[j])) achou.add(h.n); });
    }
    return hubs.map((h) => h.n).filter((n) => achou.has(n));
  }
  function metroPerto(R) {
    if (!R.M) return null;
    let m = null;
    for (const e of R.M.est) { const lon = R.M.x0 + e.x / 1e5, lat = R.M.y0 + e.y / 1e5, d = metros(lon, lat, LON, LAT); if (!m || d < m.d) m = { n: e.n, d, lon, lat }; }
    return m;
  }

  const TIPOS = [[/^Avenida /, "Av. "], [/^Rua /, "R. "], [/^Alameda /, "Al. "], [/^Rodovia /, "Rod. "], [/^Praca /, "Praça "], [/^Estacao /, "Estação "]];
  function nomeParada(s) {
    if (rede.nomeParada.has(s)) return "Metrô " + rede.nomeParada.get(s);
    const T = rede.T; if (!T.ruas || s >= T.pr.length) return "Ponto de ônibus";
    let n = T.ruas[T.pr[s]]; for (const [de, para] of TIPOS) n = n.replace(de, para);
    return n + (T.pn[s] ? ", " + T.pn[s] : "");
  }
  /* pontos de ônibus perto; os que ficam a menos de 9 m um do outro são o mesmo lugar, e as plataformas de uma estação também */
  const estacaoDe = (n) => (/^(Estação [^,]+?)(?: *- *Plataforma.*)?(?:,.*)?$/.exec(n) || [])[1] || null;
  function juntaPontos(R) {
    const L = [];
    for (const [s, d] of R.perto(LON, LAT, 640).sort((a, b) => a[1] - b[1])) {
      if (R.nomeParada.has(s) || !R.porParada[s].length) continue;
      const f = new Map(); for (const [pi] of R.porParada[s]) { const p = R.padroes[pi]; f.set(p.r, Math.max(f.get(p.r) || 0, p.fp, p.fo)); }
      const nome = nomeParada(s), est = estacaoDe(nome), igual = L.find((q) => (est ? q.nome === est : metros(q.lon, q.lat, R.lon[s], R.lat[s]) < 9));
      if (igual) { for (const [r, v] of f) igual.f.set(r, Math.max(igual.f.get(r) || 0, v)); igual.todos.push(s); continue; }
      L.push({ s, d, lon: R.lon[s], lat: R.lat[s], nome: est || nome, f, todos: [s] });
    }
    L.forEach((q) => { q.linhas = [...q.f].sort((a, b) => b[1] - a[1]).map((x) => x[0]); });
    const v = L.filter((q) => q.d <= RAIO); return v.length ? v : L;
  }
  const pontoDe = (s) => (s == null ? null : pontos.find((q) => q.s === +s) || null);
  /* as linhas que param no ponto escolhido, com a frequência naquele ponto */
  function linhasDo(q) {
    const f = new Map(), k = E.per === "p" ? "fp" : "fo";
    for (const s of q.todos) for (const [pi] of rede.porParada[s]) { const p = rede.padroes[pi]; f.set(p.r, Math.max(f.get(p.r) || 0, p[k] / 10)); }
    return q.linhas.map((r) => { const l = res.linhas.find((x) => x.r === r); return { r, n: nomeLinha(r), l: rede.rotas[r].l, hub: l ? l.hub : null, f: f.get(r) }; }).sort((a, b) => b.f - a.f);
  }
  /* no painel: o mais perto e os seguintes que acrescentam alguma linha */
  function destaques(n) {
    const out = [], vistas = new Set();
    for (const q of pontos) { if (out.length >= n) break; if (!out.length || q.linhas.some((r) => !vistas.has(r))) { out.push(q); q.linhas.forEach((r) => vistas.add(r)); } }
    return out;
  }
  function calcula(R) {
    rede = R; res = M.analisa(LON, LAT, E.per, hosp, E.meu); pontos = juntaPontos(R);
    const perto = new Set(R.perto(LON, LAT, 380).map((x) => x[0]));
    /* polos que não são o próprio entorno do lote */
    const hubs = R.hubs.map((h) => ({ n: h.n.replace(" (Praça Sete)", ""), lon: h.lon, lat: h.lat, s: new Set(R.perto(h.lon, h.lat, 450).map((x) => x[0])) })).filter((h) => ![...h.s].some((s) => perto.has(s)));
    res.linhas.forEach((l) => { l.vaiPara = vaiPara(R, l.r, perto, hubs); const g = l.vaiPara.includes("Centro") ? "Centro" : l.vaiPara[0]; l.hub = hubs.find((h) => h.n === g) || null; });
  }

  /* ---------- vistas ---------- */
  const andaMelhor = (d) => { const a = aPe(d.d); return a <= 30 && (d.min == null || a <= d.min); };
  const temCaminho = (d) => andaMelhor(d) || !!d.viagem;
  const minDe = (d) => (andaMelhor(d) ? aPe(d.d) : d.min);
  const lonlat = (s) => [rede.lon[s], rede.lat[s]];
  const raioAberto = () => (window.innerWidth < 900 ? 300 : 430);
  const atual = () => E.prev || E;
  function vista() {
    const q = atual(), pt = pontoDe(q.ponto);
    if (q.dest != null && res.destinos[q.dest] && temCaminho(res.destinos[q.dest])) return { tipo: "via", chave: `d${q.dest}${E.per}`, faz: () => viaDestino(res.destinos[q.dest]) };
    if (q.metro) return { tipo: "via", chave: "m", faz: viaMetro };
    if (q.sel != null) return { tipo: "via", chave: `l${q.sel}${E.per}${E.grupo === NO_PONTO ? E.ponto : ""}`, faz: () => viaLinha(q.sel) };
    if (q.alc) return { tipo: "alc", chave: `a${q.alc}${E.per}` };
    return { tipo: "pontos", chave: pt && pt.d > raioAberto() ? "p" + pt.s : "p" };   // ponto longe: o quadro abre até ele
  }
  const ponto = (c, k, t, cor) => ({ c, k, t, cor });
  function viaDestino(d) {
    const fim = ponto([d.lon, d.lat], "fim", `${d.k === "hospital" ? d.n : semPraca(d.n)}\n${minDe(d)} min`);
    if (andaMelhor(d)) return { vias: [], apes: [[[LON, LAT], [d.lon, d.lat]]], pts: [fim] };
    return montaVia(d.viagem.pernas, fim);
  }
  function viaMetro() { const m = metroPerto(rede); return { vias: [], apes: [[[LON, LAT], [m.lon, m.lat]]], pts: [ponto([m.lon, m.lat], "fim", `Metrô ${m.n}\n${aPe(m.d)} min a pé`, COR_METRO)] }; }
  function viaLinha(r) {
    const l = res.linhas.find((x) => x.r === r), q = E.grupo === NO_PONTO ? pontoDe(E.ponto) : null, so = q && q.linhas.includes(r) ? q.todos : null;
    let hub = l && l.hub, t = M.trechoLinha(LON, LAT, r, hub, E.per, so); if (!t) { hub = null; t = M.trechoLinha(LON, LAT, r, null, E.per, so); } if (!t) return { vias: [], apes: [], pts: [] };
    const v = montaVia([t], null), p = rede.padroes[t.p], u = v.pts[v.pts.length - 1];
    u.k = "fim"; u.t = `${hub ? hub.n : nomeParada(p.s[t.j])}\n${t.min} min ${ehMetro(r) ? "de metrô" : "de ônibus"}`; return v;
  }
  /* a pé tracejado, o trecho entre subir e descer (nunca o resto da linha), a troca e a chegada */
  function montaVia(pernas, fim) {
    const v = { vias: [], apes: [], pts: [] }; let de = [LON, LAT];
    pernas.forEach((g, n) => { const p = rede.padroes[g.p], a = lonlat(p.s[g.i]), b = lonlat(p.s[g.j]), cor = corPerna(g.r, n), c = M.trecho(g.p, g.i, g.j).slice();
      /* em 0,4% das paradas o traçado passa a mais de 40 m do ponto: emenda, para a linha não começar solta */
      const solta = (q, v) => { const m = metros(q[0], q[1], v[0], v[1]); return m > 20 && m < 150; }; if (solta(a, c[0])) c.unshift(a); if (solta(b, c[c.length - 1])) c.push(b);
      v.apes.push([de, a]); v.vias.push({ c, cor, n: nomeLinha(g.r) });
      v.pts.push(ponto(a, "sobe", n ? "Troca" : "", cor), ponto(b, "desce", "", cor)); de = b; });
    if (fim) { v.apes.push([de, fim.c]); v.pts.push(fim); }
    v.apes = v.apes.filter(([a, b]) => metros(a[0], a[1], b[0], b[1]) > 25);
    return v;
  }

  /* ---------- painel ---------- */
  const botao = (acao, v, ativo, texto) => `<button type="button" data-tp="${acao}" data-v="${v}" aria-pressed="${ativo}">${texto}</button>`;
  const seloVia = (r, n) => `<i style="background:${corPerna(r, n)}">${esc(nomeLinha(r))}</i>`;
  const selos = (L, max) => L.slice(0, max).map((r) => `<i>${esc(nomeLinha(r))}</i>`).join("") + (L.length > max ? `<b>+${L.length - max}</b>` : "");

  function parteP() {
    const mt = metroPerto(rede), L = destaques(mt ? 3 : 4);
    if (!L.length && !mt) return "";
    return (L.length ? "" : `<li class="tp-vago">Nenhum ponto de ônibus a menos de 10 min a pé.</li>`) + L.map((q, i) => `<li><button type="button" class="tp-ponto" data-tp="ponto" data-v="${q.s}" aria-pressed="${E.ponto === q.s}">
      <strong>${aPe(q.d)}<u>min</u></strong><span><b>${esc(q.nome)}</b><small>${i ? "" : "o mais perto · "}${q.linhas.length} ${q.linhas.length === 1 ? "linha" : "linhas"}</small></span></button></li>`).join("")
      + (!mt ? "" : mt.d <= 2500 ? `<li><button type="button" class="tp-ponto tp-metro" data-tp="metro" aria-pressed="${E.metro}"><strong>${aPe(mt.d)}<u>min</u></strong><span><b>Metrô ${esc(mt.n)}</b><small>a pé até a estação</small></span></button></li>`
        : `<li><div class="tp-ponto tp-metro"><strong>${fmtD(mt.d).replace(" km", "")}<u>km</u></strong><span><b>Metrô ${esc(mt.n)}</b><small>em linha reta</small></span></div></li>`);
  }
  const nomeDestino = (d) => (d.k === "hospital" || d.k === "meu" ? d.n : semPraca(d.n));
  function cartaoDestino(d, i) {
    const anda = andaMelhor(d), t = minDe(d), clica = temCaminho(d), tag = clica ? "button" : "div";
    const tipo = d.k === "meu" ? "Seu lugar" : d.k === "hospital" ? "Hospital" : /^Centro \(/.test(d.n) ? "Centro" : d.k === "centro" ? "Região central" : "Polo regional";
    const como = anda ? `<span class="tp-via"><small>a pé</small></span>` : d.min == null ? `<span class="tp-via"><small>${d.k === "meu" ? NV + ": " : ""}sem caminho com até 1 troca</small></span>` : `<span class="tp-via">${d.viaR.map((r, n) => seloVia(r, n)).join("")}</span>`;
    return `<li><${tag} class="tp-dest"${clica ? ` type="button" data-tp="dest" data-v="${i}" aria-pressed="${E.dest === i}"` : ""}><strong>${t == null ? "—" : `${t}<u>min</u>`}</strong><span class="tp-nome"><em>${tipo}</em>${esc(nomeDestino(d))}</span>${como}</${tag}></li>`;
  }
  const parteD = () => res.destinos.map((d, i) => (d.k === "meu" ? "" : cartaoDestino(d, i))).join("") + (hosp ? "" : `<li><div class="tp-dest"><strong class="tp-nv">${NV}</strong><span class="tp-nome"><em>Hospital</em>a lista não carregou</span></div></li>`);
  /* o destino escolhido, passo a passo */
  /* o lugar que a pessoa digitou: o cartão e os passos ficam embaixo da caixa dela */
  const iMeu = () => res.destinos.findIndex((d) => d.k === "meu");
  const parteM = () => (iMeu() < 0 ? "" : cartaoDestino(res.destinos[iMeu()], iMeu()));
  const parteRM = () => parteR(true);
  function parteR(meu = false) {
    const d = E.dest != null ? res.destinos[E.dest] : null; if (!d || !d.viagem || andaMelhor(d) || (d.k === "meu") !== meu) return "";
    let n = -1; const v = d.viagem, p0 = v.pernas[0], sobe = rede.padroes[p0.p].s[p0.i], fim = v.pernas[v.pernas.length - 1], desce = rede.padroes[fim.p].s[fim.j];
    const passos = v.etapas.filter((e) => e.min > 0 || e.t === "via").map((e) => { if (e.t === "via") n++;
      return `<li class="passo-${e.t}" style="flex-grow:${Math.max(2, e.min)}${e.t === "via" ? `;--c:${corPerna(e.r, n)}` : ""}"><b>${e.min}<u>min</u></b>${e.t === "via" ? `<i style="background:${corPerna(e.r, n)}">${esc(nomeLinha(e.r))}</i>` : `<small>${e.t === "pe" ? "a pé" : "espera"}</small>`}</li>`; }).join("");
    return `<ol class="tp-passos">${passos}</ol><p class="tp-dica">Sobe em <b>${esc(nomeParada(sobe))}</b> e desce em <b>${esc(nomeParada(desce))}</b>.</p>`;
  }
  /* cada linha entra num grupo só: Centro, depois o primeiro polo por onde passa */
  const OUTRAS = "Outros caminhos", grupoDe = (l) => (l.hub ? l.hub.n : OUTRAS);
  function grupos() {
    const g = new Map(); for (const l of res.linhas) g.set(grupoDe(l), (g.get(grupoDe(l)) || 0) + 1);
    return [...g].sort((a, b) => (a[0] === OUTRAS ? 1 : b[0] === OUTRAS ? -1 : a[0] === "Centro" ? -1 : b[0] === "Centro" ? 1 : b[1] - a[1]));
  }
  const curto = (f) => (!f ? "sem saída neste horário" : f < 1 ? "menos de 1 por hora" : "a cada " + Math.round(60 / f) + " min");
  const nomeLongo = (t) => t.replace(/\bPraca\b/g, "Praça").replace(/\bPca\b/g, "Praça").replace(/\s*\/\s*/g, " / ");
  const linha = (l, junto) => `<li><button type="button" data-tp="linha" data-v="${l.r}" aria-pressed="${E.sel === l.r}"><i>${esc(nomeLinha(l.r))}</i><span><b>${esc(nomeLongo(l.l))}</b><small>${curto(l.f)}${junto && l.hub ? (l.hub.n === "Centro" ? " · até o Centro" : " · até a " + l.hub.n) : ""}</small></span></button></li>`;
  const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function escolhidas() {
    const q = E.grupo === NO_PONTO ? pontoDe(E.ponto) : null, b = semAcento(E.busca.trim());
    /* quem procura uma linha quer achar entre todas, não só no grupo marcado */
    if (b) return res.linhas.filter((l) => semAcento(`${l.n} ${nomeLongo(l.l)} ${l.hub ? l.hub.n : ""}`).includes(b));
    return q ? linhasDo(q) : E.grupo ? res.linhas.filter((l) => grupoDe(l) === E.grupo) : res.linhas;
  }
  /* a lista: as que mais passam primeiro; o resto entra por uma dobra */
  function parteI() {
    const L = escolhidas(), junto = !E.grupo || !!E.busca.trim(), corte = L.length > CURTA + 3 ? CURTA : L.length, r = L.slice(corte), ul = (x) => `<ul class="tp-linhas">${x.map((l) => linha(l, junto)).join("")}</ul>`;
    if (!L.length) return `<p class="tp-dica">Nenhuma linha perto do lote com “${esc(E.busca.trim())}”.</p>`;
    return ul(L.slice(0, corte)) + (r.length ? `<div class="tp-dobra${E.mais ? " aberta" : ""}" data-dobra="mais"><div>${ul(r)}</div></div><button type="button" class="tp-resto" data-tp="mais" aria-expanded="${E.mais}"><span class="tp-mais">Mostrar mais ${r.length}</span><span class="tp-menos">Mostrar menos</span></button>` : "");
  }
  function parteC() {
    const n = res.linhas.length, q = pontoDe(E.ponto), g = grupos(); if (!q && (n <= 8 || g.length < 2)) return "";
    const b = (v, t, c) => botao("grupo", esc(v), E.grupo === v, `${esc(t)} <small>${c}</small>`);
    return b("", "Todas", n) + (q ? b(NO_PONTO, q.nome, q.linhas.length) : "") + (n > 8 && g.length > 1 ? g.map(([k, c]) => b(k, k, c)).join("") : "");
  }
  const parteL = () => `${res.linhas.length > 12 ? `<input class="tp-busca" type="search" autocomplete="off" spellcheck="false" placeholder="Número da linha ou bairro" aria-label="Procurar linha pelo número ou bairro" value="${esc(E.busca)}">` : ""}<div class="tp-chips" role="group" aria-label="Filtrar as linhas" data-parte="c">${parteC()}</div><div class="tp-lista" data-parte="i">${parteI()}</div>`;
  const rotuloAbre = () => { const n = res.linhas.length, q = E.grupo === NO_PONTO ? pontoDe(E.ponto) : null;
    return q ? (q.linhas.length === 1 ? "Ver a linha deste ponto" : `Ver as ${q.linhas.length} linhas deste ponto`) : `${n === 1 ? "Ver a linha" : `Ver as ${n} linhas`} a menos de 6 min a pé`; };
  /* troca o miolo da lista com a altura e a transparência animadas */
  function refazLista() {
    const c = painel.querySelector('[data-parte="c"]'), e = painel.querySelector('[data-parte="i"]'), t = painel.querySelector(".tp-abre .tp-mais"); if (!e) return;
    if (t) t.textContent = rotuloAbre();
    const foco = c.contains(document.activeElement) ? document.activeElement.dataset.v : null; c.innerHTML = parteC();
    if (foco != null) { const b = [...c.children].find((x) => x.dataset.v === foco); if (b) b.focus({ preventScroll: true }); }
    const h0 = e.offsetHeight; e.innerHTML = parteI(); e.style.height = ""; const h1 = e.offsetHeight;
    if (!E.todas) return;
    e.getAnimations().forEach((x) => x.cancel());
    e.animate([{ height: h0 + "px", opacity: 0.2, overflow: "hidden" }, { height: h1 + "px", opacity: 1, overflow: "hidden" }], { duration: 320, easing: "ease" });
  }
  /* escolher um ponto já separa as linhas dele na lista */
  function pontoMudou(antes) { if (E.ponto === antes) return; E.grupo = E.ponto != null ? NO_PONTO : E.grupo === NO_PONTO ? "" : E.grupo; E.busca = ""; E.mais = false; const b = painel.querySelector(".tp-busca"); if (b) b.value = ""; refazLista(); }
  /* celular: resumo da viagem em cima do mapa, porque os passos ficam fora da tela */
  function parteF() {
    const d = E.dest != null ? res.destinos[E.dest] : null;
    if (d) { let n = -1; const anda = andaMelhor(d);
      return `<b>${minDe(d)} min até ${esc(nomeDestino(d))}</b><span>${anda ? "a pé" : d.viagem.etapas.filter((e) => e.min > 0 || e.t === "via").map((e) => (e.t === "via" ? `<i style="background:${corPerna(e.r, ++n)}">${esc(nomeLinha(e.r))}</i> ${e.min}` : `${e.min} ${e.t === "pe" ? "a pé" : "espera"}`)).join(" <em>·</em> ")}</span>`; }
    if (E.alc) return `<b>Alcance ${horario()}</b><span class="tp-legenda">${legenda().replace(/até /g, "")}</span>`;
    if (E.metro) { const m = metroPerto(rede); return `<b>Metrô ${esc(m.n)}</b><span>${aPe(m.d)} min a pé</span>`; }
    const q = window.innerWidth < 900 && E.ponto != null && pontoDe(E.ponto);
    if (q && E.sel == null) return `<b>${esc(q.nome)}</b><span>${aPe(q.d)} min a pé · ${q.linhas.length} ${q.linhas.length === 1 ? "linha" : "linhas"}</span>`;
    if (E.sel != null) { const l = escolhidas().find((x) => x.r === E.sel) || res.linhas.find((x) => x.r === E.sel); if (l) return `<b><i>${esc(nomeLinha(l.r))}</i> ${esc(nomeLongo(l.l))}</b><span>${curto(l.f)}</span>`; }
    return "";
  }
  const legenda = () => [30, 45, 60].filter((v) => v <= E.alc).map((v) => `<span><i style="background:color-mix(in srgb, ${corAlc(v / 15 - 1)} ${OPAC * 100}%, transparent)"></i>até ${v} min</span>`).join("");
  function parteA() {
    if (!E.alc) return "";
    let n = 0; for (const t of res.tempo) if (t <= E.alc) n++;
    return `<p class="tp-legenda">${legenda()}</p><p class="tp-dica">${n.toLocaleString("pt-BR")} pontos e estações a até ${E.alc} min, ${horario()}, com até uma troca.</p>`;
  }
  /* o "i" de cada título: de onde veio e como a conta é feita (mesma janela da aba A lei) */
  const info = (t, ...ps) => (window.GabaritoI ? window.GabaritoI(t, ps.map((p) => `<p>${p}</p>`).join("")) : "");
  const iPerto = (feed) => info("Perto do lote",
    "A caminhada é a distância em linha reta, com 25% a mais, andando 80 metros por minuto; por isso ela aparece pontilhada e reta no mapa. As linhas listadas são as que têm ponto a menos de 380 m do lote.",
    "Ônibus metropolitanos (de fora de BH) não entram.",
    `Fonte: Prefeitura de Belo Horizonte / BHTRANS (licença CC BY), dados de ${feed}. Metrô: posição das estações da PBH.`);
  const iTempo = () => info("Quanto tempo leva",
    "São os horários <b>programados</b> para um dia útil. Não entram trânsito, atraso nem lotação. Ônibus metropolitanos (de fora de BH) não entram. O metrô é <b>estimado</b> (não há tabela oficial aberta): tempos modelados a partir do que o Metrô BH informou à imprensa. A caminhada é a distância em linha reta, com 25% a mais.",
    "O mapa mostra só o trecho usado de cada linha. O traçado oficial tem um ponto a cada 150 m, mais ou menos; entre eles, a linha foi encaixada nas ruas do OpenStreetMap (© colaboradores do <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a>, licença ODbL).",
    "O hospital é escolhido pelo nome: ficam de fora hospital-dia, clínicas, maternidades e hospitais de uma especialidade só. Não verificamos se ele tem pronto-socorro ou atende pelo SUS.");
  const iAlcance = () => info("Até onde dá para chegar",
    "Pontos e estações alcançados saindo do lote a pé e com até uma troca, pelos horários <b>programados</b> de um dia útil. Não entram trânsito, atraso nem lotação. O metrô é <b>estimado</b>.",
    "A mancha no mapa junta quadrados em volta desses pontos: é uma aproximação, não um limite exato.");
  const PARTES = { p: parteP, d: parteD, m: parteM, r: parteR, l: parteL, c: parteC, i: parteI, a: parteA };
  function html() {
    const n = res.linhas.length, feed = rede.feed && rede.feed.versao ? String(rede.feed.versao).replace(/^(\d{4})(\d\d)(\d\d).*/, "$3/$2/$1") : NV;
    return `<div class="tp-corpo">
      <div class="tp-cab"><h3>Perto do lote${iPerto(feed)}</h3></div>
      <ul class="tp-pontos" data-parte="p">${parteP()}</ul>
      ${n ? `<button type="button" class="tp-abre" data-tp="todas" aria-expanded="${E.todas}"><span class="tp-mais">${rotuloAbre()}</span><span class="tp-menos">Fechar a lista de linhas</span><em aria-hidden="true"></em></button>
      <div class="tp-dobra${E.todas ? " aberta" : ""}" data-dobra="l"><div data-parte="l">${parteL()}</div></div>` : `<p class="tp-dica">Nenhuma linha municipal tem ponto a menos de 380 m deste lote.</p>`}
      <div class="tp-cab tp-cab2"><h3>Quanto tempo leva${iTempo()}</h3><div class="tp-seg" role="group" aria-label="Horário">${botao("per", "p", E.per === "p", "Pico <small>6h–9h</small>")}${botao("per", "m", E.per === "m", "Meio do dia <small>10h–15h</small>")}</div></div>
      <ul class="tp-dests" data-parte="d">${parteD()}</ul>
      <div class="tp-dobra${parteR() ? " aberta" : ""}" data-dobra="r"><div data-parte="r">${parteR()}</div></div>
      <p class="tp-dica">Porta a porta, pelo horário programado. Com trânsito costuma demorar mais.</p>
      <form class="tp-ir"><label for="tp-ir-campo">Veja quanto demora de transporte público para ir até</label><div><input id="tp-ir-campo" type="search" enterkeyhint="search" autocomplete="off" maxlength="120" placeholder="Rua e número, ou o nome do lugar" value="${esc(E.meu ? E.meu.n : "")}"><button type="submit">Ver</button></div><p class="tp-ir-aviso" role="status"></p></form>
      <ul class="tp-dests tp-meu" data-parte="m">${parteM()}</ul>
      <div class="tp-dobra${parteRM() ? " aberta" : ""}" data-dobra="rm"><div>${parteRM()}</div></div>
      <div class="tp-cab tp-cab2"><h3>Até onde dá para chegar${iAlcance()}</h3></div>
      <div class="tp-seg" role="group" aria-label="Pintar no mapa até onde dá para chegar">${[0, 30, 45, 60].map((v) => botao("alc", v, E.alc === v, v ? v + " min" : "Nada")).join("")}</div>
      <div class="tp-dobra${E.alc ? " aberta" : ""}" data-dobra="a"><div data-parte="a">${parteA()}</div></div>
      </div>`;
  }
  const refaz = (k) => { const e = painel.querySelector(`[data-parte="${k}"]`); if (e) { e.innerHTML = PARTES[k](); e.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 380, easing: "ease" }); } };
  /* marca os botões e abre ou fecha as dobras sem redesenhar o painel, para as transições rodarem */
  function marca() {
    const on = { dest: (v) => E.dest === +v, linha: (v) => E.sel === +v, ponto: (v) => E.ponto === +v, metro: () => E.metro, alc: (v) => E.alc === +v, per: (v) => E.per === v, grupo: (v) => E.grupo === v };
    painel.querySelectorAll("[data-tp][aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", String(!!on[b.dataset.tp](b.dataset.v))));
    [["r", parteR()], ["rm", parteRM()], ["a", parteA()]].forEach(([k, h]) => { const d = painel.querySelector(`[data-dobra="${k}"]`); if (!d) return; d.classList.toggle("aberta", !!h); if (h && d.firstElementChild.dataset.h !== h) { d.firstElementChild.innerHTML = d.firstElementChild.dataset.h = h; if (h) d.firstElementChild.firstElementChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 }); } });
    if (faixa) { const h = parteF(); if (h) faixa.firstElementChild.innerHTML = h; faixa.classList.toggle("ve", !!h); }
  }

  /* ---------- mapa ---------- */
  const vazio = () => ({ type: "FeatureCollection", features: [] });
  const P = (l, k, v) => { if (mapa.getLayer(l)) mapa.setPaintProperty(l, k, v); };
  const OP = { ape: ["icon-opacity"], halo: ["line-opacity"], via: ["line-opacity"], num: ["text-opacity"], pt: ["circle-opacity", "circle-stroke-opacity"], nome: ["text-opacity"] };
  function camadas() {
    limpa();   // saída ainda se apagando: termina antes de criar de novo
    if (mapa.getSource("tp-pt")) return;
    LADOS.forEach((l) => mapa.addSource("tp-alc-" + l, { type: "image", url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", coordinates: [[-44, -19], [-43.999, -19], [-43.999, -19.001], [-44, -19.001]] }));
    ["tp-v-a", "tp-v-b", "tp-pt"].forEach((f) => mapa.addSource(f, { type: "geojson", data: vazio(), maxzoom: 12, tolerance: 0.2 }));
    const redondo = { "line-cap": "round", "line-join": "round" }, t = { duration: FADE }, k = (...v) => ["in", ["get", "k"], ["literal", v]];
    LADOS.forEach((l) => mapa.addLayer({ id: "tp-alcance-" + l, type: "raster", source: "tp-alc-" + l, paint: { "raster-opacity": 0, "raster-opacity-transition": t, "raster-fade-duration": 0 } }));
    ["claro", "escuro"].forEach((n, i) => { if (!mapa.hasImage("tp-gota-" + n)) mapa.addImage("tp-gota-" + n, gota(i ? "#E6E2D8" : "#14202C", i ? "#141414" : "#FBF8F0"), { pixelRatio: 2 }); });
    /* dois jogos de camadas: enquanto uma viagem se apaga, a outra aparece */
    for (const l of LADOS) { const s = "tp-v-" + l, linhaZero = { "line-opacity": 0, "line-opacity-transition": t }, textoZero = { "text-opacity": 0, "text-opacity-transition": t };
      mapa.addLayer({ id: "tp-ape-" + l, type: "symbol", source: s, filter: k("ape"), layout: { "symbol-placement": "line", "symbol-spacing": 9, "icon-image": "tp-gota-claro", "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-padding": 0 }, paint: { "icon-opacity": 0, "icon-opacity-transition": t } });
      mapa.addLayer({ id: "tp-halo-" + l, type: "line", source: s, filter: k("via"), layout: redondo, paint: { ...linhaZero, "line-width": 10 } });
      mapa.addLayer({ id: "tp-via-" + l, type: "line", source: s, filter: k("via"), layout: redondo, paint: { ...linhaZero, "line-width": 5.5 } });
      mapa.addLayer({ id: "tp-pt-" + l, type: "circle", source: s, filter: k("sobe", "desce", "fim"), paint: { "circle-opacity": 0, "circle-stroke-opacity": 0, "circle-opacity-transition": t, "circle-stroke-opacity-transition": t } });
      mapa.addLayer({ id: "tp-num-" + l, type: "symbol", source: s, filter: k("num"), layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 14, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.8 }, paint: textoZero });
      mapa.addLayer({ id: "tp-nome-" + l, type: "symbol", source: s, filter: ["all", ["!=", ["get", "t"], ""], k("sobe", "desce", "fim")], layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-variable-anchor-offset": ["case", ["==", ["get", "norte"], 1], ["literal", ["bottom", [0, -0.9], "left", [0.9, 0], "right", [-0.9, 0], "top", [0, 0.9]]], ["literal", ["top", [0, 0.9], "left", [0.9, 0], "right", [-0.9, 0], "bottom", [0, -0.9]]]], "text-max-width": 8 }, paint: textoZero });
    }
    for (const k of ["perto", "ponto", "metro"]) [0, 1].forEach((n) => { if (!mapa.hasImage(`tp-pin-${k}-${n}`)) mapa.addImage(`tp-pin-${k}-${n}`, placa(k, n), { pixelRatio: 2 }); });
    mapa.addLayer({ id: "tp-pontos", type: "symbol", source: "tp-pt", layout: { "icon-image": ["concat", "tp-pin-", ["get", "k"], "-0"], "icon-allow-overlap": true, "icon-ignore-placement": true,
      "symbol-sort-key": ["match", ["get", "k"], "perto", 2, "metro", 1, 0], "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.55, 16, 1] }, paint: { "icon-opacity": 0, "icon-opacity-transition": t } });
    mapa.addLayer({ id: "tp-pontos-nome", type: "symbol", source: "tp-pt", filter: k("metro"), layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-anchor": "top", "text-offset": [0, 0.8] }, paint: { "text-opacity": 0, "text-opacity-transition": t } });
    mapa.addLayer({ id: "tp-pontos-alvo", type: "circle", source: "tp-pt", paint: { "circle-radius": 15, "circle-opacity": 0 } });
    mapa.getSource("tp-pt").setData({ type: "FeatureCollection", features: pontos.map((q, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [q.lon, q.lat] }, properties: { s: q.s, k: i ? "ponto" : "perto", t: "" } }))
      .concat([metroPerto(rede)].filter(Boolean).map((m) => ({ type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { s: -1, k: "metro", t: "Metrô " + m.n } }))) });
    naTela = ""; mostra = { pontos: false, via: false, alc: false }; cor();
  }
  /* de longe, os contornos dos lotes vizinhos viram uma mancha escura em volta do lote: nesta aba eles somem com a distância */
  const VIZ = "vizinhos-linha";
  function clareiaVizinhos(m, liga) {
    if (!m.getLayer(VIZ)) return;
    const v = m.getPaintProperty(VIZ, "line-opacity"), nossa = Array.isArray(v) && v[0] === "interpolate" && v[3] === 13.2;
    if (liga && typeof v === "number" && v > 0) m.setPaintProperty(VIZ, "line-opacity", ["interpolate", ["linear"], ["zoom"], 13.2, 0, 15, v]);
    else if (!liga && nossa) m.setPaintProperty(VIZ, "line-opacity", v[6]);
  }
  /* reaplicada na troca de tema: mapa.js repinta todas as linhas e textos do mapa, inclusive os nossos */
  function cor() {
    if (!mapa || !mapa.getLayer("tp-pontos")) return;
    const halo = escuro() ? "#141414" : "#FBF8F0", tinta = escuro() ? "#E6E2D8" : "#14202C", terra = escuro() ? "#d0664e" : "#B23A26";
    const viva = escuro() ? ["match", ["get", "cor"], COR_VIA[0], "#6aa5e8", COR_VIA[1], "#e39a55", COR_METRO, "#ef6a5e", ["get", "cor"]] : ["get", "cor"];
    for (const l of LADOS) {
      mapa.setLayoutProperty("tp-ape-" + l, "icon-image", escuro() ? "tp-gota-escuro" : "tp-gota-claro"); P("tp-halo-" + l, "line-color", halo); P("tp-halo-" + l, "line-width", 10); P("tp-via-" + l, "line-color", viva); P("tp-via-" + l, "line-width", 5.5);
      P("tp-num-" + l, "text-color", viva); P("tp-num-" + l, "text-halo-color", halo); P("tp-num-" + l, "text-halo-width", 2.5);
      P("tp-nome-" + l, "text-color", tinta); P("tp-nome-" + l, "text-halo-color", halo); P("tp-nome-" + l, "text-halo-width", 2.2);
      P("tp-pt-" + l, "circle-radius", ["match", ["get", "k"], "fim", 7, 5.5]); P("tp-pt-" + l, "circle-color", ["match", ["get", "k"], "fim", tinta, halo]);
      P("tp-pt-" + l, "circle-stroke-color", ["match", ["get", "k"], "fim", halo, viva]); P("tp-pt-" + l, "circle-stroke-width", 3);
    }
    if (mapa.getLayer("tp-pontos")) mapa.setLayoutProperty("tp-pontos", "icon-image", ["concat", "tp-pin-", ["get", "k"], escuro() ? "-1" : "-0"]);
    P("tp-pontos-nome", "text-color", tinta); P("tp-pontos-nome", "text-halo-color", halo); P("tp-pontos-nome", "text-halo-width", 2.2); P("tp-pontos-alvo", "circle-opacity", 0);
    opaca();
  }
  function opaca() {
    for (const l of LADOS) for (const c of POR_LADO) for (const o of OP[c]) P(`tp-${c}-${l}`, o, mostra.via && l === lado ? 1 : 0);
    P("tp-pontos", "icon-opacity", mostra.pontos ? 1 : 0); P("tp-pontos-nome", "text-opacity", mostra.pontos ? 1 : 0);
    LADOS.forEach((l) => P("tp-alcance-" + l, "raster-opacity", mostra.alc && l === ladoAlc ? OPAC : 0));
    elMapa.classList.toggle("tp-so-pontos", mostra.pontos);
  }
  /* placa de parada: quadrada como o resto do site, com um ônibus (o metrô leva um M). A do ponto mais perto é maior e terracota */
  function placa(k, noite) {
    const L = { perto: 26, ponto: 20, metro: 24 }[k], R = 2, M = 3, c = document.createElement("canvas"); c.width = c.height = (L + M * 2) * R;
    const g = c.getContext("2d"); g.scale(R, R); g.translate(M, M);
    const fundo = k === "perto" ? (noite ? "#d0664e" : "#B23A26") : k === "metro" ? (noite ? "#ef6a5e" : COR_METRO) : noite ? "#E6E2D8" : "#14202C";
    const borda = noite ? "#141414" : "#FBF8F0", traco = noite ? "#141414" : "#FBF8F0";
    const quadro = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.shadowColor = "rgba(15,23,42,.35)"; g.shadowBlur = 4; g.shadowOffsetY = 2; g.fillStyle = borda; quadro(0, 0, L, L, 4); g.shadowColor = "transparent";
    g.fillStyle = fundo; quadro(1.8, 1.8, L - 3.6, L - 3.6, 2.5);
    g.fillStyle = traco;
    if (k === "metro") { g.font = "800 15px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("M", L / 2, L / 2 + 1); }
    else {
      const e = L / 24; g.scale(e, e);
      quadro(6, 4.5, 12, 13, 2.5); quadro(7.4, 17, 2.6, 2.8, 0.8); quadro(14, 17, 2.6, 2.8, 0.8);
      g.fillStyle = fundo; quadro(7.6, 7, 8.8, 4.8, 0.8); quadro(7.8, 13.8, 2.2, 1.8, 0.8); quadro(14, 13.8, 2.2, 1.8, 0.8);
    }
    return g.getImageData(0, 0, c.width, c.height);
  }
  /* bolinha da caminhada: desenho pronto, para ficar redonda em qualquer zoom */
  function gota(dentro, fora) {
    const c = document.createElement("canvas"), n = 14; c.width = c.height = n; const x = c.getContext("2d");
    for (const [r, k] of [[6.5, fora], [4.8, dentro]]) { x.fillStyle = k; x.beginPath(); x.arc(n / 2, n / 2, r, 0, 7); x.fill(); }
    return x.getImageData(0, 0, n, n);
  }
  /* a viagem chega vindo de baixo? olha o caminho um pouco antes do fim, não só onde fica o lote */
  function chegaDeBaixo(v) {
    const fim = v.pts[v.pts.length - 1], u = v.vias[v.vias.length - 1]; if (!fim) return false;
    const c = u ? u.c : [[LON, LAT]], longe = metros(fim.c[0], fim.c[1], LON, LAT) * 0.12;
    for (let i = c.length - 1; i > 0; i--) if (metros(c[i][0], c[i][1], fim.c[0], fim.c[1]) > longe) return fim.c[1] > c[i][1];
    return fim.c[1] > c[0][1];
  }
  /* norte: o nome da chegada fica do lado contrário ao que a viagem vem */
  function geojson(v) {
    const f = (g, p) => ({ type: "Feature", geometry: g, properties: p }), out = [], sobe = chegaDeBaixo(v);
    v.apes.forEach((c) => out.push(f({ type: "LineString", coordinates: c }, { k: "ape", t: "", cor: "" })));
    v.vias.forEach((x) => { out.push(f({ type: "LineString", coordinates: x.c }, { k: "via", t: "", cor: x.cor })); out.push(f({ type: "Point", coordinates: meio(x.c) }, { k: "num", t: x.n, cor: x.cor })); });
    v.pts.forEach((x) => out.push(f({ type: "Point", coordinates: x.c }, { k: x.k, t: x.t || "", cor: x.cor || "", norte: (x.k === "fim" ? sobe : x.c[1] > LAT) ? 1 : 0 })));
    return { type: "FeatureCollection", features: out };
  }
  function meio(c) {
    let L = 0; const s = c.slice(1).map((p, i) => { const d = metros(p[0], p[1], c[i][0], c[i][1]); L += d; return d; }); let a = L / 2;
    for (let i = 0; i < s.length; i++) { if (a <= s[i]) { const t = s[i] ? a / s[i] : 0; return [c[i][0] + (c[i + 1][0] - c[i][0]) * t, c[i][1] + (c[i + 1][1] - c[i][1]) * t]; } a -= s[i]; }
    return c[0];
  }
  /* leva o mapa para a vista pedida; não faz nada se ela já está na tela */
  let caixa = null, alvo = null;
  function aplica(ms, pose) {
    if (!mapa || !res || !mapa.getSource("tp-pt")) return;
    const v = vista(); if (v.chave === naTela) return;
    naTela = v.chave; caixa = null; clareiaVizinhos(mapa, true);
    if (v.tipo === "via") {
      const g = v.faz(); lado = lado === "a" ? "b" : "a"; mapa.getSource("tp-v-" + lado).setData(geojson(g));
      /* os nomes da viagem nova escolhem lugar antes dos da antiga, que ainda está se apagando */
      for (const c of ["num", "nome"]) mapa.moveLayer(`tp-${c}-${lado}`, "tp-pontos");
      const c = [LON, LAT, LON, LAT]; for (const p of [...g.vias.flatMap((x) => x.c), ...g.pts.map((x) => x.c)]) { c[0] = Math.min(c[0], p[0]); c[1] = Math.min(c[1], p[1]); c[2] = Math.max(c[2], p[0]); c[3] = Math.max(c[3], p[1]); }
      caixa = c;
    } else if (v.tipo === "alc") { const img = pintaAlcance(); if (img) { ladoAlc = ladoAlc === "a" ? "b" : "a"; mapa.getSource("tp-alc-" + ladoAlc).updateImage(img); } }
    mostra = { pontos: v.tipo === "pontos", via: v.tipo === "via", alc: v.tipo === "alc" };
    opaca();
    clearTimeout(relogioVazio); relogioVazio = setTimeout(() => { if (mapa) for (const l of LADOS) if (!(mostra.via && l === lado)) mapa.getSource("tp-v-" + l).setData(vazio()); }, FADE + 200);
    if (pose) { volta = pose; mapa.easeTo({ ...pose, duration: ms, easing: ritmo(), essential: true }); mapa.once("moveend", () => { volta = null; }); } else enquadraAtual(ms);
    if (v.tipo === "pontos") acomoda(); rotula(atual().ponto);
  }
  /* quadradinhos de ~400 m num canvas, com os cantos arredondados por desfoque e corte do alfa */
  function pintaAlcance() {
    const cel = new Map(), max = atual().alc / 15 - 1;
    for (const q of M.alcance(res.tempo, [30, 45, 60])) {
      if (q.b > max) continue;
      const i = Math.floor(q.x / G), j = Math.floor(q.y / G), k = i + "," + j;
      if (!cel.has(k) || cel.get(k).b > q.b) cel.set(k, { b: q.b, i, j });
    }
    if (!cel.size) return null;
    const L = [...cel.values()], PX = 16, pad = 2;
    const i0 = Math.min(...L.map((c) => c.i)) - pad, i1 = Math.max(...L.map((c) => c.i)) + pad + 1, j0 = Math.min(...L.map((c) => c.j)) - pad, j1 = Math.max(...L.map((c) => c.j)) + pad + 1;
    const nova = () => { const c = document.createElement("canvas"); c.width = (i1 - i0) * PX; c.height = (j1 - j0) * PX; return c; };
    /* uma faixa por vez, cada uma por cima da mais longa, para a divisa entre elas sair nítida */
    const s = nova(), y = s.getContext("2d");
    for (const b of [3, 2, 1]) { if (b > max) continue;
      const a = nova(), x = a.getContext("2d"), d = nova(), z = d.getContext("2d");
      x.fillStyle = corAlc(b); for (const c of L) if (c.b <= b) x.fillRect((c.i - i0) * PX, (j1 - c.j - 1) * PX, PX, PX);
      z.filter = "blur(5px)"; z.drawImage(a, 0, 0);
      const im = z.getImageData(0, 0, d.width, d.height); for (let k = 3; k < im.data.length; k += 4) im.data[k] = im.data[k] < 120 ? 0 : 255;
      z.putImageData(im, 0, 0); y.drawImage(d, 0, 0); }
    return { url: s.toDataURL(), coordinates: [[i0 * G, j1 * G], [i1 * G, j1 * G], [i1 * G, j0 * G], [i0 * G, j0 * G]] };
  }

  /* ---------- etiquetas (HTML por cima do mapa) ---------- */
  const novoMarcador = (cls, dentro, c) => { const e = document.createElement("div"); e.className = cls; e.innerHTML = dentro; return new window.maplibregl.Marker({ element: e, anchor: "center" }).setLngLat(c).addTo(mapa); };
  function some(mk) { if (!mk) return; mk.getElement().classList.add("sai"); setTimeout(() => mk.remove(), 260); }
  /* ponto em destaque: anel, nome, minutos a pé e linhas; liga o mapa e a lista nos dois sentidos */
  /* a cartela abre para o lado contrário ao do lote */
  function rotula(s) {
    const q = mostra.pontos && s != null ? pontos.find((x) => x.s === +s) : null;
    painel.querySelectorAll(".tp-ponto.vendo").forEach((b) => b.classList.remove("vendo"));
    if (q) { const b = painel.querySelector(`.tp-ponto[data-v="${q.s}"]`); if (b) b.classList.add("vendo"); }
    if (perto1) perto1.getElement().classList.toggle("quieto", !!q || !mostra.pontos);
    if ((etiqueta ? etiqueta.s : null) === (q ? q.s : null)) return;
    if (etiqueta) { some(etiqueta.mk); etiqueta = null; }
    if (!q || !mapa) return;
    const f = folga(), pt = mapa.project([q.lon, q.lat]), cx = (f.p.left + f.w - f.p.right) / 2, larg = 236;
    const cls = ["tp-rot", pt.y < f.p.top + 130 || (q.lat < LAT && pt.y < f.h - f.p.bottom - 130) ? "abaixo" : "", pt.x - larg / 2 < f.p.left - 60 ? "dir" : pt.x + larg / 2 > f.w - 12 ? "esq" : ""].join(" ");
    etiqueta = { s: q.s, mk: novoMarcador(cls, `<span class="tp-anel"></span><div class="tp-cartela"><b>${esc(q.nome)}</b><small>${aPe(q.d)} min a pé</small><p>${selos(q.linhas, 8)}</p></div>`, [q.lon, q.lat]) };
  }
  /* "x min a pé" do ponto mais perto: no lado que cobre menos pontos e não encosta no nome do lote */
  function acomoda() {
    if (!perto1 || !alvo) return;
    const k = 512 * Math.pow(2, alvo.z), px = (q) => [((q.lon - alvo.x) / 360) * k, (mercY(q.lat) - alvo.y) * k], p0 = px(pontos[0]), lt = px({ lon: LON, lat: LAT }), acima = pontos[0].lat < LAT;
    const w = 74, h = 22, cx = { cima: [-w / 2, -15 - h], baixo: [-w / 2, 15], direita: [16, -h / 2], esquerda: [-16 - w, -h / 2] }, lote = acima ? [lt[0] - 24, lt[1] - 34, lt[0] + 24, lt[1] + 8] : [lt[0] - 24, lt[1] - 8, lt[0] + 24, lt[1] + 34];
    let m = null;
    for (const c of acima ? ["baixo", "direita", "esquerda", "cima"] : ["cima", "direita", "esquerda", "baixo"]) {
      const a = [p0[0] + cx[c][0], p0[1] + cx[c][1]], b = [a[0] + w, a[1] + h];
      let n = a[0] < lote[2] && b[0] > lote[0] && a[1] < lote[3] && b[1] > lote[1] ? 3 : 0;
      pontos.slice(1).forEach((q) => { const p = px(q); if (p[0] > a[0] - 8 && p[0] < b[0] + 8 && p[1] > a[1] - 8 && p[1] < b[1] + 8) n++; });
      if (!m || n < m.n) m = { n, c }; }
    perto1.getElement().dataset.lado = m.c;
  }
  /* metrô fora do quadro: uma seta discreta na borda, na direção dele */
  function aponta() {
    if (!seta || !mapa) return;
    const m = metroPerto(rede), f = folga(), p = mapa.project([m.lon, m.lat]), a = { l: Math.max(16, f.p.left - 56), t: Math.max(70, f.p.top + 6), r: f.w - 70, b: f.h - Math.max(40, f.p.bottom - 6) };
    const fora = p.x < a.l || p.x > a.r || p.y < a.t || p.y > a.b, cx = (a.l + a.r) / 2, cy = (a.t + a.b) / 2, dx = p.x - cx, dy = p.y - cy;
    /* sempre na borda de cima ou de baixo, para nunca cair em cima do lote */
    const w = seta.offsetWidth, h = seta.offsetHeight, x = cx + (dx / Math.max(1, Math.abs(dy))) * (cy - a.t);
    seta.style.transform = `translate(${Math.round(Math.max(a.l, Math.min(a.r - w, x - w / 2)))}px, ${Math.round(dy > 0 && Math.abs(dy) > Math.abs(dx) ? a.b - h : a.t)}px)`;
    seta.style.setProperty("--giro", Math.atan2(dy, dx) + "rad"); seta.classList.toggle("ve", fora && mostra.pontos);
  }

  /* ---------- câmera ---------- */
  const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const freia = (t) => 1 - Math.pow(1 - t, 3), ritmo = () => (mapa.isMoving() ? freia : suave);   // no meio de um movimento, segue sem parar
  function folga() {
    const m = elMapa.getBoundingClientRect(), f = ficha.getBoundingClientRect(), nav = document.querySelector("nav");
    const p = { top: 40, bottom: 40, left: 32, right: 64 };
    if (elMapa.classList.contains("cheio")) {   // tela cheia: título e botões em cima, cartão e botões embaixo
      return { p: { top: 96, bottom: 70 + (faixa && faixa.classList.contains("ve") ? faixa.offsetHeight : 0), left: 40, right: 72 }, w: m.width, h: m.height };
    }
    p.top = Math.max(p.top, (nav ? nav.getBoundingClientRect().bottom : 0) - m.top + 16, (parseFloat(elMapa.style.getPropertyValue("--faixa-t")) || 0) + 16);
    /* painel ao lado (em qualquer dos dois lados, com qualquer largura): a folga é a parte do mapa que ele cobre, lida na tela */
    if (window.innerWidth >= 900 && f.left < m.right && f.right > m.left && f.top - m.top < m.height * 0.3) {
      if (f.left + f.width / 2 < m.left + m.width / 2) p.left = f.right - m.left + 80;
      else p.right = m.right - f.left + 80;
      p.top = 72; p.bottom = Math.max(72, m.bottom - window.innerHeight + 72);   // os nomes dos pontos passam do ponto
    } else {
      p.left = p.right = 36; p.top = 40;
      p.bottom = Math.max(32, f.top < m.bottom && f.top > m.top ? m.bottom - f.top + 48 : 32);
      if (faixa && faixa.offsetHeight && faixa.classList.contains("ve") && !E.prev) p.bottom += faixa.offsetHeight + 14;
      /* a caixa de busca se apaga nesta aba no celular (transporte.css); se estiver visível, o desenho fica abaixo dela */
      const busca = document.querySelector(".consulta-topo > .caixa-busca"), bb = busca && busca.getBoundingClientRect();
      if (window.innerWidth >= 900 && bb && bb.height && bb.bottom > m.top && bb.bottom < m.bottom) p.top = bb.bottom - m.top + 10;
    }
    /* nunca deixa menos de um terço da caixa para o desenho */
    const ey = (m.height * 0.75) / Math.max(1, p.top + p.bottom); if (ey < 1) { p.top *= ey; p.bottom *= ey; }
    const ex = (m.width * 0.8) / Math.max(1, p.left + p.right); if (ex < 1) { p.left *= ex; p.right *= ex; }
    return { p, w: m.width, h: m.height };
  }
  const mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const latDe = (y) => (360 / Math.PI) * Math.atan(Math.exp((1 - 2 * y) * Math.PI)) - 90;
  /* conta própria, com a folga do mapa zerada: fitBounds somaria a folga que a ficha da lei já deixou na câmera */
  function enquadra([w, s, e, n], maxZoom, ms) {
    if (!mapa) return;
    /* numa viagem sobra mais borda: o nome da chegada passa do ponto */
    const { p, w: W, h: H } = folga(), t = mapa.transform, atual = mapa.getPadding(); if (caixa) { p.right += 34; p.bottom += 26; p.top += 14; }
    if (atual.top || atual.bottom || atual.left || atual.right) mapa.jumpTo({ center: mapa.unproject([t.width / 2, t.height / 2]), padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    const dx = Math.max(1e-7, (e - w) / 360), dy = Math.max(1e-7, mercY(s) - mercY(n));
    const z = Math.max(9.5, Math.min(maxZoom, Math.log2((W - p.left - p.right) / (512 * dx)), Math.log2((H - p.top - p.bottom) / (512 * dy))));
    const k = 512 * Math.pow(2, z), x = (w + e) / 2 - ((p.left - p.right) / 2 / k) * 360, y = (mercY(s) + mercY(n)) / 2 - (p.top - p.bottom) / 2 / k;
    alvo = { z, x: (w + e) / 2, y: (mercY(s) + mercY(n)) / 2 };
    mapa.setMinZoom(9);
    mapa.easeTo({ center: [x, latDe(y)], zoom: z, pitch: 0, bearing: 0, duration: ms == null ? 1100 : ms, easing: ritmo(), essential: true });
  }
  function enquadraAtual(ms) {
    if (!res || !mapa) return;
    if (caixa) return enquadra(caixa, 16, ms);
    const c = [LON, LAT, LON, LAT];
    if (mostra.alc) { for (const q of M.alcance(res.tempo, [atual().alc])) { c[0] = Math.min(c[0], q.x); c[1] = Math.min(c[1], q.y); c[2] = Math.max(c[2], q.x); c[3] = Math.max(c[3], q.y); } return enquadra(c, 15, ms); }
    /* abertura: 5 a 8 min a pé em volta do lote, e sempre o ponto mais perto dentro do quadro */
    const pt = pontoDe(atual().ponto);
    if (pt && elMapa.classList.contains("cheio")) return enquadra([Math.min(LON, pt.lon), Math.min(LAT, pt.lat), Math.max(LON, pt.lon), Math.max(LAT, pt.lat)], 16.8, ms);   // só o lote e o ponto tocado
    const raio = Math.max(raioAberto(), pontos.length ? pontos[0].d * 1.15 : 0, pt ? pt.d * 1.1 : 0);
    const dLat = raio / 110540, dLon = raio / (111320 * Math.cos((LAT * Math.PI) / 180));
    const q = [LON - dLon, LAT - dLat, LON + dLon, LAT + dLat], L = window.gabCaixaLote && window.gabCaixaLote();
    enquadra(L ? [Math.min(q[0], L[0]), Math.min(q[1], L[1]), Math.max(q[2], L[2]), Math.max(q[3], L[3])] : q, 16.5, ms);
  }

  function ouve(alvo, ...a) { alvo.on ? alvo.on(...a) : alvo.addEventListener(...a); ligado.push(() => (alvo.off ? alvo.off(...a) : alvo.removeEventListener(...a))); }
  /* espera o mapa existir e parar (a chegada da página e a troca de aba também mexem na câmera) */
  function ligaMapa(v, R, anterior, desde) {
    if (v !== vez || !ativa) return;
    const m = window.GabaritoMapa;
    const espera = anterior === "mercado" || anterior === "levar" ? 1300 : 0;   // o palco termina de devolver a câmera
    if (!m || window.gabTrocando || document.documentElement.classList.contains("chegando") || elMapa.classList.contains("voando") || document.getElementById("overlay-mapa") || Date.now() - desde < espera || (m.isMoving() && Date.now() - desde < 9000)) {
      if (Date.now() - desde < 45000) relogio = setTimeout(() => ligaMapa(v, R, anterior, desde), 250);
      return;
    }
    try {
      mapa = m;
      if ((anterior === "lei" || anterior === "inicio") && !m.isMoving()) {
        const c = m.getCenter();
        window.GabaritoPertoPose = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { ...m.getPadding() }, minZoom: m.getMinZoom() };
      }
      if (!window.GabaritoPertoPose && !m.isMoving()) {   // veio de Mercado, Estudos ou Baixar: a câmera já voltou para a da lei
        const c = m.getCenter();
        window.GabaritoPertoPose = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { ...m.getPadding() }, minZoom: m.getMinZoom() };
      }
      if (minAntes == null) minAntes = window.GabaritoPertoPose ? window.GabaritoPertoPose.minZoom : m.getMinZoom();
      gestosAntes = {};
      const toque = window.matchMedia("(pointer: coarse)").matches;
      for (const g of GESTOS) if (m[g]) { gestosAntes[g] = m[g].isEnabled(); if (!(toque && g === "dragPan")) m[g].enable(); }
      camadas();
      /* ponto mais perto ao norte do lote: o "Lote" vai para baixo, para um não cobrir o outro */
      const p0 = pontos[0], abaixo = !!p0 && p0.lat >= LAT;
      const el = document.createElement("div"); el.className = "tp-lote" + (abaixo ? " abaixo" : ""); el.innerHTML = "<span>Lote</span>";
      marcador = new window.maplibregl.Marker({ element: el, anchor: abaixo ? "top" : "bottom" }).setLngLat([LON, LAT]).addTo(m);
      if (p0) perto1 = novoMarcador("tp-perto quieto", `<span>${aPe(p0.d)} min a pé</span>`, [p0.lon, p0.lat]);
      const mt = metroPerto(R);
      if (mt) { seta = document.createElement("div"); seta.className = "tp-seta"; seta.innerHTML = `<b>Metrô ${esc(mt.n)}</b> ${mt.d <= 2500 ? aPe(mt.d) + " min a pé" : fmtD(mt.d)}<i aria-hidden="true"></i>`; elMapa.appendChild(seta); }
      faixa = document.createElement("div"); faixa.className = "tp-faixa"; faixa.innerHTML = `<button type="button" data-faixa="volta" aria-label="Voltar aos detalhes na ficha"></button><button type="button" data-faixa="fecha" aria-label="Fechar e mostrar os pontos"><span aria-hidden="true"></span></button>`;
      faixa.style.setProperty("--pe", Math.max(8, elMapa.getBoundingClientRect().bottom - ficha.getBoundingClientRect().top + 26) + "px"); elMapa.appendChild(faixa);
      faixa.addEventListener("click", (ev) => { const b = ev.target.closest("[data-faixa]"); if (!b) return;
        if (elMapa.classList.contains("cheio") && window.GabMapa) { window.GabMapa.fechar(); if (b.dataset.faixa === "fecha") solta(); return; }
        if (b.dataset.faixa === "fecha") return solta();
        const x = painel.querySelector('[data-tp="dest"][aria-pressed="true"], [data-tp="linha"][aria-pressed="true"], [data-tp="metro"][aria-pressed="true"], [data-tp="alc"][aria-pressed="true"]'); if (x) x.scrollIntoView({ block: "center", behavior: "smooth" }); });
      marca();
      /* entrou ou saiu da tela cheia: reenquadra o que está escolhido e, lá, deixa só o ponto tocado */
      let eraCheio = elMapa.classList.contains("cheio"), relogioCheio = 0;
      const deCheio = new MutationObserver(() => {
        const cheio = elMapa.classList.contains("cheio"); if (cheio === eraCheio) return; eraCheio = cheio;
        const so = cheio && window.innerWidth < 900 && E.ponto != null && vista().tipo === "pontos" ? ["==", ["get", "s"], E.ponto] : null;
        for (const id of ["tp-pontos", "tp-pontos-nome"]) if (m.getLayer(id)) m.setFilter(id, so);
        if (perto1) perto1.getElement().style.display = so ? "none" : "";
        clearTimeout(relogioCheio); relogioCheio = setTimeout(() => { if (ativa && mapa) { m.resize(); enquadraAtual(700); } }, 350);
      });
      deCheio.observe(elMapa, { attributes: true, attributeFilter: ["class"] });
      ligado.push(() => { deCheio.disconnect(); clearTimeout(relogioCheio); for (const id of ["tp-pontos", "tp-pontos-nome"]) if (m.getLayer(id)) m.setFilter(id, null); });
      let sobre = null;
      ouve(m, "mousemove", "tp-pontos-alvo", (ev) => { if (!mostra.pontos) return; let b = null, dm = 1e9;
        for (const f of ev.features || []) { const p = m.project(f.geometry.coordinates), d = Math.hypot(p.x - ev.point.x, p.y - ev.point.y); if (d < dm) { dm = d; b = f.properties.s; } }
        if (b < 0) b = null; m.getCanvas().style.cursor = b != null ? "pointer" : ""; if (b !== sobre) { sobre = b; rotula(b != null ? b : E.ponto); } });
      ouve(m, "mouseleave", "tp-pontos-alvo", () => { m.getCanvas().style.cursor = ""; sobre = null; rotula(E.ponto); });
      ouve(m, "click", (ev) => { if (!mostra.pontos) return; let b = null, dm = 1e9;
        for (const f of m.queryRenderedFeatures([[ev.point.x - 6, ev.point.y - 6], [ev.point.x + 6, ev.point.y + 6]], { layers: ["tp-pontos-alvo"] })) { const p = m.project(f.geometry.coordinates), d = Math.hypot(p.x - ev.point.x, p.y - ev.point.y); if (d < dm && f.properties.s >= 0) { dm = d; b = f.properties.s; } }
        const antes = E.ponto; E.ponto = b === E.ponto ? null : b; pontoMudou(antes); marca(); rotula(E.ponto); });
      ouve(m, "move", aponta); ouve(m, "dragstart", () => { poseAntes = null; });
      ouve(document, "gabarito-tema", () => setTimeout(() => { cor(); marca(); if (mostra.alc) { const img = pintaAlcance(); if (img) { ladoAlc = ladoAlc === "a" ? "b" : "a"; mapa.getSource("tp-alc-" + ladoAlc).updateImage(img); opaca(); } } }, 0));
      ouve(window, "resize", () => { clearTimeout(relogioRedim); relogioRedim = setTimeout(() => { if (ativa && window.innerWidth !== largura) { largura = window.innerWidth; enquadraAtual(400); } }, 300); });
      setTimeout(() => { if (ativa && v === vez) { aplica(1100); aponta(); } }, 60);   // um quadro depois, para tudo entrar por transparência
      /* abrindo a página direto nesta aba, a chegada do mapa ainda mexe na câmera depois: reenquadra uma vez */
      clearTimeout(relogio); relogio = setTimeout(() => { if (ativa && v === vez && !E.prev && !poseAntes) enquadraAtual(900); }, 3200);
    } catch (e) { console.warn("transporte: mapa", e); }
  }

  /* ---------- mouse, teclado e toque ---------- */
  const SO = { dest: null, sel: null, metro: false, alc: 0 };
  const espia = (b) => { const a = b && b.dataset.tp; return a === "dest" ? { ...SO, dest: +b.dataset.v } : a === "metro" ? { ...SO, metro: true } : a === "linha" ? { ...SO, sel: +b.dataset.v } : a === "alc" && +b.dataset.v ? { ...SO, alc: +b.dataset.v } : a === "ponto" ? { ...SO, ponto: +b.dataset.v } : null; };
  /* desfaz a escolha e volta para os pontos */
  function solta() { clearTimeout(relogioPrev); E.prev = null; poseAntes = null; Object.assign(E, SO); marca(); aplica(900); rotula(E.ponto); }
  /* espiada: um instante parado em cima já mostra a viagem no mapa; ao sair, volta para o que estava, na mesma câmera */
  function olha(b) {
    clearTimeout(relogioPrev); const nova = espia(b); if (nova && calado === b) return;
    relogioPrev = setTimeout(() => { if (!ativa || !mapa) return;
      if (nova) { if (!E.prev) { const c = mapa.getCenter(); poseAntes = mapa.isMoving() ? volta : { center: [c.lng, c.lat], zoom: mapa.getZoom() }; } E.prev = nova; aplica(700); rotula(nova.ponto); }
      else if (E.prev) { E.prev = null; const p = poseAntes; poseAntes = null; aplica(700, p); rotula(E.ponto); } else rotula(E.ponto); }, nova ? 120 : 220);
  }
  /* ao abrir a aba, um botão pode nascer debaixo do mouse parado: a espiada só vale depois que ele se mexe */
  let mexeu = false;
  painel.addEventListener("pointermove", (ev) => { if (mexeu || ev.pointerType !== "mouse" || !(ev.movementX || ev.movementY)) return; mexeu = true; const b = ev.target.closest("[data-tp]"); if (b) { olha(b); if (b.dataset.tp === "ponto") rotula(b.dataset.v); } });
  painel.addEventListener("pointerover", (ev) => { if (ev.pointerType !== "mouse" || !mexeu) return;
    const b = ev.target.closest("[data-tp]"), de = ev.relatedTarget && ev.relatedTarget.closest ? ev.relatedTarget.closest("[data-tp]") : null; if (b === de) return;
    if (calado && calado !== b) calado = null;
    olha(b); if (b && b.dataset.tp === "ponto") rotula(b.dataset.v); else if (de && de.dataset.tp === "ponto" && !E.prev) rotula(E.ponto); });
  painel.addEventListener("pointerleave", () => { calado = null; olha(null); rotula(E.ponto); });
  painel.addEventListener("focusin", (ev) => { const b = ev.target.closest("[data-tp]"); if (!b || !b.matches(":focus-visible")) return; olha(b); if (b.dataset.tp === "ponto") rotula(b.dataset.v); });
  painel.addEventListener("focusout", (ev) => { if (!painel.contains(ev.relatedTarget)) { calado = null; olha(null); rotula(E.ponto); } });
  ficha.addEventListener("keydown", (ev) => { if (ev.key !== "Escape" || !ativa || !res) return;
    if (ev.target.classList && ev.target.classList.contains("tp-busca") && ev.target.value) return;   // o primeiro Esc limpa a busca
    if (vista().tipo !== "pontos" || E.ponto != null) { calado = ev.target.closest("[data-tp]"); const antes = E.ponto; E.ponto = null; pontoMudou(antes); solta(); } });
  painel.addEventListener("input", (ev) => { if (!ev.target.classList.contains("tp-busca")) return; E.busca = ev.target.value; E.mais = false; refazLista(); });
  painel.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-tp]"); if (!b || !res) return;
    const a = b.dataset.tp, v = b.dataset.v;
    if (a === "todas") { E.todas = !E.todas; b.setAttribute("aria-expanded", E.todas); painel.querySelector('[data-dobra="l"]').classList.toggle("aberta", E.todas); if (!E.todas && E.sel != null) { E.sel = null; marca(); aplica(900); } return; }
    if (a === "per") { if (E.per === v) return; E.per = v; calcula(rede); ["p", "d", "m"].forEach(refaz); refazLista(); marca(); aplica(900); return; }
    if (a === "grupo") { E.grupo = v; E.busca = ""; E.mais = false; const i = painel.querySelector(".tp-busca"); if (i) i.value = ""; refazLista(); return; }
    if (a === "mais") { E.mais = !E.mais; b.setAttribute("aria-expanded", E.mais); painel.querySelector('[data-dobra="mais"]').classList.toggle("aberta", E.mais); return; }
    clearTimeout(relogioPrev); E.prev = null; poseAntes = null; calado = null;
    const era = { dest: E.dest, sel: E.sel, metro: E.metro, alc: E.alc, ponto: E.ponto }; Object.assign(E, SO);
    if (a === "dest") { E.dest = era.dest === +v ? null : +v; if (E.dest == null) calado = b; }
    else if (a === "linha") { E.sel = era.sel === +v ? null : +v; if (E.sel == null) calado = b; }
    else if (a === "metro") { E.metro = !era.metro; if (!E.metro) calado = b; }
    else if (a === "alc") { E.alc = +v; if (!E.alc) calado = b; }
    else if (a === "ponto") { E.ponto = era.ponto === +v ? null : +v; if (E.ponto == null) calado = b; pontoMudou(era.ponto); }
    marca(); aplica(900); rotula(E.ponto);
    if (window.innerWidth < 900 && (vista().tipo !== "pontos" || E.ponto != null) && (a === "dest" || a === "linha" || a === "metro" || a === "alc" || a === "ponto")) mostraMapa();
    else if (a === "dest" && E.dest != null) setTimeout(() => { const p = painel.querySelector('[data-dobra="r"].aberta'); if (p && ativa) p.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 600);
  });
  /* ---------- "ir até": o endereço vai para a mesma busca do site (/consulta/local); nome de lugar, para as listas do "Por perto" ---------- */
  async function pelaRua(texto) {
    const corpo = new FormData(); corpo.append("modo", "endereco"); corpo.append("endereco", texto);
    const r = await fetch("/consulta/local", { method: "POST", body: corpo });
    if (r.status === 429) throw new Error("muitas");
    if (!r.ok) throw new Error("rede");
    const j = await r.json(); return j.ok ? { n: texto, lon: j.lon, lat: j.lat } : null;
  }
  /* só vale se o nome apontar para um lugar só (ou vários colados) */
  async function peloNome(texto) {
    const palavras = semAcento(texto).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(de|da|do|das|dos)$/.test(w));
    if (!palavras.join("") || palavras.join("").length < 4) return null;
    const achados = [];
    for (const arq of ["poi.json", "osm.json"]) {
      const P = await fetch("/static/perto/" + arq).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!P) continue;
      for (let k = 0; k < P.n.length; k++) { const n = semAcento(P.n[k]).split(/[^a-z0-9]+/);
        if (palavras.every((w) => n.includes(w))) achados.push({ n: P.n[k], lon: P.x0 + P.x[k] / 1e5, lat: P.y0 + P.y[k] / 1e5 }); }
    }
    if (!achados.length) return null;
    const iguais = achados.filter((b) => semAcento(b.n).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(de|da|do|das|dos)$/.test(w)).join(" ") === palavras.join(" "));
    if (iguais.length) achados.splice(0, achados.length, ...iguais);
    const a = achados[0]; return achados.every((b) => metros(a.lon, a.lat, b.lon, b.lat) < 300) ? a : "varios";
  }
  let vezIr = 0;
  painel.addEventListener("submit", async (ev) => {
    if (!ev.target.classList.contains("tp-ir")) return;
    ev.preventDefault();
    const form = ev.target, campo = form.querySelector("input"), aviso = form.querySelector(".tp-ir-aviso"), texto = campo.value.trim(), v = ++vezIr;
    if (!texto || !res) return;
    aviso.textContent = "Procurando…";
    let lugar = null, falha = "";
    try {
      lugar = await pelaRua(texto);
      if (!lugar) lugar = await peloNome(texto);
      if (lugar === "varios") { lugar = null; falha = "há mais de um lugar com esse nome. Escreva a rua e o número."; }
      else if (!lugar) falha = "não achei esse lugar em Belo Horizonte. Tente rua e número.";
    } catch (e) { falha = e.message === "muitas" ? "muitas buscas seguidas. Espere um minuto." : "a busca não respondeu. Tente de novo."; }
    if (v !== vezIr || !form.isConnected) return;
    const antes = E.dest != null && res.destinos[E.dest] && res.destinos[E.dest].k !== "meu" ? E.dest : null;
    E.meu = lugar; calcula(rede); E.prev = null; Object.assign(E, SO);
    const d = lugar ? res.destinos[iMeu()] : null;
    if (d && temCaminho(d)) E.dest = iMeu(); else E.dest = antes;
    aviso.textContent = lugar ? (semAcento(lugar.n) === semAcento(texto) ? (/\d/.test(texto) ? "" : "Sem o número, o ponto na rua é aproximado.") : "Achei: " + lugar.n + ".") : NV + ": " + falha;
    refaz("m"); marca(); aplica(900); campo.blur();
    if (window.innerWidth < 900 && d && E.dest === iMeu()) mostraMapa();
  });
  /* celular: o mapa fica acima da ficha; se ele saiu da tela, volta para a vista */
  function mostraMapa() {
    const titulo = E.dest != null ? "Quanto tempo leva" : E.alc ? "Até onde dá para chegar" : E.metro ? "Metrô mais perto" : E.sel != null ? "Linha perto do lote" : "Ponto perto do lote";
    if (window.gabNoMapa && window.gabNoMapa(titulo)) return;
    const r = elMapa.getBoundingClientRect(), nav = document.querySelector("nav"), topo = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;
    if (r.bottom - topo < r.height * 0.55) window.scrollTo({ top: window.scrollY + r.top - topo, behavior: "smooth" });
  }

  /* ---------- entrar e sair ---------- */
  async function entra(anterior) {
    ativa = true; mexeu = false; const v = ++vez;
    if (!res) painel.innerHTML = `<p class="tp-espera" role="status">Calculando o transporte…</p>`;
    try {
      if (!isFinite(LON) || !isFinite(LAT)) throw new Error("sem coordenadas");
      const R = await M.carrega();
      if (!res || !hosp) hosp = await hospitalPerto();
      if (v !== vez) return;
      calcula(R); painel.innerHTML = html(); painel.firstElementChild.classList.add("tp-entra"); ligaMapa(v, R, anterior, Date.now());
    } catch (e) {
      console.warn("transporte", e);
      if (v === vez) painel.innerHTML = `<p class="tp-espera">${NV}: os dados de transporte não carregaram. Toque em outra aba e volte para tentar de novo.</p>`;
    }
  }
  /* as camadas se apagam em 0,4 s e só então saem do mapa */
  let apagando = null;
  function limpa() {
    if (!apagando) return;
    const a = apagando; apagando = null; clearTimeout(a.t); a.html.forEach((x) => x.remove());
    try {
      CAMADAS.forEach((id) => { if (a.m.getLayer(id)) a.m.removeLayer(id); });
      FONTES.forEach((id) => { if (a.m.getSource(id)) a.m.removeSource(id); });
    } catch (e) { console.warn("transporte: saída", e); }
  }
  function apaga(m, html) {
    limpa();
    const OPACIDADES = { line: ["line-opacity"], raster: ["raster-opacity"], symbol: ["text-opacity", "icon-opacity"], circle: ["circle-opacity", "circle-stroke-opacity"] };
    html.forEach((x) => { const e = x.getElement ? x.getElement() : x; e.style.transition = "opacity .4s ease"; e.style.opacity = "0"; });
    try {
      CAMADAS.forEach((id) => { const c = m.getLayer(id); if (c) for (const p of OPACIDADES[c.type] || []) { m.setPaintProperty(id, p + "-transition", { duration: 400 }); m.setPaintProperty(id, p, 0); } });
    } catch (e) { console.warn("transporte: saída", e); }
    apagando = { m, html, t: setTimeout(limpa, 430) };
  }
  function sai(nova) {
    ativa = false; vez++; clearTimeout(relogio); clearTimeout(relogioRedim); clearTimeout(relogioPrev); clearTimeout(relogioVazio);
    Object.assign(E, SO, { ponto: null, prev: null, grupo: "", busca: "", mais: false, todas: false }); poseAntes = null; volta = null; alvo = null; calado = null; naTela = ""; caixa = null;
    ligado.forEach((f) => f()); ligado = []; elMapa.classList.remove("tp-so-pontos");
    const html = [marcador, perto1, etiqueta && etiqueta.mk, seta, faixa].filter(Boolean); marcador = perto1 = etiqueta = seta = faixa = null;
    const m = mapa; mapa = null; if (!m) { html.forEach((x) => x.remove()); return; }
    apaga(m, html);
    try {
      m.getCanvas().style.cursor = ""; setTimeout(() => { if (!ativa) clareiaVizinhos(m, false); }, 950);
      for (const g in gestosAntes) if (!gestosAntes[g]) m[g].disable();
      const q = window.GabaritoPertoPose, min = minAntes;
      /* o limite de zoom só volta quando a câmera já está dentro dele, para não dar um salto */
      const limite = () => { if (!ativa && min != null && m.getZoom() >= min - 0.01) m.setMinZoom(min); };
      if ((nova === "lei" || nova === "inicio") && q) {
        m.once("moveend", limite);
        m.easeTo({ center: q.center, zoom: q.zoom, pitch: q.pitch, bearing: q.bearing, padding: q.padding, duration: 900, easing: suave, essential: true });
      } else {
        limite();
        if (q && nova !== "entorno") window.gabPoseLei = q;   // Mercado, Estudos e Baixar voltam para a câmera da lei, não para a daqui
      }
    } catch (e) { console.warn("transporte: saída", e); }
    minAntes = null;
  }
  function confere() {
    const aba = ficha.getAttribute("data-aba") || "lei", anterior = abaAntes; abaAntes = aba;
    if (aba === "transporte" && !ativa) entra(anterior);
    else if (aba !== "transporte" && ativa) sai(aba);
  }
  /* os dados (1 MB) vêm quando o mouse, o dedo ou o teclado chegam na aba, não só no clique */
  document.querySelectorAll('[data-aba="transporte"], [data-ir-aba="transporte"]').forEach((b) => {
    ["pointerenter", "pointerdown", "focus"].forEach((ev) => b.addEventListener(ev, () => { M.carrega().catch(() => {}); }));
  });
  new MutationObserver(confere).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  confere();
})();
