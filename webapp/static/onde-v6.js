/* v6: o mapa em tela cheia e o painel flutuante (gaveta no celular). Só arruma a tela; a lógica é de onde.js e onde-voo.js. */
(function () {
  "use strict";
  var b = document.body, nav = document.querySelector("nav"), alca = document.getElementById("v6-alca");
  if (!b.classList.contains("onde-tela") || !alca) return;
  var cel = function () { return innerWidth <= 780; };
  function medir() { if (nav) b.style.setProperty("--nav-h", nav.getBoundingClientRect().height + "px"); }
  medir(); addEventListener("resize", medir); addEventListener("load", medir);
  var txt = alca.querySelector(".v6-alca-txt");
  function rotulo() {
    var fechado = b.classList.contains("v6-fechado");
    if (cel()) txt.textContent = fechado || b.classList.contains("v6-lote") ? "Mostrar o painel ↑" : (b.classList.contains("v6-alta") ? "Ver mais mapa ↓" : "Ver tudo ↑");
    else txt.textContent = fechado ? "Mostrar" : "Esconder painel";
    alca.setAttribute("aria-expanded", String(!fechado));
  }
  alca.addEventListener("click", function () {
    if (cel()) {
      // gaveta: média → alta → média; fechada ou com lote aberto → média
      if (b.classList.contains("v6-fechado") || b.classList.contains("v6-lote")) { b.classList.remove("v6-fechado", "v6-lote"); fecharCartaoMapa(); }
      else b.classList.toggle("v6-alta");
    } else b.classList.toggle("v6-fechado");
    rotulo(); avisarMapa();
  });
  // arrastar a alça no celular: para cima abre, para baixo fecha
  var y0 = null;
  alca.addEventListener("touchstart", function (e) { y0 = e.touches[0].clientY; }, { passive: true });
  alca.addEventListener("touchend", function (e) {
    if (y0 == null) return; var d = e.changedTouches[0].clientY - y0; y0 = null;
    if (Math.abs(d) < 30) return;
    e.preventDefault();
    if (d < 0) { if (b.classList.contains("v6-fechado") || b.classList.contains("v6-lote")) b.classList.remove("v6-fechado", "v6-lote"); else b.classList.add("v6-alta"); }
    else { if (b.classList.contains("v6-alta")) b.classList.remove("v6-alta"); else b.classList.add("v6-fechado"); }
    rotulo(); avisarMapa();
  });
  function fecharCartaoMapa() { var x = document.querySelector("#voo-cartao .cartao-x"); if (x && !document.getElementById("voo-cartao").hidden) x.click(); }
  // o painel mudou de tamanho: o voo recentra o que estiver enquadrado
  function avisarMapa() { setTimeout(function () { if (window.OndeVoo && OndeVoo.painel) try { OndeVoo.painel(); } catch (e) {} }, 520); }
  // lote aberto no celular: a gaveta desce para o cartão aparecer
  var cartao = document.getElementById("voo-cartao");
  if (cartao) new MutationObserver(function () {
    if (!cel()) return;
    b.classList.toggle("v6-lote", !cartao.hidden);
    if (!cartao.hidden) b.classList.remove("v6-alta");
    rotulo();
  }).observe(cartao, { attributes: true, attributeFilter: ["hidden"] });
  // o painel começa fechado no celular? não: começa na altura média, com as perguntas à mão
  addEventListener("resize", rotulo); rotulo();
  // CSS do mapa (cartão, realce, gestos) num arquivo à parte, sem mexer no onde.html
  (function () {
    var eu = document.querySelector('script[src*="onde-v6.js"]');
    if (!eu || document.querySelector('link[data-onde-mapa]')) return;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.setAttribute("data-onde-mapa", "");
    l.href = eu.getAttribute("src").replace("onde-v6.js", "onde-mapa.css"); document.head.appendChild(l);
  })();
  // celular: mexer no mapa com a gaveta no alto baixa a gaveta (o dedo quer ver o mapa, não brigar com ela)
  var mapaEl = document.getElementById("v6-mapa");
  if (mapaEl) mapaEl.addEventListener("touchstart", function (e) {
    if (!cel() || !b.classList.contains("v6-alta") || e.target.closest("#voo-cartao, .voo-topo, button")) return;
    b.classList.remove("v6-alta"); rotulo(); avisarMapa();
  }, { passive: true });
  function caixa(id) { var x = document.getElementById(id); if (!x || x.hidden || getComputedStyle(x).display === "none") return null; var r = x.getBoundingClientRect(); return r.width ? r : null; }
  function folga() {
    var m = mapaEl ? mapaEl.getBoundingClientRect() : { top: 0, left: 0, right: innerWidth, bottom: innerHeight, width: innerWidth };
    var f = { top: 16, bottom: 40, left: 16, right: 16 };
    var pe = document.querySelector("#voo .voo-pe"), ctrl = document.querySelector("#voo .maplibregl-ctrl-top-right");
    f.top = cel() ? 14 : 28;
    if (ctrl && ctrl.offsetWidth) f.right = Math.max(f.right, m.right - ctrl.getBoundingClientRect().left + (cel() ? 8 : 20));   // a coluna de botões na borda direita
    if (pe && !cel()) f.bottom = Math.max(f.bottom, m.bottom - pe.getBoundingClientRect().top + 14);
    var r = caixa("v6-painel");
    if (r && r.right > m.left && r.left < m.right && r.bottom > m.top) {
      if (cel()) f.bottom = Math.max(f.bottom, m.bottom - r.top + (pe && !b.classList.contains("v6-alta") ? pe.offsetHeight + 16 : 12));
      else if (r.left - m.left <= m.right - r.right) f.left = Math.max(f.left, r.right - m.left + 28);
      else f.right = Math.max(f.right, m.right - r.left + 28);
    }
    // celular (onde-cel.js): a fita, o número e a barra também tiram um pedaço do mapa
    var fita = caixa("oc-fita") || caixa("oc-chip"); if (fita) f.top = Math.max(f.top, fita.bottom - m.top + 8);
    var barra = caixa("oc-barra") || caixa("oc-troca"); if (barra && b.dataset.nivel !== "3") f.bottom = Math.max(f.bottom, m.bottom - barra.top + 40);
    // não deixa a folga engolir o mapa (janela estreita)
    var maxL = m.width * 0.62; if (f.left > maxL) f.left = maxL;
    if (mapaEl) { mapaEl.style.setProperty("--mapa-topo", f.top + "px"); mapaEl.style.setProperty("--mapa-esq", f.left + "px"); }
    return f;
  }
  // o painel muda de largura (abas, metade da tela, gaveta arrastada): a câmera acompanha, sem pulo
  var painelEl = document.getElementById("v6-painel"), tRO = 0, ultimaL = -1;
  if (painelEl && window.ResizeObserver) new ResizeObserver(function () {
    var f = folga(), k = cel() ? f.bottom : f.left + f.right;
    if (Math.abs(k - ultimaL) < 8) return; ultimaL = k;
    clearTimeout(tRO); tRO = setTimeout(function () { if (window.OndeVoo && OndeVoo.painel) try { OndeVoo.painel(600); } catch (e) {} }, 180);
  }).observe(painelEl);
  addEventListener("resize", folga);
  window.V6 = {
    // espaço que o painel e as faixas tiram do mapa, medido na hora (para a câmera enquadrar no que sobra)
    folga: folga
  };
})();
