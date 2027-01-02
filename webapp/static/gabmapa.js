/* Controles e gestos iguais em TODO mapa e vista 3D do site: mesmos botões (+, −, 3D/2D, tela cheia), mesmo estilo e lugar (canto de
   cima à direita). Toque: um dedo move, dois dedos giram, inclinam e aproximam. Carrega antes de mapa.js e onde.js.
   GabMapa.cheio(titulo) abre o mapa da ficha em tela cheia (cartão com o título e X); GabMapa.fechar() fecha.
   Eventos no document: "gab:mapa-aberto" (já no tamanho cheio) e "gab:mapa-fechado" (toda saída). */
(function () {
  "use strict";
  var G = window.GabMapa = window.GabMapa || {};
  var IC = {
    cheio: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    sair: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
  };
  /* até o mapa existir (mapa.js troca estas duas) */
  G.cheio = G.cheio || function () { return Promise.resolve(false); };
  G.fechar = G.fechar || function () {};
  var toque = window.matchMedia("(pointer: coarse)").matches;
  var FRASE = toque ? "Um dedo move · dois dedos giram e inclinam" : "Arraste para girar · botão direito para mover";
  function botao(acao, rotulo, html) {
    var b = document.createElement("button"); b.type = "button"; b.setAttribute("data-gm", acao); b.setAttribute("aria-label", rotulo); b.title = rotulo; b.innerHTML = html; return b;
  }
  /* api: { zoom(fator), tres() -> está em 3D?, alternar3D(), cheio() } */
  G.controles = function (onde, api) {
    var c = document.createElement("div"); c.className = "gm-ctl";
    var mais = botao("mais", "Aproximar", "+"), menos = botao("menos", "Afastar", "−"), t = botao("3d", "Ver em 3D", "3D"), f = botao("cheio", "Tela cheia", IC.cheio);
    [mais, menos, t, f].forEach(function (b) { c.appendChild(b); });
    function pintar() {
      var tres = api.tres(), r = tres ? "Ver de cima (2D)" : "Ver em 3D";
      t.textContent = tres ? "2D" : "3D"; t.setAttribute("aria-label", r); t.title = r;
    }
    function cheio(on) { var r = on ? "Sair da tela cheia" : "Tela cheia"; f.innerHTML = on ? IC.sair : IC.cheio; f.setAttribute("aria-label", r); f.title = r; }
    ["pointerdown", "dblclick", "touchstart"].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    c.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      e.stopPropagation();
      var a = b.getAttribute("data-gm");
      if (a === "mais") api.zoom(1.35); else if (a === "menos") api.zoom(1 / 1.35); else if (a === "3d") { api.alternar3D(); setTimeout(pintar, 30); } else api.cheio();
    });
    onde.appendChild(c); pintar();
    return { el: c, pintar: pintar, cheio: cheio };
  };
  /* aviso curto, uma vez por visita */
  var ditas = {};
  G.dica = function (onde, texto) {
    var k = "gm-dica-" + (texto ? "x" : "g");
    if (ditas[k]) return; ditas[k] = 1;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) {}
    var d = document.createElement("div"); d.className = "gm-dica"; d.setAttribute("role", "status"); d.textContent = texto || FRASE;
    onde.appendChild(d);
    function tirar() { d.classList.remove("visivel"); onde.removeEventListener("pointerdown", tirar); setTimeout(function () { d.remove(); }, 500); }
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.classList.add("visivel"); }); });
    setTimeout(tirar, 5000); onde.addEventListener("pointerdown", tirar);
  };
  /* tela cheia de um bloco qualquer (vistas 3D e Explorar); o mapa da ficha tem a sua em mapa.js */
  G.telaCheia = function (bloco, ao) {
    var on = !bloco.classList.contains("gm-cheio");
    bloco.classList.toggle("gm-cheio", on);
    document.documentElement.classList.toggle("gm-travado", on);
    for (var a = bloco.parentElement; a && a !== document.body; a = a.parentElement)
      if (!on) a.classList.remove("gm-acima"); else if (getComputedStyle(a).zIndex !== "auto") a.classList.add("gm-acima");
    if (on) {
      var esc = function (e) { if (e.key === "Escape" && bloco.classList.contains("gm-cheio")) { document.removeEventListener("keydown", esc); G.telaCheia(bloco, ao); } };
      document.addEventListener("keydown", esc); bloco.gmEsc = esc; G.dica(bloco);
    } else if (bloco.gmEsc) document.removeEventListener("keydown", bloco.gmEsc);
    if (ao) ao(on);
    window.dispatchEvent(new Event("resize"));
    return on;
  };
  /* gestos de uma vista 3D desenhada em canvas. api: { mover(dx, dy) em px, girar(graus de rumo, graus de elevação), zoom(fator) } */
  G.gestos = function (tela, api) {
    var dedos = {}, antes = null;
    tela.style.touchAction = "none";
    function par() {
      var ids = Object.keys(dedos); if (ids.length < 2) return null;
      var a = dedos[ids[0]], b = dedos[ids[1]];
      return { d: Math.hypot(b[0] - a[0], b[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, ya: a[1], yb: b[1], ids: ids[0] + "," + ids[1] };
    }
    tela.addEventListener("pointerdown", function (e) { try { tela.setPointerCapture(e.pointerId); } catch (x) {} dedos[e.pointerId] = [e.clientX, e.clientY]; antes = null; });
    function solta(e) { delete dedos[e.pointerId]; antes = null; }
    tela.addEventListener("pointerup", solta); tela.addEventListener("pointercancel", solta);
    tela.addEventListener("pointermove", function (e) {
      var d = dedos[e.pointerId]; if (!d) return;
      var dx = e.clientX - d[0], dy = e.clientY - d[1]; d[0] = e.clientX; d[1] = e.clientY;
      var p = par();
      if (p) {
        if (antes && antes.ids === p.ids) {
          /* os dois dedos descendo ou subindo juntos, sem abrir nem torcer: inclina */
          var da = ((p.a - antes.a) * 180 / Math.PI + 540) % 360 - 180;
          var ma = p.ya - antes.ya, mb = p.yb - antes.yb;
          if (ma) antes.sa += ma; if (mb) antes.sb += mb;
          p.sa = antes.sa; p.sb = antes.sb; p.modo = antes.modo;
          if (!p.modo) {
            var abriu = Math.abs(p.d - antes.d0), torceu = Math.abs(((p.a - antes.a0) * 180 / Math.PI + 540) % 360 - 180);
            if (p.sa * p.sb > 0 && Math.min(Math.abs(p.sa), Math.abs(p.sb)) > 12 && abriu < 20 && torceu < 8 && Math.abs(Math.cos(p.a)) > 0.5) p.modo = "inclinar";
            else if (abriu > 14 || torceu > 6) p.modo = "girar";
          }
          p.d0 = antes.d0; p.a0 = antes.a0;
          if (p.modo === "inclinar") api.girar(0, (p.y - antes.y) * 0.4);
          else { api.zoom(p.d / (antes.d || p.d)); api.girar(-da, 0); }
        } else { p.sa = p.sb = 0; p.d0 = p.d; p.a0 = p.a; p.modo = ""; }
        antes = p;
      } else if (e.pointerType === "mouse" && !(e.buttons === 2 || e.shiftKey)) api.girar(dx * 0.4, dy * 0.3);
      else api.mover(dx, dy);
    });
    tela.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  };
})();
