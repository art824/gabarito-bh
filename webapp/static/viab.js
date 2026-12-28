/* Estudo de viabilidade (aba Estudos): quantos m² dá para construir e com quantos andares. Os números da lei já vêm na página;
   o volume (a projeção de cada andar, com o afastamento do H daquele andar) vem de /consulta/viabilidade num pedido só, com todos
   os pés-direitos de uma vez: mexer no pé-direito não pede nada ao servidor. Nada aqui inventa regra: as contas são do servidor
   (engine/viabilidade.py); este arquivo só escolhe o pé-direito e escreve. */
(function () {
  "use strict";
  var sec = document.getElementById("viabilidade"), ficha = document.querySelector(".ficha"), fonte = document.getElementById("dados-viab");
  if (!sec || !ficha || !fonte) return;
  var D;
  try { D = JSON.parse(fonte.textContent); } catch (e) { return; }
  var painel = sec.closest(".aba-estudar") || sec.parentNode;
  function $(s) { return sec.querySelector(s); }
  var caixa = $("[data-viab-resposta]"), porque = $("[data-viab-porque]"), corte = $("[data-viab-corte]"), conta = $("[data-viab-conta]"), inPd = $("[data-viab-pd]"),
    outPd = $("[data-viab-pd-out]"), terreo = $("[data-viab-terreo]"), terreoSub = $("[data-viab-terreo-sub]");
  var passo1 = conta.innerHTML, R = null, pedindo = false, contou = false, mexeu = false;

  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function m1(v) { return (Math.round(v * 10) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function g(v) { return String(Math.round(v * 100) / 100).replace(".", ","); }     // 2,3 / 1,5 / 5 (como a lei escreve)
  function cf(v) { return (Math.round(v * 10) === v * 10 ? v.toFixed(1) : String(v)).replace(".", ","); }   // coeficiente: 1,0 / 5,0 / 0,05
  function and(n) { return n === 1 ? "1 andar" : n + " andares"; }
  function ord(n) { return n + "º"; }
  function nomeTeto() { return D.teto_nome === "CINDACTA" ? "Aeronáutica, CINDACTA" : D.teto_nome; }
  function gtag(nome) { try { if (window.gtag) window.gtag("event", nome); } catch (e) {} }

  function visivel() { return ficha.getAttribute("data-aba") === "estudar" && painel.getAttribute("data-estudo") !== "sol"; }
  function espera(txt, botao) {
    caixa.innerHTML = '<span class="k">Dá para construir</span><p class="viab-espera mono"></p>'; porque.innerHTML = "";
    caixa.querySelector("p").textContent = txt;
    if (botao) {
      var b = document.createElement("button"); b.type = "button"; b.className = "botao botao-mini"; b.textContent = "Tentar de novo";
      b.addEventListener("click", function () { pedir(true); }); caixa.appendChild(b);
    }
  }
  /* no meio da troca para a vista lateral (v2.js) a página não se mexe: o desenho entra quando o mapa terminar de voar */
  function quieto(f) { if (window.gabTrocando) return void setTimeout(function () { quieto(f); }, 120); f(); }
  function pedir(forcar) {
    if (R || pedindo || (!forcar && !visivel())) return;
    pedindo = true; espera("Calculando o volume…");
    if (!contou) { contou = true; gtag("estudo_viab_aberto"); }
    var corteRede = window.AbortController ? new AbortController() : null, prazo = corteRede && setTimeout(function () { corteRede.abort(); }, 45000);
    fetch("/consulta/viabilidade", { method: "POST", headers: { "Content-Type": "application/json" }, signal: corteRede ? corteRede.signal : undefined,
      body: JSON.stringify({ lat: D.lat, lon: D.lon, teto_m: D.teto_m || null }) })
      .then(function (r) {
        clearTimeout(prazo);
        if (r.status === 429) throw new Error("limite");
        if (!r.ok) throw new Error("http " + r.status);
        return r.json();
      })
      .then(function (j) { pedindo = false; if (!j || !j.ok) throw new Error((j && j.motivo) || "sem resposta"); R = j; quieto(desenhar); })
      .catch(function (e) {
        pedindo = false;
        espera(e && e.message === "limite" ? "Muitos pedidos seguidos deste aparelho. Espere um minuto." : "Não consegui calcular o volume agora.", true);
      });
  }

  /* ---------- corte esquemático: cada andar na largura da sua área (o lote inteiro = a linha do chão) ---------- */
  function svgCorte(areas, pd, nBas, nMax, frac, T) {
    var W = 140, CHAO = 206, TOPO = 16, ref = D.area || Math.max.apply(null, areas.concat([1]));
    var hTot = Math.max(T || 0, areas.length * pd, pd), esc = (CHAO - TOPO) / hTot, s = "";
    areas.forEach(function (a, k) {
      var y = CHAO - (k + 1) * pd * esc, h = Math.max(1, pd * esc - (pd * esc > 4 ? 1 : 0.4)), w = Math.max(2, (W - 16) * Math.min(1, a / ref)), x = (W - w) / 2;
      var cls = k < nBas ? "v-bas" : k < nMax ? "v-max" : "v-sobra";
      if (k === nMax - 1 && frac < 0.999) {   // o último andar usado só em parte: a parte cheia e o resto vazado
        s += '<rect class="v-sobra" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
        w = Math.max(1, w * frac);
      }
      s += '<rect class="' + cls + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
    });
    s += '<line class="v-chao" x1="2" y1="' + CHAO + '" x2="' + (W - 2) + '" y2="' + CHAO + '"/>';
    if (T) {
      var yt = CHAO - T * esc;
      s += '<line class="v-teto" x1="2" y1="' + yt.toFixed(1) + '" x2="' + (W - 2) + '" y2="' + yt.toFixed(1) + '"/><text class="v-txt v-txt-teto" x="' + (W - 2) + '" y="' + (yt - 4).toFixed(1) + '">teto ' + g(T) + ' m</text>';
    }
    if (nMax) s += '<text class="v-txt" x="2" y="' + (CHAO - nMax * pd * esc - 4).toFixed(1) + '">' + ord(nMax) + "</text>";
    var rot = "Corte esquemático: " + (areas.length === 1 ? "cabe 1 andar" : "cabem " + areas.length + " andares") + (nMax ? ", " + nMax + " usados" : "") + (T ? ", teto de " + g(T) + " m" : "");
    return '<svg viewBox="0 0 ' + W + " " + (CHAO + 4) + '" role="img" aria-label="' + rot + '"><title>' + rot + ". Cada barra é um andar, na largura da sua área (a linha do chão é o lote inteiro).</title><defs>" +
      '<pattern id="hx-viab-bas" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6"/></pattern>' +
      '<pattern id="hx-viab-max" class="hx-terra" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6"/></pattern></defs>' + s + "</svg>" +
      '<p class="viab-leg mono"><span><i class="v-l-bas"></i>básico</span>' + (D.pot_max ? '<span><i class="v-l-max"></i>com outorga</span>' : "") + '<span><i class="v-l-sobra"></i>cabe, sem uso</span></p>';
  }

  function desenhar() {
    var pd = Math.round(+inPd.value * 10) / 10;
    outPd.textContent = m1(pd) + " m";
    if (!R) return;
    var T = R.teto_m;   // o do servidor: o da página, ou menor se a altimetria da ADE limitar mais
    var P = R.por_pd && R.por_pd[pd.toFixed(1)];
    if (R.sem_volume || !P) {
      var pot = R.potencial_max || R.potencial_bas;
      caixa.innerHTML = '<span class="k">Dá para construir</span>' + (pot ? '<b class="viab-m2">até ' + n0(pot) + " <i>m²</i></b>" : '<b class="viab-m2 viab-nv">Não verificado</b>') +
        '<span class="viab-and">andares: <b>Não verificado</b></span>';
      var motivo = document.createElement("p");
      motivo.className = "viab-limita";
      motivo.textContent = (R.sem_volume || "") + (pot ? " O número acima é só o do coeficiente." : "");   // texto do servidor: nunca como HTML
      porque.innerHTML = ""; porque.appendChild(motivo);
      corte.innerHTML = ""; terreo.textContent = "Não verificado"; conta.innerHTML = passo1;
      return;
    }
    var curva = R.curva || [], hs = P.hs, areas = hs.map(function (h) { return curva[h - 1][0]; });
    var n = areas.length, cen = P.max || P.bas, comMax = !!P.max;
    var V = cen ? cen.volume : Math.round(areas.reduce(function (s, a) { return s + a; }, 0));   // m² inteiros do servidor
    var caNome = comMax ? (D.ca_teto_nome || "CA máximo") + " " + cf(D.ca_teto) : "CA básico " + cf(D.ca_bas);
    var avisos = [];
    if (D.aero !== "ok" && D.aero !== "sem_restricao") avisos.push("A altura da Aeronáutica (CINDACTA) não foi verificada: pode caber menos andares.");
    if (!R.tp_ok || !R.to_ok) avisos.push("TP e TO não verificadas neste lote: a área por andar pode ser menor.");
    var h = '<span class="k">Dá para construir</span>', q = "", lim = "", cabem = "";
    function somam() { return (n === 1 ? "O único andar soma " : "Os " + n + " andares somam ") + n0(V) + " m²"; }

    /* quantos cabem e por quê */
    if (P.parada === "teto") cabem = "Cabem até " + and(n) + ": teto de " + g(T) + " m ÷ " + m1(pd) + " m.";
    else if (P.parada === "afastamentos") cabem = "Cabem até " + and(n) + ": acima de " + (R.h_zero - 1) + " m os afastamentos consomem o lote" + (P.andares_teto ? " (o teto deixaria " + P.andares_teto + ")" : "") + ".";
    else if (P.parada === "calculo") cabem = "Cabem pelo menos " + and(n) + ": o cálculo parou em " + (R.truncado_em - 1) + " m (lote de formato pesado).";
    else cabem = "Cabem " + and(n) + " até 100 m, o limite deste cálculo.";

    if (!n) {
      h += '<b class="viab-m2 viab-nv">Não cabe um andar</b><span class="viab-como">pé-direito de ' + m1(pd) + " m</span>";
      lim = P.parada === "teto" ? "o teto de altura deste lote (" + g(T) + " m, " + nomeTeto() + "), menor que o pé-direito suposto." : "os afastamentos: com eles não sobra área para construir neste lote.";
      q += '<p class="viab-limita"><b>Quem limita:</b> ' + lim + "</p>";
    } else if (!cen) {
      h += '<b class="viab-m2">' + n0(V) + ' <i>m²</i></b><span class="viab-and">em <b>' + and(n) + "</b></span>" +
        '<span class="viab-como">o que cabe no volume da lei · pé-direito de ' + m1(pd) + " m</span>";
      q += '<p class="viab-limita"><b>Coeficiente: Não verificado.</b> O número é só o do volume (afastamentos, TP, TO e teto).</p><p class="viab-cabem">' + cabem + "</p>";
    } else {
      h += '<b class="viab-m2">' + n0(cen.area) + ' <i>m²</i></b><span class="viab-and">em <b>' + and(cen.andares) + "</b></span>" +
        '<span class="viab-como">' + (comMax ? "com outorga onerosa (" + caNome + ")" : "no coeficiente (" + caNome + ")") + " · pé-direito de " + m1(pd) + " m</span>";
      if (cen.limitante === "ca") lim = "o coeficiente (" + caNome + "). O volume da lei comportaria " + n0(cen.volume) + " m² em " + and(n) + (cen.sobra_volume > 0 ? ": sobram " + n0(cen.sobra_volume) + " m² de volume" : "") + ".";
      else if (cen.limitante === "teto") lim = "o teto de altura (" + g(T) + " m, " + nomeTeto() + "). " + somam() + ", " + n0(cen.falta_ca) + " m² a menos que o coeficiente deixa.";
      else if (cen.limitante === "afastamentos") lim = "os afastamentos: acima de " + (R.h_zero - 1) + " m não sobra área no lote. " + somam() + ", " + n0(cen.falta_ca) + " m² a menos que o coeficiente deixa.";
      else lim = "o volume calculado. " + somam() + ", " + n0(cen.falta_ca) + " m² a menos que o coeficiente deixa.";
      q += '<p class="viab-limita"><b>Quem limita:</b> ' + lim + "</p>";
      if (comMax && P.bas) q += '<p class="viab-bas">Sem contrapartida (CA básico ' + cf(D.ca_bas) + "): <b>" + n0(P.bas.area) + " m²</b> em " + and(P.bas.andares) + ".</p>";
      q += '<p class="viab-cabem">' + cabem + "</p>";
      q += '<p class="viab-nota">Os m² são de área líquida, a que conta no coeficiente; garagem e áreas comuns que não contam (Anexo XII, t.7.1) vêm por cima e podem pedir mais andares.</p>';
    }
    avisos.forEach(function (a) { q += '<p class="viab-alerta">⚠ ' + a + "</p>"; });
    caixa.innerHTML = h;
    porque.innerHTML = q;

    /* corte */
    var nBas = P.bas ? Math.min(P.bas.andares, n) : 0, nMax = cen ? Math.min(cen.andares, n) : n, frac = 1;
    if (cen && cen.limitante === "ca" && cen.ultimo_andar && areas[nMax - 1]) frac = cen.ultimo_andar / areas[nMax - 1];
    if (!P.max) nBas = nMax;
    if (!cen) nBas = nMax = 0;   // coeficiente não verificado: os andares aparecem só como "cabe"
    corte.innerHTML = n ? svgCorte(areas, pd, nBas, nMax, frac, T) : "";

    /* projeção do térreo */
    if (n) {
      var c0 = curva[hs[0] - 1], lt = c0[2] === "to" ? "limitado pela TO" : c0[2] === "tp" ? "pelos afastamentos e a faixa permeável" : "pelos afastamentos";
      terreo.innerHTML = n0(c0[0]) + " <i>m²</i>";
      terreoSub.textContent = "laterais e fundos de " + g(c0[1]) + " m no térreo; " + lt;
    } else { terreo.textContent = "0 m²"; terreoSub.textContent = "os afastamentos consomem o lote"; }

    /* como a conta foi feita, com os números deste pé-direito */
    var li = [];
    if (n) {
      var cTop = curva[hs[n - 1] - 1];
      li.push("<b>Projeção de cada andar.</b> O lote menos o afastamento frontal" + (D.af != null ? " (" + g(D.af) + " m)" : " (sem exigência nesta via)") +
        " e os laterais e de fundos da altura daquele andar: " + (n > 1 && cTop[1] !== c0[1] ? g(c0[1]) + " m no térreo, " + g(cTop[1]) + " m no " + ord(n) : g(c0[1]) + " m" + (n > 1 ? " em todos os andares" : "")) +
        (D.tp_m2 ? "; menos a faixa permeável (" + n0(D.tp_m2) + " m²)" : "") + (D.to_m2 ? "; no máximo a TO (" + n0(D.to_m2) + " m²)" : "") +
        ". Térreo: " + n0(c0[0]) + " m²" + (n > 1 ? "; " + ord(n) + " andar: " + n0(cTop[0]) + " m²" : "") + ".");
    }
    li.push("<b>Andares que cabem.</b> " + (T ? g(T) + " m de teto ÷ " + m1(pd) + " m = " + and(P.andares_teto) + (P.parada !== "teto" && n < P.andares_teto ? "; os afastamentos deixam " + n : "") :
      "Sem teto de altura conhecido: " + (P.parada === "limite" ? "andares até 100 m, o limite deste cálculo (" + n + ")" : "andares até os afastamentos consumirem o lote" + (n ? " (" + n + ")" : ""))) + ".");
    if (n) li.push("<b>Volume.</b> " + somam() + ".");
    if (n && cen) li.push("<b>Resultado.</b> O menor entre " + n0(comMax ? R.potencial_max : R.potencial_bas) + " m² (coeficiente) e " + n0(V) + " m² (volume): " + n0(cen.area) + " m², em " + and(cen.andares) + ".");
    conta.innerHTML = passo1 + li.map(function (t) { return "<li>" + t + "</li>"; }).join("");
  }

  inPd.addEventListener("input", function () { desenhar(); if (!mexeu && R) { mexeu = true; gtag("estudo_viab_pe_direito"); } });
  function talvez() { if (visivel()) pedir(); }
  var obs = new MutationObserver(talvez);
  obs.observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  obs.observe(painel, { attributes: true, attributeFilter: ["data-estudo"] });
  talvez();
})();
