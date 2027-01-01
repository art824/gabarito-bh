/* Estudo de viabilidade (aba Estudos): quantos m² e quantos andares cabem no lote pela Lei 11.181/19.
   Funciona sem WebGL: é número e um desenho leve em SVG. Uma chamada ao servidor por ficha (/consulta/viabilidade devolve
   a área que cabe num andar para cada H inteiro); o pé-direito, que é suposição do estudo e não regra da lei, muda a conta
   aqui mesmo, sem nova chamada. A conta (resumir) é a mesma de engine/viabilidade.py: tests/test_viabilidade.py confere.
   GabaritoViab.montar(host, {lat, lon, estudo}) -> {pronto: Promise} */
(function (raiz) {
  "use strict";
  var V = {}, EPS = 1e-6, AREA_MIN = 1.0;

  /* ---------- a conta (espelho de engine/viabilidade.py) ---------- */
  function arredondarH(h) {   // Anexo XII, t.4, nota 6: fração até 0,5 (inclusive) desce; acima, sobe
    var inteiro = Math.floor(h + EPS), fracao = h - inteiro;
    if (fracao <= EPS) return inteiro;
    return fracao <= 0.5 + EPS ? inteiro : inteiro + 1;
  }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }   /* centésimos meio para cima, como _r(v, 2) e a aba A lei */
  function resumir(tabela, pe, teto, area, caBas, caTeto, areaMax) {
    var porH = {}, hUltimo = 0, i;
    for (i = 0; i < tabela.length; i++) { porH[tabela[i][0]] = tabela[i]; hUltimo = Math.max(hUltimo, tabela[i][0]); }
    var zerou = tabela.length > 0 && tabela[tabela.length - 1][2] < AREA_MIN;
    var andares = [], fim = null, acumulado = 0, k = 0;
    for (;;) {
      k++;
      var altura = Math.round(k * pe * 10000) / 10000;
      if (teto != null && altura > teto + EPS) { fim = "teto"; break; }
      var h = arredondarH(altura), linha = porH[h];
      if (!linha) { fim = zerou && h > hUltimo ? "afastamentos" : "limite_calculo"; break; }
      var a = +linha[2];
      if (a < AREA_MIN) { fim = "afastamentos"; break; }
      acumulado += a;
      andares.push({ n: k, h: h, altura: altura, lateral: +linha[1], area: r1(a), acumulado: r1(acumulado), limitante: linha[3] });
      if (k > 400) { fim = "limite_calculo"; break; }
    }
    var nVol = andares.length, volume = r1(acumulado);
    function confronto(ca) {
      if (ca == null || area == null) return null;
      var pot = r2(area * ca);
      if (areaMax != null) pot = Math.min(pot, areaMax);   // PVP: área total edificada até 1.000 m² (t.10)
      if (!nVol) return { ca: ca, potencial: pot, area: 0, andares: 0, limitante: "volume", cabe_todo: false, sobra_ca: pot };
      if (volume + EPS >= pot) {
        for (var j = 0; j < nVol; j++) if (andares[j].acumulado + 0.05 >= pot) break;
        return { ca: ca, potencial: pot, area: pot, andares: andares[Math.min(j, nVol - 1)].n, limitante: "CA", cabe_todo: true, sobra_ca: 0 };
      }
      return { ca: ca, potencial: pot, area: volume, andares: nVol, limitante: "volume", cabe_todo: false, sobra_ca: r1(pot - volume) };
    }
    /* o mesmo lote sem escalonar: N andares iguais, com o afastamento do último; o melhor N, até o potencial mais alto */
    var tetoCa = caTeto != null ? caTeto : caBas, potR = tetoCa == null || area == null ? null : r2(area * tetoCa);
    if (potR != null && areaMax != null) potR = Math.min(potR, areaMax);
    var reto = null, melhor = 0;
    andares.forEach(function (a) {
      var v = a.n * a.area;
      if (potR != null) v = Math.min(v, potR);
      if (v > melhor + 0.05) { melhor = v; reto = { andares: a.n, area: r1(v), area_andar: a.area }; }
    });
    return {
      pe_direito: pe, andares: andares, n_volume: nVol, area_volume: volume, altura_volume: Math.round(nVol * pe * 100) / 100, fim: fim,
      terreo_area: nVol ? andares[0].area : 0, terreo_limitante: nVol ? andares[0].limitante : null,
      basico: confronto(caBas), maximo: confronto(caTeto), reto: reto
    };
  }
  /* regras que mudam com a altura TOTAL da edificação (Zeis/Aeis até 13 m; ADE Barragem Santa Lúcia acima de 15 m): a tabela
     principal vale para qualquer altura, a alternativa só até alt.ate_m. Fica a que dá mais área (empate: a alternativa).
     Espelho de engine/viabilidade.py, resumir_regimes. teto: o objeto de tetoDoLote (ou null). */
  function chaveRegime(r) { var p = r.maximo || r.basico; return p ? p.area : r.area_volume; }
  function resumirRegimes(vol, pe, teto, area, caBas, caTeto, areaMax) {
    var tm = teto ? teto.m : null, r = resumir(vol.tabela, pe, tm, area, caBas, caTeto, areaMax), alt = vol.alternativa;
    if (!alt) return { r: r, regime: "principal", teto: teto };
    var tetoA = teto && teto.m <= alt.ate_m + EPS ? teto : { m: alt.ate_m, nome: "até onde vale a " + alt.nome, curto: alt.curto + " até " + g(alt.ate_m) + " m", regime: true, outra: String(vol.regra || "").replace(/ \(Anexo XII[^]*$/, "") };
    var ra = resumir(alt.tabela, pe, tetoA.m, area, caBas, caTeto, areaMax);
    return chaveRegime(ra) + 0.05 >= chaveRegime(r) ? { r: ra, regime: "alternativa", teto: tetoA, outra: chaveRegime(r) }
      : { r: r, regime: "principal", teto: teto, outra: chaveRegime(ra) };
  }
  /* o teto de altura do lote: o menor dos limites conhecidos e, à parte, o que não foi verificado (nunca "sem limite") */
  function tetoDoLote(t, D) {
    t = t || {};
    var lista = [], falta = [], quem = [];
    if (t.cindacta === "ok" && t.cindacta_m > 0) lista.push({ m: +t.cindacta_m, nome: "da Aeronáutica (CINDACTA)", curto: "CINDACTA" });
    else if (t.cindacta === "sem_valor") { falta.push("Altura da Aeronáutica (CINDACTA): Não verificado. O cadastro da PBH não traz valor vigente para este lote."); quem.push("a Aeronáutica (CINDACTA)"); }
    else if (t.cindacta !== "sem_restricao") { falta.push("Altura da Aeronáutica (CINDACTA): Não verificado. A consulta à PBH não respondeu; o número de andares não considera esse limite."); quem.push("a Aeronáutica (CINDACTA)"); }
    if (t.patrimonio === "ok" && t.patrimonio_m > 0) lista.push({ m: +t.patrimonio_m, nome: "do patrimônio cultural (PBH)", curto: "patrimônio" });
    else if (t.patrimonio === "nao_verificado") { falta.push("Altimetria do patrimônio cultural: Não verificado (a consulta à PBH não respondeu)."); quem.push("o patrimônio cultural"); }
    else if (t.patrimonio === "cota") { falta.push("O patrimônio limita este lote por altitude (metros acima do mar), não pela altura do prédio: Não verificado."); quem.push("o patrimônio cultural"); }
    else if (t.patrimonio === "texto") { falta.push("Há diretriz de altimetria do patrimônio sem altura em metros: Não verificado."); quem.push("o patrimônio cultural"); }
    if (t.ade_m > 0) lista.push({ m: +t.ade_m, nome: "do Plano Diretor para a ADE (Anexo XII, t.12)", curto: "ADE" });
    else if (t.ade_aviso) { falta.push(t.ade_aviso); quem.push("a altimetria da ADE"); }
    if (D && D.pvp && D.pvp.alt_m) lista.push({ m: +D.pvp.alt_m, nome: "do Projeto Viário Prioritário (Anexo XII, t.10)", curto: "PVP" });
    lista.sort(function (a, b) { return a.m - b.m; });
    return { teto: lista[0] || null, falta: falta, quem: quem };
  }
  V.arredondarH = arredondarH; V.resumir = resumir; V.resumirRegimes = resumirRegimes; V.tetoDoLote = tetoDoLote;
  /* ---------- a forma de cada andar no volume ----------
     Andar cheio: a forma que o servidor mandou (envelope dos afastamentos daquela altura). Andar que precisa ficar menor que ela
     (o CA divide a área entre os andares): é CORTADO nos fundos, nunca encolhido em volta do centro (em lote côncavo isso jogava
     o andar para cima do recuo). Os andares cortados ficam iguais entre si, dentro do envelope do mais alto deles, e contêm o
     andar cheio de cima: nada avança sobre o recuo nem fica em balanço. fundo = vetor (leste, norte) da frente para os fundos. */
  function areaAnel(p) { var s = 0, i, a, b; for (i = 0; i < p.length; i++) { a = p[i]; b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
  function cortar(p, d, t, lado) {   // a parte do anel com lado * (profundidade - t) <= 0
    var out = [], i, a, b, va, vb, k;
    for (i = 0; i < p.length; i++) {
      a = p[i]; b = p[(i + 1) % p.length];
      va = lado * (a[0] * d[0] + a[1] * d[1] - t); vb = lado * (b[0] * d[0] + b[1] * d[1] - t);
      if (va <= 0) out.push(a);
      if ((va < 0 && vb > 0) || (va > 0 && vb < 0)) { k = va / (va - vb); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
    }
    return out;
  }
  function andaresDoVolume(andares, formas, monte, soTerreo, fundo) {
    function forma(lateral) {
      for (var i = 0; i < (formas || []).length; i++) if (Math.abs(formas[i][0] - lateral) < 1e-6) return formas[i][1];
      return null;
    }
    var N = monte.N, cortado = [], cap = null, cheio = null, fs = [], k;
    for (k = 0; k < N && k < andares.length; k++) if (monte.por[k] < andares[k].area * 0.999) cortado.push(k);
    if (cortado.length) {
      var j = cortado[cortado.length - 1], F = forma(andares[j].lateral);
      var G = j + 1 < N && andares[j + 1] ? forma(andares[j + 1].lateral) : null;
      if (F && F.length) cap = corte(F, G || [], monte.por[j] / andares[j].area, fundo || [0, 1]);
    }
    function corte(F, G, fracao, fundo) {
      var o = F[0][0], c = Math.cos(o[1] * Math.PI / 180), n = Math.hypot(fundo[0], fundo[1]) || 1, d = [fundo[0] / n, fundo[1] / n];
      function m(a) { return a.map(function (p) { return [(p[0] - o[0]) * c, p[1] - o[1]]; }); }   // plano local, mesma escala nos dois eixos
      function v(a) { return a.map(function (p) { return [o[0] + p[0] / c, o[1] + p[1]]; }); }
      var f = F.map(m), g = G.map(m), total = 0, lo = Infinity, hi = -Infinity;
      f.forEach(function (a) { total += areaAnel(a); a.forEach(function (p) { var t = p[0] * d[0] + p[1] * d[1]; lo = Math.min(lo, t); hi = Math.max(hi, t); }); });
      function partes(t) { return f.map(function (a) { return cortar(a, d, t, 1); }).concat(g.map(function (a) { return cortar(a, d, t, -1); })); }
      for (var i = 0; i < 30; i++) {
        var meio = (lo + hi) / 2, soma = partes(meio).reduce(function (s, a) { return s + areaAnel(a); }, 0);
        if (soma > total * fracao) hi = meio; else lo = meio;
      }
      return partes(hi).filter(function (a) { return a.length > 2 && areaAnel(a) > total * 1e-4; }).map(v);
    }
    for (k = 0; k < andares.length; k++) {
      if (soTerreo && k > 0) break;
      var an = forma(andares[k].lateral), usa = k < N, area = usa ? monte.por[k] : andares[k].area;
      if (!an || (usa && area < 0.5)) continue;
      fs.push({ k: k, usa: usa, area: area, aneis: cap && cortado.indexOf(k) >= 0 ? cap : an });
    }
    return fs;
  }
  V.andaresDoVolume = andaresDoVolume;

  if (typeof module === "object" && module.exports) module.exports = V;
  if (raiz) raiz.GabaritoViab = V;

  /* ---------- a tela ---------- */
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function g(v) { return (Math.round(v * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 }); }
  function ca(v) { return v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 }); }
  function d1(v) { return v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function and(n) { return n + (n === 1 ? " andar" : " andares"); }
  function cel(k, v, sub, cls) {
    return '<div class="cel ' + (cls || "cel-meia") + '"><span class="k">' + k + '</span><span class="v vnum">' + v + "</span>" + (sub ? '<span class="sub">' + sub + "</span>" : "") + "</div>";
  }
  function m2(v) { return n0(v) + " <i>m²</i>"; }
  var NV = '<span class="viab-nv">Não verificado</span>';

  /* o que encerra o volume, como sujeito ("o que limita é…") e como continuação ("…; o 16º andar já…") */
  function explicarFim(r, teto, D) {
    var vol = D.volume || {};
    if (r.fim === "teto" && teto.regime) return "o limite de " + g(teto.m) + " m da regra usada: acima disso vale a outra regra (" + esc(teto.outra) + ")";
    if (r.fim === "teto") return "o teto de altura de " + g(teto.m) + " m, " + teto.nome;
    if (r.fim === "afastamentos") return "os afastamentos laterais e de fundos" + (vol.fundos_m ? "" : ", que crescem com a altura");
    return vol.completo === false ? "o tempo de cálculo deste lote: acima de " + vol.h_calculado + " m, Não verificado" : "o limite do cálculo, 100 m de altura";
  }
  function depoisDoVolume(r, teto, D) {
    var vol = D.volume || {}, prox = (r.n_volume + 1) + "º andar";
    if (r.fim === "teto" && teto.regime) return "o " + prox + " já passaria de " + g(teto.m) + " m, e acima disso vale a outra regra (" + esc(teto.outra) + ")";
    if (r.fim === "teto") return "o " + prox + " já passaria do teto de " + g(teto.m) + " m, " + teto.nome;
    if (r.fim === "afastamentos") return "no " + prox + ", com laje a " + g((r.n_volume + 1) * r.pe_direito) + " m, os afastamentos já não deixam área";
    return vol.completo === false ? "acima de " + vol.h_calculado + " m o cálculo parou pelo tempo (Não verificado)" : "acima de 100 m não foi calculado";
  }

  function desenho(r, D, teto) {
    var A = r.andares, n = A.length;
    if (!n) return "";
    var pe = r.pe_direito, bas = r.basico, max = r.maximo;
    var nBas = bas ? bas.andares : 0, nMax = max ? max.andares : nBas;
    var W = 360, Hs = 250, chao = 226, topo = 18, cx = 96, larg = 170;
    var hTopo = n * pe;
    if (teto && teto.m < hTopo * 1.3 + 6) hTopo = Math.max(hTopo, teto.m);
    var s = (chao - topo) / hTopo, aMax = 0, i;
    for (i = 0; i < n; i++) aMax = Math.max(aMax, A[i].area);
    var faixa = pe * s, folga = faixa > 7 ? 1.5 : faixa > 3.5 ? 0.8 : 0.3;
    var h = '<svg class="viab-svg" viewBox="0 0 ' + W + " " + Hs + '" role="img" aria-label="Área de cada andar, do térreo ao último que cabe">' +
      '<defs><pattern id="vb-hx-bas" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7"/></pattern>' +
      '<pattern id="vb-hx-max" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7"/></pattern></defs>';
    for (i = 0; i < n; i++) {
      var w = Math.max(2, larg * A[i].area / aMax), y = chao - (i + 1) * faixa;
      var cls = i < nBas ? "vb-bas" : i < nMax ? "vb-max" : "vb-livre";
      h += '<rect class="' + cls + '" x="' + (cx - w / 2).toFixed(1) + '" y="' + (y + folga / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(0.6, faixa - folga).toFixed(1) + '"><title>' +
        A[i].n + "º andar: " + n0(A[i].area) + " m² (laje a " + g(A[i].altura) + " m)</title></rect>";
    }
    h += '<line class="vb-chao" x1="6" y1="' + chao + '" x2="' + (W - 6) + '" y2="' + chao + '"/>';
    /* cotas à direita: térreo, último andar do CA e último que cabe (sem sobrepor) */
    var marcas = [[1, "térreo · " + n0(A[0].area) + " m²"]];
    if (nMax > 1 && nMax <= n) marcas.push([nMax, nMax + "º · " + g(nMax * pe) + " m" + (max && max.limitante === "CA" ? " · usa o CA" : "")]);
    if (n > nMax) marcas.push([n, n + "º · " + g(n * pe) + " m · último"]);
    var usado = [];
    marcas.forEach(function (mk) {
      var y = chao - (mk[0] - 0.5) * faixa;
      if (usado.some(function (u) { return Math.abs(u - y) < 15; })) return;
      usado.push(y);
      var borda = cx + Math.max(2, larg * A[mk[0] - 1].area / aMax) / 2 + 3;   // a guia sai da ponta da faixa
      h += '<line class="vb-guia" x1="' + borda.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (cx + larg / 2 + 14) + '" y2="' + y.toFixed(1) + '"/>' +
        '<text class="vb-rot" x="' + (cx + larg / 2 + 17) + '" y="' + (y + 4).toFixed(1) + '">' + esc(mk[1]) + "</text>";
    });
    if (teto && teto.m <= hTopo + EPS) {
      var yt = chao - teto.m * s;
      h += '<line class="vb-teto" x1="6" y1="' + yt.toFixed(1) + '" x2="' + (W - 6) + '" y2="' + yt.toFixed(1) + '"/>' +
        '<text class="vb-rot vb-rot-teto" x="8" y="' + (yt - 4).toFixed(1) + '">' + (teto.regime ? "acima de " + g(teto.m) + " m vale a outra regra" : "teto " + g(teto.m) + " m · " + esc(teto.curto)) + "</text>";
    }
    h += "</svg>";
    var leg = '<div class="viab-leg">';
    if (nBas) leg += '<span><i class="vb-bas"></i>CA básico</span>';
    if (nMax > nBas) leg += '<span><i class="vb-max"></i>com potencial adicional</span>';
    if (n > nMax) leg += '<span><i class="vb-livre"></i>cabe, mas o CA não deixa</span>';
    leg += "</div>";
    return '<div class="viab-desenho">' + h + leg + '<p class="viab-nota">Cada faixa é um andar de ' + d1(pe) + " m; a largura é proporcional à área dele. Não é corte em escala.</p></div>";
  }

  function tabelaAndares(r, hz, fundos) {
    var A = r.andares;
    if (!A.length) return "";
    var max = r.maximo || r.basico, nCA = max ? max.andares : 0, linhas = "";
    A.forEach(function (a) {
      linhas += "<tr" + (a.n <= nCA ? ' class="no-ca"' : "") + "><td>" + (a.n === 1 ? "térreo" : a.n + "º") + "</td><td>" + g(a.altura) + (a.h !== a.altura ? " <small>(H " + a.h + ")</small>" : "") + "</td><td>" + g(a.lateral) + (fundos ? " / " + g(fundos) : "") + "</td><td>" + n0(a.area) +
        (a.limitante === "TO" || a.limitante === "TP" ? "<small> " + a.limitante + "</small>" : "") + "</td><td>" + n0(a.acumulado) + "</td></tr>";
    });
    return '<details class="viab-linha" data-linha="andar"><summary>Andar a andar' + (hz ? ", pelos afastamentos" : "") + " (" + A.length + ")</summary>" +
      '<div class="viab-tab-rola"><table><thead><tr><th>Andar</th><th>Laje a (m)</th><th>Lat./fundos (m)</th><th>Área (m²)</th><th>Soma (m²)</th></tr></thead><tbody>' + linhas + "</tbody></table></div>" +
      '<p class="viab-nota">H da t.4 arredondado pela nota 6 quando a laje cai em fração de metro. Em destaque, os andares que usam o CA' + (r.maximo ? " com potencial adicional" : "") + "." + (hz ? " A ADE admite apenas edificação horizontal: quantos destes andares a lei aceita fica Não verificado." : "") + "</p></details>";
  }

  function fontes(D, r, teto) {
    var vol = D.volume || {};
    return '<details class="viab-linha viab-fontes" data-linha="fontes"><summary>De onde vêm estes dados?</summary><div class="fontes-corpo">' +
      '<p class="fontes-grupo"><span class="fonte-tag tag-oficial">Direto da fonte oficial</span> copiado de uma cópia do cadastro da Prefeitura; o cadastro pode ter mudado</p><ul>' +
      "<li><b>Área e contorno do lote</b>: Cadastro Técnico Municipal (CTM) da Prefeitura, cópia de julho/2026.</li>" +
      (D.iptu_area ? "<li><b>Área já construída</b>: soma das unidades no cadastro do IPTU (pode não ter obras não averbadas).</li>" : "") +
      (teto && /CINDACTA/.test(teto.nome) ? "<li><b>Teto da Aeronáutica</b>: cadastro da PBH com a altura liberada pelo CINDACTA 1, consultado na abertura desta ficha.</li>" : "") +
      "</ul>" +
      '<p class="fontes-grupo"><span class="fonte-tag tag-lei">Da letra da lei</span> valor da tabela da Lei 11.181/19 para o enquadramento deste lote</p><ul>' +
      "<li><b>CA básico" + (D.ca_teto != null ? " e " + esc(D.ca_teto_nome) : "") + "</b>: Anexo XII, tabela 10, zona " + esc(D.sigla) + ". A superação do básico, até o " + (D.ca_teto_nome === "CA de centralidade" ? "CAcent (art. 108, § 2º)" : "CAmax") + ", exige potencial adicional (art. 45, § 2º: outorga onerosa, TDC, gentileza urbana ou BPH; 10% da diferença até o CAmax só por TDC, § 4º)." + (D.pvp ? " No Projeto Viário Prioritário, só o CA básico, área total edificada até 1.000 m² e altura até 8,0 m (t.10, linha PVP)." : "") + "</li>" +
      "<li><b>Quota de terreno por unidade (QT)</b>: Anexo XII, tabela 10.</li>" +
      "<li><b>TO e TP</b>: Anexo XII, tabela 11, pela porção do Anexo II em que o lote está. " + (D.to_subsolo ? "Aqui a TO vale para todos os níveis, inclusive subsolos (nota 1: zonas PA, conexão de fundo de vale, ADE de Interesse Ambiental, Bacia da Pampulha, Pampulha e Cidade Jardim)." : "A TO vale para todos os níveis, exceto subsolos inteiramente abaixo do terreno natural (nota 1).") + "</li>" +
      "<li><b>Afastamento frontal</b>: Anexo XII, tabela 3.1, pela classificação da via" + (D.af_exc != null ? " (aqui, exceção da " + esc(D.af_exc_ade || "ADE") + ")" : "") + "." +
      (vol.alternativa ? " Este lote tem duas regras conforme a altura total da edificação: " + esc(vol.regra) + "; e a " + esc(vol.alternativa.nome) + " (" + esc(vol.alternativa.regra) + "). A conta faz as duas e mostra a que dá mais área." : "") + "</li>" +
      "<li><b>Laterais e de fundos</b>: Anexo XII, tabela 4: 1,5 m até H &lt; 8 m; 2,3 m de 8 a 12 m; acima, 2,3 + (H − 12)/B, com B = " + D.fator_b + (D.fator_b_real ? "" : " (centralidade local não verificada: usamos o valor mais exigente)") + ". H é medido na laje de cobertura de cada nível (nota 2) e arredondado (nota 6)." + (D.lat_piso ? " A ADE exige no mínimo " + g(D.lat_piso) + " m." : "") +
      (D.lat_ade ? " Na " + esc(D.lat_ade.ades) + " vale a regra própria da t.4, pela testada (menos de 12 m: 1,5 m; de 12 a 15 m: 2,3 m; 15 m ou mais: 3,0 m) e fundos de 3,0 m: aqui, testada de " + g(D.lat_ade.testada) + " m, laterais de " + g(D.lat_ade.lateral) + " m. Fundos são as divisas mais paralelas à frente, pela geometria do lote." : "") + "</li>" +
      "</ul>" +
      '<p class="fontes-grupo"><span class="fonte-tag tag-conta">Conta do Gabarito</span> medido ou calculado por nós — é o que mais vale conferir</p><ul>' +
      "<li><b>Potencial</b>: área do lote × coeficiente.</li>" +
      "<li><b>Área de cada andar</b>: o contorno real do lote menos os afastamentos da altura daquele andar (o mesmo envelope da planta e do volume em 3D), limitada pela TO e pela área que pode deixar de ser permeável. A permeabilidade entra como área, porque a lei fixa quanto e não onde (art. 161; de preferência no afastamento frontal, § 7º): ela cabe nos afastamentos. A planta do lote desenha uma faixa permeável ilustrativa junto às divisas, por isso a área dela pode ser menor.</li>" +
      "<li><b>Andares</b>: altura de cada laje = andar × pé-direito suposto (" + d1(r.pe_direito) + " m, piso a piso). O pé-direito não é regra da lei.</li>" +
      "<li><b>Área possível</b>: o menor entre o potencial do CA e a soma das áreas dos andares que cabem. Toda a área dos andares conta como computável.</li>" +
      "<li><b>Unidades</b>: área do terreno ÷ quota, arredondado para baixo.</li>" +
      "</ul>" +
      '<p class="fontes-nota">O lote foi calculado até ' + (vol.h_calculado || 0) + " m de altura" + (vol.completo === false ? " (parou pelo tempo de cálculo)" : "") + ". Contorno do cadastro, que pode diferir de um levantamento topográfico.</p></div></details>";
  }

  function naoEntra(D, r) {
    var vol = D.volume || {}, ades = D.ades || [];
    var veda = ["ADE Pampulha", "ADE Cidade Jardim", "ADE Trevo", "ADE Santa Tereza"].filter(function (a) { return ades.indexOf(a) >= 0; });
    var amd = veda.length ? "<b>Altura máxima na divisa (AMD, t.5)</b>: na " + esc(veda.join(" e na ")) + " é vedado construir sobre as divisas laterais e de fundos" +
      (veda.indexOf("ADE Pampulha") >= 0 ? " (na Pampulha, salvo equipamentos de cultura, turismo, esporte e lazer)" : "") +
      (veda.indexOf("ADE Santa Tereza") >= 0 ? " (na Santa Tereza, salvo junto a vizinho já construído na divisa, até a altura dele)" : "") + ". A conta também não encosta nas divisas."
      : "<b>Altura máxima na divisa (AMD, t.5)</b>: a lei deixa construir encostado nas divisas até certa altura; a conta não usa isso.";
    var l = [
      amd,
      "<b>Áreas não computadas (t.7.1)</b>: ficam fora dos m² acima (veja a nota junto à resposta); o prédio pode ter mais área construída que o potencial.",
      "<b>Benefícios e outorga gratuita (t.7.2)</b>, TDC e BPH além do que já está no CA máximo.",
      "<b>Subsolo, desnível do terreno e vagas</b> (t.2): a conta supõe terreno plano e nenhum subsolo.",
      "<b>Exceções de ADE por setor</b>" + (ades.length ? " (este lote está em " + esc(ades.join(", ")) + ")" : "") + " e o que não estiver no motor da ficha. Confira o bloco de exceções na aba A lei.",
      "<b>Caixa d'água, casa de máquinas e platibanda</b>: a conta mede a altura até a última laje. Para o H dos afastamentos, caixa d'água e casa de máquinas não contam (t.4, nota 5), mas elementos acima da laje podem contar para o limite da Aeronáutica (CINDACTA), que segue regra própria: confira."
    ];
    /* t.4, nota 7: não vale na ADE Santa Tereza; na Pampulha e na Cidade Jardim os laterais já vêm da regra da ADE pela testada */
    if (vol.testada_m != null && vol.testada_m < 12 && ades.indexOf("ADE Santa Tereza") < 0 && !vol.fundos_m)
      l.unshift("<b>Frente menor que 12 m (t.4, nota 7)</b>: a lei admite lateral de 1,5 m até H de 12 m, desde que a TO seja de 50% (garagem no subsolo pode passar disso). Não calculado aqui: só muda os andares com laje entre 8 e 12 m (de 2,3 m para 1,5 m), e a TO de 50% pode dar menos área que a da zona.");
    if (r.pe_direito > 4.5) l.unshift("<b>Pé-direito acima de 4,5 m (Anexo XII, item 6)</b>: em uso não residencial, a área desse compartimento conta em dobro no potencial. A conta não dobra.");
    (D.nao_verifica || []).forEach(function (x) { l.push(x); });   // textos fixos do servidor (app.py, _atencao_viabilidade)
    return '<div class="viab-fora"><p class="viab-fora-tit">O que esta conta não verifica</p><ul>' + l.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul></div>";
  }

  /* o que falta verificar da altura vai no alerta do topo quando há volume com área no térreo (em qualquer das regras); senão,
     em "Atenção neste lote". Não depende do pé-direito, então nunca some nem se repete ao arrastar */
  function faltaNoTopo(D, T) {
    var vol = D.volume;
    function temArea(t) { return !!(t && t.length && t[0][2] >= AREA_MIN); }
    return !!(T.quem.length && vol && (temArea(vol.tabela) || (vol.alternativa && temArea(vol.alternativa.tabela))));
  }

  /* "Atenção neste lote": o que vale para ESTE lote e muda a leitura da resposta. Não depende do pé-direito, então fica fora do
     que se refaz ao arrastar. Vem logo abaixo da resposta. */
  function listaDeAvisos(D, T) {
    var vol = D.volume || {}, area = D.area_lote, av = [];
    (D.atencao || []).forEach(function (a) { av.push(a); });
    (D.avisos_ca || []).forEach(function (a) { av.push((/^ADE /.test(a) ? "Exceção de ADE (prevalece): " : "") + a); });
    if (D.ca_obs) av.push(D.ca_obs);
    /* Anexo XII, t.10, "Áreas de centralidades": vale só para terreno acima de 750 m² */
    if (D.centralidade && (area == null || area > 750)) {
      av.push((area == null ? "Se o terreno passar de 750 m² (a área deste lote não foi verificada): " : "Terreno acima de 750 m² em centralidade: ") +
        "a ocupação exige destinar no mínimo 15% do terreno à fruição pública" +
        (D.sigla === "CR" ? " e, na Centralidade Regional, um número mínimo de unidades habitacionais igual à área do terreno ÷ 30" +
          (area != null ? " (aqui, " + g(area / 30) + ")" : "") + ", para uso residencial ou misto" : "") + " (Anexo XII, t.10). A conta não desconta isso.");
    }
    /* o que falta da altura já vai no alerta logo abaixo da resposta quando ele aparece (há andar no térreo): não repete aqui */
    if (!faltaNoTopo(D, T)) T.falta.forEach(function (f) { av.push(f); });
    if (D.to_pct == null) av.push("Taxa de ocupação (TO): Não verificado. A área por andar não está limitada por ela.");
    if (D.tp_pct == null) av.push("Taxa de permeabilidade (TP): Não verificado. Nenhuma área permeável foi descontada.");
    if (vol.frentes && vol.frentes.some(function (f) { return f.estimada; })) av.push("Rua de frente estimada: confira se é essa a frente antes de usar os afastamentos.");
    if (D.lat_aviso && D.volume) av.push(D.lat_aviso);
    return av;
  }

  /* na tela, uma linha só, que abre o texto inteiro de cada aviso na vista de detalhe */
  function avisos(D, T, contar) {
    var av = listaDeAvisos(D, T), falta = faltaNoTopo(D, T), n = av.length + (falta ? 1 : 0);
    if (!n) return "";
    var nomes = [], resto = 0, curto;
    av.forEach(function (a) {
      if (/área de proteção cultural/i.test(a)) nomes.push("proteção cultural");
      else if (/^Hipercentro/.test(a)) nomes.push("regras do Hipercentro");
      else if (/fruição pública/.test(a)) nomes.push("fruição pública obrigatória");
      else resto++;
    });
    if (falta) curto = "Falta verificar " + T.quem.join(" e ") + " na altura" + (av.length ? ", e mais " + av.length + (av.length > 1 ? " avisos." : " aviso.") : ".");
    else {
      if (resto) nomes.push((nomes.length ? "mais " : "") + resto + (resto > 1 ? " avisos" : " aviso"));
      curto = "Neste lote: " + (nomes.length > 1 ? nomes.slice(0, -1).join(", ") + " e " : "") + nomes[nomes.length - 1] + ".";
    }
    return '<button type="button" class="viab-curto" data-viab-abre="avisos"><span aria-hidden="true">⚠</span><b>' + esc(curto) + '</b><em>Ler</em></button>' +
      '<details class="viab-linha viab-todos" data-linha="avisos"><summary>' + (n > 1 ? "Os " + n + " avisos deste lote" : "O aviso deste lote") + "</summary><div>" +
      (falta ? '<p class="viab-aviso-item">Altura liberada no lote: falta verificar ' + T.quem.join(" e ") + ". " + esc(T.falta.join(" ")) + " Confira antes de contar com " + contar + ".</p>" : "") +
      (av.length ? '<p class="viab-fora-tit">Atenção neste lote</p>' + av.map(function (a) { return '<p class="viab-aviso-item">' + esc(a) + "</p>"; }).join("") : "") +
      "</div></details>";
  }

  /* "Como a conta foi feita", com os números deste lote e deste pé-direito (refeito ao arrastar) */
  function comoConta(D, r, teto, T, pe, rg, hz, aMax) {
    var vol = D.volume, area = D.area_lote, temMax = D.ca_teto != null, li = [];
    var potBas = area != null && D.ca_bas != null ? area * D.ca_bas : null, potMax = area != null && temMax ? area * D.ca_teto : null;
    li.push("<b>Potencial pelo coeficiente.</b> " + (potBas != null ? n0(area) + " m² de lote × CA básico " + ca(D.ca_bas) + " = " + n0(potBas) + " m²" +
      (potMax != null ? "; × " + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + " = " + n0(potMax) + " m², com potencial adicional (outorga onerosa, TDC…)" : "") + "." +
      (aMax != null && Math.max(potBas, potMax || 0) > aMax ? " No Projeto Viário Prioritário a área total edificada vai até " + n0(aMax) + " m² (t.10): a conta usa esse teto." : "") :
      "Não verificado (" + (area == null ? "sem a área do lote" : "sem CA numérico") + ")."));
    if (!vol || !r) {
      li.push("<b>Projeção e andares.</b> Não verificado" + (D.motivo_volume ? ": " + esc(D.motivo_volume) : ".") );
      return conta(li);
    }
    var alt = vol.alternativa, naAlt = rg && rg.regime === "alternativa", fr = vol.frentes || [];
    if (alt) li.push("<b>Regra de afastamentos.</b> " + (naAlt ? "Vale a " + esc(alt.nome) + ": " + esc(alt.regra) : "Vale a " + esc(vol.regra)) +
      ". A conta faz também a outra, " + (naAlt ? esc(vol.regra) : "a " + esc(alt.nome) + ": " + esc(alt.regra)) + ", e fica com a que dá mais área.");
    if (naAlt && alt.af_frentes) fr = fr.map(function (f, i) { return { rua: f.rua, af: alt.af_frentes[i] === 0 ? null : alt.af_frentes[i], dispensado: alt.af_frentes[i] === 0 }; });
    var A = r.andares, n = A.length, afs = fr.map(function (f) { return f.af; });
    var mesmoAf = afs.every(function (x) { return x === afs[0]; });
    var txtAf = !fr.length ? "o afastamento frontal" : mesmoAf ? (afs[0] == null ? (fr[0].dispensado ? "nenhum afastamento frontal (dispensado até 13 m)" : "nenhum afastamento frontal exigido") : "o afastamento frontal de " + g(afs[0]) + " m" + (fr.length > 1 ? " em cada uma das " + fr.length + " frentes" : ""))
      : "o afastamento frontal de cada frente (" + fr.map(function (f) { return (f.af == null ? "sem exigência" : g(f.af) + " m") + " na " + esc(f.rua); }).join(", ") + ")";
    var p = "<b>Projeção de cada andar.</b> O contorno do lote (" + n0(vol.area_desenho) + " m²) menos " + txtAf;
    if (vol.fundos_m && D.lat_ade) p += ", os laterais de " + g(D.lat_ade.lateral) + " m (pela testada de " + g(D.lat_ade.testada) + " m) e os fundos de " + g(vol.fundos_m) + " m da " + esc(D.lat_ade.ades) + ", iguais em todos os andares";
    else {
      p += " e os laterais e de fundos da altura daquele andar";
      if (n) p += ": " + g(A[0].lateral) + " m no térreo" + (n > 1 && A[n - 1].lateral !== A[0].lateral ? ", " + g(A[n - 1].lateral) + " m no " + n + "º andar (laje a " + g(A[n - 1].altura) + " m)" : n > 1 ? ", o mesmo até o " + n + "º andar" : "");
    }
    var lims = [];
    if (vol.to_m2 != null) lims.push("pela TO de " + g(D.to_pct) + "% (" + n0(vol.to_m2) + " m²)");
    if (vol.tp_m2 != null) lims.push("pela área que pode deixar de ser permeável (" + n0(vol.area_desenho) + " − " + n0(vol.tp_m2) + " m² da TP de " + g(D.tp_pct) + "% = " + n0(Math.max(0, vol.area_desenho - vol.tp_m2)) + " m²)");
    if (lims.length) p += "; cada andar limitado " + lims.join(" e ");
    var tabC = naAlt ? alt.tabela : vol.tabela, hC = arredondarH(pe), linC = null;
    for (var q = 0; q < tabC.length; q++) if (tabC[q][0] === hC) linC = tabC[q];
    p += ". " + (n ? "Térreo: " + n0(A[0].area) + " m²" + (n > 1 ? "; " + n + "º andar: " + n0(A[n - 1].area) + " m²" : "") + "."
      : r.fim === "teto" && linC && linC[2] >= AREA_MIN ? "Térreo: " + n0(linC[2]) + " m², mas nenhum andar cabe sob o teto com este pé-direito."
      : D.hiper_nv ? "Com 5 m em todos os lados não sobra área já no térreo (suposição; veja a resposta)." : "Os afastamentos não deixam área já no térreo.");
    li.push(p);
    var c = "<b>Andares que cabem.</b> ";
    var depois = r.fim === "afastamentos" ? "no " + (n + 1) + "º andar, com laje a " + g((n + 1) * pe) + " m, os afastamentos já não deixam área"
      : r.fim === "limite_calculo" ? (vol.completo === false ? "o cálculo parou pelo tempo em " + vol.h_calculado + " m (acima, Não verificado)" : "o cálculo vai até 100 m") : "";
    if (D.hiper_nv && !n && r.fim !== "teto") {
      c += "Não verificado: depende de onde haverá aberturas nas laterais (Hipercentro, t.4). Com 5 m em todos os lados, a suposição do lado seguro, nenhum andar cabe.";
    } else if (teto) {
      var nTeto = 0;
      while (Math.round((nTeto + 1) * pe * 10000) / 10000 <= teto.m + EPS && nTeto < 400) nTeto++;
      c += (teto.regime ? "A regra usada vale até " + g(teto.m) + " m (acima disso, vale a outra regra): " + g(teto.m) + " m" : "Teto de " + g(teto.m) + " m (" + esc(teto.curto) + ")") +
        " ÷ pé-direito de " + d1(pe) + " m = " + and(nTeto) + (r.fim === "teto" ? "." : "; mas " + depois + ", então cabem " + n + ".");
    } else {
      c += "Sem teto de altura " + (T.quem.length ? "verificado (falta " + T.quem.join(" e ") + ")" : "registrado") + ": andares de " + d1(pe) + " m até " +
        (r.fim === "afastamentos" ? "os afastamentos não deixarem área: " + and(n) + "; " + depois + "." : "onde foi calculado: " + and(n) + "; " + depois + ".");
    }
    li.push(c);
    if (n) li.push("<b>Volume.</b> " + (n === 1 ? "O térreo soma " : "Os " + n + " andares somam ") + n0(r.area_volume) + " m², até " + g(r.altura_volume) + " m de altura.");
    function res(x, nome) {
      return nome + ": o menor entre " + n0(x.potencial) + " m² (coeficiente) e " + n0(r.area_volume) + " m² (volume) = <b>" + n0(x.area) + " m²</b>" +
        (x.andares ? ", em " + and(x.andares) + (x.limitante === "CA" && x.andares < n ? " (o CA se esgota no " + x.andares + "º)" : "") : "") + ".";
    }
    var rs = [];
    if (r.maximo) rs.push(res(r.maximo, "Com potencial adicional"));
    if (r.basico) rs.push(res(r.basico, r.maximo ? "Sem potencial adicional" : "Pelo CA básico"));
    if (hz) li.push("<b>Resultado.</b> Andares Não verificado: a " + esc(D.horizontal) + " admite apenas edificação horizontal (Anexo XII, t.12) e a lei não diz aqui quantos andares isso permite. " +
      (rs.length ? "Pelos afastamentos, sem essa restrição: " + rs.join(" ") : "Pelos afastamentos, o volume seria de " + n0(r.area_volume) + " m²."));
    else if (D.hiper_nv && !n && r.fim !== "teto") li.push("<b>Resultado.</b> Não verificado: a lei dispensa o lateral nas fachadas sem abertura no Hipercentro (t.4), e a conta não sabe onde haverá aberturas.");
    else li.push("<b>Resultado.</b> " + (rs.length ? rs.join(" ") : "Não verificado (sem a área do lote ou sem CA numérico): só o volume, " + n0(r.area_volume) + " m²."));
    return conta(li);
  }
  function conta(li) {
    return '<details class="viab-linha viab-conta" data-linha="conta"><summary>Como a conta foi feita</summary><ol>' + li.map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ol></details>";
  }

  /* 30/12 (redesenho pedido pelo Arthur): uma tela só. A resposta numa frase com um número grande; o prédio em corte, que se
     clica e se arrasta, ao lado de poucos controles; uma linha para o motivo e uma para os avisos. Todo o resto (os mesmos textos e
     números de antes) mora na vista de detalhe, em linhas que abrem: [data-vista="detalhe"].
     A seção é montada uma vez; ao mudar um controle só as respostas se refazem, então quem arrasta não perde o controle no
     meio do gesto e o que estava aberto continua aberto. */
  V.cfg = { outorga: "max", n: null, uso: "res", tam: 60 };
  function com(cfg, x) { var o = {}, k; for (k in cfg) o[k] = cfg[k]; for (k in x) o[k] = x[k]; return o; }
  function pintar(caixa, D, estudo, pe) {
    V.ultimo = { D: D, estudo: estudo, pe: pe };
    caixa.innerHTML = html(D, estudo, pe, V.cfg);
    caixa._num = null;
    var est = partes(D, estudo, pe, V.cfg).est;
    if (caixa._ligado) { if (V.mapa) V.mapa.dados(D, est, pe); return; }
    caixa._ligado = true;
    function de(ev, q) { return ev.target.closest ? ev.target.closest(q) : null; }
    function escolherN(n) {
      var rn = caixa.querySelector("#viab-n"); if (!rn) return;
      n = Math.max(1, Math.min(+rn.max, n));
      if (V.cfg.n === n && !caixa._previa) return;
      V.cfg.n = n; repintar(caixa, D, estudo, V.pe);
    }
    /* prévia: o mouse em cima mostra o que mudaria (número, corte e mapa), sem escolher; ao sair, volta */
    function previa(x) {
      var chave = x ? JSON.stringify(x) : null;
      if (chave === (caixa._previa || null)) return;
      caixa._previa = chave;
      repintar(caixa, D, estudo, V.pe, x);
    }
    function andarEm(ev) {
      var t = caixa.querySelector("[data-viab-torre]"); if (!t) return null;
      var r = t.getBoundingClientRect(), n = t.children.length;
      return Math.max(1, Math.min(n, n - Math.floor((ev.clientY - r.top) / r.height * n)));
    }
    caixa.addEventListener("input", function (ev) {
      if (ev.target.id === "viab-n") escolherN(+ev.target.value);
      else if (ev.target.id === "viab-pe") {
        var v = Math.round(+ev.target.value * 10) / 10, out = caixa.querySelector(".viab-pd output");
        out.textContent = d1(v) + " m"; ev.target.setAttribute("aria-valuetext", d1(v) + " m");
        clearTimeout(caixa._t); caixa._t = setTimeout(function () { V.pe = v; repintar(caixa, D, estudo, v); }, 60);
      }
    });
    var arrasta = false;
    caixa.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType !== "mouse" || ev.button || !de(ev, "[data-viab-cena]")) return;
      arrasta = true; ev.preventDefault(); escolherN(andarEm(ev));
    });
    caixa.addEventListener("pointermove", function (ev) {
      if (ev.pointerType !== "mouse") return;
      if (arrasta) return escolherN(andarEm(ev));
      var o = de(ev, "[data-viab-outorga]");
      if (de(ev, "[data-viab-cena]")) previa({ n: andarEm(ev) });
      else if (o && o.getAttribute("aria-pressed") === "false") previa({ outorga: o.getAttribute("data-viab-outorga"), n: null });
      else previa(null);
    });
    caixa.addEventListener("pointerleave", function () { if (!arrasta) previa(null); });
    document.addEventListener("pointerup", function (ev) { if (!arrasta) return; arrasta = false; if (!caixa.contains(ev.target)) previa(null); });
    caixa.addEventListener("click", function (ev) {
      var ab = de(ev, "[data-viab-abre]");
      if (ab) return abrirDetalhe(caixa, ab.getAttribute("data-viab-abre"), ab);
      if (de(ev, "[data-viab-volta]")) return fecharDetalhe(caixa);
      var ps = de(ev, "[data-viab-passo]"), rn = caixa.querySelector("#viab-n");
      if (ps && rn) return escolherN(+rn.value + +ps.getAttribute("data-viab-passo"));
      if (de(ev, "[data-viab-cena]")) return escolherN(andarEm(ev));   // no dedo, o toque escolhe; no mouse já escolheu ao apertar
      var b = de(ev, "[data-viab-outorga], [data-viab-uso], [data-viab-tam]");
      if (!b) return;
      if (b.hasAttribute("data-viab-outorga")) { V.cfg.outorga = b.getAttribute("data-viab-outorga"); V.cfg.n = null; }
      else if (b.hasAttribute("data-viab-uso")) V.cfg.uso = b.getAttribute("data-viab-uso");
      else V.cfg.tam = +b.getAttribute("data-viab-tam");
      [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      repintar(caixa, D, estudo, V.pe);
      try { if (window.gtag) window.gtag("event", "viabilidade_controle", { qual: b.hasAttribute("data-viab-outorga") ? "outorga" : b.hasAttribute("data-viab-uso") ? "uso" : "tamanho" }); } catch (e) {}
    });
    caixa.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && caixa.querySelector('[data-vista="detalhe"]')) { ev.stopPropagation(); fecharDetalhe(caixa); } });
    if (V.mapa) V.mapa.dados(D, est, pe);
  }
  /* a vista de detalhe entra por cima da mesma caixa; "Voltar" devolve a rolagem e o foco de onde a pessoa saiu */
  function rolaFicha(caixa) { var f = caixa.closest(".ficha"); return f && f.scrollHeight > f.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(f).overflowY) ? f : null; }   // computador: a ficha; celular: a página
  function aoAlto(caixa) {
    var f = rolaFicha(caixa), abas = document.querySelector(".ficha > .abas"), t = caixa.getBoundingClientRect().top - (abas ? Math.max(0, abas.getBoundingClientRect().bottom) : 70);
    if (f) f.scrollTop = 0; else if (t < 0) window.scrollBy(0, t);
  }
  function abrirDetalhe(caixa, linha, de) {
    var s = caixa.querySelector(".viab-sec"), f = rolaFicha(caixa);
    caixa._volta = { y: f ? f.scrollTop : window.scrollY, de: de };
    [].forEach.call(s.querySelectorAll("details.viab-linha"), function (d) { d.open = d.getAttribute("data-linha") === linha; });
    s.setAttribute("data-vista", "detalhe");
    aoAlto(caixa);
    var alvo = linha ? s.querySelector('[data-linha="' + linha + '"] > summary') : null;
    try { (alvo || s.querySelector("[data-viab-volta]")).focus({ preventScroll: true }); } catch (e) {}
    if (alvo && alvo.scrollIntoView && alvo.getBoundingClientRect().bottom > window.innerHeight - 80) alvo.scrollIntoView({ block: "center" });
  }
  function fecharDetalhe(caixa) {
    var s = caixa.querySelector(".viab-sec"), v = caixa._volta || {};
    s.setAttribute("data-vista", "estudo");
    var f = rolaFicha(caixa); if (f) f.scrollTop = v.y || 0; else if (v.y != null) window.scrollTo(0, v.y);
    var de = v.de && caixa.contains(v.de) ? v.de : caixa.querySelector("[data-viab-abre]");
    try { if (de) de.focus({ preventScroll: true }); } catch (e) {}
  }
  /* o número grande corre até o novo valor em vez de pular */
  function correr(caixa, el) {
    if (!el) return;
    var b = el.querySelector("b"), alvo = +el.getAttribute("data-n"), de = caixa._num;
    cancelAnimationFrame(caixa._quadro);
    if (de == null || isNaN(alvo) || Math.abs(de - alvo) < 1) { caixa._num = isNaN(alvo) ? null : alvo; return; }
    var t0 = null;
    b.textContent = n0(de);
    caixa._quadro = requestAnimationFrame(function passo(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / 260), v = de + (alvo - de) * (1 - Math.pow(1 - k, 3));
      caixa._num = v; b.textContent = n0(v);
      if (k < 1) caixa._quadro = requestAnimationFrame(passo); else caixa._num = alvo;
    });
  }
  /* o corte muda no lugar (as faixas crescem e encolhem); só é refeito quando muda a quantidade de andares que cabem */
  function trocarCorte(el, novo) {
    if (!el) return;
    var t = document.createElement("div"); t.innerHTML = novo;
    var a = el.querySelectorAll("[data-p]"), b = t.querySelectorAll("[data-p]");
    var igual = a.length === b.length && a.length > 0 && [].every.call(a, function (x, i) { return x.getAttribute("data-p") === b[i].getAttribute("data-p"); });
    if (!igual) { el.innerHTML = novo; return; }
    [].forEach.call(a, function (x, i) {
      x.className = b[i].className; x.setAttribute("style", b[i].getAttribute("style") || "");
      if (!x.hasAttribute("data-viab-torre") && !b[i].querySelector("[data-p]") && x.innerHTML !== b[i].innerHTML) x.innerHTML = b[i].innerHTML;
    });
  }
  function repintar(caixa, D, estudo, pe, previa) {
    var cfg = previa ? com(V.cfg, previa) : V.cfg, p = partes(D, estudo, pe, cfg), e = p.est, m = e.monte;
    var topo = caixa.querySelector(".viab-topo"), resto = caixa.querySelector(".viab-resto"), sec = caixa.querySelector(".viab-sec");
    if (!topo || !resto) return pintar(caixa, D, estudo, pe);
    if (!previa) caixa._previa = null;
    sec.classList.toggle("em-previa", !!previa);
    var velho = topo.querySelector(".viab-grande[data-n]");
    if (velho && caixa._num == null) caixa._num = +velho.getAttribute("data-n");
    topo.querySelector(".viab-resposta").outerHTML = p.resposta;
    correr(caixa, topo.querySelector(".viab-grande[data-n]"));
    trocarCorte(caixa.querySelector(".viab-corte"), corteVivo(D, e, pe));
    if (V.mapa) V.mapa.dados(D, e, pe);
    var mv = caixa.querySelector(".viab-motivo"); if (mv.innerHTML !== p.motivo) mv.innerHTML = p.motivo;
    var us = caixa.querySelector(".viab-uso-res"); if (us) us.innerHTML = usoCurto(D, e, cfg);
    if (previa) return;
    V.ultimo = { D: D, estudo: estudo, pe: pe };
    var abertos = {};
    [].forEach.call(caixa.querySelectorAll("details[data-linha]"), function (d) { abertos[d.getAttribute("data-linha")] = d.open; });
    topo.innerHTML = topo.querySelector(".viab-resposta").outerHTML + p.porque;
    correr(caixa, topo.querySelector(".viab-grande[data-n]"));
    resto.innerHTML = p.resto;
    caixa.querySelector(".viab-avisos").innerHTML = p.avisos;
    [].forEach.call(caixa.querySelectorAll("details[data-linha]"), function (d) { d.open = !!abertos[d.getAttribute("data-linha")]; });
    var fala = caixa.querySelector(".viab-anuncio"); if (fala) fala.textContent = p.anuncio;   // só o resumo é lido em voz alta
    var bo = caixa.querySelectorAll("[data-viab-outorga] small");
    if (bo.length === 2) { bo[0].textContent = e.basArea != null ? n0(e.basArea) + " m²" : ""; bo[1].textContent = e.maxArea != null ? n0(e.maxArea) + " m²" : ""; }
    var rn = caixa.querySelector("#viab-n");
    if (rn && m) { rn.max = m.nMax; if (+rn.value !== m.N) rn.value = m.N; rn.setAttribute("aria-valuetext", and(m.N)); var o = caixa.querySelector(".viab-n output"); if (o) o.textContent = and(m.N); }
    var tm = caixa.querySelector(".viab-tam"); if (tm) tm.classList.toggle("some", cfg.uso === "com");
  }
  function html(D, estudo, pe, cfg) {
    var p = partes(D, estudo, pe, cfg), corte = corteVivo(D, p.est, pe);
    return '<section class="fsec viab-sec" data-vista="estudo" aria-label="Viabilidade">' +
      '<header class="fsec-cab viab-cab"><button type="button" data-viab-volta><span aria-hidden="true">‹</span> Voltar</button><h3>A conta completa</h3></header>' +
      '<div class="viab-topo">' + p.resposta + p.porque + "</div>" + '<p class="viab-anuncio so-leitor" aria-live="polite" aria-atomic="true"></p>' +
      '<div class="viab-avisos">' + p.avisos + "</div>" +
      '<div class="viab-corpo' + (corte ? "" : " sem-corte") + '"><div class="viab-corte">' + corte + "</div>" + controles(D, p.est, pe, cfg || {}, p.pd) + "</div>" +
      '<div class="viab-motivo">' + p.motivo + "</div>" +
      '<div class="viab-resto">' + p.resto + "</div>" +
      '<div class="viab-rodape"><button type="button" data-viab-abre="">Ver a conta completa <span aria-hidden="true">›</span></button><p>Estimativa preliminar. Não substitui responsável técnico nem a consulta à Prefeitura.</p></div></section>';
  }

  /* ---------- 28/12: para quem não é da área ----------
     "Em palavras simples" logo abaixo do número; "Monte o seu prédio" responde às perguntas de quem tem o lote (quantos andares,
     com ou sem outorga, para quê, quantos apartamentos); "O que quer dizer cada termo" com os números deste lote. A conta é a
     mesma de cima (resumir): aqui só se escolhe quantos andares usar e como a área se divide entre eles. */
  function vezes(v) { return ca(v) + (v >= 2 ? " vezes" : " vez"); }
  function simples(D, r, princ, teto, pe) {
    var t;
    if (princ.limitante === "CA" && princ.andares) t = "Somando todos os andares, a construção pode ter até " + vezes(princ.ca) + " a área do terreno" +
      (D.area_lote != null ? " (" + n0(D.area_lote) + " m² × " + ca(princ.ca) + ")" : "") + ". É isso que segura aqui: pela altura e pelas distâncias das divisas, caberia mais.";
    else if (r.fim === "teto" && teto && !teto.regime && r.n_volume) t = "O prédio pode subir até " + g(teto.m) + " m de altura; com andares de " + d1(pe) + " m, são " + and(r.n_volume) + ". É a altura que segura aqui.";
    else if (r.fim === "afastamentos" && r.n_volume) t = "A lei manda deixar distância das divisas, e essa distância aumenta com a altura do prédio. Acima de " + and(r.n_volume) + " não sobra área para mais um.";
    return t ? '<p class="viab-simples"><span>Em palavras simples</span>' + t + "</p>" : "";
  }
  /* a área de N andares dividida o mais por igual possível, sem passar do máximo de cada andar (o de cima pode ser menor) */
  function encher(caps, total) {
    var n = caps.length, ord = caps.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return a[0] - b[0]; }), out = caps.map(function () { return 0; }), resto = total;
    for (var j = 0; j < n; j++) {
      var nivel = resto / (n - j), c = ord[j][0];
      if (c <= nivel) { out[ord[j][1]] = c; resto -= c; }
      else { for (var k = j; k < n; k++) out[ord[k][1]] = nivel; break; }
    }
    return out;
  }
  /* o que a pessoa escolheu em "Monte o seu prédio": andares, área de cada um e o total */
  function monte(D, e, pe, cfg) {
    var r = e.r, p = e.princ;
    if (!r || !p || e.hiper || !r.n_volume) return null;
    var nMax = e.hz ? 1 : r.n_volume, padrao = Math.max(1, Math.min(nMax, p.andares || nMax));
    var N = Math.max(1, Math.min(nMax, cfg.n || padrao));
    var caps = r.andares.slice(0, N).map(function (a) { return a.area; }), soma = 0;
    caps.forEach(function (c) { soma += c; });
    var pot = p.potencial != null ? p.potencial : null, total = pot != null ? Math.min(soma, pot) : soma;
    return { N: N, nMax: nMax, padrao: padrao, soma: r1(soma), pot: pot, total: pot != null && total === pot ? pot : r1(total), por: encher(caps, total) };
  }
  function resultado(D, e, pe, cfg) {
    var m = e.monte, r = e.r;
    if (!m) return "";
    var h = '<p class="viab-res-tit"><b>' + and(m.N) + "</b> · " + g(m.N * pe) + " m de altura · <b>" + n0(m.total) + " m²</b></p>";
    if (m.pot != null && m.soma > m.pot + 0.5) h += "<p>Com " + and(m.N) + " caberiam " + n0(m.soma) + " m² pelos afastamentos, mas o coeficiente deixa " + n0(m.pot) + " m² no total: os andares ficam menores que o máximo.</p>";
    else if (m.pot != null && m.soma < m.pot - 0.5) h += "<p>Ainda sobram " + n0(m.pot - m.soma) + " m² do coeficiente" + (m.N < m.nMax ? ": dá para subir mais." : ". Mais um andar não cabe: " + depoisDoVolume(r, e.teto, D) + ".") + "</p>";
    else if (m.pot != null) h += "<p>Usa todo o coeficiente.</p>";
    var a0 = m.por[0], aN = m.por[m.N - 1];
    h += "<p>" + (m.N === 1 ? "Um andar só, de " + n0(a0) + " m²" : Math.abs(a0 - aN) < 1 ? "Cada andar com cerca de " + n0(a0) + " m²" : "Do térreo, com " + n0(a0) + " m², ao " + m.N + "º andar, com " + n0(aN) + " m²") +
      (D.area_lote ? "; o térreo cobre " + Math.round(100 * a0 / D.area_lote) + "% do terreno" : "") + ".</p>";
    if (e.hz) h += "<p>Mais de um pavimento: " + NV + " (só edificação horizontal nesta ADE).</p>";
    if (cfg.uso === "com") h += "<p>Para comércio, serviço ou escritório, a quota de terreno (que limita as moradias) não vale. Se o uso é permitido nesta rua: " + NV + ".</p>";
    else {
      var tam = cfg.tam || 60, porArea = Math.floor(m.total / tam), q = D.unidades;
      if (q === 0) h += "<p>O terreno é menor que a quota de " + g(D.quota) + " m² por moradia: menos de uma unidade.</p>";
      else if (q != null && porArea > q) h += "<p>Pela área, caberiam " + porArea + " apartamentos de " + tam + " m², mas a quota de terreno deixa <b>" + (q === 1 ? "uma unidade" : q + " unidades") + "</b> neste lote.</p>";
      else h += "<p>Cabem cerca de <b>" + porArea + (porArea === 1 ? " apartamento" : " apartamentos") + "</b> de " + tam + " m²" + (q == null && !D.quota_sem_limite ? " (a quota deste lote: " + NV + ")" : "") + ". Corredor, escada e garagem vêm por cima, até um limite.</p>";
    }
    return h;
  }
  /* o prédio em corte: uma faixa por andar (largura = área que cabe nele), cheio o que o prédio usa, claro o que ainda caberia; as
     linhas dizem onde cada limite para. Clicar ou arrastar escolhe os andares (a régua ao lado faz o mesmo pelo teclado) */
  function corteVivo(D, e, pe) {
    var r = e.r, m = e.monte;
    if (!r || !m || e.hz || r.n_volume < 2) return "";
    var T = r.n_volume, A = r.andares, aMax = 0, p = e.princ, nCA = p.limitante === "CA" ? p.andares : null, li = "", k;
    A.forEach(function (a) { aMax = Math.max(aMax, a.area); });
    for (k = T - 1; k >= 0; k--) li += '<i data-p="f" class="' + (k < m.N ? "usa" : "") + '" style="--c:' + (100 * A[k].area / aMax).toFixed(1) + "%;--w:" + (k < m.N ? Math.min(100, 100 * m.por[k] / aMax) : 0).toFixed(1) + '%"></i>';
    function pos(n) { return ' style="--p:' + (n / T).toFixed(4) + '"'; }
    var tt = e.teto, fim = r.fim === "teto" && tt ? (tt.regime ? "acima de " + g(tt.m) + " m vale outra regra" : "limite de altura: " + g(tt.m) + " m") : r.fim === "afastamentos" ? "limite dos afastamentos" : "até aqui foi calculado";
    var perto = nCA != null && (T - nCA) / T < 0.2;   // os dois limites colados: só o que segura
    return '<div class="vp-cena" data-viab-cena style="--t:' + T + '" role="img" aria-label="Corte do prédio: ' + and(m.N) + " de " + T + ' que caberiam pela altura e pelos afastamentos" title="Clique ou arraste para escolher os andares"><div class="vp-torre" data-p="t" data-viab-torre>' + li + "</div>" +
      '<span class="vp-agora" data-p="a"' + pos(m.N) + "><b>" + m.N + "º</b>" + g(m.N * pe) + " m</span>" +
      '<span class="vp-lim' + (nCA == null ? " segura" : "") + (perto ? " some" : "") + '" data-p="l"' + pos(T) + "><em>" + fim + "</em></span>" +
      '<span class="vp-lim segura' + (nCA == null ? " some" : "") + '" data-p="l"' + pos(nCA || T) + "><em>" + (e.pvp ? "limite de área do PVP" : "coeficiente acaba aqui") + "</em></span></div>";
  }
  function seg(attr, itens, sel, rot) {
    return '<div class="est-seg" role="group" aria-label="' + rot + '">' + itens.map(function (x) {
      return '<button type="button" ' + attr + '="' + x[0] + '" aria-pressed="' + (x[0] === sel) + '">' + x[1] + "</button>";
    }).join("") + "</div>";
  }
  function usoCurto(D, e, cfg) {
    var m = e.monte; if (!m) return "";
    if (cfg.uso === "com") return "Uso permitido nesta rua: " + NV;
    var porArea = Math.floor(m.total / (cfg.tam || 60)), q = D.unidades;
    if (q === 0) return "<b>Menos de uma moradia</b>: o terreno é menor que a quota";
    if (q != null && porArea > q) return "<b>" + (q === 1 ? "Uma moradia" : q + " moradias") + "</b>, o limite da quota de terreno";
    if (!porArea) return "Área menor que um apartamento de " + (cfg.tam || 60) + " m²";
    return "Cerca de <b>" + porArea + (porArea === 1 ? " apartamento" : " apartamentos") + "</b>" + (q == null && !D.quota_sem_limite ? " (quota: " + NV + ")" : "");
  }
  function controles(D, e, pe, cfg, pd) {
    var m = e.monte, h = '<div class="viab-monte" role="group" aria-label="Monte o seu prédio">';
    if (e.escolha) h += '<div class="vc"><p class="viab-q">Pagar outorga para construir mais?</p>' + seg("data-viab-outorga", [["bas", "Não <small>" + (e.basArea != null ? n0(e.basArea) + " m²" : "") + "</small>"], ["max", "Sim, com outorga <small>" + (e.maxArea != null ? n0(e.maxArea) + " m²" : "") + "</small>"]], e.querBas ? "bas" : "max", "Potencial adicional") + "</div>";
    if (m && m.nMax > 1) h += '<div class="vc"><label class="est-faixa viab-n" for="viab-n"><span>Quantos andares? <output>' + and(m.N) + '</output></span></label><div class="viab-regua"><button type="button" data-viab-passo="-1" aria-label="Um andar a menos">−</button><input type="range" id="viab-n" min="1" max="' + m.nMax + '" step="1" value="' + m.N + '" aria-valuetext="' + and(m.N) + '"><button type="button" data-viab-passo="1" aria-label="Um andar a mais">+</button></div>' + pd + "</div>";
    else h += '<div class="vc">' + pd + "</div>";
    if (m) h += '<div class="vc"><p class="viab-q">Para quê?</p>' + seg("data-viab-uso", [["res", "Moradia"], ["com", "Comércio"]], cfg.uso === "com" ? "com" : "res", "Uso") +
      '<p class="viab-uso-res">' + usoCurto(D, e, cfg) + '</p><div class="viab-tam' + (cfg.uso === "com" ? " some" : "") + '">' + seg("data-viab-tam", [[40, "40 m²"], [60, "60 m²"], [90, "90 m²"], [150, "150 m²"]], cfg.tam || 60, "Tamanho do apartamento") + "</div></div>";
    return h + "</div>";
  }
  function glossario(D, e, pe) {
    var vol = D.volume || {}, l = [];
    if (D.ca_bas != null) l.push("<b>Coeficiente de aproveitamento (CA)</b>: quantas vezes a área do terreno dá para construir, somando todos os andares. Aqui o básico é " + ca(D.ca_bas) + (D.area_lote != null ? ": " + n0(D.area_lote) + " m² de terreno, até " + n0(D.area_lote * D.ca_bas) + " m² construídos" : "") + ".");
    if (D.ca_teto != null) l.push("<b>Potencial adicional e outorga onerosa</b>: construir acima do básico, até o " + esc(D.ca_teto_nome) + " (" + ca(D.ca_teto) + "), pagando à Prefeitura (outorga onerosa) ou usando um direito de construir comprado de outro imóvel (TDC).");
    var af = (vol.frentes || []).map(function (f) { return f.af; }).filter(function (x) { return x != null; });
    l.push("<b>Afastamentos</b>: a distância obrigatória entre o prédio e as divisas do terreno. Na frente" + (af.length ? ", aqui, " + g(Math.max.apply(null, af)) + " m" : "") + "; nas laterais e nos fundos, uma distância que cresce com a altura.");
    if (D.to_pct != null) l.push("<b>Taxa de ocupação (TO)</b>: a parte do terreno que o prédio pode cobrir, vista de cima. Aqui, " + g(D.to_pct) + "%.");
    if (D.tp_pct != null) l.push("<b>Taxa de permeabilidade (TP)</b>: a parte do terreno que fica sem construção nem piso, para a chuva infiltrar. Aqui, " + g(D.tp_pct) + "%.");
    if (D.quota) l.push("<b>Quota de terreno</b>: quanto de terreno cada moradia precisa. A área do terreno ÷ " + g(D.quota) + " m² dá o máximo de unidades.");
    l.push("<b>Pé-direito, de piso a piso</b>: a altura de cada andar. Não é regra da lei, é escolha do projeto (aqui, " + d1(pe) + " m).");
    l.push("<b>Área líquida</b>: a área que conta no coeficiente. Uso comum e garagem, até um limite, ficam fora e vêm por cima.");
    return '<details class="viab-linha viab-termos" data-linha="termos"><summary>O que quer dizer cada termo</summary><ul>' + l.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul></details>";
  }
  function partes(D, estudo, pe, cfg) {
    cfg = cfg || {};
    var T = tetoDoLote(estudo.tetos, D), vol = D.volume, area = D.area_lote, aMax = D.pvp && D.pvp.area_max ? +D.pvp.area_max : null;
    var rg = vol ? resumirRegimes(vol, pe, T.teto, area, D.ca_bas, D.ca_teto, aMax) : null;
    var r = rg ? rg.r : null, teto = rg ? rg.teto : T.teto, alt = vol && vol.alternativa, hz = !!(D.horizontal && r);
    var temMax = D.ca_teto != null;
    /* o potencial adicional que não acrescenta nada (o volume ou o teto param antes): a resposta em destaque é o básico */
    /* só edificação horizontal: compara um pavimento com um pavimento, não a soma dos andares */
    function umPav(x) { return Math.min(r.terreo_area, x.potencial); }
    var semGanho = !!(r && r.maximo && r.basico && (hz ? umPav(r.maximo) <= umPav(r.basico) + 0.5 : r.maximo.area <= r.basico.area + 0.5));
    /* "Sem outorga" (Monte o seu prédio): a resposta em destaque passa a ser a do CA básico, e a com potencial adicional vai embaixo */
    var escolhaOutorga = temMax && !semGanho && (r ? !!(r.maximo && r.basico) : D.ca_bas != null && area != null);
    var querBas = escolhaOutorga && cfg.outorga === "bas";
    var princ = r ? (semGanho || querBas ? r.basico : (r.maximo || r.basico)) : null, mostraMax = temMax && !semGanho && !querBas;
    var potMax = area != null && temMax ? Math.min(r2(area * D.ca_teto), aMax == null ? Infinity : aMax) : null;
    var potBas = area != null && D.ca_bas != null ? Math.min(r2(area * D.ca_bas), aMax == null ? Infinity : aMax) : null;
    var anuncio, destaque = null;   // destaque: o número em m² da resposta (null = Não verificado)
    /* a linha da tabela do térreo para este pé-direito: a projeção dele mesmo quando o teto não deixa nenhum andar */
    var linhaT = null;
    if (r) {
      var tabT = rg.regime === "alternativa" ? vol.alternativa.tabela : vol.tabela, hT = arredondarH(pe);
      for (var q = 0; q < tabT.length; q++) if (tabT[q][0] === hT) linhaT = tabT[q];
    }
    var tetoMenor = !!(r && !r.n_volume && r.fim === "teto");   // o teto não chega a um andar deste pé-direito
    var hiperNV = !!(D.hiper_nv && r && !r.n_volume && !tetoMenor);   // Hipercentro: os 5 m supostos em todos os lados zeram o lote
    var pvpLimita = !!(princ && aMax != null && area != null && area * princ.ca > aMax + 0.005);   // os 1.000 m² do PVP, não o CA
    var est = { r: r, rg: rg, princ: princ, hz: hz, hiper: hiperNV, teto: teto, escolha: escolhaOutorga, querBas: querBas, pvp: pvpLimita,
      basArea: r && r.basico ? (hz ? umPav(r.basico) : r.basico.area) : potBas, maxArea: r && r.maximo ? (hz ? umPav(r.maximo) : r.maximo.area) : potMax };
    var mt = est.monte = monte(D, est, pe, cfg);
    /* 1. a resposta: uma frase com um número grande */
    function grande(v) { return '<p class="viab-grande" data-n="' + Math.round(v) + '"><b>' + n0(v) + "</b> <i>m²</i></p>"; }
    function antes(t) { return '<p class="viab-antes">' + t + "</p>"; }
    var comOuSem = escolhaOutorga ? (querBas ? "Sem outorga, neste lote" : "Com outorga, neste lote") : "Neste lote";
    var h = '<div class="viab-resposta">', porque = "", sem = "";
    var k = '<p class="viab-k">' + (mostraMax ? "Com potencial adicional (outorga onerosa, TDC…) · " + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) : "Pelo CA básico" + (D.ca_bas != null ? " " + ca(D.ca_bas) : "") + (D.ca_bas_ressalva ? ", " + esc(D.ca_bas_ressalva) : "")) + "</p>";
    h += k;
    if (hiperNV) {
      h += antes("Quanto cabe neste lote") + '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">depende de onde haverá aberturas nas laterais</p>';
      anuncio = "área não verificada";
    } else if (princ && !hz) {
      destaque = princ.area;
      if (mt) {
        var igualP = mt.N === mt.padrao;
        h += antes(igualP ? comOuSem + " cabem até" : "O seu prédio teria") + grande(mt.total) + '<p class="viab-andares"><strong>em ' + and(mt.N) + "</strong> " + g(mt.N * pe) + " m de altura" +
          (igualP ? "" : mt.N < mt.padrao ? ". Ainda dá para subir." : ". Mesma área, andares menores.") + "</p>";
        anuncio = n0(mt.total) + " m² em " + and(mt.N);
      } else { h += antes(comOuSem + " cabem") + grande(princ.area) + '<p class="viab-andares">nenhum andar cabe</p>'; anuncio = n0(princ.area) + " m² em nenhum andar"; }
      sem = simples(D, r, princ, teto, pe);
    } else if (hz && princ) {
      /* só edificação horizontal (t.12): a lei não diz quantos andares; o destaque é UM pavimento, nunca a soma de vários */
      destaque = umPav(princ);
      h += antes(comOuSem + " cabem até") + grande(destaque) + '<p class="viab-andares">em <b>um pavimento</b>; mais andares: ' + NV + " (só edificação horizontal nesta ADE)</p>";
      anuncio = n0(destaque) + " m² em um pavimento, andares não verificados";
    } else if (D.horizontal) {
      h += antes("Quanto cabe neste lote") + '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">só edificação horizontal nesta ADE, sem o desenho dos afastamentos</p>';
    } else if (potMax != null || potBas != null) {
      destaque = mostraMax && potMax != null ? potMax : potBas;
      h += antes(comOuSem + " cabem, pelo coeficiente, até") + grande(destaque) + '<p class="viab-andares">andares: ' + NV + "</p>";
      anuncio = n0(destaque) + " m², andares não verificados";
    } else {
      h += antes("Quanto cabe neste lote") + '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">' + (area == null ? "sem a área do lote" : "sem coeficiente numérico") + "</p>";
    }
    var resposta = h + "</div>";
    if (hiperNV) { /* sem número, sem comparação de potencial */ }
    else if (semGanho) sem += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + "), a outorga não acrescenta: " +
      (hz ? "a área de um pavimento" : r.fim === "teto" ? (teto && teto.regime ? "o limite de altura da regra usada" : "o teto de altura") : "o volume") + " limita antes de passar do básico.</p>";
    else if (mostraMax && r && r.basico) sem += '<p class="viab-sem">Sem potencial adicional (CA básico ' + ca(D.ca_bas) + "): <b>" +
      (hz ? n0(umPav(r.basico)) + " m²</b> em um pavimento" : n0(r.basico.area) + " m²</b> em <b>" + and(r.basico.andares) + "</b>") + ".</p>";
    else if (mostraMax && !r && potBas != null && !D.horizontal) sem += '<p class="viab-sem">Sem potencial adicional (CA básico ' + ca(D.ca_bas) + "): <b>" + n0(potBas) + " m²</b>.</p>";
    else if (querBas && r && r.maximo) sem += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + ", pagando outorga onerosa): <b>" +
      (hz ? n0(umPav(r.maximo)) + " m²</b> em um pavimento" : n0(r.maximo.area) + " m²</b> em <b>" + and(r.maximo.andares) + "</b>") + ".</p>";
    else if (querBas && !r && potMax != null && !D.horizontal) sem += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + ", pagando outorga onerosa): <b>" + n0(potMax) + " m²</b>.</p>";
    /* o motivo em uma linha; o texto inteiro fica em "Por que esse número?" */
    var mot = "";
    if (hiperNV) mot = "No Hipercentro, a lei não dá uma distância única para as laterais.";
    else if (hz) mot = "Nesta ADE a lei admite <b>só edificação horizontal</b>.";
    else if (tetoMenor) mot = "O limite aqui é a <b>altura</b>: o teto de " + g(teto.m) + " m é menor que um andar.";
    else if (r && !r.n_volume) mot = "O limite aqui são os <b>afastamentos</b>: as distâncias das divisas não deixam área.";
    else if (r && princ) {
      if (pvpLimita && princ.limitante === "CA") mot = "O limite aqui é a <b>área total</b>: até " + n0(aMax) + " m² no Projeto Viário Prioritário.";
      else if (princ.limitante === "CA") mot = "O limite aqui é o <b>coeficiente</b>: " + vezes(princ.ca) + " a área do terreno.";
      else if (r.fim === "teto") mot = "O limite aqui é a <b>altura</b>: " + (teto.regime ? "a regra usada vale até " + g(teto.m) + " m." : g(teto.m) + " m (" + esc(teto.curto) + ").");
      else if (r.fim === "afastamentos") mot = "O limite aqui são os <b>afastamentos</b>, as distâncias das divisas" + (vol.fundos_m ? "." : ", que crescem com a altura.");
      else mot = "O cálculo vai até " + (vol.completo === false ? vol.h_calculado : 100) + " m de altura; acima disso, Não verificado.";
    } else if (D.motivo_volume) mot = esc(D.motivo_volume.split(/[:.](?:\s|$)/)[0]) + ".";   // a primeira frase; inteiro em "Por quê?"
    if (semGanho && !hiperNV) mot += " A outorga não acrescenta área.";
    if (D.ca_bas_ressalva && !mostraMax) mot += " Vale " + esc(D.ca_bas_ressalva) + ".";
    if (r && princ) {
      var lim, seguro = "", limAfast = r.fim === "afastamentos" || r.andares.some(function (a) { return a.limitante === "afastamentos"; });
      /* "suposição do lado seguro… pode caber mais" só quando é verdade: o servidor diz se há suposição, e ela só pesa se os
         afastamentos limitam algum andar e a resposta não é limitada pelo CA */
      if (D.lat_seguro && limAfast && princ.limitante !== "CA" && !tetoMenor) seguro = esc(D.lat_seguro);
      if (!D.fator_b_real && r.andares.some(function (a) { return a.h > 12; })) seguro += " Acima de 12 m, os laterais usam B = 4, o mais exigente, porque a centralidade local não foi verificada.";
      var deixa = r.fim === "teto" && teto && teto.regime ? "Até " + g(teto.m) + " m, nesta regra, o volume comporta até " : "O volume que a lei deixa comporta até ";
      if (hiperNV) lim = "No Hipercentro a lei dispensa o afastamento lateral nas fachadas sem abertura e, onde houver abertura, pede o diâmetro de iluminação do Código de Edificações; nos fundos, 5 m no mínimo (Anexo XII, t.4). " +
        "A conta não sabe onde haverá aberturas: com 5 m em todos os lados não sobra área, mas com os laterais dispensados sobraria. Por isso a área fica Não verificado.";
      else if (tetoMenor) lim = "O teto de altura de " + g(teto.m) + " m, " + esc(teto.nome) + ", é menor que um andar de " + d1(pe) + " m (o pé-direito suposto): nenhum andar cabe.";
      else if (!r.n_volume) lim = "Pelos afastamentos, não sobra área construível neste lote: o recuo das divisas consome o terreno já no térreo." + seguro;
      else if (hz) lim = "A " + esc(D.horizontal) + " admite apenas edificação horizontal (Anexo XII, t.12), e a lei não diz aqui quantos andares isso permite: andares Não verificado. " +
        "Pelos afastamentos" + (r.fim === "teto" ? " e pelo teto de altura" : "") + ", caberiam até " + and(r.n_volume) + " (" + n0(r.area_volume) + " m²); em um só pavimento, " + n0(r.terreo_area) + " m²." + seguro;
      else if (princ.limitante === "CA") lim = (pvpLimita ? "O que limita é a <b>área total edificada de até " + n0(aMax) + " m² do Projeto Viário Prioritário</b> (t.10), antes do CA." : "O que limita é o <b>coeficiente (CA)</b>.") +
        " " + deixa + and(r.n_volume) + " (" + n0(r.area_volume) + " m²); " + depoisDoVolume(r, teto, D) + "." + seguro;
      else lim = "O que limita " + (r.fim === "afastamentos" ? "são " : "é ") + "<b>" + explicarFim(r, teto, D) + "</b>: cabem " + and(r.n_volume) + ", " + n0(r.area_volume) + " m². Faltam " + n0(princ.sobra_ca) + " m² para " +
        (pvpLimita ? "chegar aos " + n0(aMax) + " m² do Projeto Viário Prioritário" : "usar todo o CA" + (mostraMax ? "" : " básico")) + "." + seguro;
      /* andares muito pequenos no alto: dizer, sem inventar área mínima da lei */
      if (!hz && princ.andares) {
        var usados = r.andares.slice(0, princ.andares), nPeq = 0, menorA = Infinity;
        for (var u = usados.length - 1; u >= 0 && usados[u].area < 20; u--) { nPeq++; menorA = Math.min(menorA, usados[u].area); }
        if (nPeq) lim += " " + (nPeq === usados.length ? (nPeq === 1 ? "O único andar tem " : "Todos os " + nPeq + " andares têm ") : nPeq === 1 ? "O último andar contado tem " : "Os " + nPeq + " últimos andares contados têm ") +
          "menos de 20 m²" + (nPeq === 1 ? " (" + d1(menorA) + " m²)" : " (o menor, " + d1(menorA) + " m²)") + ": confira se essa área serve ao projeto.";
      }
      porque += '<p class="viab-limita">' + lim + "</p>";
    } else if (!vol && D.motivo_volume) porque += '<p class="viab-limita">' + esc(D.motivo_volume) + "</p>";
    if (rg && alt) {
      var outra = rg.outra, esta = chaveRegime(r);
      var igualA = outra >= esta - 0.5;
      porque += '<p class="viab-limita viab-regra">Regra usada: <b>' + esc(rg.regime === "alternativa" ? alt.nome : vol.regra) + "</b>" + (rg.regime === "alternativa" ? ": " + esc(alt.regra) : "") + ". " +
        (rg.regime === "alternativa" ? "Acima de " + g(alt.ate_m) + " m vale a outra regra (veja Como a conta foi feita), que aqui " + (igualA ? "dá a mesma área." : "dá menos área.")
          : "A " + esc(alt.nome) + " " + (igualA ? "daria a mesma área." : "daria menos área.")) + "</p>";
    }
    if (destaque != null) porque += '<p class="viab-nota">' + (princ && princ.limitante === "volume" && r.n_volume && !hz
      ? "Aqui quem limita é o volume: os m² acima são a área total que cabe nos andares, e a área líquida, a que conta no coeficiente, é menor, porque uso comum e estacionamento ocupam parte dele (Anexo XII, t.7.1)."
      : "Os m² são de área líquida, a que conta no coeficiente. Uso comum e estacionamento, até 0,7 m² por m² de área líquida das unidades autônomas, não entram nela (Anexo XII, t.7.1): vêm por cima e podem pedir mais andares.") + "</p>";
    porque = sem + porque;
    if (porque) porque = '<details class="viab-linha viab-porque" data-linha="porque"><summary>' + (destaque == null ? "Por que não há um número?" : "Por que esse número?") + "</summary><div>" + porque + "</div></details>";
    var motivo = mot ? "<p>" + mot + (porque ? ' <button type="button" class="viab-link" data-viab-abre="porque">Por quê?</button>' : "") + "</p>" : "";
    /* o que falta verificar da altura: aqui ou em "Atenção neste lote", pela MESMA condição (faltaNoTopo), nunca nos dois */
    /* 2. o pé-direito suposto */
    var pd = '<details class="viab-pd' + (vol ? "" : " some") + '" data-linha="pd"><summary>Cada andar com <output>' + d1(pe) + ' m</output><em>mudar</em></summary>' +
      '<label class="so-leitor" for="viab-pe">Altura de cada andar (pé-direito, de piso a piso)</label><input type="range" id="viab-pe" min="2.5" max="6" step="0.1" value="' + pe + '" aria-valuetext="' + d1(pe) + ' m"' + (vol ? "" : " disabled") + '>' +
      '<small>Altura de piso a piso. Não é regra da lei: é escolha do seu projeto.</small></details>';
    /* 3. o desenho */
    var corte = r && !hz ? desenho(r, D, teto) : "";
    h = "";
    /* 4. o porquê */
    var c = "";
    c += cel("Área do lote", area != null ? m2(area) : NV, area == null ? "lote não identificado" : D.area_fonte === "desenho" ? "medida no contorno do CTM (o cadastro não traz a área)" : "Cadastro Técnico (CTM)");
    if (vol) {
      /* sem andar (teto menor que um andar), a projeção é a da tabela no H do térreo, não zero */
      var tA = r.n_volume ? r.terreo_area : linhaT ? +linhaT[2] : 0, tLim = r.n_volume ? r.terreo_limitante : linhaT ? linhaT[3] : null;
      var lt = tLim === "TO" ? "limitada pela TO de " + g(D.to_pct) + "% (" + n0(vol.to_m2) + " m²); os afastamentos deixariam mais"
        : tLim === "TP" ? "limitada pela permeabilidade mínima (TP de " + g(D.tp_pct) + "%)"
        : "pelos afastamentos" + (D.to_pct != null ? "; a TO deixaria " + n0(vol.to_m2) + " m²" : "");
      var menor = r.andares.filter(function (x) { return x.area < r.terreo_area - 0.05; })[0];
      c += cel("Projeção máxima (térreo)", tA >= AREA_MIN ? m2(tA) : "0 <i>m²</i>", r.n_volume ? lt + "." + (menor ? " Diminui a partir do " + menor.n + "º andar (laje a " + g(menor.altura) + " m), com os afastamentos." : " Igual em todos os andares que cabem.")
        : tA >= AREA_MIN ? lt + ". Com este pé-direito nenhum andar cabe sob o teto." : hiperNV ? "com 5 m em todos os lados (suposição)" : "o recuo não deixa área");
    } else c += cel("Projeção máxima (térreo)", NV, "sem o desenho dos afastamentos");
    var capPvp = aMax != null ? "; no PVP, até " + n0(aMax) + " m² de área total edificada" : "";
    c += cel("Potencial básico", potBas != null ? m2(potBas) : NV, D.ca_bas != null ? "CA " + ca(D.ca_bas) + " × área, sem contrapartida" + capPvp + (D.ca_bas_ressalva ? "; " + esc(D.ca_bas_ressalva) : "") : "CA da zona: " + esc(D.ca_bas_txt || "sem número"));
    c += cel("Potencial máximo", temMax ? (potMax != null ? m2(potMax) : NV) : D.ca_teto_nv ? NV : "—",
      temMax ? (esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + " × área, com potencial adicional (outorga onerosa, TDC…)") :
      D.ca_teto_nv ? "Anexo XII, t.10: " + esc(D.ca_teto_nv) : D.pvp ? "não se aplica CAmax nem CAcent no Projeto Viário Prioritário (t.10)" : "sem CA acima do básico para este lote");
    if (r) {
      var fimTxt = r.fim === "teto" ? (teto.regime ? "até onde vale a regra usada (acima, vale a outra regra)" : "pelo teto de " + g(teto.m) + " m, " + teto.nome) : r.fim === "afastamentos" ? "pelos afastamentos" : "até onde foi calculado";
      if (hiperNV) {
        c += cel("Andares que cabem", NV, "depende de onde haverá aberturas nas laterais (Hipercentro, t.4): com 5 m em todos os lados, nenhum");
        c += cel("Andares para usar o CA", NV, "depende de onde haverá aberturas nas laterais");
      } else if (hz) {
        c += cel("Andares que cabem", NV, "a " + esc(D.horizontal) + " admite apenas edificação horizontal (t.12); pelos afastamentos" + (r.fim === "teto" ? " e o teto" : "") + ", " + (r.n_volume ? and(r.n_volume) : "nenhum"));
        c += cel("Andares para usar o CA", NV, "a lei não diz quantos andares uma edificação horizontal pode ter");
      } else {
        c += cel("Andares que cabem", r.n_volume ? and(r.n_volume) : "nenhum", r.n_volume ? "até " + g(r.altura_volume) + " m, " + fimTxt + (T.quem.length ? "; falta verificar " + T.quem.join(" e ") : "") : "");
        var p1 = r.maximo || r.basico, txt = function (x) { return x.cabe_todo ? and(x.andares) : "não cabe"; };
        c += cel("Andares para usar o CA", p1 ? txt(p1) : NV, p1 ? (r.maximo ? (r.maximo.cabe_todo ? "com potencial adicional" : "o CA com potencial adicional passa do volume") + (r.basico ? "; no básico, " + (r.basico.cabe_todo ? and(r.basico.andares) : "também não cabe") : "") : "no CA básico") : "sem a área do lote ou sem CA numérico");
      }
      /* só com mais de um andar igual e quando N x área do andar fecha com o total (se o potencial corta antes, não há o que comparar) */
      if (r.reto && princ && r.n_volume > 1 && !hz && r.reto.andares > 1 && r.reto.andares * r.reto.area_andar <= r.reto.area + 0.5) {
        var igual = r.reto.area + 0.5 >= princ.area, aAnd = r.reto.andares * Math.round(r.reto.area_andar) === Math.round(r.reto.area) ? n0(r.reto.area_andar) : g(r.reto.area_andar);
        c += cel("Sem escalonar", m2(r.reto.area), and(r.reto.andares) + " iguais de " + aAnd + " m², com o afastamento do último" +
          (igual ? ": chega ao mesmo total." : ". A conta acima escalona: cada andar usa o afastamento da sua altura (t.4, nota 2)."));
      }
    } else {
      c += cel("Andares que cabem", NV, "sem o desenho dos afastamentos");
      c += cel("Andares para usar o CA", NV, "");
    }
    c += cel("Unidades pela quota", D.unidades === 0 ? "menos de 1" : D.unidades != null ? "≈ " + D.unidades : D.quota_sem_limite ? "sem limite" : /^não se aplica/.test(D.unidades_txt || "") ? "não se aplica" : NV,
      D.unidades === 0 ? "terreno menor que a quota de " + g(D.quota) + " m² por unidade (Anexo XII, t.10)" : esc(D.unidades_txt || ""));
    if (estudo.iptu_area) {
      /* o IPTU é área total construída; a resposta é área líquida (sem as não computadas): ordem de grandeza, não "passa do permitido" */
      var alvo = destaque;
      c += cel("Já construído (IPTU)", m2(estudo.iptu_area), !alvo ? "" : "área total construída; a resposta acima é área líquida, sem as áreas não computadas (t.7.1), então não se comparam direto: " +
        (estudo.iptu_area > alvo + 0.5 ? "o IPTU registra " + n0(estudo.iptu_area - alvo) + " m² a mais que ela, o que não quer dizer que o existente passe do permitido."
          : "o IPTU equivale a " + Math.round(100 * estudo.iptu_area / alvo) + "% dela."));
    }
    if (mt) h += '<details class="viab-linha viab-seu" data-linha="seu"><summary>O seu prédio, em números</summary><div class="viab-res">' + resultado(D, est, pe, cfg) + "</div></details>";
    h += '<details class="viab-linha viab-numeros-lote" data-linha="numeros"><summary>Todos os números do lote</summary><div class="celulas">' + c + "</div></details>";
    /* 5. a conta passo a passo, com os números deste lote (os avisos ficam em "Atenção neste lote", logo abaixo da resposta) */
    var cc = comoConta(D, r, teto, T, pe, rg, hz, aMax);
    h += cc ? cc.replace(/<\/ol><\/details>$/, function () { return "</ol>" + corte + "</details>"; }) : corte;
    if (r) h += tabelaAndares(r, hz, vol && vol.fundos_m);
    var fim = '<details class="viab-linha viab-nao" data-linha="nao"><summary>O que esta conta não verifica</summary>' + naoEntra(D, r || { pe_direito: pe }) + "</details>";
    fim += '<p class="viab-aviso">Estimativa preliminar para estudo de massa. Não substitui responsável técnico nem a consulta oficial à Prefeitura (Informação Básica). O Plano Diretor está em revisão.</p>';
    fim += fontes(D, r || { pe_direito: pe }, teto);
    return { resposta: resposta, porque: porque, motivo: motivo, avisos: avisos(D, T, hz ? "mais de um pavimento" : r && r.n_volume ? and(princ && princ.andares ? princ.andares : r.n_volume) : "qualquer andar"), pd: pd, resto: h + glossario(D, est, pe) + fim, anuncio: anuncio || "", est: est };
  }
  /* o quadro do estudo em PNG ("Baixar este estudo"): os mesmos números da resposta na tela */
  function png(entregar) {
    var P = window.GabaritoPrancha, u = V.ultimo;
    if (!P || !u) return false;
    var D = u.D, pe = u.pe, p = partes(D, u.estudo, pe, V.cfg), e = p.est, r = e.r, m = e.monte, T = tetoDoLote(u.estudo.tetos, D);
    var tmp = document.createElement("div"); tmp.innerHTML = p.resposta + '<div data-m>' + p.motivo + "</div>";
    function txt(q) { var x = tmp.querySelector(q); return x ? x.textContent.replace(/\s+/g, " ").trim() : ""; }
    var link = tmp.querySelector(".viab-link"); if (link) link.remove();
    var area = txt(".viab-grande"), nums = [[area || NV, [txt(".viab-antes"), area && !m ? txt(".viab-andares") : ""].filter(Boolean).join(" · ")]];
    if (m) nums.push([String(m.N), m.N === 1 ? "andar" : "andares"], [g(m.N * pe) + " m", "de altura, com andares de " + d1(pe) + " m"]);
    if (D.area_lote != null) nums.push([n0(D.area_lote) + " m²", "área do lote"]);
    var alerta = listaDeAvisos(D, T).slice();
    if (faltaNoTopo(D, T)) alerta.unshift("Altura liberada no lote: falta verificar " + T.quem.join(" e ") + ". " + T.falta.join(" "));
    var n = r && !e.hz && m ? r.n_volume : 0, hl = n ? Math.max(34, Math.min(80, Math.floor(900 / n))) : 0;
    var rasc = document.createElement("canvas").getContext("2d"); rasc.font = "400 28px " + P.SANS;
    var motivo = txt("[data-m]"), nl = (motivo ? [motivo] : []).concat(alerta).reduce(function (s, t) { return s + P.linhas(rasc, t, 2160).length; }, 0);
    var hDes = n ? n * hl + 120 : 0, hTxt = nl ? 70 + nl * 40 + alerta.length * 14 : 0;
    P.montar({
      largura: 2400, estudo: "Estudo de viabilidade", sub: txt(".viab-k"), dataRotulo: "Gerado em", data: P.hoje(), numeros: nums, alto: hDes + hTxt + 20,
      miolo: function (c, x, y, l) {
        var C = P.COR;
        c.textBaseline = "middle";
        if (n) {
          c.fillStyle = C.tinta; c.font = "700 40px " + P.SERIF; c.fillText("Andar por andar", x, y + 40);
          var aMax = Math.max.apply(null, r.andares.slice(0, n).map(function (a) { return a.area; })), wMax = l - 700, meio = x + 240 + wMax / 2, base = y + 90 + n * hl;
          for (var i = 0; i < n; i++) {
            var a = r.andares[i], usa = i < m.N, area = usa ? m.por[i] : a.area, w = wMax * area / aMax, yy = base - (i + 1) * hl;
            c.fillStyle = usa ? C.tinta : C.vivo; c.fillRect(meio - w / 2, yy + 3, w, hl - 6);
            if (!usa) { c.strokeStyle = C.tinta2; c.lineWidth = 1.5; c.setLineDash([8, 7]); c.strokeRect(meio - w / 2, yy + 3, w, hl - 6); c.setLineDash([]); }
            c.fillStyle = C.tinta; c.font = "600 " + Math.min(28, hl - 8) + "px " + P.SANS; c.textAlign = "left"; c.fillText((i + 1) + "º andar", x, yy + hl / 2);
            c.textAlign = "right"; c.fillText(n0(area) + " m²", x + l - 160, yy + hl / 2); c.fillStyle = C.tinta2; c.fillText(g((i + 1) * pe) + " m", x + l, yy + hl / 2); c.textAlign = "left";
          }
          c.fillStyle = C.tinta; c.fillRect(x + 200, base, l - 400, 5);
        }
        var yt = y + hDes + 30;
        if (!nl) return;
        c.fillStyle = C.tinta; c.font = "700 40px " + P.SERIF; c.fillText("O que saber sobre este número", x, yt); yt += 60;
        c.font = "400 28px " + P.SANS; c.fillStyle = C.tinta2;
        (motivo ? [motivo] : []).concat(alerta).forEach(function (t) { yt += P.paragrafo(c, t, x, yt, 2160, 40) + 14; });
      },
      legenda: n ? function (c, x, y, l, k) {
        P.chaves(c, x, y, [[P.COR.tinta, "andares do seu prédio"], [function (c, x, y, w) { c.strokeStyle = P.COR.tinta2; c.lineWidth = 2; c.setLineDash([8, 7]); c.strokeRect(x, y - 16, w, 32); c.setLineDash([]); }, "ainda caberiam pela altura e pelos afastamentos"]], k);
      } : null,
      fontes: ["Lei 11.181/19, Anexo XII (afastamentos nas tabelas 3 e 4, CA e quota na 10, TO e TP na 11), sobre o contorno do lote no Cadastro Técnico Municipal (CTM), cópia de julho/2026. gabaritoarq.com.br",
        "Conta do Gabarito. Altura de cada laje = andar × pé-direito suposto (" + d1(pe) + " m, piso a piso). O pé-direito não é regra da lei."],
      aviso: "Estimativa preliminar para estudo de massa. Não substitui responsável técnico nem a consulta oficial à Prefeitura (Informação Básica). O Plano Diretor está em revisão."
    }).then(function (c) { c.toBlob(function (b) { if (b) entregar(b, "gabarito-viabilidade.png"); }, "image/png"); });
    return true;
  }
  V.png = png;
  V.html = html;   // para conferir o texto sem navegador (tests/test_viabilidade.py)
  V.encher = encher;
  if (typeof document === "undefined") return;   // no Node (testes) só a conta e o texto
  /* um pedido por ficha: quem toca a aba já adianta (v2.js); falhou, o próximo tenta de novo */
  var pedido = null;
  V.pe = 3.0;
  V.buscar = function (lat, lon) {
    pedido = pedido || fetch("/consulta/viabilidade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: lat, lon: lon }) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (!r.ok) { var e = new Error((j && j.erro) || r.status); e.status = r.status; e.servidor = j && j.erro; throw e; }
          /* 200 com corpo que não é a resposta (página de proxy, JSON cortado): erro, nunca "não há o que estudar" */
          if (!j || typeof j !== "object" || typeof j.ok !== "boolean") throw new Error("resposta inválida");
          return j;
        });
      })
      .catch(function (e) { pedido = null; throw e; });
    return pedido;
  };
  /* ---------- o volume no mapa (28/12) ----------
     A Viabilidade usa o próprio mapa da ficha (com os prédios em 3D do mapa-3d.js), com a mesma câmera do Sol e do Vento
     (v2.js, GabaritoEstudoCamera). Cada andar é uma extrusão com a forma que o servidor devolve (envelope dos afastamentos,
     encolhido por igual quando a TO ou a TP limitam a área; engine/viabilidade.py, _forma_com_area;
     quando o CA divide a área entre os andares, o corte é o de andaresDoVolume). Os andares que a pessoa
     escolheu em "Monte o seu prédio" vêm cheios, com a área dividida entre eles (encher); os que ainda caberiam pelos
     afastamentos e pela altura, transparentes. É ilustração: a lei diz quanto ocupa, não onde. Sem mapa, nada disso aparece. */
  V.mapa = (function () {
    var D = null, E = null, PE = 3, mapaEl = null, sobre = null, camFeita = false, poseMinha = false, abaAntes = null, vistaTopo = false, gestosMeus = false;
    var CIRC = 40075016.686;
    function gl() { return window.GabaritoMapa || (window.GabaritoCena && window.GabaritoCena.map) || null; }
    function noite() { return document.documentElement.getAttribute("data-tema") === "escuro"; }
    function aba() { var f = document.querySelector(".ficha"); return f ? f.getAttribute("data-aba") || "lei" : "lei"; }
    function ativo() { return aba() === "estudar" && mapaEl && mapaEl.classList.contains("com-viab") && !mapaEl.classList.contains("mapa-falhou"); }
    function largo() { return window.matchMedia("(min-width: 900px)").matches; }
    function cam() { return window.GabaritoEstudoCamera || { el: 42, az: 35, meia: function () { return 90; }, desloc: function () { return 0; } }; }
    function padding() {
      if (!document.documentElement.classList.contains("lado") || !mapaEl) return { top: 0, bottom: 0, left: 0, right: 0 };
      var f = document.querySelector(".ficha"), r = mapaEl.getBoundingClientRect();
      return { top: 32, bottom: 32, left: Math.max(24, Math.round(f.getBoundingClientRect().right - r.left) + 28), right: 32 };
    }
    /* a câmera dos três estudos: o lote do mesmo tamanho na tela (metros por pixel pela meia altura da vista) */
    function alvo(W, H) {
      var v = D && D.volume && D.volume.mapa;
      if (!v || !W || !H) return null;
      var C = cam(), mpp = C.meia(v.raio_m) / (Math.min(W, H) / 2), lat = v.centro[1];
      var z = Math.log2(CIRC * Math.cos(lat * Math.PI / 180) / (512 * mpp));
      return { center: v.centro, zoom: Math.max(14, Math.min(19.5, z)), pitch: vistaTopo ? 0 : 90 - C.el, bearing: C.az };
    }
    /* v2.js, na ida da "A lei" para Estudos (computador): a câmera já voa para cá junto com a caixa do mapa */
    V.camAlvo = function (W, H) { var a = alvo(W, H); if (a) { camFeita = true; } return a; };
    function guardarPose(m) {
      if (window.gabPoseLei) return;
      var c = m.getCenter(), p = m.getPadding();
      window.gabPoseLei = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { top: p.top, bottom: p.bottom, left: p.left, right: p.right }, minZoom: m.getMinZoom() };
      poseMinha = true;   // no celular ninguém guardou a pose da lei: quem volta (palco, Mercado) usa esta
    }
    function enquadrar(ms) {
      var m = gl(); if (!m || !mapaEl) return;
      var a = alvo(mapaEl.clientWidth, mapaEl.clientHeight); if (!a) return;
      guardarPose(m);
      a.padding = padding(); a.duration = ms == null ? 900 : ms; a.essential = true;
      m.easeTo(a);
    }
    function geojson() {
      var fs = [], r = E && E.r, m = E && E.monte;
      if (!r || !m || !D.volume) return { type: "FeatureCollection", features: [] };
      var lista = E.rg && E.rg.regime === "alternativa" && D.volume.alternativa ? D.volume.alternativa.formas : D.volume.formas;
      andaresDoVolume(r.andares, lista, m, E.hz, D.volume.mapa && D.volume.mapa.fundo).forEach(function (f) {
        f.aneis.forEach(function (x) {   // cada pedaço é um polígono próprio
          fs.push({ type: "Feature", properties: { usa: f.usa, base: f.k * PE + (f.k ? 0.12 : 0), topo: (f.k + 1) * PE - 0.12 },
            geometry: { type: "Polygon", coordinates: [x.concat([x[0]])] } });
        });
      });
      return { type: "FeatureCollection", features: fs };
    }
    function cores() { return noite() ? { usa: "#E0684E", livre: "#E6E2D8" } : { usa: "#B0402C", livre: "#14202C" }; }
    function camadas(m) {
      if (m.getSource("viab-vol")) return;
      m.addSource("viab-vol", { type: "geojson", data: geojson() });
      var antes = ((m.getStyle() || {}).layers || []).filter(function (l) { return l.type === "symbol"; })[0];
      var c = cores();
      m.addLayer({ id: "viab-vol-livre", type: "fill-extrusion", source: "viab-vol", filter: ["!=", ["get", "usa"], true],
        layout: { visibility: "none" }, paint: { "fill-extrusion-color": c.livre, "fill-extrusion-opacity": 0.14, "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "topo"] } }, antes && antes.id);
      m.addLayer({ id: "viab-vol", type: "fill-extrusion", source: "viab-vol", filter: ["==", ["get", "usa"], true],
        layout: { visibility: "none" }, paint: { "fill-extrusion-color": c.usa, "fill-extrusion-opacity": 0.9, "fill-extrusion-vertical-gradient": true, "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "topo"] } }, antes && antes.id);
    }
    /* "De cima" é planta: o volume é achatado. Com a altura real, a perspectiva do mapa joga o topo do prédio alto para o lado
       e ele parece avançar sobre o recuo */
    function achatar(m) {
      var k = vistaTopo ? 0.01 : 1;
      ["viab-vol", "viab-vol-livre"].forEach(function (id) { if (!m.getLayer(id)) return; m.setPaintProperty(id, "fill-extrusion-base", ["*", k, ["get", "base"]]); m.setPaintProperty(id, "fill-extrusion-height", ["*", k, ["get", "topo"]]); });
    }
    function sobreMapa() {
      if (sobre || !mapaEl) return;
      sobre = document.createElement("div"); sobre.className = "viab-sobre"; sobre.setAttribute("aria-hidden", "false");
      sobre.innerHTML = '<p class="est-selo viab-selo"><b data-v="tit"></b><span data-v="sub"></span></p>' +
        '<div class="sol-mapa-bts est-bts"><button type="button" data-m="norte" aria-label="Norte para cima" title="Norte para cima"><svg viewBox="-10 -10 20 20" aria-hidden="true"><g data-v="agulha"><path d="M0 -8L4 1H-4Z" fill="#B0402C"/><path d="M0 8L4 1H-4Z" fill="currentColor" opacity=".5"/></g></svg></button><button type="button" data-m="mais" aria-label="Aproximar">+</button><button type="button" data-m="menos" aria-label="Afastar">−</button></div>' +
        '<div class="est-pe viab-pe-mapa"><div class="est-vistas"><button type="button" data-m="iso" aria-pressed="true">Perspectiva</button><button type="button" data-m="topo" aria-pressed="false">De cima</button></div>' +
        '<div class="est-leg"><span><i class="viab-l-usa"></i>o seu prédio</span><span title="pelos afastamentos e pela altura"><i class="viab-l-livre"></i>ainda caberia</span></div></div>';
      sobre.addEventListener("click", function (ev) {
        var b = ev.target.closest("[data-m]"), m = gl(); if (!b || !m) return;
        var q = b.getAttribute("data-m");
        if (q === "norte") m.easeTo({ bearing: 0, duration: 500 });
        else if (q === "mais" || q === "menos") m.easeTo({ zoom: m.getZoom() + (q === "mais" ? 0.38 : -0.38), duration: 300 });
        else { vistaTopo = q === "topo"; achatar(m); m.easeTo({ pitch: vistaTopo ? 0 : 90 - cam().el, bearing: vistaTopo ? 0 : cam().az, duration: 600 });   // como no Sol: de cima com o norte para cima
          [].forEach.call(sobre.querySelectorAll(".est-vistas button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); }
      });
      mapaEl.appendChild(sobre);
      var m = gl(); if (m) m.on("rotate", function () { var ag = sobre.querySelector('[data-v="agulha"]'); if (ag) ag.setAttribute("transform", "rotate(" + (-m.getBearing()).toFixed(1) + ")"); });
    }
    function selo() {
      if (!sobre) return;
      sobre.classList.toggle("sem-volume", !(E && E.monte));
      var m = E && E.monte, t = sobre.querySelector('[data-v="tit"]'), s_ = sobre.querySelector('[data-v="sub"]');
      if (!m) { t.textContent = "Volume: Não verificado"; s_.textContent = "a conta não chegou a um andar neste lote"; return; }
      t.textContent = and(m.N) + ", " + g(m.N * PE) + " m";
      s_.textContent = "Forma ilustrativa";
    }
    function mostrar(on, comVolume) {
      var m = gl(); if (!m || !m.getLayer("viab-vol")) return;
      ["viab-vol", "viab-vol-livre"].forEach(function (id) { m.setLayoutProperty(id, "visibility", on ? "visible" : "none"); });
      /* o prédio que existe no lote sai de cena enquanto o volume da lei está nele (volta ao sair) */
      if (m.getLayer("predios-sel")) m.setLayoutProperty("predios-sel", "visibility", on && comVolume ? "none" : "visible");
    }
    function insistir() { clearTimeout(insistir.t); if (aba() === "estudar" && (insistir.n = (insistir.n || 0) + 1) < 240) insistir.t = setTimeout(atualizar, 250); }
    function atualizar() {
      var m = gl(); if (!D) return;
      if (!m) { insistir(); return; }
      var a = aba();
      if (abaAntes === "estudar" && a !== "estudar") {
        /* saiu de Estudos: no celular, a volta para "A lei" é daqui (no computador, o voo do v2.js); para as outras abas, o palco e o
           Mercado usam a pose guardada */
        if (camFeita && a === "lei" && !largo() && window.gabPoseLei) { var q = window.gabPoseLei; m.easeTo({ center: q.center, zoom: q.zoom, pitch: q.pitch, bearing: q.bearing || 0, padding: q.padding, duration: 700, essential: true }); }
        camFeita = false; vistaTopo = false;
      }
      /* vindo de Baixar, o palco ainda leva a câmera de volta (~1,1 s, mais em aparelho lento) e a deixa de cima, com a margem
         dele: se no fim ela não está na inclinação do estudo, enquadra de novo */
      if (abaAntes === "levar" && a === "estudar") [1400, 2600].forEach(function (ms) {
        setTimeout(function () { if (aba() === "estudar" && !vistaTopo && Math.abs(m.getPitch() - (90 - cam().el)) > 1) { camFeita = false; atualizar(); } }, ms);
      });
      if (a === "lei" && poseMinha) { poseMinha = false; setTimeout(function () { if (aba() === "lei" && !poseMinha) window.gabPoseLei = null; }, 800); }
      abaAntes = a;
      /* o estilo do mapa pode ainda não ter chegado (rede lenta) ou ter sido trocado: tenta de novo até o volume entrar, senão o
         prédio não aparecia mais até a pessoa mexer em alguma coisa */
      try { if (!m.getStyle()) throw 0; camadas(m); } catch (e) { insistir(); return; }
      insistir.n = 0;
      var on = ativo(), g = on ? geojson() : null;
      if (on) { m.getSource("viab-vol").setData(g); sobreMapa(); achatar(m); selo(); }
      mostrar(on, !!(g && g.features.length));
      /* ao lado (computador) o mapa da Viabilidade se mexe como o desenho do Sol e do Vento: arrastar, girar (botão direito) e
         aproximar. No celular continua parado, e a página rola por cima dele (decisão do dono para o mapa da ficha) */
      var quer = on && document.documentElement.classList.contains("lado");
      if (quer !== gestosMeus) { gestosMeus = quer; ["dragPan", "dragRotate", "scrollZoom", "doubleClickZoom"].forEach(function (k) { try { m[k][quer ? "enable" : "disable"](); } catch (e) {} }); }
      if (on && !camFeita && !window.gabTrocando && !mapaEl.classList.contains("voando")) { camFeita = true; enquadrar(); }
    }
    function pintarCores() { var m = gl(); if (!m || !m.getLayer("viab-vol")) return; var c = cores(); m.setPaintProperty("viab-vol", "fill-extrusion-color", c.usa); m.setPaintProperty("viab-vol-livre", "fill-extrusion-color", c.livre); }
    var ligado = false;
    function ligar() {
      if (ligado) return; ligado = true;
      mapaEl = document.getElementById("mapa-lote");
      var f = document.querySelector(".ficha");
      document.addEventListener("gab:estudo", function () { setTimeout(atualizar, 0); });
      if (f) new MutationObserver(function () { setTimeout(atualizar, 0); }).observe(f, { attributes: true, attributeFilter: ["data-aba"] });
      new MutationObserver(pintarCores).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
      /* o voo entre as vistas termina com um resize: só então a câmera do estudo (se ela ainda não veio junto) */
      window.addEventListener("resize", function () { clearTimeout(ligar.t); ligar.t = setTimeout(atualizar, 120); });
      var m = gl(); if (m && !m.isStyleLoaded()) m.once("idle", atualizar);
      /* o estilo trocado (tema, por exemplo) leva as camadas embora: volta com elas */
      if (m) m.on("styledata", function () { if (ativo() && !m.getLayer("viab-vol")) { clearTimeout(ligar.s); ligar.s = setTimeout(atualizar, 60); } });
    }
    return { dados: function (d, e, pe) { D = d; E = e; PE = pe; ligar(); atualizar(); } };
  })();

  V.montar = function (host, o) {
    var caixa = document.createElement("div");
    caixa.className = "viab-painel";
    caixa.innerHTML = '<p class="viab-espera" role="status">Calculando quanto cabe no lote…</p>';
    var antes = host.querySelector(":scope > .estudo-tipos");
    host.insertBefore(caixa, antes ? antes.nextSibling : host.firstChild);
    var pronto = V.buscar(o.lat, o.lon).then(function (D) {
      if (!D.ok) { caixa.innerHTML = '<p class="viab-espera">' + esc(D.motivo || "Não há o que estudar neste ponto.") + "</p>"; return; }
      D.iptu_area = o.estudo.iptu_area;
      pintar(caixa, D, o.estudo, V.pe);
      try { if (window.gtag) window.gtag("event", "viabilidade_vista"); } catch (e) {}
    }).catch(function (e) {
      /* 429 (freio por aparelho): a mensagem do servidor diz o que fazer ("espere um minuto") */
      var msg = e && e.status === 429 && e.servidor ? esc(e.servidor) : "Não consegui calcular a viabilidade agora.";
      caixa.innerHTML = '<p class="viab-espera" role="status">' + msg + ' <button type="button" class="link-btn" data-viab-de-novo>Tentar de novo</button></p>';
      var b = caixa.querySelector("[data-viab-de-novo]");
      if (b) b.addEventListener("click", function () { caixa.remove(); V.montar(host, o); });
    });
    return { caixa: caixa, pronto: pronto };
  };
})(typeof window !== "undefined" ? window : null);
