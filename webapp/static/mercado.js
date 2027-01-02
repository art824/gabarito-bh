/* Aba "Mercado" (25/12/2026): o bairro em R$/m². palco.js abre o espaco e avisa por "gab:mercado"; aqui os bairros ganham cor
   no mesmo mapa (so a camera se move) e o painel de baixo mostra numero, vizinhos e ano a ano.
   ITBI e base de calculo de imposto, nao preco: nada aqui multiplica pela area do lote. Nada e baixado antes de a aba ser usada. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), painel = ficha && ficha.querySelector(".aba-mercado");
  if (!painel) return;
  var mapaEl = document.getElementById("mapa-lote"), html = document.documentElement;
  var caixa = painel.querySelector(".mk"), numero = caixa.querySelector(".mk-numero"), pe = caixa.querySelector(".mk-pe p");
  var gViz = caixa.querySelector(".mk-vizinhos"), gAnos = caixa.querySelector(".mk-anos");
  var botoesTipo = [].slice.call(caixa.querySelectorAll("[data-mk-tipo]"));
  var botoesVista = [].slice.call(caixa.querySelectorAll("[data-mk-vista]"));
  var NOMES = { terreno: "terreno", apartamento: "apartamento", casa: "casa", obras: "obras" };
  var RAMPA = { claro: ["#EFE3D0", "#E2C6A9", "#CF9F81", "#B3725B", "#8B4A39"], escuro: ["#372B26", "#53372E", "#744337", "#9C5846", "#CD8B73"] };

  var bairro = painel.getAttribute("data-bairro"), oficial = painel.getAttribute("data-oficial");
  var dados = null, geo = null, pedido = null, viz = [], porChave = {}, meu = "", sel = "", tipo = "", vista = "vizinhos";
  var aberto = false, sobre = null, legenda = null, altoMapa = 0, modoCamera = "vizinhos", camadasEm = null, vezCamera = 0;

  function chave(s) { return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function reais(v) { return "R$ " + n0(v); }
  function curto(v) { return v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " mil" : n0(v); }
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function mes(a) { var p = String(a || "").split("-"); return p[1] ? MESES[+p[1] - 1] + "/" + p[0] : p[0]; }
  function escuro() { return html.getAttribute("data-tema") === "escuro"; }
  function rampa() { return RAMPA[escuro() ? "escuro" : "claro"]; }
  function nomeDe(k) { return k === meu ? bairro : (porChave[k] && porChave[k].nome) || k; }

  /* ---------- os dados (uma vez, so quando a aba e usada) ---------- */
  function buscar() {
    if (pedido) return pedido;
    meu = sel = chave(bairro);
    if (!meu) { nada("Não verificado: este ponto não caiu em nenhum bairro popular."); return (pedido = Promise.reject(new Error("sem bairro"))); }
    var d = fetch("/consulta/mercado?bairro=" + encodeURIComponent(bairro) + "&oficial=" + encodeURIComponent(oficial))
      .then(function (r) { if (!r.ok) throw new Error("mercado " + r.status); return r.json(); });
    pedido = d.then(function (j) {
      dados = j;
      if (!tipo) tipo = tipoInicial();
      pintar(false);
      /* os contornos (os mesmos da pagina Buscar) vem depois: os numeros nao esperam por eles */
      return fetch("/static/onde-bairros.json").then(function (r) { if (!r.ok) throw new Error("bairros " + r.status); return r.json(); })
        .then(function (b) { preparar(b); pintar(false); if (aberto) desenharMapa(); })
        .catch(function () { pedido = null; gViz.innerHTML = '<p class="mk-espera">Os contornos dos bairros não carregaram.</p>'; });
    }).catch(function (e) { pedido = null; nada("Não consegui buscar os números agora. Toque na aba de novo."); throw e; });
    return pedido;
  }
  function nada(texto) { numero.innerHTML = '<p class="mk-espera">' + esc(texto) + "</p>"; }
  function tipoInicial() {
    var t = dados.tipos, r = t.terreno.bairro && t.terreno.bairro.r_m2;
    if (r && r.n >= 10) return "terreno";
    if (t.apartamento.bairro && t.apartamento.bairro.r_m2.n) return "apartamento";
    if (t.casa.bairro && t.casa.bairro.r_m2.n) return "casa";
    return "terreno";
  }

  /* ---------- vizinhanca: bairros cujo contorno encosta no do lote ---------- */
  function preparar(b) {
    geo = [];
    Object.keys(b).forEach(function (nome) {
      var g = b[nome], aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; });
      var cx = [Infinity, Infinity, -Infinity, -Infinity], maior = aneis[0];
      aneis.forEach(function (a) {
        if (a.length > maior.length) maior = a;
        a.forEach(function (p) { cx[0] = Math.min(cx[0], p[0]); cx[1] = Math.min(cx[1], p[1]); cx[2] = Math.max(cx[2], p[0]); cx[3] = Math.max(cx[3], p[1]); });
      });
      /* centro da area do maior anel, para o rotulo */
      var s = 0, x = 0, y = 0;
      for (var i = 0; i < maior.length - 1; i++) {
        var f = maior[i][0] * maior[i + 1][1] - maior[i + 1][0] * maior[i][1];
        s += f; x += (maior[i][0] + maior[i + 1][0]) * f; y += (maior[i][1] + maior[i + 1][1]) * f;
      }
      var o = { k: chave(nome), nome: nome, g: g, aneis: aneis, caixa: cx, centro: s ? [x / (3 * s), y / (3 * s)] : maior[0] };
      geo.push(o); porChave[o.k] = o;
    });
    var eu = porChave[meu];
    if (!eu) return;
    viz = geo.filter(function (o) {
      if (o === eu) return false;
      var d = 0.0008, a = o.caixa, c = eu.caixa;
      if (a[0] > c[2] + d || a[2] < c[0] - d || a[1] > c[3] + d || a[3] < c[1] - d) return false;
      return encosta(o.aneis, eu.aneis, d) || encosta(eu.aneis, o.aneis, d);
    }).map(function (o) { return o.k; });
  }
  function encosta(A, B, d) {
    for (var i = 0; i < A.length; i++) for (var j = 0; j < A[i].length; j++) {
      var p = A[i][j];
      for (var k = 0; k < B.length; k++) for (var m = 0; m < B[k].length - 1; m++) {
        var a = B[k][m], b = B[k][m + 1], dx = b[0] - a[0], dy = b[1] - a[1], c = dx * dx + dy * dy;
        var t = c ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / c)) : 0;
        if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < d) return true;
      }
    }
    return false;
  }

  /* ---------- o painel ---------- */
  function doBairro(k, t) { var m = dados.mapa[t || tipo][k]; return m ? { v: m[0], n: m[1], poucos: m[2] } : null; }
  function detalhe(k) {   // quando se compara outro bairro, os detalhes dele vem do servidor (e ficam guardados)
    if (k === meu) return Promise.resolve(dados);
    detalhe.m = detalhe.m || {};
    return detalhe.m[k] || (detalhe.m[k] = fetch("/consulta/mercado?bairro=" + encodeURIComponent(nomeDe(k))).then(function (r) {
      if (!r.ok) throw new Error("mercado"); return r.json();
    }).catch(function (e) { delete detalhe.m[k]; throw e; }));
  }
  function ondeHtml(k) {
    return '<p class="mk-onde"><span>' + esc(nomeDe(k)) + '<em>' + (k === meu ? "o bairro, não este lote" : "outro bairro") + "</em></span>" +
      (k === meu ? "" : '<button type="button" data-mk-voltar>voltar</button>') + "</p>";
  }
  function htmlPreco(d, k) {
    var t = d.tipos[tipo], b = t.bairro && t.bairro.r_m2, c = t.cidade.r_m2;
    var periodo = mes(t.periodo[0]) + " a " + mes(t.periodo[1]), sufixo = tipo === "terreno" ? "/m² de terreno" : "/m² construído";
    var h = ondeHtml(k), comTerreno = tipo === "casa" ? ". Inclui o terreno" : "";
    if (b && b.n && b.poucos_casos) {   // de 5 a 9: o aviso vem antes da leitura e o número perde o destaque
      h += '<p class="mk-valor fraco">' + reais(b.mediana) + "<small>" + sufixo + "</small></p>" +
        '<p class="mk-alerta">Só ' + n0(b.n) + " compras: pouco para concluir.</p>" +
        '<p class="mk-base">' + periodo + comTerreno + "</p>" +
        '<p class="mk-cidade mk-so-largo">Belo Horizonte: ' + reais(c.mediana) + "</p>";
    } else if (b && b.n) {
      var dif = Math.round((b.mediana / c.mediana - 1) * 100);
      h += '<p class="mk-valor">' + reais(b.mediana) + "<small>" + sufixo + "</small></p>" +
        '<p class="mk-faixa">Metade ficou entre ' + reais(b.p25) + " e " + reais(b.p75) + "</p>" +
        '<p class="mk-base">' + n0(b.n) + " compras, " + periodo + comTerreno + "</p>" +
        '<p class="mk-cidade mk-so-largo">Belo Horizonte: ' + reais(c.mediana) + (dif === 0 ? " (o bairro está igual)" : " (o bairro está " + Math.abs(dif) + "% " + (dif > 0 ? "acima" : "abaixo") + ")") + "</p>";
    } else {
      var um = b && b.concentrado;
      h += '<p class="mk-nulo">Não verificado: ' + (um ? (tipo === "terreno" ? "uma só rua" : "um só endereço") + " pesa demais nas compras." : "poucas compras de " + NOMES[tipo] + " no bairro.") + "</p>" +
        '<p class="mk-base">' + (um ? periodo.charAt(0).toUpperCase() + periodo.slice(1) : "Menos de " + t.min_n + " compras de " + periodo) + ".</p>" +
        '<p class="mk-cidade">Belo Horizonte inteira: ' + reais(c.mediana) + sufixo + ' <span class="mk-so-largo">(' + n0(c.n) + " compras). Não vale como número deste bairro.</span></p>";
    }
    return h;
  }
  function somaAnos(a) { var t = { n: 0, u: 0, com: 0 }; Object.keys(a || {}).forEach(function (k) { if (a[k].n) { t.n += a[k].n; t.u += a[k].unidades_residenciais || 0; t.com++; } }); return t; }
  function htmlObras(d, k) {
    var p = somaAnos(d.obras.projetos), hb = somaAnos(d.obras.habitese), h = ondeHtml(k);
    if (p.n) h += '<p class="mk-valor">' + (p.com < 6 ? "<small>ao menos </small>" : "") + n0(p.n) + "<small>projetos aprovados</small></p>" + '<p class="mk-faixa">' + n0(p.u) + " unidades residenciais nesses projetos</p>";
    else h += '<p class="mk-nulo">Não verificado: menos de 5 projetos aprovados por ano no bairro.</p>';
    h += '<p class="mk-base">2021 a ' + mes(d.obras.projetos_ate) + ". Aprovado não quer dizer construído.</p>" +
      '<p class="mk-cidade">Habite-se (obra pronta): ' + (hb.n ? (hb.com < 6 ? "ao menos " : "") + "<b>" + n0(hb.n) + "</b>, com " + n0(hb.u) + " unidades" : k === meu ? "sem número" : "só no bairro do lote") +
      (hb.n && chave(oficial).replace(/^(DO|DA|DE|DOS|DAS) /, "") !== meu ? " (bairro oficial " + esc(oficial) + ")" : "") + "</p>";
    return h;
  }

  function grafVizinhos() {
    if (!geo) return;
    var el = gViz, W = el.clientWidth, H = el.clientHeight;
    if (W < 50 || H < 40) return;
    var obras = tipo === "obras", cidade = obras ? null : dados.tipos[tipo].cidade.r_m2.mediana;
    var lista = viz.filter(function (k) { return doBairro(k); }).sort(function (a, b) { return doBairro(b).v - doBairro(a).v; });
    var cabem = Math.max(3, Math.min(8, Math.floor(H / (H < 130 ? 17 : 20)))), fixos = [meu]; if (sel !== meu) fixos.push(sel);
    var vagas = cabem - fixos.length - (cidade ? 1 : 0);
    lista = lista.filter(function (k) { return fixos.indexOf(k) < 0; });
    if (!lista.length && !fixos.some(function (k) { return doBairro(k); })) {
      el.innerHTML = '<p class="mk-espera">Os vizinhos também não. Toque em outro tipo ou em um bairro colorido.</p>';
      return;
    }
    if (lista.length > vagas) {   // amostra espalhada do mais caro ao mais barato, nao so o topo
      var passo = [];
      for (var i = 0; i < vagas; i++) passo.push(lista[Math.round(i * (lista.length - 1) / Math.max(1, vagas - 1))]);
      lista = passo;
    }
    var linhas = fixos.concat(lista).map(function (k) { var m = doBairro(k); return { k: k, nome: nomeDe(k), v: m ? m.v : null, n: m ? m.n : 0, poucos: m && m.poucos }; });
    if (cidade) linhas.push({ k: "", nome: "Belo Horizonte", v: cidade, cidade: true });
    function peso(l) { return l.v === null ? -2 : l.poucos ? -1 : l.v; }   // poucos casos não disputam o topo nem definem a escala
    linhas.sort(function (a, b) { return peso(b) - peso(a) || (b.v || 0) - (a.v || 0); });
    var max = Math.max.apply(null, linhas.map(function (l) { return !l.poucos && l.v || 0; })) || Math.max.apply(null, linhas.map(function (l) { return l.v || 0; })) || 1;
    var h = Math.min(26, H / linhas.length), x0 = W < 420 ? 112 : 160, dir = W < 420 ? 62 : 172, wb = Math.max(30, W - x0 - dir);
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="group" aria-label="' + (obras ? "Projetos aprovados" : "Mediana por metro quadrado") + ' no bairro e nos vizinhos">';
    linhas.forEach(function (l, i) {
      var y = i * h, maxc = W < 420 ? 15 : 22, nome = l.nome.length > maxc ? l.nome.slice(0, maxc - 1) + "…" : l.nome;
      var forte = l.k === meu || !!(l.k && l.k === sel), lw = l.v && !l.poucos ? Math.max(2, Math.min(wb, wb * l.v / max)) : 0;
      var txt = l.v === null ? "sem número" : (obras ? n0(l.v) : reais(l.v)) + (l.poucos ? "  · só " + n0(l.n) + " compras" : W >= 420 && forte && l.n && !obras ? "  · " + n0(l.n) + " compras" : "");
      s += "<g" + (l.k ? ' class="linha" tabindex="0" role="button" data-k="' + esc(l.k) + '" aria-label="Ver ' + esc(l.nome) + '"' : "") + ">" +
        '<rect class="alvo" x="0" y="' + y + '" width="' + W + '" height="' + h + '"/>' +
        '<text x="0" y="' + (y + h / 2 + 4) + '"' + (forte ? ' class="v"' : "") + ">" + esc(nome) + "</text>" +
        '<rect class="barra' + (l.cidade ? " cidade" : forte ? "" : " outra") + '" x="' + x0 + '" y="' + (y + h * 0.22) + '" width="' + lw + '" height="' + (h * 0.56) + '"/>' +
        '<text x="' + (x0 + lw + 6) + '" y="' + (y + h / 2 + 4) + '"' + (forte && !l.poucos ? ' class="v"' : "") + ">" + txt + "</text></g>";
    });
    el.innerHTML = s + "</svg>";
  }

  function grafAnos(d) {
    var el = gAnos, W = el.clientWidth, H = el.clientHeight;
    if (W < 50 || H < 40) return;
    var obras = tipo === "obras", anos = [], i;
    for (i = obras ? 2021 : d.tipos[tipo].desde; i <= 2026; i++) anos.push(String(i));
    var a = obras ? d.obras.projetos || {} : (d.tipos[tipo].bairro ? d.tipos[tipo].bairro.por_ano : {});
    var b = obras ? d.obras.habitese || {} : d.tipos[tipo].cidade.por_ano;
    function val(o, k) { return o[k] && o[k].n ? (obras ? o[k].n : o[k].mediana) : null; }
    var max = 0;
    anos.forEach(function (k) { max = Math.max(max, val(a, k) || 0, val(b, k) || 0); });
    if (!max) { el.innerHTML = '<p class="mk-espera">Sem anos com dado suficiente para desenhar.</p>'; return; }
    var topo = H < 90 ? 26 : 32, base = H - 16, passo = W / anos.length, lb = Math.min(44, passo * 0.62);
    function y(v) { return base - (base - topo) * v / max; }
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + (obras ? "Projetos aprovados e habite-se por ano" : "Mediana por ano no bairro e na cidade") + '">';
    /* legenda */
    s += '<rect class="barra" x="0" y="3" width="10" height="10"/><text x="14" y="12">' + (obras ? "aprovados" : passo < 46 ? "bairro, R$ mil" : "bairro") + '</text>' +
      '<line class="marca" x1="102" x2="116" y1="8" y2="8"/><text x="120" y="12">' + (obras ? "habite-se" : "cidade") + "</text>";
    anos.forEach(function (k, j) {
      var cx = passo * j + passo / 2, v = val(a, k), c = val(b, k);
      if (v) s += '<rect class="barra' + (a[k].poucos_casos ? " oca" : "") + '" x="' + (cx - lb / 2) + '" y="' + y(v) + '" width="' + lb + '" height="' + (base - y(v)) + '"><title>' +
        k + ": " + (obras ? n0(v) + " projetos" : reais(v) + "/m², " + n0(a[k].n) + " compras") + "</title></rect>";
      if (c) s += '<line class="marca" x1="' + (cx - lb / 2 - 3) + '" x2="' + (cx + lb / 2 + 3) + '" y1="' + y(c) + '" y2="' + y(c) + '"/>';
      var alto = v ? y(v) : base;
      s += '<text class="v" text-anchor="middle" x="' + cx + '" y="' + (Math.max(topo - 6, alto - (v && c && Math.abs(y(c) - alto) < 14 ? 13 : 4))) + '">' + (v ? (obras ? n0(v) : passo < 46 ? curto(v).replace(" mil", "") : curto(v)) : "–") + "</text>";
      s += '<text text-anchor="middle" x="' + cx + '" y="' + (H - 3) + '">' + (passo < 40 ? "’" + k.slice(2) : k) + (k === "2026" ? "*" : "") + "</text>";
    });
    el.innerHTML = s + "</svg>";
  }

  function rodapeTexto() {
    var anos = vista === "anos", curtoPe = window.innerHeight < 620 || window.innerWidth < 360;
    var texto = tipo === "obras" ? "* 2026 incompleto." : anos ? "* 2026 incompleto. Sem correção da inflação." : curtoPe ? "ITBI (imposto), não é preço." : "Valor para o imposto de compra (ITBI), não é preço.";
    return texto + (curtoPe ? " PBH (CC BY)." : " Fonte: Prefeitura de BH (CC BY), agregado pelo Gabarito.");
  }
  var vezPintura = 0;
  function pintar(suave) {
    if (!dados) return;
    var v = ++vezPintura, k = sel;
    botoesTipo.forEach(function (b) { var on = b.getAttribute("data-mk-tipo") === tipo; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
    botoesVista.forEach(function (b) { var on = b.getAttribute("data-mk-vista") === vista; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
    if (suave) caixa.classList.add("trocando");
    var espera = new Promise(function (ok) { setTimeout(ok, suave ? 200 : 0); });
    Promise.all([detalhe(k), espera]).then(function (r) {
      if (v !== vezPintura) return;
      var d = r[0];
      numero.innerHTML = tipo === "obras" ? htmlObras(d, k) : htmlPreco(d, k);
      pe.textContent = rodapeTexto();
      /* a ficha do mercado (v2.js) mostra tudo de uma vez com estes mesmos dados */
      window.GabaritoMercado = { dados: dados, viz: viz, meu: meu, nomeDe: nomeDe };
      document.dispatchEvent(new CustomEvent("gab:mercado-dados"));
      gViz.classList.toggle("ativo", vista === "vizinhos"); gAnos.classList.toggle("ativo", vista === "anos");
      grafVizinhos(); grafAnos(d);
      caixa.classList.remove("trocando");
    }).catch(function () { if (v === vezPintura) { nada("Não consegui buscar os números deste bairro."); caixa.classList.remove("trocando"); } });
  }

  /* ---------- o mapa ---------- */
  function gl() { return (window.GabaritoCena && window.GabaritoCena.map) || window.GabaritoMapa || null; }   // sem o 3D, o mapa da ficha serve
  function cortes() {   // cinco faixas com a mesma quantidade de bairros cada
    var v = Object.keys(dados.mapa[tipo]).filter(function (k) { return !dados.mapa[tipo][k][2]; }).map(function (k) { return dados.mapa[tipo][k][0]; })   // poucos casos não definem as faixas
      .sort(function (a, b) { return a - b; });
    return [1, 2, 3, 4].map(function (i) { return v[Math.floor(v.length * i / 5)]; });
  }
  function colecao() {
    var c = cortes();
    return { type: "FeatureCollection", features: geo.map(function (o) {
      var m = doBairro(o.k), f = -1;
      if (m) { f = 0; while (f < 4 && m.v >= c[f]) f++; }
      return { type: "Feature", properties: { k: o.k, f: f, p: m && m.poucos ? 1 : 0 }, geometry: o.g };
    }) };
  }
  function rotulos() {
    var ks = [meu].concat(viz); if (ks.indexOf(sel) < 0) ks.push(sel);
    return { type: "FeatureCollection", features: ks.filter(function (k) { return porChave[k]; }).map(function (k) {
      var m = doBairro(k), o = porChave[k];
      var lat = +mapaEl.getAttribute("data-lat"), lon = +mapaEl.getAttribute("data-lon");
      var junto = k === meu && Math.hypot(o.centro[0] - lon, o.centro[1] - lat) < 0.008;   // o centro cai em cima do ponto do lote
      return { type: "Feature", properties: { a: junto ? 1 : 0, k: k, t: o.nome + (m ? "\n" + (tipo === "obras" ? n0(m.v) : m.poucos ? "poucos casos" : curto(m.v)) : ""), o: k === meu ? 0 : k === sel ? 1 : 2 + (m ? 0 : 1) }, geometry: { type: "Point", coordinates: junto ? [lon, lat] : o.centro } };
    }) };
  }
  function cores() {
    var r = rampa(), e = ["match", ["get", "f"]];
    r.forEach(function (c, i) { e.push(i, c); });
    e.push(escuro() ? "#777777" : "#8B8574");
    return e;
  }
  function temaDoMapa() {
    var m = gl(); if (!m || camadasEm !== m) return;
    var tinta = escuro() ? "#F2EDE0" : "#14202C", papel = escuro() ? "#141414" : "#FBF8F0";
    m.setPaintProperty("mk-fill", "fill-color", cores());
    m.setPaintProperty("mk-borda", "line-color", escuro() ? "#8a8a8a" : "#7d705c");
    m.setPaintProperty("mk-meu", "line-color", tinta); m.setPaintProperty("mk-sel", "line-color", tinta);
    m.setPaintProperty("mk-nomes", "text-color", tinta); m.setPaintProperty("mk-nomes", "text-halo-color", papel);
    m.setPaintProperty("mk-lote", "circle-color", escuro() ? "#F2EDE0" : "#14202C"); m.setPaintProperty("mk-lote", "circle-stroke-color", papel);
  }
  /* a cor dos bairros só existe de longe (some perto do lote) */
  var COR = ["interpolate", ["linear"], ["zoom"], 14.6, ["case", ["<", ["get", "f"], 0], 0.14, ["==", ["get", "p"], 1], 0.4, 0.74], 16.2, 0];
  var CAMADAS = ["mk-fill", "mk-borda", "mk-meu", "mk-sel", "mk-nomes", "mk-lote"];
  function mostrar(sim) {
    var m = gl(); if (!m || camadasEm !== m) return;
    CAMADAS.forEach(function (id) { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", sim ? "visible" : "none"); });
    /* de longe, os contornos dos lotes vizinhos viravam uma mancha em cima do bairro */
    ["vizinhos-linha", "lote-preenchimento", "lote-contorno"].forEach(function (id) { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", sim ? "none" : "visible"); });
  }
  /* Trocar de vista sem piscar: uma foto do mapa como está fica por cima, a câmera e as cores mudam por baixo de uma vez, e a
     foto só se desfaz quando o desenho novo terminou de carregar. Nunca se atravessa o "voo" com o fundo ainda em branco. */
  var foto = null, parado = ({ matches: false });
  function fotografar(m) {
    var velha = foto, c = document.createElement("canvas");
    c.className = "mk-foto"; c.setAttribute("aria-hidden", "true");
    function copiar() {
      var o = m.getCanvas(), x = c.getContext("2d");
      c.width = o.width; c.height = o.height; x.drawImage(o, 0, 0);
      if (velha && velha.parentNode) { x.globalAlpha = +getComputedStyle(velha).opacity; x.drawImage(velha, 0, 0, c.width, c.height); }
    }
    m.once("render", copiar); m.redraw();                     // a cópia tem de sair no mesmo instante do desenho
    m.getCanvasContainer().appendChild(c);
    if (velha) velha.remove();
    return (foto = c);
  }
  /* com o mapa de fundo lento, os bairros (dados locais) ja bastam: ruas e nomes chegam por cima, sem fundo vazio */
  function bairrosProntos(m) {
    var f = m.getLayer("mk-fill");
    return !!f && m.getLayoutProperty("mk-fill", "visibility") !== "none" && m.isSourceLoaded("mk-bairros");
  }
  function revelar(m, c, escala, minimo, teto, aoRevelar) {
    var t0 = Date.now(), pronto = false;
    m.once("idle", function () { pronto = true; });
    m.triggerRepaint();
    (function olhar() {
      if (foto !== c) return;
      var t = Date.now() - t0;                 // quem pede menos movimento tambem espera o mapa: so nao ve o zoom
      if (t < teto && (t < minimo || !(pronto || (m.loaded() && m.areTilesLoaded()) || (t > 1100 && bairrosProntos(m))))) return void setTimeout(olhar, 60);
      c.style.transform = parado.matches ? "" : "scale(" + escala + ")";
      c.classList.add("vai");
      if (aoRevelar) aoRevelar();
      setTimeout(function () { c.remove(); if (foto === c) foto = null; }, 850);
    })();
  }
  function criarCamadas(m) {
    var antes = (m.getStyle().layers.filter(function (c) { return c.type === "symbol"; })[0] || {}).id;
    var t = { duration: 0 };
    m.addSource("mk-bairros", { type: "geojson", data: colecao() });
    m.addSource("mk-rot", { type: "geojson", data: rotulos() });
    m.addSource("mk-ponto", { type: "geojson", data: { type: "Point", coordinates: [+mapaEl.getAttribute("data-lon"), +mapaEl.getAttribute("data-lat")] } });
    m.addLayer({ id: "mk-fill", type: "fill", source: "mk-bairros", paint: { "fill-color": cores(), "fill-opacity": COR } }, antes);
    m.addLayer({ id: "mk-borda", type: "line", source: "mk-bairros", paint: { "line-width": 0.6, "line-opacity": 0.55, "line-opacity-transition": t } }, antes);
    m.addLayer({ id: "mk-meu", type: "line", source: "mk-bairros", filter: ["==", ["get", "k"], meu], paint: { "line-width": 3, "line-opacity": 1, "line-opacity-transition": t } });
    m.addLayer({ id: "mk-sel", type: "line", source: "mk-bairros", filter: ["==", ["get", "k"], sel === meu ? "-" : sel], paint: { "line-width": 2.4, "line-dasharray": [2, 1.4], "line-opacity": 1, "line-opacity-transition": t } });
    m.addLayer({ id: "mk-nomes", type: "symbol", source: "mk-rot", layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-max-width": 9, "text-anchor": ["case", ["==", ["get", "a"], 1], "top", "center"], "text-offset": ["case", ["==", ["get", "a"], 1], ["literal", [0, 0.7]], ["literal", [0, 0]]], "symbol-sort-key": ["get", "o"] },
      paint: { "text-halo-width": 1.8 } });
    m.addLayer({ id: "mk-lote", type: "circle", source: "mk-ponto", paint: { "circle-radius": 6, "circle-stroke-width": 3, "circle-opacity": 1, "circle-stroke-opacity": 1 } });
    camadasEm = m;
    m.on("click", "mk-fill", function (e) { if (aberto && e.features[0]) selecionar(e.features[0].properties.k); });
    m.on("mouseenter", "mk-fill", function () { if (aberto) m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", "mk-fill", function () { m.getCanvas().style.cursor = ""; });
    temaDoMapa();
  }
  function atualizarMapa(suave) {
    var m = gl(); if (!m || camadasEm !== m || !geo) return;
    var f = suave && aberto ? fotografar(m) : null;
    m.getSource("mk-bairros").setData(colecao());
    m.getSource("mk-rot").setData(rotulos());
    m.setFilter("mk-sel", ["==", ["get", "k"], sel === meu ? "-" : sel]);
    desenharLegenda();
    if (f) revelar(m, f, 1, 180, 900);
  }
  function desenharLegenda() {
    if (!legenda || !dados) return;
    var c = cortes(), r = rampa(), o = tipo === "obras";
    var f = o ? n0 : curto;
    var h = "<b>" + (o ? "Projetos aprovados desde 2021" : "R$ por m² de " + NOMES[tipo] + ", por bairro") + '</b><div class="mk-rampa">';
    r.forEach(function (cor, i) { h += '<span><i style="background:' + cor + '"></i><em>' + (i < 4 ? "<b>" + f(c[i]) + "</b>" : "") + "</em></span>"; });   // o numero fica na divisa entre duas cores
    legenda.innerHTML = h + '</div><span class="mk-sem">Cinza: sem número.' + (o ? "" : " Apagado: poucos casos.") + "</span>";
  }
  /* camera: so se move, sem girar nem inclinar. A conta usa a altura FINAL da caixa (ela ainda esta crescendo) e poe o
     recorte no meio do que fica a vista, sem margem no mapa (o easeTo erra quando centro e margem mudam juntos) */
  function mercY(lat) { return (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2; }
  function latDe(y) { return 360 / Math.PI * Math.atan(Math.exp((1 - 2 * y) * Math.PI)) - 90; }
  function enquadrar(ms) {
    var m = gl(); if (!m || !geo || !aberto) return;
    /* a caixa ainda está crescendo: cada redimensionamento pararia o movimento no meio. Primeiro cresce, depois a câmera anda */
    /* 27/12: a câmera anda junto com a caixa (o MapLibre não para um movimento por causa de um redimensionamento); a conta usa o
       tamanho FINAL da caixa: a altura que o palco pediu e, se ela está voando entre a ficha de baixo e a do lado, a largura de destino */
    clearTimeout(enquadrar.t);
    var baixa = (window.innerWidth >= 700 && (altoMapa || mapaEl.clientHeight) < 450);   // mapa baixo: enquadra o bairro, os vizinhos aparecem em volta
    var cheioCel = window.innerWidth < 900 && mapaEl.classList.contains("cheio");
    var ks = cheioCel ? [sel] : modoCamera === "cidade" ? geo.map(function (o) { return o.k; }) : baixa ? [meu, sel] : [meu].concat(viz, [sel]);
    var cx = [Infinity, Infinity, -Infinity, -Infinity];
    ks.forEach(function (k) { var o = porChave[k]; if (!o) return; cx = [Math.min(cx[0], o.caixa[0]), Math.min(cx[1], o.caixa[1]), Math.max(cx[2], o.caixa[2]), Math.max(cx[3], o.caixa[3])]; });
    if (!isFinite(cx[0])) return;
    var W = (window.gabVoo && window.gabVoo.width) || mapaEl.clientWidth, H = cheioCel ? mapaEl.clientHeight : altoMapa || mapaEl.clientHeight, pe = parseFloat(mapaEl.style.getPropertyValue("--faixa-b")) || 0;
    var cima = W < 700 ? (legenda ? legenda.offsetHeight + 14 : 70) : 26, baixo = pe + (W < 700 ? 22 : 16);
    if (W >= 700) cima = Math.max(cima, (parseFloat(mapaEl.style.getPropertyValue("--faixa-t")) || 0) + 8);
    /* 01/01/2027: na tela de computador a ficha flutuante deixava --faixa-b (870 px) num mapa de 380 px, e a conta jogava a
       câmera para fora da cidade. Essa folga só vale se couber; senão, mede o que a busca e as abas cobrem de verdade */
    if (cheioCel) { cima = 96; baixo = 160; }
    else if (pe > H * 0.5) {
      var r = mapaEl.getBoundingClientRect(), ab = ficha.querySelector(".abas"), bu = document.querySelector(".consulta-topo .caixa-busca");
      if (bu && getComputedStyle(bu).visibility === "hidden") bu = null;
      var ta = ab ? ab.getBoundingClientRect().top - r.top : H, tb = bu && !ficha.matches('[data-aba="mercado"]') ? bu.getBoundingClientRect().bottom - r.top : 0;
      baixo = 16 + (ta > H * 0.5 && ta < H ? H - ta : 0);
      cima = (W < 700 ? cima : 26) + (tb > 0 && tb < H * 0.4 ? tb : 0);
    }
    var dx = (cx[2] - cx[0]) / 360, dy = mercY(cx[1]) - mercY(cx[3]);
    var z = Math.min(Math.log2((W - 30) / (512 * dx)), Math.log2(Math.max(80, H - cima - baixo) / (512 * dy)));
    if (modoCamera === "cidade") z += 0.35;   // BH é alta e estreita: deixa as pontas passarem um pouco para não virar um selo
    if (baixa && modoCamera !== "cidade") z -= 0.25;
    if (cheioCel) z -= 0.3;
    z = Math.max(9, Math.min(14.2, z));
    var ym = (mercY(cx[1]) + mercY(cx[3])) / 2 - (cima - baixo) / 2 / (512 * Math.pow(2, z));
    var p = m.getPadding(), alvoCam = { center: [(cx[0] + cx[2]) / 2, latDe(ym)], zoom: z, pitch: 0, bearing: 0, duration: ms, easing: suave, essential: true };
    if (window.gabVoo) alvoCam.padding = { top: 0, bottom: 0, left: 0, right: 0 };   // caixa voando: a folga muda junto, senão o ponto de apoio da câmera fica preso no tamanho antigo
    else if (p.top || p.bottom || p.left || p.right) {
      var t = m.transform, c = m.unproject([t.width / 2, t.height / 2]);   // o tamanho da tela desenhada (a caixa pode já ter mudado)
      m.jumpTo({ center: c, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    }
    m.setMinZoom(9);
    m.easeTo(alvoCam);
  }
  /* 27/12 (pedido do Arthur): entrar no Mercado é um zoom out de verdade, do lote até os bairros, e sair é o zoom in de volta.
     Os bairros aparecem sozinhos com o zoom (a opacidade deles depende do zoom, ver COR); linhas, nomes e o ponto do lote entram e
     saem por fade. A troca por foto (fotografar/revelar) continua só para mudar a cor ou o recorte com o mapa parado. */
  var ENTRA_MS = 1500, SAI_MS = 1100, sumir = 0, relogioRedim = 0, larguraVista = 0;   // SAI_MS antes do limite de zoom que o palco devolve aos 1150 ms
  function suave(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function realce(m, on, ms) {
    var tr = { duration: ms, delay: 0 };
    [["mk-borda", "line-opacity", .55], ["mk-meu", "line-opacity", 1], ["mk-sel", "line-opacity", 1], ["mk-nomes", "text-opacity", 1], ["mk-lote", "circle-opacity", 1], ["mk-lote", "circle-stroke-opacity", 1]].forEach(function (c) {
      if (!m.getLayer(c[0])) return;
      try { m.setPaintProperty(c[0], c[1] + "-transition", tr); m.setPaintProperty(c[0], c[1], on ? c[2] : 0); } catch (e) {}
    });
  }
  function desenharMapa() {
    var m = gl();
    if (!m || !geo || !aberto) return;
    clearTimeout(sumir);
    var nova = camadasEm !== m, v = vezCamera, ms = window.gabTrocando ? (window.gabVooMs || 820) : ENTRA_MS;   // junto com o voo da caixa, a câmera não fica andando depois dela
    if (nova) criarCamadas(m); else atualizarMapa();
    if (nova || m.getLayoutProperty("mk-fill", "visibility") === "none") realce(m, false, 0);
    mostrar(true); desenharLegenda();
    /* o contorno do lote e dos vizinhos fica até a câmera se afastar (de longe eles viram mancha) */
    ["vizinhos-linha", "lote-preenchimento", "lote-contorno"].forEach(function (id) { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "visible"); });
    function ainda() { return aberto && v === vezCamera; }   // timers de uma entrada antiga não mexem na nova
    setTimeout(function () { if (ainda()) ["vizinhos-linha", "lote-preenchimento", "lote-contorno"].forEach(function (id) { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "none"); }); }, ms * 0.45);
    enquadrar(ms);
    setTimeout(function () { if (ainda()) realce(m, true, 600); }, ms * 0.35);
    setTimeout(function () { if (ainda() && sobre) sobre.classList.add("visivel"); }, ms * 0.6);   // legenda e botão chegam com o mapa dos bairros
  }
  /* sair: a mesma troca ao contrário, direto para a câmera de onde a pessoa veio */
  function deixarMapa(d) {
    var pose = d.pose, m = gl(); if (!m || camadasEm !== m || m.getLayoutProperty("mk-fill", "visibility") === "none") return;
    var v = vezCamera;
    realce(m, false, 350);
    /* o lote e os vizinhos voltam no meio do zoom in (antes disso, de longe, eram só uma mancha); os bairros saem no fim */
    var dur = window.gabTrocando ? (window.gabVooMs || 820) : SAI_MS;
    setTimeout(function () { if (v === vezCamera) ["vizinhos-linha", "lote-preenchimento", "lote-contorno"].forEach(function (id) { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "visible"); }); }, pose ? dur * 0.5 : 0);
    if (pose) {
      var p = m.getPadding();
      if (!window.gabVoo && (p.top || p.bottom || p.left || p.right)) { var t = m.transform; m.jumpTo({ center: m.unproject([t.width / 2, t.height / 2]), padding: { top: 0, bottom: 0, left: 0, right: 0 } }); }
      m.easeTo({ center: pose.center, zoom: pose.zoom, pitch: pose.pitch, bearing: pose.bearing || 0, padding: pose.padding, duration: dur, easing: suave, essential: true });
      /* quem trocar de aba no meio do zoom in (v2.js, ida para Estudos) guarda esta pose, não a do meio do caminho */
      window.gabAlvoLei = pose; m.once("moveend", function () { if (window.gabAlvoLei === pose) window.gabAlvoLei = null; });
      d.pronto = true;
    }
    clearTimeout(sumir);
    sumir = setTimeout(function () { if (v === vezCamera && !aberto) mostrar(false); }, pose ? dur + 60 : 0);
  }
  function selecionar(k) {
    if (!porChave[k] && k !== meu) return;
    sel = k === sel && k !== meu ? meu : k;
    pintar(true); atualizarMapa(true);
    var m = gl(), o = porChave[sel];
    if (m && o && aberto && modoCamera !== "cidade" && sel !== meu && viz.indexOf(sel) < 0) enquadrar(900);   // so sai do lugar se o bairro estava fora
    try { if (window.gtag) window.gtag("event", "mercado_compara", {}); } catch (e) {}
  }

  function montarSobre(palco) {
    if (sobre) return;
    sobre = document.createElement("div"); sobre.className = "mk-sobre";
    sobre.innerHTML = '<div class="mk-legenda"></div><div class="mk-camera"><button type="button">Ver BH inteira</button></div>' +
      '<div class="mk-credito">Mapa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · OpenFreeMap</div>';
    palco.appendChild(sobre);
    void sobre.offsetWidth;   // sem isto a primeira entrada pula o atraso e os controles aparecem sobre o 3D
    legenda = sobre.querySelector(".mk-legenda");
    sobre.querySelector(".mk-camera").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      modoCamera = modoCamera === "cidade" ? "vizinhos" : "cidade";
      if (modoCamera === "cidade") try { if (window.gtag) window.gtag("event", "mercado_bh_inteira"); } catch (x) {}
      b.textContent = modoCamera === "cidade" ? "Voltar ao bairro" : "Ver BH inteira";
      var m = gl(); if (!m || camadasEm !== m) return;
      var f = fotografar(m); enquadrar(0); revelar(m, f, modoCamera === "cidade" ? 0.85 : 1.15, 200, 1800);
    });
  }

  document.addEventListener("gab:mercado", function (e) {
    var d = e.detail;
    if (d.tipo === "sair") {
      aberto = false; vezCamera++; clearTimeout(relogioRedim);   // um resize de pouco antes não reenquadra o Mercado na aba nova
      if (sobre) sobre.classList.remove("visivel");
      mapaEl.classList.remove("com-mercado");
      deixarMapa(d);
      var m0 = gl(); if (m0) m0.getCanvas().style.cursor = "";
      return;
    }
    /* celular: a barra de endereço que aparece e some dispara resize sem mudar nada aqui; refazer a câmera puxava o mapa de volta */
    if (d.tipo === "redimensionar" && d.alto === altoMapa && window.innerWidth === larguraVista) return;
    altoMapa = d.alto; larguraVista = window.innerWidth;
    if (d.tipo === "redimensionar") { clearTimeout(relogioRedim); relogioRedim = setTimeout(function () { if (!aberto) return; enquadrar(300); pintar(false); }, 320); return; }   // vários resize seguidos: uma conta só
    aberto = true; vezCamera++;
    montarSobre(d.palco);
    mapaEl.classList.add("com-mercado");
    buscar().then(function () { desenharMapa(); }).catch(function () {});
  });

  botoesTipo.forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-mk-tipo");
      if (t === tipo) return;
      tipo = t; pintar(true); atualizarMapa(true);
      try { if (window.gtag) window.gtag("event", "mercado_tipo", { tipo: t }); } catch (e) {}
    });
  });
  botoesVista.forEach(function (b) { b.addEventListener("click", function () {
    var nova = b.getAttribute("data-mk-vista");
    if (nova !== vista) try { if (window.gtag) window.gtag("event", "mercado_vista", { vista: nova }); } catch (e) {}
    vista = nova; pintar(false);
  }); });
  [botoesTipo, botoesVista].forEach(function (grupo) {
    grupo.forEach(function (b, i) {
      b.addEventListener("keydown", function (e) {
        var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        var n = grupo[(i + d + grupo.length) % grupo.length]; n.focus(); n.click();
      });
    });
  });
  numero.addEventListener("click", function (e) { if (e.target.closest("[data-mk-voltar]")) selecionar(meu); });
  /* celular: tocar num bairro da lista abre o mapa em tela cheia, só nele, com o cartão que se fecha */
  var cartao = null;
  function noMapa(e) {
    var li = e.target.closest(".mkf-barras li[data-k]");
    if (!li || window.innerWidth >= 900 || !dados) return;
    tipo = li.getAttribute("data-t"); sel = li.getAttribute("data-k"); pintar(false); atualizarMapa();
    var nome = nomeDe(sel);
    if (!cartao) {
      cartao = document.createElement("div"); cartao.className = "mk-cartao"; cartao.innerHTML = '<div></div><button type="button" aria-label="Fechar">\u00d7</button>';
      cartao.querySelector("button").addEventListener("click", function () { if (window.GabMapa && window.GabMapa.fechar) window.GabMapa.fechar(); });
      mapaEl.appendChild(cartao);
    }
    cartao.firstChild.innerHTML = "<b>" + esc(nome) + "</b><span>" + esc(li.querySelector("b").textContent + " por m² · " + (NOMES[tipo] || "")) + "</span>";
    if (window.gabNoMapa) window.gabNoMapa("Mercado do bairro");
  }
  painel.addEventListener("click", noMapa);
  painel.addEventListener("keydown", function (e) { if (e.key === "Enter") noMapa(e); });
  var eraCheio = false;
  new MutationObserver(function () {
    var cheio = mapaEl.classList.contains("cheio");
    if (cheio === eraCheio) return;
    eraCheio = cheio;
    setTimeout(function () { var m = gl(); if (!aberto || !m) return; m.resize(); enquadrar(700); }, 350);
  }).observe(mapaEl, { attributes: true, attributeFilter: ["class"] });
  function daLinha(e) { var g = e.target.closest("[data-k]"); if (g) { e.preventDefault(); selecionar(g.getAttribute("data-k")); } }
  gViz.addEventListener("click", daLinha);
  gViz.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") daLinha(e); });
  var dlg = painel.querySelector(".mk-dialogo");
  painel.querySelector(".mk-como").addEventListener("click", function () { if (dlg.showModal) dlg.showModal(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-mk-fechar]")) dlg.close(); });
  document.addEventListener("gabarito-tema", function () { setTimeout(function () { temaDoMapa(); desenharLegenda(); }, 0); });
  /* os numeros nao esperam o mapa: assim que a aba abre, busca */
  function abriu() { if (ficha.getAttribute("data-aba") === "mercado") buscar().catch(function () {}); }
  new MutationObserver(abriu).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  abriu();
  var bt = ficha.querySelector('.abas [data-aba="mercado"]');
  if (bt) ["pointerenter", "focus"].forEach(function (ev) { bt.addEventListener(ev, function () { buscar().catch(function () {}); }); });
})();
