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
    return '<details class="viab-andar"><summary>Andar a andar' + (hz ? ", pelos afastamentos" : "") + " (" + A.length + ")</summary>" +
      '<div class="viab-tab-rola"><table><thead><tr><th>Andar</th><th>Laje a (m)</th><th>Lat./fundos (m)</th><th>Área (m²)</th><th>Soma (m²)</th></tr></thead><tbody>' + linhas + "</tbody></table></div>" +
      '<p class="viab-nota">H da t.4 arredondado pela nota 6 quando a laje cai em fração de metro. Em destaque, os andares que usam o CA' + (r.maximo ? " com potencial adicional" : "") + "." + (hz ? " A ADE admite apenas edificação horizontal: quantos destes andares a lei aceita fica Não verificado." : "") + "</p></details>";
  }

  function fontes(D, r, teto) {
    var vol = D.volume || {};
    return '<details class="fsec-fontes"><summary><span class="fsec-fontes-btn">De onde vêm estes dados?</span></summary><div class="fontes-corpo">' +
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
  function atencao(D, T) {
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
    if (!av.length) return "";
    return '<div class="viab-atencao"><p class="viab-fora-tit">Atenção neste lote</p><div class="celulas">' +
      av.map(function (a) { return '<div class="cel cel-full cel-aviso">⚠ ' + esc(a) + "</div>"; }).join("") + "</div></div>";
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
    return '<details class="viab-andar viab-conta"><summary>Como a conta foi feita</summary><ol>' + li.map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ol></details>";
  }

  /* monta a seção uma vez; ao mudar um controle só a resposta, o resultado e o porquê se refazem: os controles ficam (quem
     arrasta não perde o controle no meio do gesto) e o que estava aberto continua aberto */
  V.cfg = { outorga: "max", n: null, uso: "res", tam: 60 };
  function pintar(caixa, D, estudo, pe) {
    caixa.innerHTML = html(D, estudo, pe, V.cfg);
    caixa._viab = { D: D, estudo: estudo };
    var faixa = caixa.querySelector("#viab-pe");
    if (faixa) {
      var out = caixa.querySelector(".viab-pd output");
      faixa.addEventListener("input", function () {
        var v = Math.round(+faixa.value * 10) / 10;
        out.textContent = d1(v) + " m";
        faixa.setAttribute("aria-valuetext", d1(v) + " m");
        clearTimeout(faixa._t);
        faixa._t = setTimeout(function () { V.pe = v; repintar(caixa, D, estudo, v); }, 90);
      });
    }
    if (caixa._ligado) { if (V.mapa) V.mapa.dados(D, partes(D, estudo, pe, V.cfg).est, pe); return; }
    caixa._ligado = true;
    caixa.addEventListener("input", function (ev) {
      if (ev.target.id !== "viab-n") return;
      var n = +ev.target.value;
      V.cfg.n = n; ev.target.setAttribute("aria-valuetext", and(n));
      var o = caixa.querySelector(".viab-n output"); if (o) o.textContent = and(n);
      repintar(caixa, D, estudo, V.pe);
    });
    caixa.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-viab-outorga], [data-viab-uso], [data-viab-tam]");
      if (!b) return;
      if (b.hasAttribute("data-viab-outorga")) { V.cfg.outorga = b.getAttribute("data-viab-outorga"); V.cfg.n = null; }
      else if (b.hasAttribute("data-viab-uso")) V.cfg.uso = b.getAttribute("data-viab-uso");
      else V.cfg.tam = +b.getAttribute("data-viab-tam");
      [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      var t = caixa.querySelector(".viab-tam"); if (t) t.hidden = V.cfg.uso === "com";
      repintar(caixa, D, estudo, V.pe);
      try { if (window.gtag) window.gtag("event", "viabilidade_controle", { qual: b.hasAttribute("data-viab-outorga") ? "outorga" : b.hasAttribute("data-viab-uso") ? "uso" : "tamanho" }); } catch (e) {}
    });
    if (V.mapa) V.mapa.dados(D, partes(D, estudo, pe, V.cfg).est, pe);
  }
  function repintar(caixa, D, estudo, pe) {
    var p = partes(D, estudo, pe, V.cfg);
    var topo = caixa.querySelector(".viab-topo"), resto = caixa.querySelector(".viab-resto");
    if (!topo || !resto) return pintar(caixa, D, estudo, pe);
    var abertos = [].map.call(resto.querySelectorAll("details"), function (d) { return d.open; });
    topo.innerHTML = p.topo; resto.innerHTML = p.resto;
    var fala = caixa.querySelector(".viab-anuncio");   // só o resumo é lido em voz alta, não o topo inteiro
    if (fala) fala.textContent = p.anuncio;
    [].forEach.call(resto.querySelectorAll("details"), function (d, i) { if (abertos[i]) d.open = true; });
    /* Monte o seu prédio: o resultado, os números dos botões de outorga e o fim da régua de andares (muda com o pé-direito) */
    var e = p.est, m = e.monte, res = caixa.querySelector(".viab-res");
    if (res) res.innerHTML = resultado(D, e, pe, V.cfg);
    var bo = caixa.querySelectorAll("[data-viab-outorga] small");
    if (bo.length === 2) { bo[0].textContent = e.basArea != null ? n0(e.basArea) + " m²" : ""; bo[1].textContent = e.maxArea != null ? n0(e.maxArea) + " m²" : ""; }
    var rn = caixa.querySelector("#viab-n");
    if (rn && m) { rn.max = m.nMax; if (+rn.value !== m.N) rn.value = m.N; rn.setAttribute("aria-valuetext", and(m.N)); var o = caixa.querySelector(".viab-n output"); if (o) o.textContent = and(m.N); }
    if (V.mapa) V.mapa.dados(D, e, pe);
  }
  function html(D, estudo, pe, cfg) {
    var p = partes(D, estudo, pe, cfg);
    return '<section class="fsec viab-sec"><header class="fsec-cab"><h3>Viabilidade</h3><span class="fonte mono">Anexo XII · conta do Gabarito</span></header>' +
      '<div class="viab-topo">' + p.topo + "</div>" + '<p class="viab-anuncio so-leitor" aria-live="polite" aria-atomic="true"></p>' +
      atencao(D, tetoDoLote(estudo.tetos, D)) + controles(D, p.est, pe, cfg || {}, p.pd) + '<div class="viab-resto">' + p.resto + "</div></section>";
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
    return { N: N, nMax: nMax, padrao: padrao, soma: r1(soma), pot: pot, total: r1(total), por: encher(caps, total) };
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
  function seg(attr, itens, sel, rot) {
    return '<div class="est-seg" role="group" aria-label="' + rot + '">' + itens.map(function (x) {
      return '<button type="button" ' + attr + '="' + x[0] + '" aria-pressed="' + (x[0] === sel) + '">' + x[1] + "</button>";
    }).join("") + "</div>";
  }
  function controles(D, e, pe, cfg, pd) {
    var m = e.monte, h = '<div class="viab-monte"><p class="viab-fora-tit">Monte o seu prédio</p>';
    if (e.escolha) h += '<p class="viab-q">Comprar potencial da Prefeitura?</p>' + seg("data-viab-outorga", [["bas", "Não <small>" + (e.basArea != null ? n0(e.basArea) + " m²" : "") + "</small>"], ["max", "Sim, com outorga <small>" + (e.maxArea != null ? n0(e.maxArea) + " m²" : "") + "</small>"]], e.querBas ? "bas" : "max", "Potencial adicional") +
      '<small class="viab-ajuda">A outorga onerosa é pagar à Prefeitura para construir acima do básico, até o ' + esc(D.ca_teto_nome) + ".</small>";
    if (m && m.nMax > 1) h += '<label class="est-faixa viab-n"><span>Quantos andares <output>' + and(m.N) + '</output></span><input type="range" id="viab-n" min="1" max="' + m.nMax + '" step="1" value="' + m.N + '" aria-valuetext="' + and(m.N) + '"></label>';
    if (m) h += '<p class="viab-q">Para quê?</p>' + seg("data-viab-uso", [["res", "Moradia"], ["com", "Comércio ou escritório"]], cfg.uso === "com" ? "com" : "res", "Uso") +
      '<div class="viab-tam"' + (cfg.uso === "com" ? " hidden" : "") + '><p class="viab-q">Tamanho de cada apartamento</p>' + seg("data-viab-tam", [[40, "40 m²"], [60, "60 m²"], [90, "90 m²"], [150, "150 m²"]], cfg.tam || 60, "Tamanho do apartamento") + "</div>";
    if (m) h += '<div class="viab-res" aria-live="polite">' + resultado(D, e, pe, cfg) + "</div>";
    return h + pd + "</div>";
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
    return '<details class="viab-andar viab-termos"><summary>O que quer dizer cada termo</summary><ul>' + l.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul></details>";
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
    /* 1. a resposta */
    var h = '<div class="viab-resposta">';
    h += '<span class="viab-k">' + (mostraMax ? "Com potencial adicional (outorga onerosa, TDC…) · " + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) : "Pelo CA básico" + (D.ca_bas != null ? " " + ca(D.ca_bas) : "") + (D.ca_bas_ressalva ? ", " + esc(D.ca_bas_ressalva) : "")) + "</span>";
    if (hiperNV) {
      h += '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">depende de onde haverá aberturas nas laterais</p>';
      anuncio = "área não verificada";
    } else if (princ && !hz) {
      destaque = princ.area;
      h += '<p class="viab-grande"><b>' + n0(princ.area) + "</b> <i>m²</i></p>";
      h += '<p class="viab-andares">' + (princ.andares ? "em <b>" + and(princ.andares) + "</b>" + (princ.andares > 1 ? ", contando o térreo" : ", só o térreo") + " · " + g(princ.andares * pe) + " m de altura" : "nenhum andar cabe") + "</p>";
      h += simples(D, r, princ, teto, pe);
      anuncio = n0(princ.area) + " m² em " + (princ.andares ? and(princ.andares) : "nenhum andar");
    } else if (hz && princ) {
      /* só edificação horizontal (t.12): a lei não diz quantos andares; o destaque é UM pavimento, nunca a soma de vários */
      destaque = umPav(princ);
      h += '<p class="viab-grande"><b>' + n0(destaque) + '</b> <i>m²</i></p><p class="viab-andares">em <b>um pavimento</b> · mais andares: ' + NV + " (só edificação horizontal nesta ADE)</p>";
      anuncio = n0(destaque) + " m² em um pavimento, andares não verificados";
    } else if (D.horizontal) {
      h += '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">só edificação horizontal nesta ADE, sem o desenho dos afastamentos</p>';
    } else if (potMax != null || potBas != null) {
      destaque = mostraMax && potMax != null ? potMax : potBas;
      h += '<p class="viab-grande"><b>' + n0(destaque) + '</b> <i>m²</i></p><p class="viab-andares">andares: ' + NV + "</p>";
      anuncio = n0(destaque) + " m², andares não verificados";
    } else {
      h += '<p class="viab-grande viab-grande-nv">' + NV + '</p><p class="viab-andares">' + (area == null ? "sem a área do lote" : "sem coeficiente numérico") + "</p>";
    }
    if (hiperNV) { /* sem número, sem comparação de potencial */ }
    else if (semGanho) h += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + "), a outorga não acrescenta: " +
      (hz ? "a área de um pavimento" : r.fim === "teto" ? (teto && teto.regime ? "o limite de altura da regra usada" : "o teto de altura") : "o volume") + " limita antes de passar do básico.</p>";
    else if (mostraMax && r && r.basico) h += '<p class="viab-sem">Sem potencial adicional (CA básico ' + ca(D.ca_bas) + "): <b>" +
      (hz ? n0(umPav(r.basico)) + " m²</b> em um pavimento" : n0(r.basico.area) + " m²</b> em <b>" + and(r.basico.andares) + "</b>") + ".</p>";
    else if (mostraMax && !r && potBas != null && !D.horizontal) h += '<p class="viab-sem">Sem potencial adicional (CA básico ' + ca(D.ca_bas) + "): <b>" + n0(potBas) + " m²</b>.</p>";
    else if (querBas && r && r.maximo) h += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + ", pagando outorga onerosa): <b>" +
      (hz ? n0(umPav(r.maximo)) + " m²</b> em um pavimento" : n0(r.maximo.area) + " m²</b> em <b>" + and(r.maximo.andares) + "</b>") + ".</p>";
    else if (querBas && !r && potMax != null && !D.horizontal) h += '<p class="viab-sem">Com potencial adicional (' + esc(D.ca_teto_nome) + " " + ca(D.ca_teto) + ", pagando outorga onerosa): <b>" + n0(potMax) + " m²</b>.</p>";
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
      h += '<p class="viab-limita">' + lim + "</p>";
    } else if (!vol && D.motivo_volume) h += '<p class="viab-limita">' + esc(D.motivo_volume) + "</p>";
    if (rg && alt) {
      var outra = rg.outra, esta = chaveRegime(r);
      var igualA = outra >= esta - 0.5;
      h += '<p class="viab-limita viab-regra">Regra usada: <b>' + esc(rg.regime === "alternativa" ? alt.nome : vol.regra) + "</b>" + (rg.regime === "alternativa" ? ": " + esc(alt.regra) : "") + ". " +
        (rg.regime === "alternativa" ? "Acima de " + g(alt.ate_m) + " m vale a outra regra (veja Como a conta foi feita), que aqui " + (igualA ? "dá a mesma área." : "dá menos área.")
          : "A " + esc(alt.nome) + " " + (igualA ? "daria a mesma área." : "daria menos área.")) + "</p>";
    }
    if (destaque != null) h += '<p class="viab-nota">' + (princ && princ.limitante === "volume" && r.n_volume && !hz
      ? "Aqui quem limita é o volume: os m² acima são a área total que cabe nos andares, e a área líquida, a que conta no coeficiente, é menor, porque uso comum e estacionamento ocupam parte dele (Anexo XII, t.7.1)."
      : "Os m² são de área líquida, a que conta no coeficiente. Uso comum e estacionamento, até 0,7 m² por m² de área líquida das unidades autônomas, não entram nela (Anexo XII, t.7.1): vêm por cima e podem pedir mais andares.") + "</p>";
    /* o que falta verificar da altura: aqui ou em "Atenção neste lote", pela MESMA condição (faltaNoTopo), nunca nos dois */
    if (faltaNoTopo(D, T)) h += '<p class="viab-alerta">Altura liberada no lote: falta verificar ' + T.quem.join(" e ") + ". " + esc(T.falta.join(" ")) + " Confira antes de contar com " +
      (hz ? "mais de um pavimento" : r && r.n_volume ? and(princ && princ.andares ? princ.andares : r.n_volume) : "qualquer andar") + ".</p>";
    h += "</div>";
    var topo = h;
    /* 2. o pé-direito suposto */
    var pd = '<div class="viab-pd est-faixa"><label for="viab-pe"><span>Altura de cada andar (pé-direito, de piso a piso)</span><output>' + d1(pe) + ' m</output></label>' +
      '<input type="range" id="viab-pe" min="2.5" max="6" step="0.1" value="' + pe + '" aria-valuetext="' + d1(pe) + ' m"' + (vol ? "" : " disabled") + '>' +
      '<small>Não é regra da lei: ajuste ao seu projeto. É o mesmo em todos os andares; a altura de cada laje muda os afastamentos.</small></div>';
    /* 3. o desenho */
    h = r && !hz ? desenho(r, D, teto) : "";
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
    h += '<div class="celulas">' + c + "</div>";
    /* 5. a conta passo a passo, com os números deste lote (os avisos ficam em "Atenção neste lote", logo abaixo da resposta) */
    h += comoConta(D, r, teto, T, pe, rg, hz, aMax);
    if (r) h += tabelaAndares(r, hz, vol && vol.fundos_m);
    h += naoEntra(D, r || { pe_direito: pe });
    h += '<p class="viab-aviso">Estimativa preliminar para estudo de massa. Não substitui responsável técnico nem a consulta oficial à Prefeitura (Informação Básica). O Plano Diretor está em revisão.</p>';
    h += fontes(D, r || { pe_direito: pe }, teto);
    var est = { r: r, rg: rg, princ: princ, hz: hz, hiper: hiperNV, teto: teto, escolha: escolhaOutorga, querBas: querBas,
      basArea: r && r.basico ? (hz ? umPav(r.basico) : r.basico.area) : potBas, maxArea: r && r.maximo ? (hz ? umPav(r.maximo) : r.maximo.area) : potMax };
    est.monte = monte(D, est, pe, cfg);
    return { topo: topo, pd: pd, resto: glossario(D, est, pe) + h, anuncio: anuncio || "", est: est };
  }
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
     encolhido por igual quando a TO ou a TP limitam a área; engine/viabilidade.py, _forma_com_area). Os andares que a pessoa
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
    function forma(lista, lateral) {
      for (var i = 0; i < (lista || []).length; i++) if (Math.abs(lista[i][0] - lateral) < 1e-6) return lista[i][1];
      return null;
    }
    function encolher(aneis, f) {   // por igual em volta do centro: a área vezes f
      if (f >= 0.999) return aneis;
      var k = Math.sqrt(Math.max(0, f));
      return aneis.map(function (a) {
        var cx = 0, cy = 0; a.forEach(function (p) { cx += p[0] / a.length; cy += p[1] / a.length; });
        return a.map(function (p) { return [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]; });
      });
    }
    function geojson() {
      var fs = [], r = E && E.r, m = E && E.monte;
      if (!r || !m || !D.volume) return { type: "FeatureCollection", features: [] };
      var lista = E.rg && E.rg.regime === "alternativa" && D.volume.alternativa ? D.volume.alternativa.formas : D.volume.formas;
      r.andares.forEach(function (a, k) {
        if (E.hz && k > 0) return;
        var an = forma(lista, a.lateral); if (!an) return;
        var usa = k < m.N, area = usa ? m.por[k] : a.area;
        if (usa && area < 0.5) return;
        var aneis = encolher(an, area / a.area);
        fs.push({ type: "Feature", properties: { usa: usa, base: k * PE + (k ? 0.12 : 0), topo: (k + 1) * PE - 0.12 },
          geometry: { type: "Polygon", coordinates: aneis.map(function (x) { return x.concat([x[0]]); }).slice(0, 1) } });
        aneis.slice(1).forEach(function (x) { fs.push({ type: "Feature", properties: { usa: usa, base: k * PE + (k ? 0.12 : 0), topo: (k + 1) * PE - 0.12 }, geometry: { type: "Polygon", coordinates: [x.concat([x[0]])] } }); });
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
    function sobreMapa() {
      if (sobre || !mapaEl) return;
      sobre = document.createElement("div"); sobre.className = "viab-sobre"; sobre.setAttribute("aria-hidden", "false");
      sobre.innerHTML = '<p class="est-selo viab-selo"><b data-v="tit"></b><span data-v="sub"></span></p>' +
        '<div class="sol-mapa-bts est-bts"><button type="button" data-m="norte" aria-label="Norte para cima" title="Norte para cima"><svg viewBox="-10 -10 20 20" aria-hidden="true"><g data-v="agulha"><path d="M0 -8L4 1H-4Z" fill="#B0402C"/><path d="M0 8L4 1H-4Z" fill="currentColor" opacity=".5"/></g></svg></button><button type="button" data-m="mais" aria-label="Aproximar">+</button><button type="button" data-m="menos" aria-label="Afastar">−</button></div>' +
        '<div class="est-pe viab-pe-mapa"><div class="est-vistas"><button type="button" data-m="iso" aria-pressed="true">Perspectiva</button><button type="button" data-m="topo" aria-pressed="false">De cima</button></div>' +
        '<div class="est-leg"><span><i class="viab-l-usa"></i>o seu prédio</span><span><i class="viab-l-livre"></i>ainda caberia</span></div></div>';
      sobre.addEventListener("click", function (ev) {
        var b = ev.target.closest("[data-m]"), m = gl(); if (!b || !m) return;
        var q = b.getAttribute("data-m");
        if (q === "norte") m.easeTo({ bearing: 0, duration: 500 });
        else if (q === "mais" || q === "menos") m.easeTo({ zoom: m.getZoom() + (q === "mais" ? 0.38 : -0.38), duration: 300 });
        else { vistaTopo = q === "topo"; m.easeTo({ pitch: vistaTopo ? 0 : 90 - cam().el, bearing: vistaTopo ? 0 : cam().az, duration: 600 });   // como no Sol: de cima com o norte para cima
          [].forEach.call(sobre.querySelectorAll(".est-vistas button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); }
      });
      mapaEl.appendChild(sobre);
      var m = gl(); if (m) m.on("rotate", function () { var ag = sobre.querySelector('[data-v="agulha"]'); if (ag) ag.setAttribute("transform", "rotate(" + (-m.getBearing()).toFixed(1) + ")"); });
    }
    function selo() {
      if (!sobre) return;
      var r = E && E.r, m = E && E.monte, t = sobre.querySelector('[data-v="tit"]'), s_ = sobre.querySelector('[data-v="sub"]');
      if (!m) { t.textContent = "Volume: Não verificado"; s_.textContent = "a conta não chegou a um andar neste lote"; return; }
      t.textContent = and(m.N) + " · " + g(m.N * PE) + " m · " + n0(m.total) + " m²";
      s_.textContent = (r.n_volume > m.N ? "transparente: até " + and(r.n_volume) + " pelos afastamentos e pela altura" : "o máximo que cabe pelos afastamentos e pela altura") + ". Forma ilustrativa.";
    }
    function mostrar(on, comVolume) {
      var m = gl(); if (!m || !m.getLayer("viab-vol")) return;
      ["viab-vol", "viab-vol-livre"].forEach(function (id) { m.setLayoutProperty(id, "visibility", on ? "visible" : "none"); });
      /* o prédio que existe no lote sai de cena enquanto o volume da lei está nele (volta ao sair) */
      if (m.getLayer("predios-sel")) m.setLayoutProperty("predios-sel", "visibility", on && comVolume ? "none" : "visible");
    }
    function atualizar() {
      var m = gl(); if (!m || !D) return;
      var a = aba();
      if (abaAntes === "estudar" && a !== "estudar") {
        /* saiu de Estudos: no celular, a volta para "A lei" é daqui (no computador, o voo do v2.js); para as outras abas, o palco e o
           Mercado usam a pose guardada */
        if (camFeita && a === "lei" && !largo() && window.gabPoseLei) { var q = window.gabPoseLei; m.easeTo({ center: q.center, zoom: q.zoom, pitch: q.pitch, bearing: q.bearing || 0, padding: q.padding, duration: 700, essential: true }); }
        camFeita = false; vistaTopo = false;
      }
      if (a === "lei" && poseMinha) { poseMinha = false; setTimeout(function () { if (aba() === "lei" && !poseMinha) window.gabPoseLei = null; }, 800); }
      abaAntes = a;
      if (!m.isStyleLoaded || !m.getStyle()) return;
      try { camadas(m); } catch (e) { return; }
      var on = ativo(), g = on ? geojson() : null;
      if (on) { m.getSource("viab-vol").setData(g); sobreMapa(); selo(); }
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
