/* Explorar no celular (até 780 px). Três desenhos para escolher, por ?cel=1|2|3 (1 é o padrão):
     1. filtros numa fita sobre o mapa e uma gaveta baixa só com o número e o bairro;
     2. mapa inteiro, com uma barra embaixo ("Filtrar" e "Bairro") que abre uma folha;
     3. duas telas, com um botão "Mapa | Lista".
   No computador nada daqui vale. */
(function () {
  "use strict";
  var b = document.body, $ = function (id) { return document.getElementById(id); };
  var painel = $("v6-painel"), prontas = $("prontas"), limpar = $("px-limpar");
  if (!painel || !prontas || !limpar) return;
  var op = /[?&]cel=([23])/.exec(location.search); op = op ? +op[1] : 1;
  var tiles = prontas.parentNode, cab = limpar.parentNode, extra = [], ligado = false;

  function el(tag, id, html) { var x = document.createElement(tag); x.id = id; x.innerHTML = html; b.appendChild(x); extra.push(x); return x; }
  function mapa() { if (window.OndeVoo && OndeVoo.painel) try { OndeVoo.painel(500); } catch (e) {} }
  function abrir(sim) {
    if (b.classList.contains("oc-aberto") === sim) return;
    b.classList.toggle("oc-aberto", sim);
    var t = $("oc-troca");
    if (t) Array.prototype.forEach.call(t.children, function (x) { x.setAttribute("aria-pressed", (x.dataset.v === "lista") === sim); });
    if (!sim && document.activeElement === $("bairro")) $("bairro").blur();
  }
  /* o número do mapa (opções 2 e 3) é uma cópia do número do painel */
  function espelhar() {
    var n = $("oc-n"), t = $("oc-t"); if (!n) return;
    n.textContent = $("fr-n").textContent;
    var f = prontas.querySelector(".ativo b"), l = window.ONDE && ONDE.lugarAtual();
    t.textContent = (f ? f.textContent : limpar.disabled ? "Todos os lotes" : "Lotes filtrados") + (l ? " · " + l.nome : "");
  }

  function ligar() {
    ligado = true; b.classList.add("oc", "oc" + op);
    if (op === 1) {
      var fita = el("div", "oc-fita", "");
      fita.appendChild(limpar); fita.appendChild(prontas);
    } else {
      el("button", "oc-fechar", "Ver o mapa ↓").type = "button";
      painel.insertBefore($("oc-fechar"), painel.firstChild);
      $("oc-fechar").addEventListener("click", function () { abrir(false); });
      if (op === 2) {
        el("div", "oc-barra", '<p><b id="oc-n">—</b><span id="oc-t">&nbsp;</span></p><div><button type="button" id="oc-filtrar">Filtrar</button><button type="button" id="oc-bairro">Buscar bairro</button></div>');
        $("oc-filtrar").addEventListener("click", function () { abrir(true); $("v6-rolo").scrollTop = 0; });
        $("oc-bairro").addEventListener("click", function () { abrir(true); $("bairro").focus(); });
      } else {
        el("p", "oc-chip", '<b id="oc-n">—</b><span id="oc-t">&nbsp;</span>');
        el("div", "oc-troca", '<button type="button" data-v="mapa" aria-pressed="true">Mapa</button><button type="button" data-v="lista" aria-pressed="false">Lista</button>');
        $("oc-troca").addEventListener("click", function (e) { var x = e.target.closest("button"); if (x) abrir(x.dataset.v === "lista"); });
      }
      espelhar();
    }
    mapa();
  }
  function desligar() {
    ligado = false; b.classList.remove("oc", "oc" + op, "oc-aberto");
    cab.appendChild(limpar); tiles.appendChild(prontas);
    extra.forEach(function (x) { x.remove(); }); extra = [];
    mapa();
  }
  function ver() { var c = innerWidth <= 780; if (c !== ligado) (c ? ligar : desligar)(); }

  new MutationObserver(espelhar).observe($("fr-n"), { childList: true });
  new MutationObserver(espelhar).observe($("fr-de"), { childList: true });
  // escolheu um filtro na folha: ela desce para o mapa responder (menos quando a escolha pede um bairro)
  prontas.addEventListener("click", function (e) {
    var x = e.target.closest("button"); if (!x || !ligado) return;
    if (op === 2 && !(x.dataset.foco && !(window.ONDE && ONDE.lugarAtual()))) setTimeout(function () { abrir(false); }, 260);
  });
  // abriu um lote: nas opções 2 e 3 a folha dele aparece sozinha; ao voltar, fica o mapa
  new MutationObserver(function () { if (ligado && b.dataset.nivel === "3") abrir(false); }).observe(b, { attributes: true, attributeFilter: ["data-nivel"] });
  // na opção 1, "Mais filtros" e as palavras da frase precisam da gaveta alta
  $("px-filtros").addEventListener("click", function () { if (ligado && op === 1) { b.classList.remove("v6-fechado"); b.classList.add("v6-alta"); painel.querySelector(".v6-alca-txt").textContent = "Ver mais mapa ↓"; } });
  addEventListener("resize", ver); ver();
})();
