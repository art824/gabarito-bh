/* Gabarito — interações (vanilla JS, sem dependências) */
(function () {
  "use strict";

  var reduzMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Sonda: o IntersectionObserver dispara neste ambiente?
     (Alguns renderers sem frames nunca chamam o callback.) */
  var ioSaudavel = false;
  try {
    var sonda = new IntersectionObserver(function () {
      ioSaudavel = true;
      sonda.disconnect();
    });
    sonda.observe(document.body);
  } catch (e) { /* sem suporte — fallback cuida */ }

  function fmtBR(n, casas) {
    return n.toLocaleString("pt-BR", { minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0 });
  }

  /* Google Analytics: eventos personalizados (no-op se o gtag não carregou,
     ex. bloqueador de anúncios — nunca pode quebrar o site) */
  function ga(evento, params) {
    if (typeof window.gtag === "function") window.gtag("event", evento, params || {});
  }

  /* ficha carregada = uma consulta bem-sucedida foi exibida */
  /* Parâmetros anônimos da ficha: zona e bairro oficial (nunca o endereço), e se o CINDACTA / o desenho
     ficaram indisponíveis. Lê o #ficha-meta (consulta.html). Alimenta as dimensões do GA4. */
  if (document.getElementById("est-altura")) {
    var _meta = document.getElementById("ficha-meta");
    var _p = {};
    if (_meta) {
      _p.zona = _meta.getAttribute("data-zona") || "(sem zona)";
      _p.bairro = _meta.getAttribute("data-bairro") || "(sem bairro)";
      _p.cindacta = _meta.getAttribute("data-cindacta") || "ok";
      _p.desenho = _meta.getAttribute("data-desenho") || "ok";
    }
    ga("consulta_visualizada", _p);
    /* zona e bairro vão junto para cruzar a falha com o lugar no GA4 */
    if (_p.cindacta === "indisponivel") ga("parte_indisponivel", { parte: "cindacta", zona: _p.zona, bairro: _p.bairro });
    if (_p.desenho === "indisponivel") ga("parte_indisponivel", { parte: "desenho", zona: _p.zona, bairro: _p.bairro });
  }

  /* busca que falhou: a página de consulta mostra uma mensagem de erro (div.erro[data-tipo]). Registra o TIPO
     (endereco_nao_encontrado, fora_de_bh, ...) e nunca o texto digitado. */
  var _erroBusca = document.querySelector(".erro[data-tipo]");
  if (_erroBusca) {
    var _modoEl = document.querySelector("[name=modo]");
    ga("busca_falhou", { tipo: _erroBusca.getAttribute("data-tipo"), modo: _modoEl ? _modoEl.value : "" });
  }

  /* erros de JavaScript (quebras que só acontecem no aparelho de alguém). No máximo 3 por página, sem repetir,
     só arquivo:linha + mensagem curta; nunca conteúdo da página. */
  (function () {
    var enviados = {}, total = 0;
    function reportar(msg, arq, lin) {
      if (total >= 3) return;
      msg = String(msg || "").slice(0, 100);
      arq = String(arq || "").split("/").pop().split("?")[0].slice(0, 40);
      var chave = msg + "|" + arq + "|" + lin;
      if (enviados[chave]) return;
      enviados[chave] = 1; total++;
      ga("erro_js", { js_erro: msg, js_onde: arq + ":" + (lin || 0) });
    }
    window.addEventListener("error", function (e) { reportar(e.message, e.filename, e.lineno); });
    window.addEventListener("unhandledrejection", function (e) { reportar("promessa: " + (e.reason && e.reason.message || e.reason), "", 0); });
  })();

  /* primeiro uso do slider de altura nesta página */
  var _sliderGA = document.getElementById("est-altura");
  if (_sliderGA) {
    var _sliderUsado = false;
    _sliderGA.addEventListener("input", function () {
      if (!_sliderUsado) { _sliderUsado = true; ga("slider_altura_usado"); }
    });
  }

  /* ---------- 1. Mapa vivo de BH: pings em loop com dados reais ---------- */
  var mapa = document.getElementById("mapa-vivo");
  if (mapa) {
    var dadosMapa = JSON.parse(document.getElementById("dados-mapa").textContent);
    var ping = document.getElementById("ping");
    var miniFicha = document.getElementById("mini-ficha");
    var mfBairro = miniFicha.querySelector(".mf-bairro");
    var mfDados = miniFicha.querySelector(".mf-dados");
    var VB_W = 420, VB_H = 520;

    /* embaralha uma vez p/ variar a ordem geográfica */
    for (var s = dadosMapa.length - 1; s > 0; s--) {
      var j = Math.floor(Math.random() * (s + 1));
      var tmp = dadosMapa[s]; dadosMapa[s] = dadosMapa[j]; dadosMapa[j] = tmp;
    }

    var idxPing = -1, primeiraFicha = true;

    function aplicarPonto(p) {
      ping.setAttribute("transform", "translate(" + p.x + " " + p.y + ")");
      ping.setAttribute("opacity", "1");
      ping.classList.remove("ativo");
      void ping.getBoundingClientRect(); /* força reinício das ondas */
      ping.classList.add("ativo");

      mfBairro.textContent = p.nome;
      mfDados.textContent = p.sigla + " · CA MÁX " + p.ca;
      /* com o mapa limitado em altura o desenho fica centrado, com sobra dos lados:
         a mini-ficha segue o ponto dentro do desenho, não da caixa */
      var svg = ping.ownerSVGElement, w = svg.clientWidth, h = svg.clientHeight;
      var esc = Math.min(w / VB_W, h / VB_H);
      miniFicha.style.left = ((w - VB_W * esc) / 2 + p.x * esc) + "px";
      miniFicha.style.top = ((h - VB_H * esc) / 2 + p.y * esc) + "px";
      miniFicha.classList.toggle("abaixo", p.y < 110);
    }

    function proximaConsulta() {
      idxPing = (idxPing + 1) % dadosMapa.length;
      var p = dadosMapa[idxPing];

      if (primeiraFicha || reduzMovimento) {
        primeiraFicha = false;
        aplicarPonto(p);
        miniFicha.hidden = false;
        void miniFicha.offsetWidth;
        miniFicha.classList.add("visivel");
        return;
      }
      /* transição suave: texto some, card desliza até o novo ponto, texto surge */
      miniFicha.classList.add("trocando");
      setTimeout(function () {
        aplicarPonto(p);
        setTimeout(function () { miniFicha.classList.remove("trocando"); }, 450);
      }, 220);
    }
    proximaConsulta();
    setInterval(proximaConsulta, 3400);
  }

  /* ---------- 2. Reveals no scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if (reveals.length) {
    var obsReveal = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("visivel");
          obsReveal.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { obsReveal.observe(el); });
  }

  /* ---------- 3. Alternância endereço/índice no hero da landing ---------- */
  var heroModos = document.getElementById("hero-modos");
  if (heroModos) {
    var heroModo = document.getElementById("hero-modo");
    var heroEndereco = document.getElementById("busca-input");
    var heroIndice = document.getElementById("busca-indice");
    heroModos.querySelectorAll(".hm").forEach(function (btn) {
      btn.addEventListener("click", function () {
        heroModos.querySelectorAll(".hm").forEach(function (b) { b.classList.remove("ativo"); });
        btn.classList.add("ativo");
        heroModo.value = btn.dataset.modo;
        var indice = btn.dataset.modo === "indice";
        heroEndereco.hidden = indice;
        heroIndice.hidden = !indice;
        (indice ? heroIndice : heroEndereco).focus();
      });
    });
  }

  /* ---------- 3. Modo claro / escuro ----------
     O tema inicial é definido no <head> (antes de pintar, sem piscar): vale o que a pessoa
     escolheu da última vez; sem escolha, abre CLARO (decisão do dono, 08/12/2026: não segue o tema do aparelho). */
  var temaBtn = document.getElementById("tema-toggle");
  function aplicarTema(t, salvar) {
    document.documentElement.setAttribute("data-tema", t);
    if (salvar) {
      try { localStorage.setItem("tema", t); } catch (e) {}
      ga("tema_alternado", { tema: t });
    }
    // propriedade do usuário no GA4: quantos usam o modo escuro
    if (typeof window.gtag === "function") window.gtag("set", "user_properties", { tema: t });
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "escuro" ? "#141414" : "#F2EDE0");
    if (temaBtn) temaBtn.setAttribute("aria-pressed", t === "escuro" ? "true" : "false");
    document.dispatchEvent(new CustomEvent("gabarito-tema", { detail: t }));
  }
  if (temaBtn) {
    aplicarTema(document.documentElement.getAttribute("data-tema") === "escuro" ? "escuro" : "claro", false);
    temaBtn.addEventListener("click", function () {
      var novo = document.documentElement.getAttribute("data-tema") === "escuro" ? "claro" : "escuro";
      // o sol/lua "pula": cresce no lugar e volta (animação em CSS, classe .pulo)
      temaBtn.classList.remove("pulo"); void temaBtn.offsetWidth; temaBtn.classList.add("pulo");
      temaBtn.addEventListener("animationend", function fim(e) {
        if (e.animationName !== "tema-pulo") return;
        temaBtn.classList.remove("pulo"); temaBtn.removeEventListener("animationend", fim);
      });
      // Efeito de onda: o tema novo se espalha em círculo a partir do botão (View Transitions API).
      // Decisão do dono: toca mesmo com "reduzir movimento" ligado. Sem suporte do navegador, troca direto.
      if (!document.startViewTransition) { aplicarTema(novo, true); return; }
      var r = temaBtn.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      var raio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      var raiz = document.documentElement;
      raiz.classList.add("tema-onda"); // liga o CSS da onda (o fade entre páginas usa as mesmas pseudo-regras)
      var vt = document.startViewTransition(function () { aplicarTema(novo, true); });
      vt.finished.then(function () { raiz.classList.remove("tema-onda"); }, function () { raiz.classList.remove("tema-onda"); });
      vt.ready.then(function () {
        document.documentElement.animate(
          { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + raio + "px at " + x + "px " + y + "px)"] },
          { duration: 750, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(function () {});
    });
  }

  /* ---------- Barra do topo compacta na página de consulta ----------
     Depois de rolar, "A ficha", "Sobre" e "Consultar lote" saem e "Apoiar" + tema vão para a
     esquerda, junto da marca (classe barra-compacta no <html>, estilo no CSS). Histerese
     (entra em 60 px, sai em 20 px) para a barra não piscar perto do limite. */
  if (location.pathname.replace(/\/+$/, "") === "/consulta") {
    var htmlRaiz = document.documentElement, barraCompacta = false;
    var atualizarBarra = function () {
      var y = window.scrollY || htmlRaiz.scrollTop;
      var novo = barraCompacta ? y >= 20 : y > 60;
      if (novo === barraCompacta) return;
      barraCompacta = novo;
      htmlRaiz.classList.toggle("barra-compacta", novo);
    };
    window.addEventListener("scroll", atualizarBarra, { passive: true });
    atualizarBarra();
  }

  /* ---------- Aviso de apoio ao projeto (QR) ----------
     Aparece 30 s depois de a pessoa abrir QUALQUER página (só conta com a aba visível), até
     ela fechar. Fechou (X, "Não, obrigado" ou Esc): não volta sozinho em nenhuma página por
     30 minutos (o estado fica no aparelho, então vale também ao consultar um lote). Copiou o
     Pix: não volta por 1 dia. Os links "Apoiar" do topo e do rodapé abrem o aviso quando a pessoa quiser. */
  var doacao = document.getElementById("doacao-popup");
  var overlayEspera = document.getElementById("carregando-overlay");
  if (doacao) {
    var CHAVE = "doacao_dispensado_ate";
    var evento = ga;
    var dispensarMin = function (min) { try { localStorage.setItem(CHAVE, String(Date.now() + min * 6e4)); } catch (e) {} };
    var dispensado = function () { try { return Date.now() < parseInt(localStorage.getItem(CHAVE) || "0", 10); } catch (e) { return false; } };
    // origem: "automatico" (30 s), "topo" ou "rodape" (a pessoa clicou em Apoiar)
    var abrirDoacao = function (origem) { doacao.hidden = false; evento("doacao_aviso_aberto", { origem: origem || "automatico" }); };
    // via: "x", "nao_obrigado" ou "esc"
    // sai com fade (o mesmo tempo da entrada), em vez de sumir de uma vez
    var fecharDoacao = function (via) {
      if (doacao.hidden || doacao.classList.contains("doacao-saindo")) return;
      dispensarMin(30); evento("doacao_aviso_fechado", { via: via || "x" });
      doacao.classList.add("doacao-saindo");
      setTimeout(function () { doacao.hidden = true; doacao.classList.remove("doacao-saindo"); }, 280);
    };
    // ao enviar uma busca, o aviso sai da frente (sem contar como "fechou")
    Array.prototype.forEach.call(document.querySelectorAll('form[action="/consulta"]'), function (f) {
      f.addEventListener("submit", function () { doacao.hidden = true; });
    });
    // "Quer entrar em contato?" troca o miolo do aviso pela mensagem de contato; a seta volta ao Pix
    var vistaPix = doacao.querySelector('[data-vista="pix"]'), vistaContato = doacao.querySelector('[data-vista="contato"]');
    var btnVoltar = doacao.querySelector(".doacao-voltar");
    var trocando = false;
    // troca Pix <-> contato com transição: a vista antiga some em fade, a altura do aviso anima até a
    // da nova e a nova aparece em fade. Sem animar (abertura do aviso), troca direto.
    var mostrarVista = function (qual, animar) {
      var contato = qual === "contato", entra = contato ? vistaContato : vistaPix, sai = contato ? vistaPix : vistaContato;
      var aplicar = function () {
        sai.hidden = true; entra.hidden = false; btnVoltar.hidden = !contato;
        doacao.classList.toggle("doacao-em-contato", contato);
      };
      if (!animar || doacao.hidden || !entra.hidden) { if (!animar || doacao.hidden) { aplicar(); } return; }
      if (trocando) return;
      trocando = true;
      var h0 = doacao.offsetHeight;
      doacao.style.height = h0 + "px"; doacao.classList.add("doacao-trocando");
      sai.classList.add("vista-some");
      setTimeout(function () {
        aplicar(); sai.classList.remove("vista-some");
        entra.classList.add("vista-some");
        doacao.style.height = "auto"; var h1 = doacao.offsetHeight;
        doacao.style.height = h0 + "px"; void doacao.offsetHeight;
        doacao.style.height = h1 + "px";
        requestAnimationFrame(function () { entra.classList.remove("vista-some"); });
        setTimeout(function () { doacao.style.height = ""; doacao.classList.remove("doacao-trocando"); trocando = false; }, 340);
      }, 220);
    };
    doacao.querySelector(".doacao-contato-btn").addEventListener("click", function () { mostrarVista("contato", true); evento("doacao_contato_aberto"); });
    btnVoltar.addEventListener("click", function () { mostrarVista("pix", true); });
    var abrirDoacaoBase = abrirDoacao;
    abrirDoacao = function (origem) { doacao.classList.remove("doacao-saindo"); mostrarVista("pix", false); abrirDoacaoBase(origem); };
    doacao.querySelector(".doacao-fechar").addEventListener("click", function () { fecharDoacao("x"); });
    doacao.querySelector(".doacao-depois").addEventListener("click", function () { fecharDoacao("nao_obrigado"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !doacao.hidden) fecharDoacao("esc"); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-doacao='link']"), function (a) {
      a.addEventListener("click", function () { evento("doacao_link_clicado"); });
    });
    /* festa de emojis ao copiar o Pix: sobem em leque a partir do botão e caem girando.
       Decisão do dono: toca mesmo com "reduzir movimento" ligado. Some sozinha em ~3 s. */
    function festaEmojis(origem) {
      if (!document.body.animate) return;
      var r = origem.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
      var emojis = ["🎉", "🎊", "🥳", "✨", "💛", "🙏", "🏗️", "📐", "🏠", "☕", "🇧🇷", "💚"];
      var cx = document.createElement("div");
      cx.setAttribute("aria-hidden", "true");
      cx.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1000";
      document.body.appendChild(cx);
      for (var i = 0; i < 36; i++) {
        var el = document.createElement("span");
        el.textContent = emojis[Math.floor(Math.random() * emojis.length)];
        el.style.cssText = "position:absolute;left:" + x0 + "px;top:" + y0 + "px;line-height:1;will-change:transform,opacity;font-size:" + (20 + Math.random() * 22) + "px";
        cx.appendChild(el);
        var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;   // para cima, em leque
        var vel = 170 + Math.random() * 330;
        var dx = Math.cos(ang) * vel, sobe = Math.sin(ang) * vel;            // sobe < 0
        var cai = innerHeight - y0 + 80, giro = (Math.random() - 0.5) * 720;
        var base = "translate(-50%,-50%) ";
        el.animate([
          { transform: base + "translate(0,0) rotate(0deg) scale(.2)", opacity: 1, offset: 0, easing: "ease-out" },
          { transform: base + "translate(" + dx * 0.6 + "px," + sobe + "px) rotate(" + giro * 0.5 + "deg) scale(1.25)", opacity: 1, offset: 0.35, easing: "ease-in" },
          { transform: base + "translate(" + dx + "px," + (sobe * 0.2 + cai) + "px) rotate(" + giro + "deg) scale(1)", opacity: 0.9, offset: 1 }
        ], { duration: 1400 + Math.random() * 900, delay: Math.random() * 150, fill: "forwards" });
      }
      setTimeout(function () { if (cx.parentNode) cx.parentNode.removeChild(cx); }, 3500);
    }
    /* botão "Copiar código Pix": no celular a pessoa não lê o QR da própria tela */
    Array.prototype.forEach.call(document.querySelectorAll(".doacao-copiar"), function (b) {
      b.addEventListener("click", function () {
        var codigo = b.getAttribute("data-pix") || "";
        var pronto = function () {
          var antes = b.getAttribute("data-rotulo") || b.textContent;
          b.setAttribute("data-rotulo", antes);
          b.textContent = "Copiado! Cole no app do seu banco";
          evento("doacao_pix_copiado", { onde: b.closest(".doacao-popup") ? "aviso" : (b.closest(".doacao-cartao") ? "cartao_ficha" : "pagina_apoiar") });
          dispensarMin(24 * 60); // já copiou o Pix: não insistir por 1 dia
          festaEmojis(b);
          setTimeout(function () { b.textContent = antes; }, 3500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(codigo).then(pronto, function () { copiarAntigo(codigo) && pronto(); });
        } else if (copiarAntigo(codigo)) { pronto(); }
      });
    });
    function copiarAntigo(texto) {
      try {
        var t = document.createElement("textarea");
        t.value = texto; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
        document.body.appendChild(t); t.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(t);
        return ok;
      } catch (e) { return false; }
    }
    Array.prototype.forEach.call(document.querySelectorAll("#abrir-doacao, #abrir-doacao-topo"), function (b) {
      b.addEventListener("click", function () {
        var local = b.id === "abrir-doacao-topo" ? "topo" : "rodape";
        evento("apoio_clicado", { local: local });
        abrirDoacao(local);
      });
    });
    // 30 s por página (conta de novo a cada página aberta); dentro da própria página de apoio não faz sentido
    var segundos = 0;
    var naPaginaApoio = location.pathname.indexOf("/apoiar") === 0;
    var relogio = naPaginaApoio ? 0 : setInterval(function () {
      if (dispensado()) { clearInterval(relogio); return; }
      if (document.visibilityState !== "visible" || !doacao.hidden) return;
      segundos++;
      var ocupado = overlayEspera && !overlayEspera.hidden;
      if (segundos >= 30 && !ocupado) { clearInterval(relogio); abrirDoacao(); }
    }, 1000);
  }

  /* ---------- 3a. Aquecer o mapa da ficha ----------
     A ficha leva alguns segundos para chegar. Nesse tempo (e enquanto a pessoa digita),
     baixamos a biblioteca do mapa e o estilo do fundo; quando a ficha chegar, já estão
     no cache do navegador e o mapa monta na hora. Só baixa depois de a pessoa mostrar
     intenção de buscar (foco no campo ou envio). */
  /* cliques em botões/links marcados com data-ga="nome_do_evento" (data-ga-onde opcional) */
  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-ga]") : null;
    if (el) ga(el.getAttribute("data-ga"), { onde: el.getAttribute("data-ga-onde") || location.pathname });
  });
  /* busca enviada (home ou página de consulta): complementa consulta_visualizada, que só conta fichas exibidas */
  Array.prototype.forEach.call(document.querySelectorAll('form[action="/consulta"]'), function (f) {
    f.addEventListener("submit", function () {
      var modo = f.querySelector('input[name="modo"]');
      ga("busca_enviada", { origem: location.pathname === "/" ? "home" : "consulta", modo: modo ? modo.value : "endereco" });
    });
  });

  var mapaAquecido = false;
  function aquecerMapa() {
    if (mapaAquecido) return;
    mapaAquecido = true;
    ["/static/vendor/maplibre-gl.js?v=4.7.1", "/static/vendor/maplibre-gl.css?v=4.7.1",
     "https://tiles.openfreemap.org/styles/positron"].forEach(function (u) {
      try { fetch(u, { mode: "cors", credentials: "same-origin" }).catch(function () {}); } catch (e) {}
    });
  }
  Array.prototype.slice.call(document.querySelectorAll('form[action="/consulta"]')).forEach(function (f) {
    f.addEventListener("focusin", aquecerMapa);
    f.addEventListener("submit", aquecerMapa);
  });

  /* ---------- 3b. Overlay de carregamento no envio do form da home ----------
     Igual ao esqueleto da página de consulta, mas em tela cheia: aqui a
     busca navega pra OUTRA página (/consulta), então não dá pra mostrar um
     esqueleto da ficha — só um "consultando..." cobrindo a tela até a nova
     página chegar (a consulta pode levar alguns segundos: geocodificação +
     motor + a consulta ao vivo do CINDACTA). */
  var buscaHero = document.querySelector(".busca-hero");
  var overlayCarregando = document.getElementById("carregando-overlay");
  if (buscaHero && overlayCarregando) {
    buscaHero.addEventListener("submit", function () {
      var modo = document.getElementById("hero-modo").value;
      var campo = modo === "indice" ? document.getElementById("busca-indice") : document.getElementById("busca-input");
      if (!campo || !campo.value.trim()) return;
      overlayCarregando.hidden = false;
      overlayCarregando.setAttribute("aria-hidden", "false");
      var btn = buscaHero.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Consultando…"; }
      // passou de 25 s: provavelmente o servidor grátis estava dormindo; diz a verdade em vez de girar mudo
      var msg = overlayCarregando.querySelector("p");
      if (msg) setTimeout(function () {
        if (!overlayCarregando.hidden) msg.textContent = "O servidor estava dormindo e está acordando. A primeira busca do dia pode levar até 1 minuto.";
      }, 25000);
    });
  }

  /* ---------- 4. Calculadora de potencial construtivo (landing) ---------- */
  var slider = document.getElementById("calc-area");
  if (slider) {
    var areaOut = document.getElementById("calc-area-out");
    var outBas = document.getElementById("out-bas");
    var outMax = document.getElementById("out-max");
    var zonaNome = document.getElementById("calc-zona-nome");
    var volBas = document.getElementById("vol-bas");
    var volMax = document.getElementById("vol-max");
    var cotaBas = document.getElementById("cota-bas");
    var cotaMax = document.getElementById("cota-max");
    var zonas = Array.prototype.slice.call(document.querySelectorAll(".zona"));

    var CA_TETO = 5.0;      /* maior CA do seletor — referência da escala */
    var ALTURA_MAX = 240;   /* px de altura do maior volume no SVG */
    var CHAO = 270;         /* y da linha do terreno no SVG */

    function zonaAtiva() {
      var z = document.querySelector(".zona.ativo");
      return {
        nome: z.firstChild.textContent.trim(),
        bas: parseFloat(z.dataset.bas),
        max: parseFloat(z.dataset.max)
      };
    }

    function atualizar() {
      var area = parseInt(slider.value, 10);
      var z = zonaAtiva();
      var potBas = area * z.bas;
      var potMax = area * z.max;

      areaOut.textContent = fmtBR(area) + " m²";
      outBas.textContent = fmtBR(potBas);
      outMax.textContent = fmtBR(potMax);
      zonaNome.textContent = z.nome;

      var hBas = Math.max(14, (z.bas / CA_TETO) * ALTURA_MAX);
      var hMax = Math.max(14, (z.max / CA_TETO) * ALTURA_MAX);
      volBas.setAttribute("y", CHAO - hBas);
      volBas.setAttribute("height", hBas);
      volMax.setAttribute("y", CHAO - hMax);
      volMax.setAttribute("height", hMax);
      cotaBas.setAttribute("y", CHAO - hBas - 10);
      cotaBas.textContent = fmtBR(potBas) + " m²";
      cotaMax.setAttribute("y", CHAO - hMax - 10);
      cotaMax.textContent = fmtBR(potMax) + " m²";
    }

    slider.addEventListener("input", atualizar);
    zonas.forEach(function (btn) {
      btn.addEventListener("click", function () {
        zonas.forEach(function (b) { b.classList.remove("ativo"); });
        btn.classList.add("ativo");
        atualizar();
      });
    });
    atualizar();
  }

  /* ---------- 4b. Fallback de segurança ----------
     Se o IntersectionObserver estiver quebrado neste ambiente (a sonda
     nunca disparou), nada pode ficar escondido: após 2,5s ativa tudo. */
  setTimeout(function () {
    if (ioSaudavel) return;
    reveals.forEach(function (el) { el.classList.add("visivel"); });
  }, 2500);

  /* ---------- 4e. PDF: abrir todos os <details> ao imprimir ----------
     Um <details> fechado não revela o conteúdo só escondendo o summary no
     CSS — o navegador o mantém colapsado. Então abrimos todos antes de
     imprimir (fontes, "ver o que foi verificado") e restauramos depois. */
  (function () {
    var estadoDetails = [];
    window.addEventListener("beforeprint", function () {
      estadoDetails = [];
      document.querySelectorAll("details").forEach(function (d) {
        estadoDetails.push([d, d.open]);
        d.open = true;
      });
    });
    window.addEventListener("afterprint", function () {
      estadoDetails.forEach(function (par) { par[0].open = par[1]; });
    });
  })();

  /* Potencial construtivo: agora é 100% renderizado no servidor (gráfico +
     números), sem interatividade — a área é dado do lote, não algo a variar. */

  /* ---------- 6. Anexo interativo — polígono real do lote ----------
     Quando o lote foi identificado no CTM, o contorno/envelope vêm do
     SERVIDOR (precisa de shapely pra recuo geométrico não-uniforme —
     AF na testada, lateral nas demais arestas — isso não dá pra fazer
     com confiança em JS puro). O slider chama /consulta/estudo com
     debounce. Sem lote identificado, cai no modo manual (retângulo
     simples, calculado no cliente, sem rede). */
  var dadosEstudoEl = document.getElementById("dados-estudo");
  /* O estudo só roda no computador. No celular o CSS esconde a seção e mostra um aviso; aqui o
     script nem inicia o estudo. A MESMA condição está no style.css (bloco "estudo interativo: só no computador"). */
  var estudoSoPC = window.matchMedia("(max-width: 760px), (hover: none) and (pointer: coarse) and (max-width: 950px)").matches;
  if (dadosEstudoEl && estudoSoPC) ga("estudo_bloqueado_celular");
  if (dadosEstudoEl && !estudoSoPC) {
    var est = JSON.parse(dadosEstudoEl.textContent);
    var $ = function (id) { return document.getElementById(id); };
    var svgNS = "http://www.w3.org/2000/svg";
    var inT = $("est-testada"), inP = $("est-prof"), inH = $("est-altura");
    var temPoligono = !!est.desenho_inicial;

    function afastLateral(h, fatorB) {
      if (h < 8) return 1.5;
      if (h <= 12) return 2.3;
      return 2.3 + (h - 12) / fatorB;
    }
    var afEfetivo = (est.af_exc !== null && est.af_exc !== undefined) ? est.af_exc
                  : (est.af !== null && est.af !== undefined) ? est.af : null;

    function legenda(id, txt) {
      var el = $(id);
      if (el) { el.textContent = txt; el.parentElement.hidden = !txt; }
    }
    function svgEl(tag, attrs) {
      var el = document.createElementNS(svgNS, tag);
      for (var k in attrs) el.setAttribute(k, attrs[k]);
      return el;
    }
    function limparGrupo(id) {
      var g = $(id);
      while (g.firstChild) g.removeChild(g.firstChild);
      return g;
    }
    function bbox(pontos) {
      var minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
      pontos.forEach(function (p) {
        if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0];
        if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1];
      });
      return { minx: minx, maxx: maxx, miny: miny, maxy: maxy };
    }
    function normalSaida(p0, p1) {
      /* normal à DIREITA da aresta = lado exterior, pra polígono CCW */
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      var comp = Math.hypot(dx, dy) || 1;
      return [dy / comp, -dx / comp];
    }

    var RUA_Y = 300, CX = 190, MAXW = 226, MAXH = 250;

    function criarTransform(contorno) {
      var bb = bbox(contorno);
      var largura = Math.max(bb.maxx - bb.minx, 1);
      var altura = Math.max(bb.maxy - bb.miny, 1);
      var esc = Math.min(MAXW / largura, MAXH / altura);
      var cxm = (bb.minx + bb.maxx) / 2;
      return { esc: esc, pt: function (x, y) { return [CX + (x - cxm) * esc, RUA_Y - y * esc]; } };
    }
    function pathD(pontos, tr) {
      return pontos.map(function (p, i) {
        var xy = tr.pt(p[0], p[1]);
        return (i === 0 ? "M" : "L") + xy[0].toFixed(1) + "," + xy[1].toFixed(1);
      }).join(" ") + " Z";
    }

    function pontoNaDirecao(ancora, direcao, dist) {
      var comp = Math.hypot(direcao[0], direcao[1]) || 1;
      return [ancora[0] + (direcao[0] / comp) * dist, ancora[1] + (direcao[1] / comp) * dist];
    }
    var ROTULOS_VIA = { "LOCAL": "Via Local", "COLETORA": "Via Coletora", "ARTERIAL": "Via Arterial", "LIGACAO REGIONAL": "Ligação Regional" };
    function _rotuloClasseVia(classificacao) {
      return ROTULOS_VIA[classificacao] || classificacao;
    }
    function pontoMedioArestas(contorno, indices, n) {
      var somaX = 0, somaY = 0, cont = 0;
      indices.forEach(function (i) {
        var p0 = contorno[i], p1 = contorno[(i + 1) % n];
        somaX += (p0[0] + p1[0]) / 2; somaY += (p0[1] + p1[1]) / 2; cont++;
      });
      return cont ? [somaX / cont, somaY / cont] : contorno[0];
    }
    function renderizar(d, H) {
      /* o número da altura é atualizado AQUI (e não só no handler do
         slider) porque os dois modos — polígono real e retângulo manual —
         passam por renderizar. Antes só o modo real atualizava, e no modo
         manual o valor exibido ficava congelado enquanto o desenho mudava. */
      var elH = $("est-h-out");
      if (elH && typeof H === "number" && !isNaN(H)) elH.textContent = fmtBR(H, 1) + " m";

      var gLote = limparGrupo("g-lote"), gMancha = limparGrupo("g-mancha"),
          gCotas = limparGrupo("g-cotas"), gAviso = limparGrupo("g-aviso");
      var n = d.contorno.length - 1;
      var tr = criarTransform(d.contorno);

      gLote.appendChild(svgEl("path", { d: pathD(d.contorno, tr), fill: "#FBF8F0", stroke: "#14202C", "stroke-width": "2" }));

      /* construção existente (levantamento aéreo de 2015). Camada FIXA: o
         slider não muda o que já está construído, então as respostas do
         slider não trazem essa camada — ela vem só da carga inicial (est). */
      if ($("g-existente")) {
        var gExist = limparGrupo("g-existente");
        var existentes = (temPoligono && est.desenho_inicial && est.desenho_inicial.existente) || [];
        existentes.forEach(function (e) {
          gExist.appendChild(svgEl("path", {
            d: pathD(e.contorno, tr), fill: "#8B8574", "fill-opacity": ".35",
            stroke: "#4A463C", "stroke-width": "1.2", "stroke-dasharray": "4 2",
          }));
        });
        legenda("leg-existente", existentes.length ? "Construção existente (levantamento aéreo da Prefeitura, 2015)" : "");
      }

      if (d.inconstruivel) {
        legenda("leg-mancha", "");
        var bb = bbox(d.contorno);
        var centro = tr.pt((bb.minx + bb.maxx) / 2, (bb.miny + bb.maxy) / 2);
        gAviso.appendChild(svgEl("rect", { x: centro[0] - 74, y: centro[1] - 22, width: 148, height: 44, fill: "#B0402C", opacity: "0.94" }));
        var texto = svgEl("text", {
          x: centro[0], y: centro[1] - 6, "text-anchor": "middle",
          "font-family": "IBM Plex Mono, monospace", "font-size": "12", "font-weight": "700", fill: "#FBF8F0",
        });
        texto.innerHTML = "AFASTAMENTOS<tspan x='" + centro[0] + "' dy='16'>CONSOMEM O LOTE</tspan>";
        gAviso.appendChild(texto);
      } else if (d.mancha) {
        /* só a mancha (projeção real, já considerando TO/TP) fica
           desenhada — é a única forma preenchida, e a legenda descreve
           exatamente essa hachura, sem uma 2ª forma (envelope) por trás
           descrevendo outra coisa. */
        gMancha.appendChild(svgEl("path", { d: pathD(d.mancha, tr), fill: "url(#hx-estudo)", "fill-opacity": ".85", stroke: "#14202C", "stroke-width": "1.6" }));
        legenda("leg-mancha", "Projeção máx = " + fmtBR(d.mancha_area) + " m² (limitada por " + d.mancha_limitante + ")");
      } else {
        legenda("leg-mancha", "");
      }

      /* nome da via — único texto de contexto que fica no desenho, além
         da área do lote */
      var nomesVia = [];
      (d.testadas || []).forEach(function (t) {
        if (!t.rua) return;
        var meio = pontoMedioArestas(d.contorno, t.indices_arestas, n);
        var p0 = d.contorno[t.indices_arestas[0]];
        var p1 = d.contorno[(t.indices_arestas[t.indices_arestas.length - 1] + 1) % n];
        var normal = normalSaida(p0, p1);
        var ancora = tr.pt(meio[0], meio[1]);
        var dirFora = [normal[0] * tr.esc, -normal[1] * tr.esc];
        var alvoVia = pontoNaDirecao(ancora, dirFora, 22);
        var nomeVia = svgEl("text", {
          x: alvoVia[0], y: alvoVia[1], "text-anchor": "middle",
          "font-family": "IBM Plex Mono, monospace", "font-size": "9.5", "font-weight": "600",
          fill: "#14202C", stroke: "#FBF8F0", "stroke-width": "3", "paint-order": "stroke",
        });
        nomeVia.textContent = (t.classificacao ? _rotuloClasseVia(t.classificacao) + " · " : "") + t.rua;
        gCotas.appendChild(nomeVia);
        nomesVia.push(nomeVia);
      });

      /* área: caixa de destaque grande, posição fixa (canto sup. esquerdo,
         como na imagem de referência) */
      var gArea = svgEl("g", { class: "area-caixa", transform: "translate(16 16)" });
      gArea.appendChild(svgEl("rect", { width: 112, height: 42 }));
      var rot = svgEl("text", {
        class: "area-rotulo", x: 56, y: 14, "text-anchor": "middle",
        "font-family": "IBM Plex Mono, monospace", "font-size": "8", "letter-spacing": "1",
      });
      rot.textContent = "ÁREA DO LOTE";
      var val = svgEl("text", {
        class: "area-valor", x: 56, y: 32, "text-anchor": "middle",
        "font-family": "IBM Plex Mono, monospace", "font-size": "16",
      });
      val.textContent = fmtBR(d.area_total) + " m²";
      gArea.appendChild(rot); gArea.appendChild(val);
      gCotas.appendChild(gArea);

      /* o nome da via de cima podia ficar POR BAIXO da caixa "ÁREA DO LOTE" (visto
         no celular: "Via Arterial · RUA CLAUDIO MANOEL" cortado pela caixa). Se um
         nome colide com a caixa, desliza para a direita da caixa; se não couber na
         largura do desenho, desce para baixo dela. */
      try {
        var svgDes = gCotas.ownerSVGElement, vb = svgDes && svgDes.viewBox && svgDes.viewBox.baseVal;
        var cx1 = 12, cy1 = 12, cx2 = 132, cy2 = 62;
        nomesVia.forEach(function (el) {
          var b = el.getBBox();
          if (b.x + b.width < cx1 || b.x > cx2 || b.y + b.height < cy1 || b.y > cy2) return;
          var x = parseFloat(el.getAttribute("x"));
          var novoX = x + (cx2 + 8 - b.x);
          if (vb && vb.width && novoX + b.width / 2 <= vb.width - 6) {
            el.setAttribute("x", novoX);
          } else {
            el.setAttribute("y", parseFloat(el.getAttribute("y")) + (cy2 + 8 - b.y));
          }
        });
        /* nome de via comprido não pode passar da borda do desenho (era cortado) */
        nomesVia.forEach(function (el) {
          if (!vb || !vb.width) return;
          var b = el.getBBox(), x = parseFloat(el.getAttribute("x"));
          if (b.x < 4) el.setAttribute("x", x + (4 - b.x));
          else if (b.x + b.width > vb.width - 4) el.setAttribute("x", x - (b.x + b.width - (vb.width - 4)));
        });
      } catch (e) { /* ajuste estético: se o navegador não medir o texto, segue como estava */ }

      var calcTxt;
      if (H < 8) calcTxt = "H < 8,0 m → afast. lateral/fundos mín. 1,50 m (t.4)";
      else if (H <= 12) calcTxt = "8,0 ≤ H ≤ 12,0 m → afast. 2,30 m (t.4)";
      else calcTxt = "2,3 + (" + fmtBR(H, 1) + " − 12) ÷ B(" + est.fator_b + ") = " + fmtBR(d.lateral_m, 2) + " m · B=" + est.fator_b;
      $("est-lat-calc").textContent = calcTxt;

      /* Afastamento Lateral fora do desenho de novo (ficava atrapalhando
         o desenho) — destaque abaixo da caixinha de altura pretendida. */
      var elDestaque = $("est-lat-destaque");
      if (elDestaque) elDestaque.textContent = fmtBR(d.lateral_m, 2);

      /* área construtiva máxima nesta altura — o número que faltava: é o que
         de fato sobra pra construir depois de afastamentos, TP e TO. Zera
         quando a altura passa do ponto em que o lote não comporta mais nada,
         e é isso que explica visualmente o teto do slider. */
      var elArea = $("est-area-max");
      if (elArea) {
        var areaUtil = d.inconstruivel ? 0 : (d.mancha_area || 0);
        elArea.textContent = fmtBR(areaUtil);
        elArea.parentNode.classList.toggle("destaque-h-zero", areaUtil <= 0);
      }
    }

    function atualizarNumerosEstaticos(area) {
      $("estudo-bas").textContent = est.ca_bas !== null ? fmtBR(area * est.ca_bas) : "—";
      $("estudo-max").textContent = est.ca_max !== null ? fmtBR(area * est.ca_max) : "—";
      $("estudo-un").textContent = est.quota !== null ? "≈ " + fmtBR(Math.floor(area / est.quota)) + " un."
                                  : (est.quota_sem_limite ? "sem limite" : "—");
      $("estudo-tp").textContent = est.tp_pct !== null ? fmtBR(area * est.tp_pct / 100) : "—";
    }

    if (temPoligono) {
      /* ---------- modo real: servidor calcula o envelope geométrico ---------- */
      var ultimaAlturaOk = parseFloat(inH.value);
      var fetchTimer = null;
      /* altura_maxima já veio calculada na carga inicial (varredura
         sequencial, mais cara que os outros cálculos) — manda de volta
         em toda chamada do slider pra o servidor NÃO recalcular isso a
         cada arrastada, só reaproveitar o valor. */
      var alturaMaximaConhecida = est.desenho_inicial.altura_maxima;

      /* TETO DO SLIDER = o MENOR entre:
           (a) a altura em que a área construtiva zera (varredura do servidor);
           (b) a altura máxima liberada pelo CINDACTA.
         MUDOU (08/2026) de "o maior" pro "o menor", por dois motivos:
         1. O "maior" criava uma ZONA MORTA: o servidor sempre calcula em
            min(altura_pedida, altura_maxima), então acima do limite
            geométrico o desenho CONGELAVA enquanto o número continuava
            subindo. Medido num lote real: 32 m de curso do slider (de 43
            a 75) sem nada acontecer — era o "slider não funciona direito".
         2. A razão original pra usar o maior era que o algoritmo antigo
            declarava "inconstruível" cedo demais e prendia o slider num
            valor baixo e FALSO. Esse algoritmo foi substituído e o limite
            geométrico agora é confiável (monotônico, verificado) — a
            premissa que justificava o "maior" deixou de valer.
         Os DOIS limites continuam visíveis: a legenda abaixo diz qual
         está mandando e quanto vale o outro. */
      var tetoCindacta = typeof est.cindacta_max_m === "number" ? est.cindacta_max_m : null;
      var tetoGeo = alturaMaximaConhecida || 0;
      var tetoSlider = (tetoCindacta !== null && tetoCindacta > 0)
        ? Math.min(tetoGeo, tetoCindacta) : tetoGeo;
      if (tetoSlider > 0) {
        inH.max = tetoSlider;
        if (parseFloat(inH.value) > tetoSlider) inH.value = tetoSlider;
      }

      /* legenda fixa: nomeia o limite que manda e informa o outro, em vez
         de só avisar quando o usuário esbarra nele */
      (function () {
        var txt;
        if (tetoCindacta !== null && tetoCindacta > 0 && tetoCindacta < tetoGeo) {
          txt = "máx. " + fmtBR(tetoSlider, 1) + " m — limite do CINDACTA"
              + " (a geometria do lote comportaria " + fmtBR(tetoGeo, 1) + " m)";
        } else if (tetoCindacta !== null && tetoCindacta > 0) {
          txt = "máx. " + fmtBR(tetoSlider, 1) + " m — a partir daí os afastamentos"
              + " consomem o lote (o CINDACTA permitiria " + fmtBR(tetoCindacta, 1) + " m)";
        } else {
          txt = "máx. " + fmtBR(tetoSlider, 1) + " m — a partir daí os afastamentos consomem o lote";
        }
        $("est-h-max").textContent = txt;
      })();

      ultimaAlturaOk = parseFloat(inH.value);
      atualizarNumerosEstaticos(est.desenho_inicial.area_total);
      renderizar(est.desenho_inicial, ultimaAlturaOk);

      function pedirAltura(H, aoReceber) {
        fetch("/consulta/estudo", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat: est.lat, lon: est.lon, altura: H, altura_maxima: alturaMaximaConhecida }),
        }).then(function (r) { return r.json(); }).then(aoReceber).catch(function () {
          // rede caiu / servidor fora: tira o "carregando" pra não ficar
          // girando pra sempre — o desenho antigo continua na tela
          marcarCarregando(false);
        });
      }

      /* Estado de carregamento do desenho: entre mover o slider e o desenho
         mudar existe o debounce (130 ms) + a ida ao servidor (o recuo
         geométrico só é confiável com shapely, que roda lá). Sem sinal
         nenhum nesse intervalo o anexo parece travado. */
      var elDesenho = document.querySelector(".estudo-desenho");
      function marcarCarregando(ligado) {
        if (elDesenho) elDesenho.classList.toggle("desenho-carregando", ligado);
      }

      /* link do DXF: o arquivo é gerado pra UMA altura, então o href tem que
         acompanhar o slider — senão a pessoa baixa um envelope diferente do
         que está vendo na tela. */
      var linkDxf = document.getElementById("baixar-dxf");
      var linkDxfMapa = document.getElementById("baixar-dxf-mapa"); // botão no canto do mapa, mesmo arquivo
      function atualizarLinkDxf(H) {
        [linkDxf, linkDxfMapa].forEach(function (a) {
          if (!a) return;
          var p = "lat=" + encodeURIComponent(est.lat) +
                  "&lon=" + encodeURIComponent(est.lon) +
                  "&altura=" + encodeURIComponent(H);
          var ind = a.getAttribute("data-indice");
          if (ind) p += "&indice=" + encodeURIComponent(ind);
          a.href = "/consulta/dxf?" + p;
        });
      }
      atualizarLinkDxf(parseFloat(inH.value));

      inH.addEventListener("input", function () {
        var H = parseFloat(inH.value);
        $("est-h-out").textContent = fmtBR(H, 1) + " m";
        atualizarLinkDxf(H);
        marcarCarregando(true);
        clearTimeout(fetchTimer);
        fetchTimer = setTimeout(function () {
          pedirAltura(H, function (d) {
            marcarCarregando(false);
            if (d.erro) return;
            /* NÃO empurra mais o slider de volta: a altura pedida é sempre
               desenhada, e quando não sobra área construtiva o próprio
               "Área construtiva máx. = 0" comunica isso (mais informativo
               que bloquear o controle sem explicar). O teto do range já
               limita o quanto dá pra subir. */
            ultimaAlturaOk = H;
            renderizar(d, H);
          });
        }, 130);
      });
    } else if (inT && inP) {
      /* ---------- modo manual: retângulo local, sem rede ---------- */
      function retanguloComo(T, P, H) {
        var af = afEfetivo !== null ? afEfetivo : 0;
        var lat = afastLateral(H, est.fator_b);
        var contorno = [[0, 0], [T, 0], [T, P], [0, P], [0, 0]];
        var testadas = [{ rua: "", comprimento_m: T, indices_arestas: [0] }];
        var ew = T - 2 * lat, eh = P - af - lat;
        var inconstruivel = ew <= 0.5 || eh <= 0.5;
        var envelope = inconstruivel ? null : [[lat, af], [T - lat, af], [T - lat, af + eh], [lat, af + eh], [lat, af]];
        var tpM2 = est.tp_pct !== null ? T * P * est.tp_pct / 100 : null;
        var faixaTp = null, faixaTpArea = null;
        if (tpM2 !== null) {
          var vg = Math.min(tpM2 / T, P);
          faixaTp = [[0, 0], [T, 0], [T, vg], [0, vg], [0, 0]];
          faixaTpArea = tpM2;
        }
        var mancha = null, manchaArea = null, limitante = null;
        if (!inconstruivel && est.to_pct !== null) {
          var toM2 = T * P * est.to_pct / 100;
          var profLivre = eh - Math.max(0, (tpM2 !== null ? Math.min(tpM2 / T, P) : 0) - lat);
          var tetoEnv = ew * Math.max(profLivre, 0);
          manchaArea = Math.min(toM2, tetoEnv);
          limitante = toM2 <= tetoEnv ? "TO" : "afastamentos + TP";
          var mh = ew > 0 ? manchaArea / ew : 0;
          var manchaY = af + eh - mh;
          mancha = [[lat, manchaY], [T - lat, manchaY], [T - lat, af + eh], [lat, af + eh], [lat, manchaY]];
        }
        return {
          inconstruivel: inconstruivel, lateral_m: lat, contorno: contorno, testadas: testadas,
          area_total: T * P, envelope: envelope, envelope_area: envelope ? ew * eh : null,
          faixa_tp: faixaTp, faixa_tp_area: faixaTpArea,
          mancha: mancha, mancha_area: manchaArea, mancha_limitante: limitante,
        };
      }
      function atualizarLimiteAltura(T, P) {
        var af = afEfetivo !== null ? afEfetivo : 0;
        var latMax = Math.min((T - 0.5) / 2, P - af - 0.5);
        var hMax;
        if (latMax < 1.5) hMax = null;
        else if (latMax < 2.3) hMax = 7.5;
        else hMax = Math.min(60, 12 + est.fator_b * (latMax - 2.3));
        if (hMax !== null) {
          hMax = Math.floor(hMax * 2) / 2;
          inH.max = hMax; inH.disabled = false;
          if (parseFloat(inH.value) > hMax) inH.value = hMax;
          $("est-h-max").textContent = "máx. p/ este lote: " + fmtBR(hMax, 1) + " m";
        } else {
          inH.disabled = true;
          $("est-h-max").textContent = "afastamentos mínimos não cabem neste lote";
        }
      }
      function redesenharManual() {
        var T = parseFloat(inT.value), P = parseFloat(inP.value);
        if (!T || !P || T <= 0 || P <= 0) return;
        $("est-area").textContent = fmtBR(T * P);
        atualizarLimiteAltura(T, P);
        var H = parseFloat(inH.value);
        atualizarNumerosEstaticos(T * P);
        renderizar(retanguloComo(T, P, H), H);
      }
      inT.addEventListener("input", redesenharManual);
      inP.addEventListener("input", redesenharManual);
      inH.addEventListener("input", redesenharManual);
      redesenharManual();
    }

    /* botão "i" — popover com os disclaimers, fora do fluxo de texto solto */
    var infoBtn = document.getElementById("info-estudo-btn");
    var infoPop = document.getElementById("info-estudo-popover");
    if (infoBtn && infoPop) {
      infoBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        infoPop.hidden = !infoPop.hidden;
      });
      infoPop.querySelectorAll("[data-fechar-info]").forEach(function (el) {
        el.addEventListener("click", function () { infoPop.hidden = true; });
      });
      document.addEventListener("click", function (e) {
        if (!infoPop.hidden && !infoPop.contains(e.target) && e.target !== infoBtn) {
          infoPop.hidden = true;
        }
      });
    }

    /* botão de reportar desenho incorreto */
    var repBtn = document.getElementById("btn-reportar-desenho");
    var repPop = document.getElementById("reportar-popover");
    if (repBtn && repPop) {
      repBtn.addEventListener("click", function () { repPop.hidden = !repPop.hidden; });
      repPop.querySelectorAll("[data-fechar-reportar]").forEach(function (el) {
        el.addEventListener("click", function () { repPop.hidden = true; });
      });
      document.getElementById("reportar-enviar").addEventListener("click", function () {
        var tipo = repPop.querySelector('input[name="reportar-tipo"]:checked').value;
        var comentario = document.getElementById("reportar-comentario").value;
        fetch("/reportar-desenho", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lat: est.lat, lon: est.lon, tipo: tipo, comentario: comentario,
            endereco: document.querySelector(".geocodificado b") ? document.querySelector(".geocodificado b").textContent : null,
          }),
        }).then(function () {
          document.getElementById("reportar-obs").hidden = false;
          document.getElementById("reportar-enviar").disabled = true;
          ga("reportar_desenho", { tipo: tipo });
        }).catch(function () {});
      });
    }
  }

  /* ---------- 6a. Link compartilhável da ficha ----------
     A ficha chega por POST (formulário), então a barra do navegador fica só
     com /consulta. Troca pelo link que reabre ESTA ficha: copiar a URL,
     favoritar ou compartilhar pelo celular passa a funcionar sozinho. */
  var btnLink = document.getElementById("copiar-link");
  if (btnLink) {
    var permalink = btnLink.getAttribute("data-permalink");
    try { history.replaceState(null, "", permalink); } catch (e) {}
    btnLink.addEventListener("click", function () {
      var url = location.origin + permalink;
      var copiado = function () {
        btnLink.textContent = "Link copiado ✓";
        setTimeout(function () { btnLink.textContent = "Copiar link desta ficha"; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(copiado, function () { window.prompt("Copie o link:", url); });
      } else {
        window.prompt("Copie o link:", url);
      }
      ga("link_copiado");
    });
  }

  /* ---------- 6b. Alternância de aba endereço / índice cadastral ---------- */
  var modosBusca = document.getElementById("modos-busca");
  if (modosBusca) {
    var campoModo = document.getElementById("campo-modo");
    var campoEndereco = document.getElementById("campo-endereco");
    var campoIndice = document.getElementById("campo-indice");
    var dicaBusca = document.getElementById("dica-busca");
    var DICAS = {
      endereco: "Aceita variações de escrita (com ou sem número, bairro, abreviações). Confira sempre o endereço confirmado no carimbo da ficha.",
      indice: "Índice cadastral do IPTU (ex.: no carnê ou no site do SIURBE). Aceita com ou sem espaços."
    };
    modosBusca.querySelectorAll(".modo").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var modo = btn.dataset.modo;
        modosBusca.querySelectorAll(".modo").forEach(function (b) { b.classList.remove("ativo"); });
        btn.classList.add("ativo");
        campoModo.value = modo;
        if (modo === "indice") {
          campoEndereco.hidden = true;
          campoIndice.hidden = false;
          campoIndice.focus();
        } else {
          campoIndice.hidden = true;
          campoEndereco.hidden = false;
          campoEndereco.focus();
        }
        dicaBusca.textContent = DICAS[modo];
      });
    });
  }

  /* ---------- 6c. Estado de carregamento no submit da busca ----------
     O POST recarrega a página; o esqueleto fica visível na página atual
     enquanto o servidor responde (essencial no cold-start do Render). */
  var formBusca = document.getElementById("form-busca");
  var skeleton = document.getElementById("skeleton-carregando");
  if (formBusca && skeleton) {
    formBusca.addEventListener("submit", function (e) {
      var modo = document.getElementById("campo-modo").value;
      var campo = modo === "indice"
        ? document.getElementById("campo-indice")
        : document.getElementById("campo-endereco");
      if (!campo || !campo.value.trim()) return;  // deixa o navegador validar vazio
      // esconde ficha/erro antigos e mostra o esqueleto
      var fichaAntiga = document.querySelector(".ficha");
      if (fichaAntiga) fichaAntiga.style.display = "none";
      var erroAntigo = document.querySelector(".erro");
      if (erroAntigo) erroAntigo.style.display = "none";
      skeleton.hidden = false;
      skeleton.setAttribute("aria-hidden", "false");
      skeleton.scrollIntoView({ behavior: "smooth", block: "nearest" });
      var btn = formBusca.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Consultando…"; }
      var skMsg = skeleton.querySelector(".skeleton-msg");
      if (skMsg) setTimeout(function () {
        if (!skeleton.hidden) skMsg.textContent = "O servidor estava dormindo e está acordando. A primeira busca do dia pode levar até 1 minuto.";
      }, 8000);
    });
  }

  /* ---------- 4c. Carrossel "A ficha" — cicla sozinho, clique assume ---------- */
  var fcEl = document.getElementById("ficha-carrossel");
  if (fcEl) {
    var fcDados = JSON.parse(document.getElementById("dados-fc").textContent);
    var fcItensWrap = document.getElementById("fc-itens");
    var fcFoco = document.querySelector(".fc-foco");
    var fcNum = document.getElementById("fc-num");
    var fcTitulo = document.getElementById("fc-titulo");
    var fcTexto = document.getElementById("fc-texto");
    var fcBotoes = [];

    fcDados.forEach(function (item, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fc-item" + (i === 0 ? " ativo" : "");
      btn.innerHTML = '<span class="fc-item-num mono">0' + (i + 1) + '</span><span class="fc-item-t">' + item.t + "</span>";
      btn.addEventListener("click", function () { irPara(i, true); });
      fcItensWrap.appendChild(btn);
      fcBotoes.push(btn);
    });

    var fcIdx = 0, fcTimer = null;
    function irPara(i, doClique) {
      fcIdx = i;
      if (reduzMovimento) {
        aplicar();
      } else {
        fcFoco.classList.add("trocando");
        setTimeout(function () { aplicar(); fcFoco.classList.remove("trocando"); }, 220);
      }
      fcBotoes.forEach(function (b, j) { b.classList.toggle("ativo", j === i); });
      if (doClique) reiniciarCiclo();
    }
    function aplicar() {
      var item = fcDados[fcIdx];
      fcNum.textContent = "0" + (fcIdx + 1);
      fcTitulo.textContent = item.t;
      fcTexto.textContent = item.d;
    }
    function proximo() { irPara((fcIdx + 1) % fcDados.length, false); }
    function reiniciarCiclo() {
      if (fcTimer) clearInterval(fcTimer);
      /* o ciclo roda mesmo com "reduzir movimento" (é troca de conteúdo,
         não animação) — só a transição de fade é que se desliga, igual
         padrão já usado no mapa vivo do hero */
      fcTimer = setInterval(proximo, 4200);
    }

    aplicar();
    reiniciarCiclo();
  }

  /* ---------- 5. Placeholder que digita endereços reais ---------- */
  var campo = document.getElementById("busca-input");
  if (campo && !reduzMovimento) {
    var exemplos = [
      "Praça da Liberdade",
      "Av. Otacílio Negrão de Lima, 1000",
      "Rua Fernandes Tourinho, 200",
      "Rua da Bahia, 1200"
    ];
    var iEx = 0, iCh = 0, apagando = false, pausado = false;

    campo.addEventListener("focus", function () { pausado = true; campo.placeholder = "Digite um endereço em BH"; });
    campo.addEventListener("blur", function () { if (!campo.value) pausado = false; });

    function tique() {
      if (!pausado && !campo.value) {
        var atual = exemplos[iEx];
        if (!apagando) {
          iCh++;
          campo.placeholder = atual.slice(0, iCh);
          if (iCh === atual.length) { apagando = true; setTimeout(tique, 1600); return; }
        } else {
          iCh--;
          campo.placeholder = atual.slice(0, iCh) || " ";
          if (iCh === 0) { apagando = false; iEx = (iEx + 1) % exemplos.length; }
        }
      }
      setTimeout(tique, apagando ? 34 : 74);
    }
    setTimeout(tique, 900);
  }

  /* ---------- 8b. Véu do estudo interativo (BETA) ----------
     O estudo fica borrado até a pessoa optar por testar — deixa explícito
     que é experimental ANTES de ela olhar os números e confiar neles. */
  var veuBtn = document.getElementById("estudo-veu-btn");
  var envelope = document.getElementById("estudo-envelope");
  if (veuBtn && envelope) {
    veuBtn.addEventListener("click", function () {
      envelope.classList.add("estudo-revelado");
      ga("estudo_beta_aberto");
    });
  }

  /* ---------- 9. Reportar um erro (rodapé, todas as páginas) ----------
     Envia pro servidor via fetch. Substituiu o mailto:, que dependia de um
     cliente de e-mail configurado no sistema — no Windows abria o diálogo
     "escolha um app" e, sem cliente, não fazia nada. */
  var btnAbrirRelato = document.getElementById("abrir-relato");
  var modalRelato = document.getElementById("modal-relato");
  if (btnAbrirRelato && modalRelato) {
    var relatoMsg = document.getElementById("relato-mensagem");
    var relatoContato = document.getElementById("relato-contato");
    var relatoStatus = document.getElementById("relato-status");
    var relatoEnviar = document.getElementById("relato-enviar");

    function mostrarStatus(texto, erro) {
      relatoStatus.textContent = texto;
      relatoStatus.hidden = false;
      relatoStatus.classList.toggle("relato-status-erro", !!erro);
    }
    function fecharRelato() {
      modalRelato.hidden = true;
      relatoStatus.hidden = true;
      relatoEnviar.disabled = false;
      relatoEnviar.textContent = "Enviar";
    }

    btnAbrirRelato.addEventListener("click", function () {
      modalRelato.hidden = false;
      relatoMsg.focus();
    });
    modalRelato.querySelectorAll("[data-fechar-relato]").forEach(function (el) {
      el.addEventListener("click", fecharRelato);
    });
    modalRelato.addEventListener("click", function (e) {
      if (e.target === modalRelato) fecharRelato();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modalRelato.hidden) fecharRelato();
    });

    relatoEnviar.addEventListener("click", function () {
      var mensagem = relatoMsg.value.trim();
      if (!mensagem) { mostrarStatus("Escreva o que aconteceu antes de enviar.", true); return; }
      relatoEnviar.disabled = true;
      relatoEnviar.textContent = "Enviando…";
      fetch("/reportar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mensagem: mensagem,
          contato: relatoContato.value,
          pagina: window.location.pathname + window.location.search,
        }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) throw new Error(d.erro || "falhou");
        ga("relato_enviado");
        mostrarStatus("Recebido, obrigado! Isso ajuda a melhorar o Gabarito.", false);
        relatoMsg.value = "";
        relatoContato.value = "";
        relatoEnviar.textContent = "Enviado";
        setTimeout(fecharRelato, 2200);
      }).catch(function () {
        mostrarStatus("Não conseguimos enviar agora. Tente de novo em instantes ou escreva para arthurcunhaf@gmail.com.", true);
        relatoEnviar.disabled = false;
        relatoEnviar.textContent = "Enviar";
      });
    });
  }

  /* ---------- 10. Janelas de informação (dialog nativo) ----------
     O texto longo do fim da ficha (o que não verifica, fontes, base legal, aviso e
     contato) fica em janelas abertas por botões [data-dialog="id"]. Fecha com o X,
     com Esc ou tocando fora. Sem showModal (navegador muito antigo), abre simples. */
  /* fecha com fade (e não de uma vez); Esc e toque no fundo também */
  function fecharSuave(d) {
    if (!d || !d.open && !d.hasAttribute("open")) return;
    if (d.classList.contains("fechando")) return;
    d.classList.add("fechando");
    setTimeout(function () {
      d.classList.remove("fechando");
      if (d.close) d.close(); else d.removeAttribute("open");
    }, 200);
  }
  document.addEventListener("cancel", function (e) {
    if (e.target && e.target.tagName === "DIALOG" && e.target.classList.contains("info-dialog")) {
      e.preventDefault(); fecharSuave(e.target);
    }
  }, true);
  function abrirDialog(id) {
    var d = document.getElementById(id);
    if (!d) return;
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
    }
    document.documentElement.classList.add("dialog-aberto");
    try { ga("info_aberta", { janela: id }); } catch (e) { /* analytics é opcional */ }
  }
  document.addEventListener("click", function (e) {
    var abre = e.target.closest ? e.target.closest("[data-dialog]") : null;
    if (abre) { e.preventDefault(); abrirDialog(abre.getAttribute("data-dialog")); return; }
    var fecha = e.target.closest ? e.target.closest("[data-fechar-dialog]") : null;
    if (fecha) {
      var d = fecha.closest("dialog");
      if (d) fecharSuave(d);
      if (fecha.hasAttribute("data-abrir-relato")) {
        var r = document.getElementById("abrir-relato");
        if (r) r.click();
      }
      return;
    }
    // toque no fundo escurecido: o alvo é o próprio <dialog> (a caixa interna cobre todo o conteúdo)
    if (e.target.tagName === "DIALOG" && e.target.classList.contains("info-dialog")) {
      fecharSuave(e.target);
    }
  });
  // destrava a rolagem da página quando a última janela fecha (por X, Esc ou fundo)
  document.addEventListener("close", function (e) {
    if (e.target && e.target.tagName === "DIALOG" &&
        !document.querySelector("dialog.info-dialog[open]")) {
      document.documentElement.classList.remove("dialog-aberto");
    }
  }, true);

  /* "Baixar para o CAD": os dois botões (mapa e estudo) abrem antes uma janela que explica o que vem no
     arquivo; o download só acontece no botão da janela. Sem JS, os links baixam direto. */
  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("#baixar-dxf-mapa, #baixar-dxf") : null;
    var dlg = document.getElementById("dlg-dxf"), go = document.getElementById("dxf-confirmar");
    if (a && dlg && go) {
      e.preventDefault();
      go.href = a.href; go.setAttribute("data-onde", a.id === "baixar-dxf-mapa" ? "mapa" : "estudo");
      var m = /[?&]altura=([0-9.]+)/.exec(a.href), el = document.getElementById("dxf-altura");
      if (el && m) el.textContent = String(parseFloat(m[1])).replace(".", ",") + " m";
      var av = document.getElementById("dxf-aviso-contorno");
      if (av) av.hidden = !a.hasAttribute("data-so-contorno");
      abrirDialog("dlg-dxf");
      return;
    }
    if (e.target.closest && e.target.closest("#dxf-confirmar")) {
      var d = document.getElementById("dlg-dxf");
      ga("baixou_dxf", { onde: document.getElementById("dxf-confirmar").getAttribute("data-onde") || "estudo" });
      setTimeout(function () { fecharSuave(d); }, 250);
    }
  });

  // Mapa do topo: nota, zoom e botão CAD seguem as bordas REAIS da ficha (medidas no navegador), então ficam
  // alinhados com ela em qualquer largura de janela. O CSS (--borda) é só o valor de reserva.
  (function () {
    var mapa = document.getElementById("mapa-lote"), ficha = document.querySelector(".ficha");
    if (!mapa || !ficha) return;
    function alinhar() {
      var m = mapa.getBoundingClientRect(), f = ficha.getBoundingClientRect();
      if (!m.width || !f.width) return;
      mapa.style.setProperty("--borda-e", Math.max(0, Math.round(f.left - m.left)) + "px");
      mapa.style.setProperty("--borda-d", Math.max(0, Math.round(m.right - f.right)) + "px");
    }
    alinhar();
    window.addEventListener("resize", alinhar);
    window.addEventListener("load", alinhar);
  })();

  // "De onde vêm estes dados?": o botão (ⓘ) fica logo à direita do título de cada seção e abre uma janela
  // (dialog, com fundo escurecido) com o texto das fontes. Sem JS, o <details> continua no fim da seção.
  document.querySelectorAll(".fsec").forEach(function (sec, n) {
    var cab = sec.querySelector(".fsec-cab"), det = sec.querySelector("details.fsec-fontes");
    var corpo = det && det.querySelector(".fontes-corpo");
    if (!cab || !corpo) return;
    var tit = cab.querySelector("h3"), id = "dlg-fontes-sec-" + n;
    var dlg = document.createElement("dialog");
    dlg.className = "info-dialog"; dlg.id = id; dlg.setAttribute("aria-labelledby", id + "-t");
    dlg.innerHTML = '<div class="info-dialog-caixa"><div class="info-dialog-cab"><h4 id="' + id + '-t"></h4>' +
      '<button type="button" class="info-dialog-x" data-fechar-dialog aria-label="Fechar">×</button></div>' +
      '<div class="info-dialog-corpo"></div></div>';
    dlg.querySelector("h4").textContent = "De onde vêm estes dados?" + (tit ? " · " + tit.textContent.trim() : "");
    dlg.querySelector(".info-dialog-corpo").appendChild(corpo);
    sec.appendChild(dlg);
    det.remove();
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "fontes-btn"; btn.textContent = "i";
    btn.setAttribute("aria-label", "De onde vêm estes dados?");
    btn.setAttribute("aria-haspopup", "dialog");
    btn.title = "De onde vêm estes dados?";
    btn.setAttribute("data-dialog", id);
    if (tit) tit.insertAdjacentElement("afterend", btn); else cab.appendChild(btn);
  });
})();
