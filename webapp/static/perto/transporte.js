/* Cópia de dados-bh/site/js/transporte.js (Gabarito Radar). A interface vem depois, na segunda parte deste arquivo. */
/* Motor de TRANSPORTE PÚBLICO do Radar: dado um ponto (o lote), diz quais linhas passam perto, com que frequência, quanto tempo leva
   até alguns destinos (Centro, polos regionais, hospital) e que área se alcança em 30/45/60 minutos.

   Dados: site/data/transporte.json (GTFS da PBH/BHTRANS, dia útil) e site/data/metro.json (Linha 1; tempos modelados, ver docs/ESTUDO_TRANSPORTE.md).
   Método (simplificação deliberada do tipo "RAPTOR"): a pé até as paradas num raio de ~10 min, espera média = metade do intervalo entre ônibus,
   viagem pelo horário programado (mediana dos horários do GTFS) e até UMA baldeação (a pé até 150 m + 2 min + nova espera).
   NÃO considera trânsito, atrasos nem lotação: é o horário programado, em dia normal. A pé: linha reta x 1,25 a 80 m/min. */
(() => {
  "use strict";
  const PASSO = 80, TORTO = 1.25, RAIO_PARADA = 640, RAIO_BALDEACAO = 150, PENAL = 2, LIMITE = 75;
  const aPe = (d) => (d * TORTO) / PASSO;
  const dist = (ax, ay, bx, by) => Math.hypot((ax - bx) * 111320 * Math.cos((ay * Math.PI) / 180), (ay - by) * 110540);
  let rede = null, promessa = null;

  async function monta() {
    const [T, M] = await Promise.all([fetch("/static/perto/transporte.json").then(okJson), fetch("/static/perto/metro.json").then(okJson).catch(() => null)]);
    const n0 = T.px.length, lon = T.px.map((v) => T.x0 + v / 1e5), lat = T.py.map((v) => T.y0 + v / 1e5);
    const rotas = T.rotas.map((r) => ({ ...r, tipo: "onibus" })), padroes = T.padroes.map((p) => ({ ...p }));
    const nomeParada = new Map(), pf = [...T.pf], pm = [...T.pm];
    if (M) {                                              // metrô entra na mesma rede: estações viram paradas e a linha vira dois itinerários
      const base = lon.length, ri = rotas.length; rotas.push({ n: "Metrô", l: "Linha 1 (Eldorado–Vilarinho)", c: "b91c1c", a: 0, tipo: "metro" });
      M.est.forEach((e, i) => { lon.push(M.x0 + e.x / 1e5); lat.push(M.y0 + e.y / 1e5); pf.push(80); pm.push(40); nomeParada.set(base + i, e.n); });
      const s = M.est.map((_, i) => base + i), t = M.est.map((e) => Math.round(e.t * 10)), tot = t[t.length - 1];
      padroes.push({ r: ri, d: 0, s, t, fp: Math.round(600 / M.pico_min), fo: Math.round(600 / M.fora_min), n: 0 });
      padroes.push({ r: ri, d: 1, s: [...s].reverse(), t: t.map((v) => tot - v).reverse(), fp: Math.round(600 / M.pico_min), fo: Math.round(600 / M.fora_min), n: 0 });
      T.tracado[ri] = [M.est.flatMap((e) => [e.x, e.y])]; T.metroX0 = M.x0; T.metroY0 = M.y0;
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

  /* de um ponto para todas as paradas: tempo mínimo (min) com até uma baldeação; per = "p" (pico) ou "m" (meio do dia) */
  function propaga(x, y, per) {
    const R = rede, N = R.N, tempo = new Float32Array(N).fill(Infinity), leg = new Array(N), freq = (p) => (per === "p" ? p.fp : p.fo) / 10;
    const embarca = (s, t0, base, rodada) => {
      for (const [pi, pos] of R.porParada[s]) { const p = R.padroes[pi], f = freq(p); if (!f) continue;
        const espera = Math.min(30, 30 / f), t = p.t;
        for (let j = pos + 1; j < p.s.length; j++) { const tt = t0 + espera + (t[j] - t[pos]) / 10, q = p.s[j];
          if (tt < tempo[q]) { tempo[q] = tt; leg[q] = { r: p.r, de: s, rodada, antes: base }; } } }
    };
    for (const [s, d] of R.perto(x, y, RAIO_PARADA)) embarca(s, aPe(d), null, 1);
    const r1 = []; for (let i = 0; i < N; i++) if (tempo[i] < LIMITE) r1.push([i, tempo[i], leg[i]]);
    for (const [q, A, l1] of r1) for (const [q2, d2] of R.perto(R.lon[q], R.lat[q], RAIO_BALDEACAO)) {
      const t0 = A + aPe(d2) + PENAL; if (t0 >= LIMITE) continue;
      embarca2(q2, t0, { r: l1.r, de: l1.de, ate: q });
    }
    function embarca2(s, t0, base) {
      for (const [pi, pos] of R.porParada[s]) { const p = R.padroes[pi], f = freq(p); if (!f) continue; const espera = Math.min(30, 30 / f), t = p.t;
        for (let j = pos + 1; j < p.s.length; j++) { const tt = t0 + espera + (t[j] - t[pos]) / 10, q = p.s[j];
          if (tt < tempo[q]) { tempo[q] = tt; leg[q] = { r: p.r, de: s, rodada: 2, antes: base }; } } }
    }
    return { tempo, leg };
  }
  const nomeRota = (r) => (r.tipo === "metro" ? "Metrô" : r.n);

  function analisa(lon, lat, per = "p", hospital = null) {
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
    centros.forEach((h) => alvo.push(h)); reg.forEach((h) => alvo.push(h)); if (hospital) alvo.push({ ...hospital, k: "hospital" });
    const destinos = alvo.map((h) => { let melhor = Infinity, q = -1;
      for (const [s, d] of R.perto(h.lon, h.lat, 450)) { const tt = tempo[s] + aPe(d); if (tt < melhor) { melhor = tt; q = s; } }
      const l2 = q >= 0 ? leg[q] : null, esquema = [], viaR = [];
      if (l2) { if (l2.rodada === 2) { esquema.push(nomeRota(R.rotas[l2.antes.r]), nomeRota(R.rotas[l2.r])); viaR.push(l2.antes.r, l2.r); } else { esquema.push(nomeRota(R.rotas[l2.r])); viaR.push(l2.r); } }
      return { n: h.n, k: h.k, lon: h.lon, lat: h.lat, d: Math.round(dh(h)), min: isFinite(melhor) ? Math.round(melhor) : null, via: esquema, viaR, baldeacao: l2 ? l2.rodada === 2 : false }; });
    return { linhas, parada: par, destinos, tempo };
  }

  /* pontos alcançáveis em até T minutos (para o mapa de alcance) */
  function alcance(tempo, limites = [30, 45, 60]) {
    const R = rede, out = []; for (let i = 0; i < R.N; i++) { const t = tempo[i]; if (t > limites[limites.length - 1]) continue;
      out.push({ x: R.lon[i], y: R.lat[i], b: t <= limites[0] ? 1 : t <= limites[1] ? 2 : 3 }); } return out;
  }
  /* traçado (GeoJSON) das rotas pedidas */
  function tracado(idxRotas) {
    const R = rede, f = [];
    for (const r of idxRotas) for (const flat of R.T.tracado[r] || []) { const c = [], x0 = r === R.rotas.findIndex((q) => q.tipo === "metro") ? R.T.metroX0 : R.T.x0, y0 = r === R.rotas.findIndex((q) => q.tipo === "metro") ? R.T.metroY0 : R.T.y0;
      for (let k = 0; k < flat.length; k += 2) c.push([x0 + flat[k] / 1e5, y0 + flat[k + 1] / 1e5]);
      f.push({ type: "Feature", geometry: { type: "LineString", coordinates: c }, properties: { r, n: nomeRota(R.rotas[r]), metro: R.rotas[r].tipo === "metro" ? 1 : 0 } }); }
    return { type: "FeatureCollection", features: f };
  }
  globalThis.TransporteMotor = { carrega, analisa, alcance, tracado, info: () => rede && { feed: rede.feed, fonte: rede.T.fonte, metro: rede.M && rede.M.fonte } };
})();

/* ================= Aba Transporte da ficha ================= */
(() => {
  "use strict";
  if (typeof document === "undefined") return;
  const ficha = document.querySelector(".ficha"), elMapa = document.getElementById("mapa-lote");
  const painel = ficha && ficha.querySelector(".aba-transporte");
  if (!painel || !elMapa) return;
  const M = globalThis.TransporteMotor;
  const LON = parseFloat(elMapa.dataset.lon), LAT = parseFloat(elMapa.dataset.lat);
  const NV = "Não verificado", PADRAO = 6;
  /* sem verde (o site não usa) e sem o vermelho do metrô */
  const PALETA = ["#1d4ed8", "#c2410c", "#7e22ce", "#0891b2", "#be185d", "#854d0e", "#4338ca", "#d97706", "#0369a1", "#a21caf", "#57534e", "#e11d48"];
  const COR_METRO = "#b91c1c", COR_ALC = { 1: "#8f2f1f", 2: "#d0664e", 3: "#efb5a3" }, G = 0.0036;
  const CAMADAS = ["tp-alcance", "tp-linhas-base", "tp-linhas", "tp-sel", "tp-rotulos", "tp-pontos", "tp-nomes"];
  const FONTES = ["tp-alc", "tp-rotas", "tp-pt"], GESTOS = ["dragPan", "scrollZoom", "touchZoomRotate", "doubleClickZoom"];

  const E = { per: "p", sel: null, dest: null, todas: false, linhas: true, alc: 0 };
  let ativa = false, vez = 0, res = null, hosp = null, cores = new Map(), abaAntes = ficha.getAttribute("data-aba") || "lei";
  let surgindo = false;
  let mapa = null, marcador = null, gestosAntes = null, minAntes = null, relogio = 0, relogioRedim = 0, ligado = [];

  const escuro = () => document.documentElement.getAttribute("data-tema") === "escuro";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const metros = (ax, ay, bx, by) => Math.hypot((ax - bx) * 111320 * Math.cos((ay * Math.PI) / 180), (ay - by) * 110540);
  const fmtD = (d) => (d < 950 ? Math.round(d / 10) * 10 + " m" : (d / 1000).toFixed(1).replace(".", ",") + " km");
  const aPe = (d) => Math.max(1, Math.round((d * 1.25) / 80));
  const num = (f) => (f >= 9.5 ? String(Math.round(f)) : String(Math.round(f * 10) / 10).replace(".", ","));
  const intervalo = (f) => (!f ? "sem saída neste horário" : f < 1 ? "menos de 1 por hora" : "um a cada " + Math.round(60 / f) + " min, mais ou menos");
  const horario = () => (E.per === "p" ? "no pico da manhã" : "no meio do dia");
  const corLinha = (r) => cores.get(r) || COR_METRO;

  /* ---------- dados ---------- */
  async function hospitalPerto() {
    try {
      const r = await fetch("/static/perto/poi.json"); if (!r.ok) return null;
      const P = await r.json(); let melhor = null, dm = Infinity;
      if (!P || !Array.isArray(P.c) || !Array.isArray(P.cats)) return null;
      for (let k = 0; k < P.c.length; k++) {
        if (P.cats[P.c[k]] !== "saude" || !/hosp|santa casa|maternidade/i.test(P.n[k] || "") || /veterin/i.test(P.n[k])) continue;
        const x = P.x0 + P.x[k] / 1e5, y = P.y0 + P.y[k] / 1e5, d = metros(x, y, LON, LAT);
        if (d < dm) { dm = d; melhor = { n: P.n[k], lon: x, lat: y }; }
      }
      return melhor;
    } catch (e) { return null; }
  }
  function calcula(R) {
    res = M.analisa(LON, LAT, E.per, hosp);
    for (const l of res.linhas) if (l.tipo !== "metro" && !cores.has(l.r)) cores.set(l.r, PALETA[cores.size % PALETA.length]);
    const perto = new Set(R.perto(LON, LAT, 380).map((x) => x[0]));
    /* polos que não são o próprio entorno do lote */
    const hubs = R.hubs.map((h) => ({ n: h.n.replace(" (Praça Sete)", ""), s: new Set(R.perto(h.lon, h.lat, 450).map((x) => x[0])) })).filter((h) => ![...h.s].some((s) => perto.has(s)));
    res.linhas.forEach((l) => { l.vaiPara = vaiPara(R, l.r, perto, hubs); });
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

  /* ---------- painel ---------- */
  const secao = (n, titulo, fonte, corpo) => `<section class="fsec tp-sec"><header class="fsec-cab"><span class="num">0${n}</span><h3>${titulo}</h3><span class="fonte mono">${fonte}</span></header>${corpo}</section>`;
  const botao = (acao, v, ativo, texto) => `<button type="button" data-tp="${acao}" data-v="${v}" aria-pressed="${ativo}">${texto}</button>`;

  function html(R) {
    const p = res.parada, mt = metroPerto(R), onibus = res.linhas.filter((l) => l.tipo !== "metro").length, temMetro = res.linhas.length > onibus;
    const resumo = `
      <div class="tp-seg" role="group" aria-label="Horário">${botao("per", "p", E.per === "p", "Pico <small>6h às 9h</small>")}${botao("per", "m", E.per === "m", "Meio do dia <small>10h às 15h</small>")}</div>
      <dl class="tp-nums">
        <div><dt>Parada mais perto</dt><dd>${p ? `<b>${aPe(p.d)} min</b> a pé<small>${fmtD(p.d)}</small>` : `<b>Nenhuma</b><small>a menos de 640 m</small>`}</dd></div>
        <div><dt>Ônibus nessa parada</dt><dd>${p && !p.nome ? `<b>${num(p.f)}</b> por hora<small>${horario()}</small>` : p ? `<b>${esc(p.nome)}</b><small>estação de metrô</small>` : `<b>${NV}</b>`}</dd></div>
        <div><dt>Linhas perto</dt><dd><b>${onibus}</b> de ônibus${temMetro ? " + metrô" : ""}<small>paradas a até 380 m</small></dd></div>
        <div><dt>Metrô mais perto</dt><dd>${mt ? `<b>${esc(mt.n)}</b><small>${fmtD(mt.d)}${mt.d <= 2000 ? ", " + aPe(mt.d) + " min a pé" : " em linha reta"}</small>` : `<b>${NV}</b>`}</dd></div>
      </dl>`;
    const mostra = E.todas ? res.linhas : res.linhas.slice(0, PADRAO);
    const linhas = res.linhas.length ? `
      <p class="tp-dica">Toque numa linha para ver o caminho inteiro dela no mapa.</p>
      <ul class="tp-linhas">${mostra.map((l) => `<li><button type="button" data-tp="linha" data-v="${l.r}" aria-pressed="${E.sel === l.r}">
        <i style="background:${corLinha(l.r)}">${esc(l.tipo === "metro" ? "Metrô" : l.n)}</i>
        <span><b>${esc(l.l)}</b><small>${intervalo(l.f)} · parada a ${aPe(l.d)} min a pé</small>${l.vaiPara.length ? `<small class="tp-vai">Passa por: ${esc(l.vaiPara.join(", "))}</small>` : ""}</span></button></li>`).join("")}</ul>
      <div class="tp-acoes">${res.linhas.length > PADRAO ? `<button type="button" data-tp="todas">${E.todas ? "Ver menos" : `Ver todas as ${res.linhas.length}`}</button>` : ""}<button type="button" data-tp="mapa">${E.linhas ? "Esconder do mapa" : "Mostrar no mapa"}</button></div>`
      : `<p class="tp-vazio">Nenhuma linha municipal tem parada a menos de 380 m deste lote.</p>`;
    const dest = res.destinos.slice();
    const linhasDest = dest.map((d, i) => {
      const andar = aPe(d.d), aPeMelhor = andar <= 30 && (d.min == null || andar <= d.min);
      const tempo = aPeMelhor ? andar + " min" : d.min == null ? "—" : d.min + " min";
      const como = aPeMelhor ? "indo a pé" : d.min == null ? "não achamos caminho com até 1 troca" : (d.via.length ? "linha " + d.via.join(" e depois ") : "") + (d.baldeacao ? " (1 troca)" : " (direto)");
      const nome = d.k === "hospital" ? `<em>Hospital mais perto</em>${esc(d.n)}` : esc(d.n);
      const clicavel = !aPeMelhor && d.viaR.length;
      return `<li><${clicavel ? `button type="button" data-tp="dest" data-v="${i}" aria-pressed="${E.dest === i}"` : "div"} class="tp-dest"><span><b>${nome}</b><small>${esc(como)}</small></span><strong>${tempo}</strong></${clicavel ? "button" : "div"}></li>`;
    }).join("") + (hosp ? "" : `<li><div class="tp-dest"><span><b>Hospital mais perto</b><small>a lista de hospitais não carregou</small></span><strong class="tp-nv">${NV}</strong></div></li>`);
    const conta = { 30: 0, 45: 0, 60: 0 }; for (const t of res.tempo) for (const k of [30, 45, 60]) if (t <= k) conta[k]++;
    const alc = `<p class="tp-dica">Pinta no mapa os lugares aonde você chega, saindo deste lote, com até uma troca.</p>
      <div class="tp-seg" role="group" aria-label="Tempo de viagem">${[0, 30, 45, 60].map((v) => botao("alc", v, E.alc === v, v ? v + " min" : "Não pintar")).join("")}</div>
      ${E.alc ? `<p class="tp-legenda">${[30, 45, 60].filter((v) => v <= E.alc).map((v) => `<span><i style="background:${COR_ALC[v / 15 - 1]}"></i>até ${v} min</span>`).join("")}</p><p class="tp-dica">${conta[E.alc].toLocaleString("pt-BR")} paradas e estações ao alcance em até ${E.alc} min, ${horario()}.</p>` : ""}`;
    const feed = R.feed && R.feed.versao ? String(R.feed.versao).replace(/^(\d{4})(\d\d)(\d\d).*/, "$3/$2/$1") : NV;
    return `<div class="tp-corpo">
      ${secao(1, "Transporte perto do lote", "BHTRANS", resumo)}
      ${secao(2, "Linhas que passam perto", "GTFS · PBH", linhas)}
      ${secao(3, "Quanto tempo leva", horario(), `<p class="tp-dica">Porta a porta: caminhada, espera e viagem.</p><ul class="tp-dests">${linhasDest}</ul>`)}
      ${secao(4, "Até onde dá para chegar", "conta do Gabarito", alc)}
      <div class="tp-notas"><p><b>Leia antes de confiar:</b> são os horários <b>programados</b> para um dia útil. Não entram trânsito, atraso nem lotação, então na vida real costuma demorar mais. Ônibus metropolitanos (de fora de BH) não entram. O metrô é <b>estimado</b> (não há tabela oficial aberta). A caminhada é calculada pela distância em linha reta, com 25% a mais.</p>
      <p>Fonte: Prefeitura de Belo Horizonte / BHTRANS (licença CC BY), dados de ${feed}. Metrô: posição das estações da PBH; tempos modelados a partir do que o Metrô BH informou à imprensa.</p></div></div>`;
  }
  function pinta(R, suave) {
    const foco = painel.contains(document.activeElement) && document.activeElement.getAttribute("data-tp"), v = foco && document.activeElement.getAttribute("data-v");
    painel.innerHTML = html(R);
    if (suave) painel.firstElementChild.classList.add("tp-entra");
    if (foco) { const b = painel.querySelector(`[data-tp="${foco}"]${v != null ? `[data-v="${v}"]` : ""}`); if (b) b.focus({ preventScroll: true }); }
  }
  const redesenha = () => M.carrega().then((R) => { if (!ativa) return; pinta(R); desenha(R); });

  /* ---------- mapa ---------- */
  const vazio = () => ({ type: "FeatureCollection", features: [] });
  function camadas() {
    if (mapa.getSource("tp-rotas")) return;
    const c4 = [[-44, -19], [-43.999, -19], [-43.999, -19.001], [-44, -19.001]];
    mapa.addSource("tp-alc", { type: "image", url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", coordinates: c4 });
    mapa.addSource("tp-rotas", { type: "geojson", data: vazio() });
    mapa.addSource("tp-pt", { type: "geojson", data: vazio() });
    const redondo = { "line-cap": "round", "line-join": "round" };
    surgindo = true;   // tudo entra por transparência, em vez de estalar na tela
    const fade = { duration: 700 };
    mapa.addLayer({ id: "tp-alcance", type: "raster", source: "tp-alc", paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 500 }, "raster-fade-duration": 0 } });
    mapa.addLayer({ id: "tp-linhas-base", type: "line", source: "tp-rotas", layout: redondo, paint: { "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "tp-linhas", type: "line", source: "tp-rotas", layout: redondo, paint: { "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "tp-sel", type: "line", source: "tp-rotas", filter: ["==", ["get", "r"], -1], layout: redondo, paint: {} });
    mapa.addLayer({ id: "tp-rotulos", type: "symbol", source: "tp-rotas", layout: { "symbol-placement": "line", "symbol-spacing": 220, "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 11.5 }, paint: { "text-opacity": 0, "text-opacity-transition": fade } });
    mapa.addLayer({ id: "tp-pontos", type: "circle", source: "tp-pt", paint: { "circle-opacity": 0, "circle-stroke-opacity": 0, "circle-opacity-transition": fade, "circle-stroke-opacity-transition": fade } });
    mapa.addLayer({ id: "tp-nomes", type: "symbol", source: "tp-pt", layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-anchor": ["get", "a"], "text-offset": ["match", ["get", "a"], "bottom", ["literal", [0, -0.8]], ["literal", [0, 0.8]]], "text-max-width": 9 }, paint: { "text-opacity": 0, "text-opacity-transition": fade } });
    cor();
    setTimeout(() => { surgindo = false; cor(); }, 80);
  }
  /* reaplicada na troca de tema: mapa.js repinta todas as linhas e textos do mapa, inclusive os nossos */
  function cor() {
    if (!mapa || !mapa.getLayer("tp-linhas")) return;
    const halo = escuro() ? "#141414" : "#FBF8F0", tinta = escuro() ? "#E6E2D8" : "#14202C";
    const ids = E.sel != null ? [E.sel] : E.dest != null && res && res.destinos[E.dest] ? res.destinos[E.dest].viaR : [];
    const on = ids.length > 0, cond = ["in", ["get", "r"], ["literal", ids]], P = (l, k, v) => mapa.setPaintProperty(l, k, v);
    P("tp-linhas-base", "line-color", halo); P("tp-linhas-base", "line-width", 5.5); if (!surgindo) P("tp-linhas-base", "line-opacity", on ? 0.15 : 0.75);
    P("tp-linhas", "line-color", ["get", "c"]); P("tp-linhas", "line-width", 3); if (!surgindo) P("tp-linhas", "line-opacity", on ? ["case", cond, 1, 0.18] : 0.95);
    mapa.setFilter("tp-sel", on ? cond : ["==", ["get", "r"], -1]);
    P("tp-sel", "line-color", ["get", "c"]); P("tp-sel", "line-width", 5.5);
    P("tp-rotulos", "text-color", ["get", "c"]); P("tp-rotulos", "text-halo-color", halo); P("tp-rotulos", "text-halo-width", 2.2); if (!surgindo) {
      P("tp-rotulos", "text-opacity", on ? ["case", cond, 1, 0.15] : 1); P("tp-nomes", "text-opacity", 1);
      P("tp-pontos", "circle-opacity", 1); P("tp-pontos", "circle-stroke-opacity", 1);
    }
    if (escuro()) P("tp-rotulos", "text-color", tinta);
    P("tp-pontos", "circle-radius", ["match", ["get", "k"], "parada", 6, 5]); P("tp-pontos", "circle-color", ["match", ["get", "k"], "parada", tinta, "metro", COR_METRO, halo]);
    P("tp-pontos", "circle-stroke-color", ["match", ["get", "k"], "destino", tinta, halo]); P("tp-pontos", "circle-stroke-width", 2.2);
    P("tp-nomes", "text-color", tinta); P("tp-nomes", "text-halo-color", halo); P("tp-nomes", "text-halo-width", 2);
  }
  function idsNoMapa() {
    if (!E.linhas || E.alc) return [];
    const ids = (E.todas ? res.linhas : res.linhas.slice(0, PADRAO)).map((l) => l.r);
    if (E.sel != null) ids.push(E.sel);
    if (E.dest != null) ids.push(...res.destinos[E.dest].viaR);
    return [...new Set(ids)];
  }
  function desenha(R) {
    if (!mapa || !mapa.getSource("tp-rotas")) return;
    const fc = M.tracado(idsNoMapa());
    for (const f of fc.features) f.properties.c = f.properties.metro ? COR_METRO : corLinha(f.properties.r);
    mapa.getSource("tp-rotas").setData(fc);
    const pts = [], pt = (lon, lat, k, t) => pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { k, t, a: k === "parada" && lat >= LAT ? "bottom" : "top" } });
    if (res.parada) pt(R.lon[res.parada.i], R.lat[res.parada.i], "parada", "Parada mais perto");
    const mt = metroPerto(R); if (mt) pt(mt.lon, mt.lat, "metro", "Metrô " + mt.n);
    res.destinos.forEach((d) => pt(d.lon, d.lat, "destino", d.k === "hospital" ? d.n : d.n.replace(" (Praça Sete)", "")));
    mapa.getSource("tp-pt").setData({ type: "FeatureCollection", features: pts });
    const img = E.alc ? pintaAlcance() : null;
    if (img) mapa.getSource("tp-alc").updateImage(img);
    mapa.setPaintProperty("tp-alcance", "raster-opacity", img ? 0.5 : 0);
    cor();
  }
  /* quadradinhos de ~400 m num canvas, com os cantos arredondados por desfoque e corte do alfa */
  function pintaAlcance() {
    const cel = new Map(), max = E.alc / 15 - 1;
    for (const q of M.alcance(res.tempo, [30, 45, 60])) {
      if (q.b > max) continue;
      const i = Math.floor(q.x / G), j = Math.floor(q.y / G), k = i + "," + j;
      if (!cel.has(k) || cel.get(k).b > q.b) cel.set(k, { b: q.b, i, j });
    }
    if (!cel.size) return null;
    const L = [...cel.values()], PX = 16, pad = 2;
    const i0 = Math.min(...L.map((c) => c.i)) - pad, i1 = Math.max(...L.map((c) => c.i)) + pad + 1, j0 = Math.min(...L.map((c) => c.j)) - pad, j1 = Math.max(...L.map((c) => c.j)) + pad + 1;
    const nova = () => { const c = document.createElement("canvas"); c.width = (i1 - i0) * PX; c.height = (j1 - j0) * PX; return c; };
    const a = nova(), x = a.getContext("2d");
    for (const b of [3, 2, 1]) { x.fillStyle = COR_ALC[b]; for (const c of L) if (c.b === b) x.fillRect((c.i - i0) * PX, (j1 - c.j - 1) * PX, PX, PX); }
    const s = nova(), y = s.getContext("2d");
    y.filter = "blur(5px)"; y.drawImage(a, 0, 0); y.filter = "none";
    const im = y.getImageData(0, 0, s.width, s.height);
    for (let k = 3; k < im.data.length; k += 4) im.data[k] = im.data[k] < 120 ? 0 : 255;
    y.putImageData(im, 0, 0);
    return { url: s.toDataURL(), coordinates: [[i0 * G, j1 * G], [i1 * G, j1 * G], [i1 * G, j0 * G], [i0 * G, j0 * G]] };
  }

  /* ---------- câmera ---------- */
  const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function folga() {
    const m = elMapa.getBoundingClientRect(), f = ficha.getBoundingClientRect(), nav = document.querySelector("nav");
    const p = { top: 40, bottom: 40, left: 32, right: 56 };
    p.top = Math.max(p.top, (nav ? nav.getBoundingClientRect().bottom : 0) - m.top + 16, (parseFloat(elMapa.style.getPropertyValue("--faixa-t")) || 0) + 16);
    if (window.innerWidth >= 900 && f.left - m.left < m.width / 3 && f.width < m.width * 0.7) {
      p.left = Math.max(32, f.right - m.left + 28);
      p.bottom = Math.max(40, m.bottom - window.innerHeight + 30);
    } else {
      p.left = p.right = 28; p.top = 28;
      p.bottom = Math.max(28, f.top < m.bottom && f.top > m.top ? m.bottom - f.top + 16 : 28);
      /* a caixa de busca cobre o alto do mapa: o desenho se enquadra abaixo dela */
      const busca = document.querySelector(".consulta-topo > .caixa-busca"), bb = busca && busca.getBoundingClientRect();
      if (bb && bb.height && bb.bottom > m.top && bb.bottom < m.bottom) p.top = bb.bottom - m.top + 10;
    }
    /* nunca deixa menos de um terço da caixa para o desenho */
    const ey = (m.height * 0.66) / Math.max(1, p.top + p.bottom); if (ey < 1) { p.top *= ey; p.bottom *= ey; }
    const ex = (m.width * 0.66) / Math.max(1, p.left + p.right); if (ex < 1) { p.left *= ex; p.right *= ex; }
    return { p, w: m.width, h: m.height };
  }
  const mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const latDe = (y) => (360 / Math.PI) * Math.atan(Math.exp((1 - 2 * y) * Math.PI)) - 90;
  /* conta própria, com a folga do mapa zerada: fitBounds somaria a folga que a ficha da lei já deixou na câmera */
  function enquadra([w, s, e, n], maxZoom, ms) {
    if (!mapa) return;
    const { p, w: W, h: H } = folga(), t = mapa.transform, atual = mapa.getPadding();
    if (atual.top || atual.bottom || atual.left || atual.right) mapa.jumpTo({ center: mapa.unproject([t.width / 2, t.height / 2]), padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    const dx = Math.max(1e-7, (e - w) / 360), dy = Math.max(1e-7, mercY(s) - mercY(n));
    const z = Math.max(9.5, Math.min(maxZoom, Math.log2((W - p.left - p.right) / (512 * dx)), Math.log2((H - p.top - p.bottom) / (512 * dy))));
    const k = 512 * Math.pow(2, z), x = (w + e) / 2 - ((p.left - p.right) / 2 / k) * 360, y = (mercY(s) + mercY(n)) / 2 - (p.top - p.bottom) / 2 / k;
    mapa.setMinZoom(9);
    mapa.easeTo({ center: [x, latDe(y)], zoom: z, pitch: 0, bearing: 0, duration: ms == null ? 1100 : ms, easing: suave, essential: true });
  }
  function enquadraAtual(ms) {
    if (!res || !mapa) return;
    const caixa = [LON, LAT, LON, LAT], junta = (x, y) => { caixa[0] = Math.min(caixa[0], x); caixa[1] = Math.min(caixa[1], y); caixa[2] = Math.max(caixa[2], x); caixa[3] = Math.max(caixa[3], y); };
    const ids = E.sel != null ? [E.sel] : E.dest != null ? res.destinos[E.dest].viaR : [];
    if (ids.length) {
      for (const f of M.tracado(ids).features) f.geometry.coordinates.forEach(([x, y]) => junta(x, y));
      if (E.dest != null) junta(res.destinos[E.dest].lon, res.destinos[E.dest].lat);
      return enquadra(caixa, 15.5, ms);
    }
    if (E.alc) { for (const q of M.alcance(res.tempo, [E.alc])) junta(q.x, q.y); return enquadra(caixa, 15, ms); }
    const raio = window.innerWidth < 900 ? 320 : 600;   // na tela estreita sobra pouco mapa: enquadra mais de perto
    const dLat = raio / 110540, dLon = raio / (111320 * Math.cos((LAT * Math.PI) / 180));
    enquadra([LON - dLon, LAT - dLat, LON + dLon, LAT + dLat], 16, ms);
  }

  function ouve(alvo, ...a) { alvo.on ? alvo.on(...a) : alvo.addEventListener(...a); ligado.push(() => (alvo.off ? alvo.off(...a) : alvo.removeEventListener(...a))); }
  /* espera o mapa existir e parar (a chegada da página e a troca de aba também mexem na câmera) */
  function ligaMapa(v, R, anterior, desde) {
    if (v !== vez || !ativa) return;
    const m = window.GabaritoMapa;
    const espera = anterior === "mercado" || anterior === "levar" ? 1300 : 0;   // o palco termina de devolver a câmera
    if (!m || window.gabTrocando || Date.now() - desde < espera || (m.isMoving() && Date.now() - desde < 9000)) {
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
      camadas(); desenha(R);
      /* parada ao norte do lote: o "Lote" vai para baixo, para um não cobrir o outro */
      const abaixo = !!res.parada && R.lat[res.parada.i] >= LAT;
      const el = document.createElement("div"); el.className = "tp-lote" + (abaixo ? " abaixo" : ""); el.innerHTML = "<span>Lote</span>";
      marcador = new window.maplibregl.Marker({ element: el, anchor: abaixo ? "top" : "bottom" }).setLngLat([LON, LAT]).addTo(m);
      ouve(m, "click", "tp-linhas", (ev) => { const f = ev.features && ev.features[0]; if (f) escolheLinha(f.properties.r); });
      ouve(m, "mouseenter", "tp-linhas", () => { m.getCanvas().style.cursor = "pointer"; });
      ouve(m, "mouseleave", "tp-linhas", () => { m.getCanvas().style.cursor = ""; });
      ouve(document, "gabarito-tema", () => setTimeout(cor, 0));
      ouve(window, "resize", () => { clearTimeout(relogioRedim); relogioRedim = setTimeout(() => { if (ativa && window.innerWidth !== largura) { largura = window.innerWidth; enquadraAtual(400); } }, 300); });
      enquadraAtual();
    } catch (e) { console.warn("transporte: mapa", e); }
  }
  let largura = window.innerWidth;

  function escolheLinha(r) {
    E.sel = E.sel === r ? null : r; E.dest = null; if (E.sel != null) { E.alc = 0; E.linhas = true; }
    redesenha().then(() => enquadraAtual(900));
  }
  painel.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-tp]"); if (!b || !res) return;
    const a = b.getAttribute("data-tp"), v = b.getAttribute("data-v");
    if (a === "linha") return escolheLinha(+v);
    if (a === "per") { E.per = v; E.dest = null; M.carrega().then((R) => { calcula(R); redesenha(); }); return; }
    if (a === "todas") E.todas = !E.todas;
    else if (a === "mapa") { E.linhas = !E.linhas; E.sel = E.dest = null; if (E.linhas) E.alc = 0; }
    else if (a === "dest") { E.dest = E.dest === +v ? null : +v; E.sel = null; if (E.dest != null) { E.alc = 0; E.linhas = true; } }
    else if (a === "alc") { E.alc = +v; E.sel = E.dest = null; }
    redesenha().then(() => { if (a === "dest" || a === "alc") enquadraAtual(900); });
  });

  /* ---------- entrar e sair ---------- */
  async function entra(anterior) {
    ativa = true; const v = ++vez;
    if (!res) painel.innerHTML = `<p class="tp-espera" role="status">Calculando o transporte…</p>`;
    try {
      if (!isFinite(LON) || !isFinite(LAT)) throw new Error("sem coordenadas");
      const R = await M.carrega();
      if (!res || !hosp) hosp = await hospitalPerto();
      if (v !== vez) return;
      calcula(R); pinta(R, true); ligaMapa(v, R, anterior, Date.now());
    } catch (e) {
      console.warn("transporte", e);
      if (v === vez) painel.innerHTML = `<p class="tp-espera">${NV}: os dados de transporte não carregaram. Toque em outra aba e volte para tentar de novo.</p>`;
    }
  }
  function sai(nova) {
    ativa = false; vez++; clearTimeout(relogio); clearTimeout(relogioRedim);
    E.sel = E.dest = null; E.alc = 0;
    ligado.forEach((f) => f()); ligado = [];
    if (marcador) { marcador.remove(); marcador = null; }
    const m = mapa; mapa = null; if (!m) return;
    try {
      CAMADAS.forEach((id) => { if (m.getLayer(id)) m.removeLayer(id); });
      FONTES.forEach((id) => { if (m.getSource(id)) m.removeSource(id); });
      m.getCanvas().style.cursor = "";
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
