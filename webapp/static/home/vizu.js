/* Prévias da home: Transporte, Por perto e Mercado, em SVG, de um lote de amostra (dados: scripts/home/gerar_vizu.js).
   Só baixa o dado perto da tela e só roda enquanto aparece. */
(function () {
  "use strict";
  if (window.__vizuHome) return;
  window.__vizuHome = true;
  var BASE = document.currentScript.src.replace(/vizu\.js.*$/, ""), NS = "http://www.w3.org/2000/svg";

  function el(pai, nome, at, texto) {
    var e = document.createElementNS(NS, nome), k;
    for (k in at) e.setAttribute(k, at[k]);
    if (texto != null) e.textContent = texto;
    pai.appendChild(e);
    return e;
  }
  function chips(caixa, itens, aoTocar) {
    var bs = itens.map(function (it, i) {
      var b = document.createElement("button");
      b.type = "button"; b.innerHTML = it;
      b.addEventListener("click", function () { aoTocar(i, true); });
      caixa.appendChild(b);
      return b;
    });
    return function (sel) { bs.forEach(function (b, i) { b.setAttribute("aria-pressed", i === sel); }); };
  }
  function lote(svg, x, y) {
    el(svg, "circle", { cx: x, cy: y, r: 6, "class": "vz-pulso" });
    el(svg, "circle", { cx: x, cy: y, r: 5.5, "class": "vz-lote" });
  }
  function toque(e, f) { e.addEventListener("click", f); e.addEventListener("pointerenter", function (ev) { if (ev.pointerType === "mouse") f(); }); }
  function poligono(a, T) { return a.map(function (p, i) { var q = T(p); return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join(""); }
  function milhar(n) { return Math.round(n).toLocaleString("pt-BR"); }

  /* cada prévia devolve { desenha(W, H), passo() } */
  var TIPOS = {
    transporte: function (D, ui) {
      var sel = 0, svg = ui.svg, rmax = Math.max.apply(null, D.destinos.map(function (d) { return Math.hypot(d.p[0], d.p[1]); })), grupos = [];
      var marca = chips(ui.chips, D.destinos.map(function (d) { return d.n.replace("Estação São", "S.").replace("Estação ", ""); }), escolhe);
      function escolhe(i, doUsuario) {
        sel = i; marca(i); if (doUsuario) ui.pausa();
        var d = D.destinos[i];
        ui.leitura.textContent = d.n + ": cerca de " + d.min + " min de ônibus no pico · " + (d.via.length > 1 ? "linhas " + d.via.join(" + ") + " (1 baldeação)" : "linha " + d.via.join(""));
        grupos.forEach(function (g, j) {
          g.rota.textContent = "";
          if (j === i && g.d) el(g.rota, "path", { d: g.d, "class": "vz-rota", pathLength: 1 });
          g.nome.style.opacity = g.bola.style.opacity = j === i ? 1 : .6;
        });
      }
      return {
        desenha: function (W, H) {
          var cx = W * .6, cy = H * .56;
          /* direção real; a distância é comprimida para o Centro (1 km) e a Pampulha (9 km) caberem juntos */
          function T(p) {
            var r = Math.hypot(p[0], p[1]), f = Math.pow(r / rmax, .42), c = r ? p[0] / r : 0, s = r ? p[1] / r : 0;
            return [cx + c * f * W * .42, cy - s * f * (s > 0 ? cy - 16 : H - cy - 24)];
          }
          svg.textContent = "";
          var fundo = el(svg, "g", {}), rotas = el(svg, "g", {}), topo = el(svg, "g", {});
          grupos = D.destinos.map(function (d, i) {
            /* as pontas ligam o lote e o destino ao ônibus (trechos a pé) */
            var pontos = d.seg.length ? [[0, 0]].concat([].concat.apply([], d.seg), [d.p]) : [];
            var cam = pontos.length ? poligono(pontos, T) : "";
            if (cam) {
              el(fundo, "path", { d: cam, "class": "vz-fino" });
              toque(el(fundo, "path", { d: cam, "class": "vz-toque" }), function () { escolhe(i, true); });
            }
            var q = T(d.p), g = el(topo, "g", { "class": "vz-alvo" });
            var bola = el(g, "circle", { cx: q[0], cy: q[1], r: 4.5, fill: "currentColor" });
            var baixo = Math.abs(d.p[0]) < -d.p[1] / 2, esq = q[0] < cx;   /* rótulo ao lado do ponto; embaixo quando o destino é quase ao sul */
            var x = baixo ? q[0] : q[0] + (esq ? -9 : 9), y = baixo ? Math.min(q[1] + 16, H - 22) : q[1] - 1;
            var nome = el(g, "text", { x: x, y: y, "text-anchor": baixo ? "middle" : esq ? "end" : "start", "font-size": 11.5, "font-weight": 700, "class": "vz-rotulo" }, d.n.replace("Estação ", "Est. "));
            el(nome, "tspan", { x: x, dy: 13, "font-weight": 500 }, d.min + " min");
            toque(g, function () { escolhe(i, true); });
            return { d: cam, rota: el(rotas, "g", {}), nome: nome, bola: bola };
          });
          lote(svg, cx, cy);
          escolhe(sel);
        },
        passo: function () { escolhe((sel + 1) % D.destinos.length); }
      };
    },

    perto: function (D, ui) {
      var svg = ui.svg, cat = -1, anel = 0, pontos = [], aneis = [], achado = null;
      var marca = chips(ui.chips, D.cats.map(function (c) { return '<i style="--c:var(--vz-' + c.k + ')"></i>' + c.t.replace("Praças e parques", "Praças") + " <b></b>"; }), function (i) {
        ui.pausa(); cat = cat === i ? -1 : i; anel = 2; achado = null; pinta();
      });
      var contas = [].map.call(ui.chips.querySelectorAll("b"), function (b) { return b; });
      function pinta() {
        var min = 5 * (anel + 1), n = 0;
        marca(cat);
        D.cats.forEach(function (c, i) { contas[i].textContent = c.n[anel]; if (cat < 0 || cat === i) n += c.n[anel]; });
        pontos.forEach(function (p) { p.e.classList.toggle("on", p.min <= min && (cat < 0 || cat === p.cat)); p.e.classList.toggle("sel", p === achado); });
        aneis.forEach(function (a, i) { a.classList.toggle("on", i === anel); });
        ui.leitura.textContent = achado ? achado.nome + " · cerca de " + achado.min + " min a pé" :
          "Em até " + min + " min a pé: " + n + " " + (cat < 0 ? "lugares" : "em " + D.cats[cat].t.toLowerCase());
      }
      return {
        desenha: function (W, H) {
          var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8, k = R / 960, ex = Math.min(1.35, (W / 2 - 8) / R);
          svg.textContent = ""; pontos = []; achado = null;
          aneis = [1, 2, 3].map(function (i) {
            var a = el(svg, "ellipse", { cx: cx, cy: cy, rx: R * i / 3 * ex, ry: R * i / 3, "class": "vz-anel" });
            el(svg, "text", { x: cx, y: cy - R * i / 3 + 4, "text-anchor": "middle", "font-size": 10, "class": "vz-rotulo" }, 5 * i + " min");
            return a;
          });
          lote(svg, cx, cy);
          D.cats.forEach(function (c, i) {
            c.p.forEach(function (p) {
              var e = el(svg, "circle", { cx: cx + p[0] * k * ex, cy: cy - p[1] * k, r: 5, "class": "vz-ponto", style: "--c:var(--vz-" + c.k + ")" });
              var o = { e: e, cat: i, min: p[2], nome: p[3] || c.t };
              toque(e, function () { ui.pausa(); achado = o; pinta(); });
              pontos.push(o);
            });
          });
          pinta();
        },
        passo: function () {
          achado = null;
          if (++anel > 2) { anel = 0; cat = cat >= D.cats.length - 1 ? -1 : cat + 1; }
          pinta();
        }
      };
    },

    mercado: function (D, ui) {
      var svg = ui.svg, CH = ["apartamento", "casa", "terreno"], t = 0, sel = D.meu, formas = {}, contorno, rotulo, volta = 0, ordem = [];
      var marca = chips(ui.chips, ["Apartamento", "Casa", "Terreno"], function (i) { ui.pausa(); t = i; pinta(); });
      function pinta() {
        var vals = D.bairros.map(function (b) { return b.v[CH[t]] && b.v[CH[t]][0]; }).filter(Boolean).sort(function (a, b) { return a - b; });
        marca(t);
        D.bairros.forEach(function (b) {
          var v = b.v[CH[t]], e = formas[b.n].e, q = v ? Math.min(4, Math.floor(vals.indexOf(v[0]) / vals.length * 5)) : 0;
          e.classList.toggle("sem", !v);
          e.style.fillOpacity = v ? [.12, .28, .45, .64, .85][q] : 0;
        });
        var f = formas[sel], v = f.b.v[CH[t]];
        contorno.setAttribute("d", f.d);
        rotulo.setAttribute("x", f.x); rotulo.setAttribute("y", f.y);
        rotulo.textContent = sel;
        ui.leitura.textContent = sel + (sel === D.meu ? " (o do lote)" : "") + ": " + (v
          ? "R$ " + milhar(v[0]) + "/m² de " + CH[t] + " no ITBI · " + milhar(v[1]) + " compras" + (v[2] ? " (poucos casos)" : "")
          : "sem número para " + CH[t] + " (poucas compras)");
      }
      return {
        desenha: function (W, H) {
          var k = Math.max(W / 4400, H / 3300);
          function T(p) { return [W / 2 + p[0] * k, H / 2 - p[1] * k]; }
          svg.textContent = ""; formas = {}; ordem = [];
          D.bairros.forEach(function (b) {
            var d = b.a.map(function (a) { return poligono(a, T) + "Z"; }).join(""), a = b.a[0];
            var xs = a.map(function (p) { return p[0]; }), ys = a.map(function (p) { return p[1]; });
            var c = T([(Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2]);
            var e = el(svg, "path", { d: d, "class": "vz-bairro" });
            formas[b.n] = { e: e, b: b, d: d, x: Math.min(Math.max(c[0], 48), W - 48), y: Math.min(Math.max(c[1], 14), H - 8) };
            toque(e, function () { ui.pausa(); sel = b.n; pinta(); });
            /* passeio automático: só bairros grandes o bastante na tela e com algum número */
            if (b.n !== D.meu && b.v.apartamento && Math.abs(c[0] - W / 2) < W * .32 && Math.abs(c[1] - H / 2) < H * .32) ordem.push(b.n);
          });
          contorno = el(svg, "path", { "class": "vz-contorno" });
          lote(svg, W / 2, H / 2);
          rotulo = el(svg, "text", { "text-anchor": "middle", "font-size": 12.5, "font-weight": 700, "class": "vz-rotulo" });
          el(svg, "text", { x: 8, y: H - 7, "font-size": 10.5, "class": "vz-rotulo" }, "mais cheio = R$/m² maior");
          pinta();
        },
        passo: function () {
          volta++;
          if (volta % 8 === 0) t = (t + 1) % 3;
          sel = volta % 2 && ordem.length ? ordem[(volta >> 1) % ordem.length] : D.meu;
          pinta();
        }
      };
    }
  };

  function monta(fig) {
    var tela = fig.querySelector(".vz-tela"), tipo = fig.getAttribute("data-vz"), cena = null, visivel = false, relogio = 0, pausaAte = 0, pedido = false;
    var ui = { chips: tela.querySelector(".vz-chips"), svg: tela.querySelector("svg"), leitura: tela.querySelector(".vz-leitura"), pausa: function () { pausaAte = Date.now() + 9000; } };
    var palco = tela.querySelector(".vz-palco"), tam = "";
    function desenha() {
      var W = palco.clientWidth, H = palco.clientHeight, novo = W + "x" + H;
      if (!cena || !W || !H || novo === tam) return;
      tam = novo; ui.svg.setAttribute("viewBox", "0 0 " + W + " " + H); cena.desenha(W, H);
    }
    function anda() {
      var roda = visivel && !document.hidden && !!cena;
      fig.classList.toggle("vz-parado", !roda);
      clearInterval(relogio);
      if (roda) relogio = setInterval(function () { if (Date.now() > pausaAte) cena.passo(); }, tipo === "perto" ? 1900 : 2800);
    }
    function carrega() {
      if (pedido) return;
      pedido = true;
      fetch(BASE + tipo + ".json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (D) {
        cena = TIPOS[tipo](D, ui);
        desenha(); anda();
        if (window.ResizeObserver) new ResizeObserver(desenha).observe(palco);
      }).catch(function () { pedido = false; ui.leitura.textContent = "Não foi possível carregar a prévia."; });
    }
    if (!window.IntersectionObserver) { visivel = true; carrega(); return; }
    new IntersectionObserver(function (es, o) { if (es[es.length - 1].isIntersecting) { o.disconnect(); carrega(); } }, { rootMargin: "400px" }).observe(fig);
    new IntersectionObserver(function (es) { visivel = es[es.length - 1].isIntersecting; anda(); }, { threshold: .25 }).observe(fig);
    document.addEventListener("visibilitychange", anda);
  }
  function inicia() { [].forEach.call(document.querySelectorAll("figure[data-vz]"), monta); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", inicia); else inicia();
})();
