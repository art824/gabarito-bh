/* Gabarito — interações (vanilla JS, sem dependências) */
(function () {
  "use strict";

  var reduzMovimento = ({ matches: false }).matches;
  /* animação ou troca de conteúdo só gasta CPU com o elemento na tela e a aba visível:
     fora disso para, e volta igual quando reaparece (o que se vê não muda) */
  function vigiaTela(el, margem) {
    var dentro = true;
    if (el && "IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        dentro = es[es.length - 1].isIntersecting;
        el.classList.toggle("fora-da-tela", !dentro);
      }, { rootMargin: margem || "100px" }).observe(el);
    }
    return function () { return dentro && !document.hidden; };
  }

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
    if (typeof n !== "number" || !isFinite(n)) return "—";   /* resposta incompleta não vira "NaN" nem 0 */
    return n.toLocaleString("pt-BR", { minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0 });
  }

  /* Google Analytics: eventos personalizados (no-op se o gtag não carregou,
     ex. bloqueador de anúncios — nunca pode quebrar o site) */
  function ga(evento, params) {
    if (typeof window.gtag === "function") window.gtag("event", evento, params || {});
  }

  /* Janelas por cima da página (tela cheia do mapa, CAD, entorno 3D, reportar): enquanto há uma aberta, a página atrás
     não rola (html.janela-aberta) e o botão "voltar" do celular fecha a janela em vez de sair da ficha (uma entrada no
     histórico por janela). Quem fecha pelo ✕, Esc ou fundo chama fechou(): a entrada sai do histórico sem fechar nada a mais. */
  (function () {
    var pilha = [], ignorar = 0, raiz = document.documentElement;
    function travar() { raiz.classList.toggle("janela-aberta", pilha.some(function (j) { return !j.semTrava; })); }
    window.GabaritoJanela = {
      abrir: function (fechar, op) {
        var j = { id: "j" + Date.now() + Math.random().toString(36).slice(2, 6), fechar: fechar, semTrava: !!(op && op.semTrava) };
        pilha.push(j); travar();
        try { (window.gabPush || history.pushState.bind(history))({ gabJanela: j.id }, ""); j.noHistorico = true; } catch (e) {}
        return j;
      },
      fechou: function (j) {
        var i = pilha.indexOf(j);
        if (i < 0) return;
        pilha.splice(i, 1); travar();
        if (j.noHistorico && history.state && history.state.gabJanela === j.id) { ignorar++; try { history.back(); } catch (e) { ignorar--; } }
      }
    };
    window.gabVoltar = function () {   // chamado pelo ouvinte de popstate do base.html (que esconde o evento do GA4)
      if (ignorar > 0) { ignorar--; return; }
      var j = pilha.pop();
      if (!j) return;
      travar();
      try { j.fechar(); } catch (e) {}
    };
  })();

  /* Entregar um arquivo gerado (DXF do lote, entorno 3D). No toque, a folha de compartilhar do sistema quando ela aceita
     arquivos (no iPhone é o caminho para "Salvar em Arquivos"); senão, download por link. O endereço temporário do
     arquivo só é apagado depois de 60 s (celular lento começava a gravar depois de apagado). Devolve uma promessa com
     "compartilhado", "baixado", "cancelado" ou "precisa-toque" (o navegador pediu um toque novo para compartilhar). */
  (function () {
    function porLink(blob, nome) {
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = nome; a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return "baixado";
    }
    window.GabaritoEntregar = function (blob, nome) {
      var toque = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
      /* No Android a folha só aceita alguns tipos, e canShare() responde "sim" mesmo para os outros (.dxf, .dae, .obj): vão por link. */
      var recusado = /Android/i.test(navigator.userAgent) && !/\.(png|jpe?g|webp|gif|mp4|webm|pdf|txt)$/i.test(nome);
      var ativo = !navigator.userActivation || navigator.userActivation.isActive;   // o toque ainda vale?
      if (toque && !recusado && navigator.share && navigator.canShare && typeof File === "function") {
        var arq = null;
        try { arq = new File([blob], nome, { type: blob.type || "application/octet-stream" }); } catch (e) { arq = null; }
        var pode = false;
        try { pode = !!arq && navigator.canShare({ files: [arq] }); } catch (e) { pode = false; }
        if (pode) {
          return navigator.share({ files: [arq], title: nome }).then(function () { return "compartilhado"; }, function (e) {
            if (e && e.name === "AbortError") return "cancelado";
            /* com o toque valendo, NotAllowedError é tipo recusado: outro toque não adianta, baixa por link */
            if (e && e.name === "NotAllowedError" && !ativo) return "precisa-toque";
            return porLink(blob, nome);
          });
        }
      }
      return Promise.resolve(porLink(blob, nome));
    };
  })();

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
    /* modo da busca, tempo do clique até a ficha pronta (ms, do navegador) e quantas fichas esta aba já abriu
       (1 = primeira; mede quem consulta vários lotes seguidos). Nada disso identifica a pessoa. */
    try {
      var _m = document.querySelector("[name=modo]"); if (_m && _m.value) _p.modo = _m.value;
      var _nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (_nav && _nav.responseEnd) _p.ms_ficha = Math.round(_nav.responseEnd);
      var _n = parseInt(sessionStorage.getItem("gab_fichas") || "0", 10) + 1;
      sessionStorage.setItem("gab_fichas", String(_n)); _p.ficha_n = _n;
    } catch (e) {}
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
    var mapaNaTela = vigiaTela(mapa);
    proximaConsulta();
    setInterval(function () { if (mapaNaTela()) proximaConsulta(); }, 3400);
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
  /* ---------- "em breve": recursos à vista, mas ainda sem uso liberado ----------
     ?liberar=1 libera neste aparelho (para o dono testar); ?liberar=0 volta ao normal. É só um aviso, não uma trava. */
  (function () {
    var lib = false;
    try {
      var q = new URLSearchParams(location.search).get("liberar");
      if (q === "1") localStorage.setItem("gab_liberado", "1");
      if (q === "0") localStorage.removeItem("gab_liberado");
      lib = localStorage.getItem("gab_liberado") === "1" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);   // no computador do dono já vem aberto
    } catch (e) { /* sem armazenamento: fica fechado */ }
    lib = true;   // lançamento: tudo liberado para todos (pedido do Arthur, 31/12); para voltar a travar, apague esta linha
    window.GabaritoLiberado = lib;
    document.documentElement.classList.toggle("liberado", !!lib);
  })();
  var avisoBreve = null;
  /* da ficha para "Explorar a cidade": a câmera do mapa viaja junto e a outra página abre no mesmo ponto (onde-voo.js) */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/onde"]'), m = window.GabaritoCena && window.GabaritoCena.map;
    if (!a || !m || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var v = { t: Date.now(), c: m.getCenter().toArray(), z: m.getZoom(), p: m.getPitch(), b: m.getBearing() }, foi = false;
    var guardar = function () { try { sessionStorage.setItem("gab-camera", JSON.stringify(v)); } catch (er) {} };
    var ir = function () { if (foi) return; foi = true; guardar(); location.href = a.href; };
    e.preventDefault();
    m.once("render", function () {       // a foto do mapa só existe dentro do quadro em que ele é desenhado
      try {
        var tela = m.getCanvas(), k = Math.min(1, 1000 / tela.width), mini = document.createElement("canvas");
        mini.width = Math.round(tela.width * k); mini.height = Math.round(tela.height * k);
        var x = mini.getContext("2d"); x.fillStyle = getComputedStyle(document.body).backgroundColor; x.fillRect(0, 0, mini.width, mini.height);
        x.drawImage(tela, 0, 0, mini.width, mini.height); v.q = mini.toDataURL("image/jpeg", 0.72);
      } catch (er) {}
      ir();
    });
    m.triggerRepaint();
    setTimeout(ir, 400);
  });

  window.GabaritoEmBreve = function (oQue, id) {
    ga("em_breve_clicado", { recurso: id || "" });
    if (avisoBreve) return;
    var quem = document.activeElement, f = document.createElement("div");
    f.className = "modal-fundo breve-fundo";
    f.innerHTML = '<div class="modal-caixa breve-caixa" role="dialog" aria-modal="true" aria-label="Em breve"><button type="button" class="modal-fechar" aria-label="Fechar">×</button>' +
      '<p class="rotulo-secao">Em breve</p><h3></h3><p>Você já pode ver como vai ser. O uso ainda não está liberado.</p><button type="button" class="botao botao-mini">Entendi</button></div>';
    f.querySelector("h3").textContent = (oQue || "Isto") + " vem em breve.";
    document.body.appendChild(f); avisoBreve = f;
    function sair() { if (!avisoBreve) return; f.remove(); avisoBreve = null; document.removeEventListener("keydown", tecla, true); if (quem && quem.focus && quem.tagName !== "INPUT") quem.focus(); }
    function tecla(e) { if (e.key === "Escape") { e.stopPropagation(); sair(); } }
    f.addEventListener("click", function (e) { if (e.target === f || e.target.closest("button")) sair(); });
    document.addEventListener("keydown", tecla, true);
    f.querySelector(".botao").focus();
  };

  /* ---------- recado junto do apoio (nome e mensagem opcionais), entregue por e-mail ao dono ---------- */
  var recadoEnviado = "";
  function enviarRecado(caixa) {
    if (!caixa) return null;
    var nome = caixa.querySelector(".recado-nome").value.trim(), msg = caixa.querySelector(".recado-msg").value.trim();
    var st = caixa.querySelector(".recado-status");
    if (!nome && !msg) return null;
    var chave = nome + "\n" + msg;
    if (chave === recadoEnviado) { st.textContent = "Esse recado já foi enviado."; return null; }
    st.textContent = "Enviando o recado…";
    return fetch("/recado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: nome, mensagem: msg }), keepalive: true })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d.ok) throw new Error(d.erro || ""); recadoEnviado = chave; st.textContent = "Recado enviado. Obrigado!"; ga("recado_enviado"); })
      .catch(function (e) { st.textContent = e && e.message && e.message.length < 90 && e.message.indexOf("fetch") < 0 ? e.message : "Não consegui enviar o recado. Tente de novo."; });
  }
  Array.prototype.forEach.call(document.querySelectorAll(".recado-enviar"), function (b) {
    b.addEventListener("click", function () {
      var caixa = b.closest(".recado"), v = caixa.querySelector(".recado-nome").value.trim() + caixa.querySelector(".recado-msg").value.trim();
      if (!v) { caixa.querySelector(".recado-status").textContent = "Escreva seu nome ou um recado."; return; }
      enviarRecado(caixa);
    });
  });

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
        var area = b.closest(".doacao-popup, .doacao-cartao, .apoiar-pagina"); if (area) enviarRecado(area.querySelector(".recado"));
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
    /* o aviso não sobe sozinho em cima de uma tarefa: nunca no celular (cobria mais de metade da tela), nem na ficha do
       lote ou no Explorar. O cartão de apoio no fim da ficha e o "Apoiar" do topo continuam. */
    var semSozinho = !!document.getElementById("ficha-meta") || document.body.classList.contains("onde-tela") ||
      !!(window.matchMedia && window.matchMedia("(max-width: 780px), (pointer: coarse)").matches);
    /* nas abas Estudar e Levar o aviso cobriria os controles: se já estiver aberto sai (sem contar como dispensado) e volta depois */
    var adiado = false;
    document.addEventListener("gab:palco", function () {
      if (doacao.hidden || doacao.classList.contains("doacao-saindo")) return;
      adiado = true;
      doacao.classList.add("doacao-saindo");
      setTimeout(function () { doacao.hidden = true; doacao.classList.remove("doacao-saindo"); }, 280);
      if (!reabrir) reabrir = setInterval(function () {   // só roda enquanto há aviso adiado
        if (adiado && doacao.hidden && !dispensado() && !document.querySelector(".no-palco")) {
          adiado = false; abrirDoacao(); clearInterval(reabrir); reabrir = 0;
        }
      }, 2000);
    });
    var reabrir = 0;
    var relogio = (naPaginaApoio || semSozinho) ? 0 : setInterval(function () {
      if (dispensado()) { clearInterval(relogio); return; }
      if (document.visibilityState !== "visible" || !doacao.hidden) return;
      segundos++;
      var ocupado = (overlayEspera && !overlayEspera.hidden) || !!document.querySelector(".no-palco") ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);   // quem está mexendo no desenho ou digitando não é interrompido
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
  /* "Explorar" ainda não abre: no toque não existe a dica do mouse, então o próprio botão responde "Em breve" por 2 s */
  Array.prototype.forEach.call(document.querySelectorAll(".nav-explorar.em-breve"), function (b) {
    var volta = 0;
    function dizer() { b.classList.add("avisando"); clearTimeout(volta); volta = setTimeout(function () { b.classList.remove("avisando"); }, 2000); }
    b.addEventListener("click", dizer);
    b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); b.click(); } });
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
  // chegada ao lote: se a página nova não tem mapa de lote (erro de busca, lote não achado), solta a tela na hora
  if (document.documentElement.classList.contains("chegando") && !document.getElementById("mapa-lote")) {
    document.documentElement.classList.remove("chegando");
    try { sessionStorage.removeItem("gab-chegada"); } catch (e) {}
  }
  /* endereço escrito um pouco diferente (_consulta_hero.html): a ficha do mais provável já abriu; agora pede para conferir, com X */
  (function () {
    if (!document.getElementById("mapa-lote")) return;
    var g = null;
    try { g = JSON.parse(sessionStorage.getItem("gab-conferir") || "null"); sessionStorage.removeItem("gab-conferir"); } catch (e) {}
    if (!g || Date.now() - g.t > 120000) return;
    (function espera() {
      if (document.documentElement.classList.contains("chegando")) { setTimeout(espera, 300); return; }
      var a = document.createElement("div"), p = document.createElement("p"), b = document.createElement("b"), x = document.createElement("button");
      a.setAttribute("role", "status");
      a.style.cssText = "position:fixed;z-index:3200;left:50%;transform:translateX(-50%);top:calc(var(--nav-h, 74px) + 8px);box-sizing:border-box;width:min(520px,calc(100% - 20px));display:flex;align-items:flex-start;gap:8px;padding:10px 6px 10px 14px;background:var(--papel-vivo);color:var(--tinta);border:2px solid var(--terra);box-shadow:0 10px 28px rgba(0,0,0,.28);font:500 14px/1.4 var(--sans);opacity:0;transition:opacity .35s ease";
      p.style.cssText = "margin:0;flex:1";
      b.textContent = "Confira se é o seu lote. ";
      p.appendChild(b);
      p.appendChild(document.createTextNode("Você escreveu “" + g.d + "” e abrimos " + g.n.replace(/, Brasil$/, "") + "."));
      x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", "Fechar aviso");
      x.style.cssText = "flex:none;width:40px;height:40px;margin:-6px 0 0;padding:0;border:0;background:none;color:var(--tinta);font:400 26px/1 var(--sans);cursor:pointer";
      x.addEventListener("click", function () { a.style.opacity = 0; setTimeout(function () { a.remove(); }, 350); });
      a.appendChild(p); a.appendChild(x); document.body.appendChild(a);
      void a.offsetWidth; a.style.opacity = 1;
    })();
  })();

  var buscaHero = document.querySelector(".busca-hero");
  var overlayCarregando = document.getElementById("carregando-overlay");
  if (buscaHero && overlayCarregando) {
    buscaHero.addEventListener("submit", function () {
      var modo = document.getElementById("hero-modo").value;
      var campo = modo === "indice" ? document.getElementById("busca-indice") : document.getElementById("busca-input");
      if (!campo || !campo.value.trim()) return;
      var btn = buscaHero.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Consultando…"; }
      // chegada.js: a tela se cobre com um mapa de BH que vai se aproximando (no lugar do aviso). Se não puder, o aviso de sempre.
      if (window.GabaritoChegada && window.GabaritoChegada.comecar()) return;
      overlayCarregando.hidden = false;
      overlayCarregando.setAttribute("aria-hidden", "false");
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

  /* Potencial construtivo: agora é 100% renderizado no servidor (gráfico +
     números), sem interatividade — a área é dado do lote, não algo a variar. */

  /* ---------- 6. Planta do lote e estudo interativo ----------
     O contorno e a construção existente vêm na carga da página. Os afastamentos
     são uma camada que a pessoa ativa: aí o servidor calcula (/consulta/estudo,
     precisa de shapely) e o controle de altura aparece. */
  var dadosEstudoEl = document.getElementById("dados-estudo");
  /* O estudo interativo só roda no computador (a planta aparece em qualquer tela). A MESMA
     condição está no style.css (bloco "estudo interativo: só no computador"). */
  var estudoSoPC = window.matchMedia("(max-width: 760px), (hover: none) and (pointer: coarse) and (max-width: 950px)").matches;
  if (dadosEstudoEl && estudoSoPC) ga("estudo_bloqueado_celular");
  if (dadosEstudoEl) {
    var est = JSON.parse(dadosEstudoEl.textContent);
    var $ = function (id) { return document.getElementById(id); };
    var svgNS = "http://www.w3.org/2000/svg";
    var inH = $("est-altura");
    var base = est.desenho_inicial;      /* contorno, testadas, existente */
    var camExist = $("cam-existente");
    var ativo = false, ultimo = null, carregado = false;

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
    /* desenha a planta; `d` só traz afastamentos quando o estudo está ativo */
    function renderizar(d, H) {
      var gLote = limparGrupo("g-lote"), gMancha = limparGrupo("g-mancha"),
          gCotas = limparGrupo("g-cotas"), gAviso = limparGrupo("g-aviso"),
          gExist = limparGrupo("g-existente");
      var n = base.contorno.length - 1;
      var tr = criarTransform(base.contorno);
      /* lote largo e raso deixa um vazio em cima: corta o quadro nele, para o desenho ficar maior */
      var bbL = bbox(base.contorno);
      var topo = Math.max(0, Math.min(Math.round(RUA_Y - bbL.maxy * tr.esc - 80), 180));
      $("est-svg").setAttribute("viewBox", "0 " + topo + " 400 " + (344 - topo));
      var verAf = !!d;

      gLote.appendChild(svgEl("path", { d: pathD(base.contorno, tr), fill: "#FBF8F0", stroke: "#14202C", "stroke-width": "2" }));

      var existentes = (!camExist || camExist.checked) ? (base.existente || []) : [];
      existentes.forEach(function (e) {
        gExist.appendChild(svgEl("path", {
          d: pathD(e.contorno, tr), fill: "#8B8574", "fill-opacity": ".35",
          stroke: "#4A463C", "stroke-width": "1.2", "stroke-dasharray": "4 2",
        }));
      });
      legenda("leg-existente", existentes.length ? "Construção existente (voo de 2015)" : "");

      var linhaEnv = document.querySelector(".leg-envelope"), linhaMancha = document.querySelector(".leg-mancha");
      var nota = $("est-nota-planta");
      if (linhaEnv) linhaEnv.hidden = !(verAf && d.envelope);
      if (linhaMancha) linhaMancha.hidden = !(verAf && d.mancha);
      if (nota) nota.hidden = !verAf;

      if (verAf && d.inconstruivel) {
        var bb = bbox(base.contorno);
        var centro = tr.pt((bb.minx + bb.maxx) / 2, (bb.miny + bb.maxy) / 2);
        gAviso.appendChild(svgEl("rect", { x: centro[0] - 74, y: centro[1] - 22, width: 148, height: 44, fill: "#B0402C", opacity: "0.94" }));
        var texto = svgEl("text", {
          x: centro[0], y: centro[1] - 6, "text-anchor": "middle",
          "font-family": "IBM Plex Mono, monospace", "font-size": "12", "font-weight": "700", fill: "#FBF8F0",
        });
        texto.innerHTML = "AFASTAMENTOS<tspan x='" + centro[0] + "' dy='16'>CONSOMEM O LOTE</tspan>";
        gAviso.appendChild(texto);
      } else if (verAf && d.mancha) {
        gMancha.appendChild(svgEl("path", { d: pathD(d.mancha, tr), fill: "url(#hx-estudo)", "fill-opacity": ".85", stroke: "#14202C", "stroke-width": "1.6" }));
        $("leg-mancha").textContent = "Projeção máx = " + fmtBR(d.mancha_area) + " m² (limitada por " + d.mancha_limitante + ")";
      }

      /* por cima da projeção: onde as duas coincidem, a linha do limite continua visível */
      if (verAf && d.envelope) {
        gMancha.appendChild(svgEl("path", { d: pathD(d.envelope, tr), fill: "none", stroke: "#B0402C", "stroke-width": "1.6", "stroke-dasharray": "7 4" }));
      }
      /* nome da via — único texto de contexto que fica no desenho, além
         da área do lote */
      var nomesVia = [];
      /* celular: o desenho (400 de largura) encolhe para ~330 px e a letra caía para 7-8 px. Os textos sobem até
         ficarem com ~10,5 px na tela (no PC, k = 1: nada muda) */
      var kTxt = 1;
      try {
        var largSvg = gCotas.ownerSVGElement.getBoundingClientRect().width;
        if (largSvg > 0) kTxt = Math.max(1, Math.min(1.45, 10.5 / (9.5 * largSvg / 400)));
      } catch (e) { kTxt = 1; }
      var kArea = Math.min(kTxt, 1.25);   // a caixa da área cresce menos: maior que isso cobria o canto do lote
      (base.testadas || []).forEach(function (t) {
        if (!t.rua) return;
        var meio = pontoMedioArestas(base.contorno, t.indices_arestas, n);
        var p0 = base.contorno[t.indices_arestas[0]];
        var p1 = base.contorno[(t.indices_arestas[t.indices_arestas.length - 1] + 1) % n];
        var normal = normalSaida(p0, p1);
        var ancora = tr.pt(meio[0], meio[1]);
        var dirFora = [normal[0] * tr.esc, -normal[1] * tr.esc];
        var alvoVia = pontoNaDirecao(ancora, dirFora, 22);
        var nomeVia = svgEl("text", {
          x: alvoVia[0], y: alvoVia[1], "text-anchor": "middle",
          "font-family": "IBM Plex Mono, monospace", "font-size": String(9.5 * kTxt), "font-weight": "600",
          fill: "#14202C", stroke: "#FBF8F0", "stroke-width": "3", "paint-order": "stroke",
        });
        nomeVia.textContent = (t.classificacao ? _rotuloClasseVia(t.classificacao) + " · " : "") + t.rua;
        gCotas.appendChild(nomeVia);
        nomesVia.push(nomeVia);
      });

      /* área: caixa de destaque grande, posição fixa (canto sup. esquerdo,
         como na imagem de referência) */
      var gArea = svgEl("g", { class: "area-caixa", transform: "translate(16 " + (topo + 12) + ")" + (kArea > 1 ? " scale(" + kArea.toFixed(3) + ")" : "") });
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
      val.textContent = fmtBR(base.area_total) + " m²";
      gArea.appendChild(rot); gArea.appendChild(val);
      gCotas.appendChild(gArea);

      /* o nome da via de cima podia ficar POR BAIXO da caixa "ÁREA DO LOTE" (visto
         no celular: "Via Arterial · RUA CLAUDIO MANOEL" cortado pela caixa). Se um
         nome colide com a caixa, desliza para a direita da caixa; se não couber na
         largura do desenho, desce para baixo dela. */
      try {
        var svgDes = gCotas.ownerSVGElement, vb = svgDes && svgDes.viewBox && svgDes.viewBox.baseVal;
        var cx1 = 12, cy1 = topo + 8, cx2 = 16 + 112 * kArea + 4, cy2 = topo + 12 + 42 * kArea + 4;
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

      if (!d) return;
      var elH = $("est-h-out");
      if (elH) elH.textContent = fmtBR(H, 1) + " m";
      var calcTxt;
      if (H < 8) calcTxt = "H < 8,0 m → afast. lateral/fundos mín. 1,50 m (t.4)";
      else if (H <= 12) calcTxt = "8,0 ≤ H ≤ 12,0 m → afast. 2,30 m (t.4)";
      else calcTxt = "2,3 + (" + fmtBR(H, 1) + " − 12) ÷ B(" + est.fator_b + ") = " + fmtBR(d.lateral_m, 2) + " m · B=" + est.fator_b;
      if (est.lat_piso && d.lateral_m <= est.lat_piso) calcTxt = est.lat_aviso;
      $("est-lat-calc").textContent = calcTxt;

      /* Afastamento Lateral fora do desenho de novo (ficava atrapalhando
         o desenho) — destaque abaixo da caixinha de altura pretendida. */
      var elDestaque = $("est-lat-destaque");
      if (elDestaque) elDestaque.textContent = fmtBR(d.lateral_m, 2);
      var elAlt = $("af-altura"), dica = $("area-dica");
      if (elAlt) elAlt.textContent = fmtBR(H, 1) + " m";
      if (dica) dica.textContent = "nesta altura, já com afastamentos, TP e TO";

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

    renderizar(null);

    var elDesenho = document.querySelector(".estudo-desenho");
    function marcarCarregando(ligado) {
      if (elDesenho) elDesenho.classList.toggle("desenho-carregando", ligado);
      var quadro = document.querySelector(".painel-afast");
      if (quadro) quadro.classList.toggle("calculando-afast", ligado);
    }

    /* link do DXF: o arquivo é gerado pra UMA altura, então o href acompanha o controle */
    var linkDxf = document.getElementById("baixar-dxf");
    var linkDxfMapa = document.getElementById("baixar-dxf-mapa");
    function atualizarLinkDxf(H) {
      [linkDxf, linkDxfMapa].forEach(function (a) {
        if (!a) return;
        var p = "lat=" + encodeURIComponent(est.lat) + "&lon=" + encodeURIComponent(est.lon) +
                "&altura=" + encodeURIComponent(H);
        var ind = a.getAttribute("data-indice");
        if (ind) p += "&indice=" + encodeURIComponent(ind);
        a.href = "/consulta/dxf?" + p;
      });
    }

    var btn = $("btn-estudo"), aviso = $("ativar-aviso");
    var fetchTimer = null, pedido = 0, alturaMaximaConhecida = null;

    function pedirAltura(H, aoReceber) {
      var meu = ++pedido;
      marcarCarregando(true);
      var corte = window.AbortController ? new AbortController() : null;   /* sem isto, "calculando" ficava para sempre */
      var prazo = corte && setTimeout(function () { corte.abort(); }, 60000);
      fetch("/consulta/estudo", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: corte ? corte.signal : undefined,
        body: JSON.stringify({ lat: est.lat, lon: est.lon, altura: H, altura_maxima: alturaMaximaConhecida }),
      }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
        clearTimeout(prazo);
        if (meu !== pedido) return;     /* resposta antiga: já há um pedido mais novo */
        marcarCarregando(false);
        aoReceber(d);
      }).catch(function () {
        clearTimeout(prazo);
        if (meu !== pedido) return;
        marcarCarregando(false);
        avisar("Não conseguimos calcular agora. O servidor pode estar acordando; tente de novo em instantes.");
        if (!carregado) desativar();
      });
    }
    function avisar(txt) {
      if (!aviso) return;
      aviso.textContent = txt || "";
      aviso.hidden = !txt;
    }

    /* TETO DO CONTROLE = o menor entre a altura em que a área construtiva zera
       e a altura liberada pelo CINDACTA */
    function aplicarTeto(tetoGeo) {
      var tetoCindacta = typeof est.cindacta_max_m === "number" ? est.cindacta_max_m : null;
      var teto = (tetoCindacta !== null && tetoCindacta > 0) ? Math.min(tetoGeo, tetoCindacta) : tetoGeo;
      if (teto > 0) {
        inH.max = teto;
        if (parseFloat(inH.value) > teto) inH.value = teto;
      }
      var txt = "máx. " + fmtBR(teto, 1) + " m — a partir daí os afastamentos consomem o lote";
      if (tetoCindacta !== null && tetoCindacta > 0 && tetoCindacta < tetoGeo) {
        txt = "máx. " + fmtBR(teto, 1) + " m — limite do " + (est.teto_nome || "CINDACTA") + " (a geometria do lote comportaria " + fmtBR(tetoGeo, 1) + " m)";
      } else if (tetoCindacta !== null && tetoCindacta > 0) {
        txt += " (o " + (est.teto_nome || "CINDACTA") + " permitiria " + fmtBR(tetoCindacta, 1) + " m)";
      }
      $("est-h-max").textContent = txt;
    }

    function mostrarAtivo(liga) {
      ativo = liga;
      $("revela-controle").classList.toggle("aberta", liga);
      var quadro = document.querySelector(".painel-afast");
      if (quadro) quadro.classList.toggle("desligado", !liga);
      if (!liga && $("est-lat-destaque")) {   /* desligado: volta aos 9 m de partida */
        $("est-lat-destaque").textContent = "2,30";
        $("af-altura").textContent = "9,0 m";
        $("est-area-max").textContent = "—";
        $("area-dica").textContent = "";
      }
      if (btn) {
        btn.classList.remove("calculando");
        btn.setAttribute("aria-pressed", String(liga));
      }
    }
    function desativar() {
      pedido++;
      marcarCarregando(false);
      mostrarAtivo(false);
      renderizar(null);
    }
    function ativar() {
      avisar("");
      if (carregado) {
        mostrarAtivo(true);
        renderizar(ultimo, ultimo.altura_usada);
        return;
      }
      if (btn) btn.classList.add("calculando");
      var alturaIni = parseFloat(inH.value);
      if (est.cindacta_max_m > 0) alturaIni = Math.min(alturaIni, est.cindacta_max_m);
      pedirAltura(alturaIni, function (d) {
        if (d.sem_afastamentos) { desativar(); avisar(d.sem_afastamentos); return; }
        carregado = true;
        alturaMaximaConhecida = d.altura_maxima;
        ultimo = d;
        aplicarTeto(d.altura_maxima);
        inH.value = d.altura_usada;
        atualizarLinkDxf(d.altura_usada);
        mostrarAtivo(true);
        renderizar(d, d.altura_usada);
      });
    }
    if (btn) btn.addEventListener("click", function () {
      if (ativo) { desativar(); return; }
      ga("estudo_beta_aberto");
      ativar();
    });
    if (camExist) camExist.addEventListener("change", function () {
      renderizar(ativo ? ultimo : null, ativo ? ultimo.altura_usada : undefined);
    });
    if (inH) inH.addEventListener("input", function () {
      var H = parseFloat(inH.value);
      $("est-h-out").textContent = fmtBR(H, 1) + " m";
      atualizarLinkDxf(H);
      marcarCarregando(true);
      clearTimeout(fetchTimer);
      fetchTimer = setTimeout(function () {
        pedirAltura(H, function (d) {
          if (d.sem_afastamentos || !ativo) return;
          ultimo = d;
          renderizar(d, H);
        });
      }, 130);
    });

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
    /* gabReplace = replaceState original: trocar a barra não vira page_view no GA4 (ver base.html) */
    try { (window.gabReplace || history.replaceState.bind(history))(null, "", permalink + location.hash)   /* mantém a aba (#estudar, #levar) */; } catch (e) {}
    if (navigator.share && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) btnLink.textContent = "Compartilhar esta ficha";
    btnLink.addEventListener("click", function () {
      var url = location.origin + permalink;
      var copiado = function () {
        btnLink.textContent = "Link copiado ✓";
        setTimeout(function () { btnLink.textContent = "Copiar link desta ficha"; }, 2200);
      };
      // no toque, a folha de compartilhar do sistema (WhatsApp, e-mail...); no PC, copiar
      var toque = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
      if (toque && navigator.share) {
        navigator.share({ title: document.title, url: url }).then(function () { ga("link_compartilhado"); }, function (e) {
          if (e && e.name === "AbortError") return;
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(copiado, function () {});
        });
        return;
      }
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
      endereco: "",   // sem dica no modo endereço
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
        dicaBusca.hidden = !DICAS[modo];
      });
    });
  }

  /* ---------- 6c. Estado de carregamento no submit da busca ----------
     O POST recarrega a página; o esqueleto fica visível na página atual
     enquanto o servidor responde (essencial no cold-start do Render). */
  var formBusca = document.getElementById("form-busca");
  var avisoBusca = document.getElementById("carregando-overlay");
  if (formBusca && avisoBusca) {
    formBusca.addEventListener("submit", function (e) {
      var modo = document.getElementById("campo-modo").value;
      var campo = modo === "indice"
        ? document.getElementById("campo-indice")
        : document.getElementById("campo-endereco");
      if (!campo || !campo.value.trim()) return;  // deixa o navegador validar vazio
      var btn = formBusca.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Consultando…"; }
      // chegada.js: a tela se cobre com o mapa de BH que vai descendo (a busca padrão do site, igual à da home)
      if (window.GabaritoChegada && window.GabaritoChegada.comecar()) return;
      // sem a chegada: o mesmo popup da home, por cima de tudo (a ficha e o mapa antigos ficam borrados embaixo, sem mexer no layout)
      avisoBusca.hidden = false;
      avisoBusca.setAttribute("aria-hidden", "false");
      var avisoMsg = avisoBusca.querySelector("p");
      if (avisoMsg) setTimeout(function () {
        if (!avisoBusca.hidden) avisoMsg.textContent = "O servidor estava dormindo e está acordando. A primeira busca do dia pode levar até 1 minuto.";
      }, 8000);
    });
    // voltar pelo histórico traz a página do cache com o aviso ligado: desliga
    window.addEventListener("pageshow", function (ev) {
      if (!ev.persisted) return;
      avisoBusca.hidden = true;
      avisoBusca.setAttribute("aria-hidden", "true");
      var btn = formBusca.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = false; btn.textContent = "Consultar"; }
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
    var fcNaTela = vigiaTela(fcEl);
    function proximo() { if (fcNaTela()) irPara((fcIdx + 1) % fcDados.length, false); }
    function reiniciarCiclo() {
      if (fcTimer) clearInterval(fcTimer);
      /* o ciclo roda mesmo com "reduzir movimento" (é troca de conteúdo,
         não animação) — só a transição de fade é que se desliga, igual
         padrão já usado no mapa vivo do hero */
      fcTimer = setInterval(proximo, 4200);
    }

    /* o quadro fica com a altura do texto mais alto: a troca automática não empurra mais o resto da página */
    var larguraMedida = 0;
    function igualar() {
      if (fcFoco.clientWidth === larguraMedida) return;
      larguraMedida = fcFoco.clientWidth;
      fcFoco.style.minHeight = "";
      var alta = 0;
      fcDados.forEach(function (d) { fcTitulo.textContent = d.t; fcTexto.textContent = d.d; alta = Math.max(alta, fcFoco.offsetHeight); });
      fcFoco.style.minHeight = alta + "px";
      aplicar();
    }
    aplicar();
    igualar();
    window.addEventListener("resize", igualar);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { larguraMedida = 0; igualar(); });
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

    var campoNaTela = vigiaTela(campo, "50px");
    function tique() {
      if (!campoNaTela()) { setTimeout(tique, 400); return; }   // fora da tela: espera sem mexer no campo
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
    var janelaRelato = null;
    function fecharRelato(peloHistorico) {
      if (modalRelato.hidden) return;
      if (janelaRelato && window.GabaritoJanela && peloHistorico !== true) window.GabaritoJanela.fechou(janelaRelato);
      janelaRelato = null;
      modalRelato.hidden = true;
      relatoStatus.hidden = true;
      relatoEnviar.disabled = false;
      relatoEnviar.textContent = "Enviar";
    }

    btnAbrirRelato.addEventListener("click", function () {
      if (!modalRelato.hidden) return;
      modalRelato.hidden = false;
      modalRelato.scrollTop = 0;
      // a página atrás não rola e o "voltar" do celular fecha a janela
      if (window.GabaritoJanela) janelaRelato = window.GabaritoJanela.abrir(function () { fecharRelato(true); });
      // no toque, sem foco automático: o teclado subiria por cima da explicação antes de a pessoa ler
      if (!window.matchMedia("(pointer: coarse)").matches) relatoMsg.focus();
    });
    modalRelato.querySelectorAll("[data-fechar-relato]").forEach(function (el) {
      el.addEventListener("click", function () { fecharRelato(); });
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
  /* A janela segue o mesmo modelo do "Baixar entorno 3D" (classes exportar-*): duas colunas, chaves de liga/desliga
     por camada, e o arquivo sai só com o que foi marcado (?camadas= no /consulta/dxf). */
  var CAMADAS_CAD = [
    ["LOTE", "Lote (contorno)", "contorno oficial, do Cadastro Técnico da Prefeitura", false],
    ["ENVELOPE", "Envelope construtivo", "área onde dá para construir depois dos afastamentos, na altura do estudo", true],
    ["PROJECAO_MAXIMA", "Projeção máxima", "limitada pela taxa de ocupação e pela taxa de permeabilidade", true],
    ["TAXA_PERMEAVEL", "Faixa permeável", "o que precisa ficar permeável, quando a ficha calcula", true],
    ["EDIFICACAO_2015", "Construções existentes", "levantamento aéreo da Prefeitura de 2015, quando há", false],
    ["INFO", "Textos de referência", "lote, áreas, data e avisos dentro do desenho", false]
  ];
  function abrirPopupCad(a) {
    var fundo = document.getElementById("popup-cad");
    var soContorno = a.hasAttribute("data-so-contorno");
    var onde = a.id === "baixar-dxf-mapa" ? "mapa" : "estudo";
    var m = /[?&]altura=([0-9.]+)/.exec(a.href), alt = m ? String(parseFloat(m[1])).replace(".", ",") + " m" : "";
    if (fundo) fundo.remove();
    fundo = document.createElement("div");
    fundo.className = "exportar-fundo"; fundo.id = "popup-cad"; fundo.hidden = true;
    var chaves = CAMADAS_CAD.map(function (c) {
      var off = soContorno && c[3];
      // no celular não há estudo para escolher a altura: o arquivo sai na altura de partida (9 m), e a frase diz isso
      var desc = estudoSoPC
        ? c[2].replace("na altura do estudo", "para " + (alt || "9 m") + " de altura (outra altura: no estudo interativo, no computador)")
        : c[2].replace("na altura do estudo", alt ? "na altura do estudo (" + alt + ")" : "na altura do estudo");
      return '<label class="exportar-chave' + (off ? ' exportar-off' : '') + '"><input type="checkbox" data-c="' + c[0] + '"' +
        (off ? ' disabled' : ' checked') + '><span>' + c[1] + (off ? ' <em>indisponível neste lote</em>' : '') +
        '<em style="display:block;margin:0">' + desc + '</em></span></label>';
    }).join("");
    fundo.innerHTML =
      '<div class="exportar-painel exportar-largo" role="dialog" aria-modal="true" aria-label="Baixar para o CAD">' +
      '<div class="exportar-topo"><strong>Baixar para o CAD (.dxf)</strong><button type="button" class="exportar-fechar" aria-label="Fechar">×</button></div>' +
      '<div class="exportar-grade"><div><fieldset><legend>O que baixar</legend>' + chaves + '</fieldset></div><div>' +
      '<fieldset><legend>Formato</legend><p class="exportar-nota">DXF, para AutoCAD, Revit, SketchUp, ArchiCAD ou qualquer programa de CAD. Cada item marcado vira uma camada (layer) própria: dá para ligar, desligar e recolorir.</p></fieldset>' +
      '<fieldset><legend>Coordenadas</legend><p class="exportar-nota">UTM real (SIRGAS 2000 / 23S), o mesmo sistema das plantas da Prefeitura. O desenho entra na posição certa sobre um levantamento topográfico, sem girar nada.</p></fieldset>' +
      (soContorno ? '<p class="exportar-aviso">Para este lote não foi possível calcular o envelope construtivo com segurança, então o arquivo leva só o contorno oficial (e as construções existentes, quando houver).</p>' : '') +
      '</div></div>' +
      '<p class="exportar-cred">É um estudo preliminar: não substitui o projeto nem a consulta oficial à Prefeitura.</p>' +
      '<div class="exportar-rodape">' +
      '<p class="exportar-tam" data-tam aria-live="polite"></p>' +
      '<button type="button" class="exportar-baixar">Baixar arquivo .dxf</button><p class="exportar-erro" role="alert" hidden></p></div></div>';
    document.body.appendChild(fundo);
    var botao = fundo.querySelector(".exportar-baixar"), tam = fundo.querySelector("[data-tam]"), erroCad = fundo.querySelector(".exportar-erro");
    var gerando = false, pronto = null, nomeArq = "gabarito_lote.dxf";
    function marcadas() {
      return Array.prototype.filter.call(fundo.querySelectorAll("input[data-c]"), function (c) { return c.checked; })
        .map(function (c) { return c.getAttribute("data-c"); });
    }
    function atualizar() {
      if (gerando) return;
      pronto = null;   // mudou a escolha: o arquivo já baixado não vale mais
      erroCad.hidden = true;
      botao.textContent = "Baixar arquivo .dxf";
      var n = marcadas().length;
      botao.disabled = !n;
      /* medido em um lote real: o arquivo completo tem 35 KB e cada camada pesa de 0,2 a 1,8 KB, então quase não muda com a escolha */
      tam.textContent = n ? "Arquivo pequeno: cerca de 35 KB (" + n + (n === 1 ? " camada)" : " camadas)") : "Escolha ao menos um item.";
    }
    var janela = null, fechado = false;
    function fechar(peloHistorico) {
      if (fechado) return;
      fechado = true;
      if (janela && window.GabaritoJanela && peloHistorico !== true) window.GabaritoJanela.fechou(janela);
      fundo.classList.remove("aberto");
      document.removeEventListener("keydown", tecla);
      setTimeout(function () { fundo.remove(); }, 260);
    }
    function tecla(e) { if (e.key === "Escape") fechar(); }
    fundo.addEventListener("change", atualizar);
    fundo.addEventListener("click", function (e) { if (e.target === fundo) fechar(); });
    fundo.querySelector(".exportar-fechar").addEventListener("click", function () { fechar(); });
    document.addEventListener("keydown", tecla);
    // a página atrás não rola e o "voltar" do celular fecha a janela
    if (window.GabaritoJanela) janela = window.GabaritoJanela.abrir(function () { fechar(true); });
    /* o arquivo vem por fetch: a janela fica aberta dizendo o que está acontecendo (o servidor grátis pode levar ~1 min
       para acordar), o erro aparece em português e a entrega é a mesma do 3D (GabaritoEntregar: no iPhone, Salvar em Arquivos) */
    function entregarCad() {
      return window.GabaritoEntregar(pronto, nomeArq).then(function (como) {
        if (como === "cancelado" || como === "precisa-toque") {
          botao.disabled = false; botao.textContent = "Salvar o arquivo";
          tam.textContent = "Arquivo pronto. Toque em Salvar o arquivo.";
          return;
        }
        botao.textContent = "Pronto ✓";
        tam.textContent = como === "compartilhado" ? "Arquivo entregue." : "Arquivo baixado: fica em Downloads (no celular, em Arquivos ou Downloads) e abre no programa de CAD do computador.";
        setTimeout(fechar, como === "compartilhado" ? 900 : 2600);
      });
    }
    botao.addEventListener("click", function () {
      if (gerando) return;
      if (pronto) { entregarCad(); return; }
      var lista = marcadas(); if (!lista.length) return;
      var url = a.href + (a.href.indexOf("?") < 0 ? "?" : "&") + "camadas=" + lista.join(",");
      gerando = true; erroCad.hidden = true;
      botao.disabled = true; botao.textContent = "Gerando o arquivo…";
      tam.textContent = "Gerando o arquivo… pode levar até 1 min se o servidor estiver acordando.";
      ga("baixou_dxf", { onde: onde, camadas: lista.length });
      fetch(url, { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) { var e = new Error("http " + r.status); e.status = r.status; throw e; }
        var m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(r.headers.get("Content-Disposition") || "");
        if (m) nomeArq = decodeURIComponent(m[1]);
        return r.blob();
      }).then(function (b) {
        gerando = false;
        pronto = new Blob([b], { type: "application/octet-stream" });
        return entregarCad();
      }).catch(function (e) {
        gerando = false;
        var s = e && e.status;
        erroCad.textContent = s === 429 ? "Muitos pedidos seguidos. Espere um minuto e tente de novo."
          : s === 422 ? "Este lote não tem desenho para exportar (não foi identificado no cadastro)."
          : s === 400 ? "Escolha ao menos um item."
          : "Não consegui gerar o arquivo agora (o servidor pode estar acordando). Tente de novo em instantes.";
        erroCad.hidden = false;
        botao.disabled = false; botao.textContent = "Tentar de novo";
        tam.textContent = "";
      });
    });
    atualizar();
    fundo.hidden = false;
    requestAnimationFrame(function () { fundo.classList.add("aberto"); });
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("#baixar-dxf-mapa, #baixar-dxf") : null;
    if (a) { e.preventDefault(); abrirPopupCad(a); return; }
    /* "CAD" da linha do celular: o mesmo botão que no computador fica sobre o mapa */
    if (e.target.closest && e.target.closest("[data-abre-cad]")) {
      var alvo = document.getElementById("baixar-dxf-mapa") || document.getElementById("baixar-dxf");
      if (alvo) alvo.click();
    }
  });

  /* "Entorno 3D" fora do mapa acende quando mapa-exportar.js carrega (logo que o meta.json dos prédios chega, ligue ou não
     a vista 3D). Se nem isso acontecer (economia de dados, aparelho fraco, falha), o botão apagado sai de cena em vez de
     ficar morto; se acender depois, volta. */
  window.addEventListener("load", function () {
    setTimeout(function () {
      document.querySelectorAll("[data-abre-3d]:disabled").forEach(function (b) { b.classList.add("sem-3d"); });
    }, 30000);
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

/* Cartão do Campus Mobile (home): a divisa entre o texto e as logos fica na MESMA linha vertical da borda esquerda do mapa de BH
   (o mapa muda de largura com a altura da janela, então a medida sai do navegador). Só quando a home tem duas colunas (> 900 px). */
(function () {
  var card = document.querySelector(".confianca-card"), mapa = document.querySelector(".hero .prancha-hero");
  if (!card || !mapa) return;
  var espera = 0;
  function alinhar() {
    cancelAnimationFrame(espera);
    espera = requestAnimationFrame(function () {
      if (window.innerWidth <= 900) { card.style.removeProperty("--logos-w"); return; }
      var c = card.getBoundingClientRect(), m = mapa.getBoundingClientRect();
      if (m.width > 0 && m.left > c.left + 200) card.style.setProperty("--logos-w", Math.round((c.right - m.left - (parseFloat(getComputedStyle(card).borderRightWidth) || 0)) * 10) / 10 + "px");
    });
  }
  alinhar();
  window.addEventListener("resize", alinhar);
  window.addEventListener("load", alinhar);
  if (window.ResizeObserver) new ResizeObserver(alinhar).observe(mapa);
})();

/* links externos com dado do lote (SIATU): abertos por botão, para a medição de "clique de saída" do GA4 não levar o endereço */
document.addEventListener("click", function (e) {
  var b = e.target.closest && e.target.closest("[data-abrir]");
  var u = b && b.getAttribute("data-abrir");
  if (u && /^https?:\/\//i.test(u)) window.open(u, "_blank", "noopener");
});
