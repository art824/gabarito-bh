/* Estudo de sol e sombra do lote consultado. Desenhado em WebGL2 aqui no navegador (0 MB no servidor), com os mesmos
   prédios, terreno e ruas do entorno 3D (mapa-exportar.js entrega a cena). Carregado só quando a pessoa abre o estudo.
   Eixos: x = leste, y = norte da grade UTM, z = altura. Horário de Brasília (UTC-3, sem horário de verão desde 2019). */
(function () {
  "use strict";
  var RAD = Math.PI / 180;

  /* ---------- posição do sol (algoritmo simplificado da NOAA; erro bem menor que 1 grau) ---------- */
  function sol(ano, mes, dia, minutos, lat, lon) {
    var t = Date.UTC(ano, mes - 1, dia, 0, 0, 0) + (minutos + 180) * 60000;
    var d = t / 86400000 + 2440587.5 - 2451545.0;
    var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var H = (gmst * 15 + lon) * RAD - ra, f = lat * RAD;
    var alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(H));
    return { alt: alt / RAD, az: (az / RAD + 360) % 360 };
  }
  /* norte da grade UTM x norte verdadeiro (meridiano central 45 O): em BH dá ~0,4 grau */
  function convergencia(lat, lon) { return Math.atan(Math.tan((lon + 45) * RAD) * Math.sin(lat * RAD)) / RAD; }
  function vetorSol(alt, azGrade) { return [Math.cos(alt * RAD) * Math.sin(azGrade * RAD), Math.cos(alt * RAD) * Math.cos(azGrade * RAD), Math.sin(alt * RAD)]; }

  /* ---------- horas de sol no chão: um raio por ponto e por instante contra os prédios (paredes e topo) ---------- */
  function dentro(px, py, anel) {
    var c = false;
    for (var i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      var a = anel[i], b = anel[j];
      if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function tapado(p, dir, blocos) {
    var h = Math.hypot(dir[0], dir[1]);
    if (h < 1e-6) return false;
    var ux = dir[0] / h, uy = dir[1] / h, sobe = dir[2] / h;
    for (var k = 0; k < blocos.length; k++) {
      var b = blocos[k], alturaNec = b.topo - p[2];
      if (alturaNec <= 0) continue;
      var rx = b.cx - p[0], ry = b.cy - p[1], ao = rx * ux + ry * uy;            // distância ao longo do raio
      if (ao < -b.r || ao - b.r > alturaNec / sobe || Math.abs(rx * uy - ry * ux) > b.r) continue;
      var an = b.anel;
      for (var i = 0, j = an.length - 1; i < an.length; j = i++) {
        var ax = an[j][0] - p[0], ay = an[j][1] - p[1], ex = an[i][0] - an[j][0], ey = an[i][1] - an[j][1];
        var den = ux * ey - uy * ex;
        if (Math.abs(den) < 1e-9) continue;
        var s = (ax * ey - ay * ex) / den, t = (ax * uy - ay * ux) / den;
        if (s > 0.05 && t >= 0 && t <= 1 && s * sobe < alturaNec) return true;
      }
    }
    return false;
  }
  var nucleo = { sol: sol, convergencia: convergencia, vetorSol: vetorSol, dentro: dentro, tapado: tapado };
  if (typeof module !== "undefined" && module.exports) { module.exports = nucleo; return; }

  /* ---------- matrizes (colunas) ---------- */
  function mult(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var l = 0; l < 4; l++) o[c * 4 + l] = a[l] * b[c * 4] + a[4 + l] * b[c * 4 + 1] + a[8 + l] * b[c * 4 + 2] + a[12 + l] * b[c * 4 + 3];
    return o;
  }
  /* projeção paralela olhando o alvo a partir da direção dir: meiaL x meiaA metros, profundidade fundo */
  function paralela(alvo, dir, meiaL, meiaA, fundo) {
    var z = dir, up = Math.abs(z[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
    var x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]], n = Math.hypot(x[0], x[1], x[2]);
    x = [x[0] / n, x[1] / n, x[2] / n];
    var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    function p(a) { return a[0] * alvo[0] + a[1] * alvo[1] + a[2] * alvo[2]; }
    var v = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -p(x), -p(y), -p(z), 1]);
    var pr = new Float32Array([1 / meiaL, 0, 0, 0, 0, 1 / meiaA, 0, 0, 0, 0, -1 / fundo, 0, 0, 0, 0, 1]);
    return { m: mult(pr, v), x: x, y: y };
  }

  var VS = "#version 300 es\nin vec3 p; uniform mat4 cam, luz; out vec3 vp; out vec4 vl; void main(){ vp = p; vl = luz * vec4(p,1.0); gl_Position = cam * vec4(p,1.0); }";
  var FS = "#version 300 es\nprecision highp float; precision highp sampler2DShadow; in vec3 vp; in vec4 vl; uniform vec3 cor, dirSol; uniform float opaco, dia, chapado; uniform sampler2DShadow mapa; out vec4 o;\n" +
    "void main(){ if (chapado > 0.5) { o = vec4(cor * opaco, opaco); return; }\n" +
    " vec3 n = normalize(cross(dFdx(vp), dFdy(vp))); float inc = dot(n, dirSol); float nl = abs(inc);\n" +
    " vec3 q = vl.xyz / vl.w * 0.5 + 0.5; float luz = 0.0; float t = 1.0 / float(textureSize(mapa, 0).x);\n" +
    " float vies = 0.00025 + 0.0009 * (1.0 - nl);\n" +
    " for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) luz += texture(mapa, vec3(q.xy + vec2(i, j) * t, q.z - vies)); luz /= 9.0;\n" +
    " if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) luz = 1.0;\n" +
    " float direta = dia * luz * clamp(0.35 + 0.65 * nl, 0.0, 1.0);\n" +
    " vec3 c = cor * (0.50 + 0.08 * abs(n.z) + 0.02 * abs(n.x)) * vec3(0.93, 0.97, 1.08) + cor * direta * vec3(0.55, 0.50, 0.40);\n" +
    " o = vec4(min(c, vec3(1.0)) * opaco, opaco); }";
  var VSS = "#version 300 es\nin vec3 p; uniform mat4 luz; void main(){ gl_Position = luz * vec4(p,1.0); }";
  var FSS = "#version 300 es\nprecision highp float; void main(){}";

  var COR = { terreno: [0.87, 0.84, 0.78], ruas: [0.36, 0.36, 0.37], entorno: [0.83, 0.81, 0.77], doLote: [0.80, 0.40, 0.29], lote: [0.95, 0.72, 0.40], borda: [0.69, 0.19, 0.12], volume: [0.88, 0.55, 0.30], fundo: [0.955, 0.94, 0.90] };
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  function hora(m) { return dois(Math.floor(m / 60)) + "h" + dois(Math.round(m % 60)); }
  function corHoras(f) {   // 0 = sem sol (azul escuro) até 1 = sol o dia todo (amarelo)
    var p = [[0.17, 0.20, 0.38], [0.33, 0.35, 0.60], [0.75, 0.45, 0.45], [0.94, 0.66, 0.28], [0.99, 0.88, 0.42]], x = Math.max(0, Math.min(0.9999, f)) * 4, i = Math.floor(x), k = x - i;
    return [0, 1, 2].map(function (c) { return p[i][c] * (1 - k) + p[i + 1][c] * k; });
  }

  var raizEl = null;
  function abrir(ctx) {   // ctx: { cena(raio) -> Promise, centro:[lon,lat], lote (GeoJSON), utm, endereco }
    if (raizEl) return;
    var lon = ctx.centro[0], lat = ctx.centro[1], conv = convergencia(lat, lon);
    var hoje = new Date(Date.now() - 3 * 3600000);
    var est = { ano: hoje.getUTCFullYear(), mes: hoje.getUTCMonth() + 1, dia: hoje.getUTCDate(), min: 9 * 60, opaco: 1, raio: 300, doLote: true, terreno: true, sombraViz: true, volume: 0, horas: false, az: 35, el: 42, zoom: 1, alvo: [0, 0, 0], tocando: false };

    var raiz = raizEl = document.createElement("div");
    raiz.className = "sol-fundo"; raiz.setAttribute("role", "dialog"); raiz.setAttribute("aria-modal", "true"); raiz.setAttribute("aria-label", "Estudo de sol e sombra");
    function faixa(k, rot, min, max, passo, val) { return '<label class="sol-faixa"><span>' + rot + ' <output data-o="' + k + '"></output></span><input type="range" data-k="' + k + '" min="' + min + '" max="' + max + '" step="' + passo + '" value="' + val + '"></label>'; }
    function chave(k, rot, on) { return '<label class="exportar-chave"><input type="checkbox" data-c="' + k + '"' + (on ? " checked" : "") + '><span>' + rot + '</span></label>'; }
    raiz.innerHTML =
      '<div class="sol-topo"><strong>Sol e sombra</strong><span class="mono sol-end"></span><button type="button" class="exportar-fechar" data-fechar aria-label="Fechar">×</button></div>' +
      '<div class="sol-corpo"><div class="sol-palco"><canvas class="sol-tela" tabindex="0" aria-label="Modelo 3D do entorno com as sombras. Arraste para girar."></canvas>' +
      '<p class="sol-carregando mono" data-carregando>Montando o entorno em 3D…</p>' +
      '<div class="sol-sobre mono" data-info aria-live="polite"></div>' +
      '<svg class="sol-carta" viewBox="-60 -60 120 120" aria-label="Carta solar do dia" role="img"></svg>' +
      '<div class="sol-vistas"><button type="button" data-vista="iso">Perspectiva</button><button type="button" data-vista="topo">De cima</button><button type="button" data-vista="sol">Vista do sol</button><button type="button" data-zoom="1.3" aria-label="Aproximar">+</button><button type="button" data-zoom="0.77" aria-label="Afastar">−</button></div>' +
      '<div class="sol-legenda mono" data-legenda hidden></div></div>' +
      '<div class="sol-painel">' +
      '<fieldset><legend>Hora</legend>' + faixa("min", "Hora do dia", 300, 1140, 5, est.min) + '<button type="button" class="sol-btn" data-tocar>▶ Passar o dia</button></fieldset>' +
      '<fieldset><legend>Dia</legend><div class="exportar-seg sol-datas"><button type="button" data-d="hoje" class="on">Hoje</button><button type="button" data-d="6-21">21 jun</button><button type="button" data-d="3-21">21 mar</button><button type="button" data-d="12-21">21 dez</button></div>' +
      '<input type="date" data-data class="sol-data" aria-label="Escolher outra data"></fieldset>' +
      '<fieldset><legend>Prédios ao redor</legend>' + faixa("opaco", "Opacidade", 0, 100, 5, 100) + chave("sombraViz", "Sombra dos vizinhos", true) + chave("doLote", "Construção que existe no lote", true) + chave("terreno", "Relevo do terreno", true) +
      '<div class="exportar-seg sol-raio"><button type="button" data-r="150">150 m</button><button type="button" data-r="300" class="on">300 m</button><button type="button" data-r="500">500 m</button></div></fieldset>' +
      '<fieldset><legend>Testar um volume no lote</legend>' + faixa("volume", "Altura", 0, 90, 3, 0) + '<p class="sol-nota">Ocupa o lote inteiro, sem recuos. É um teste de sombra, não é o que a lei permite.</p></fieldset>' +
      '<fieldset><legend>Horas de sol no chão</legend><button type="button" class="sol-btn" data-horas>Calcular para este dia</button><p class="sol-nota" data-horas-res></p></fieldset>' +
      '<fieldset><legend>Baixar imagens</legend><button type="button" class="sol-btn sol-forte" data-baixar="1">Esta vista (PNG)</button><button type="button" class="sol-btn" data-baixar="dia">Prancha do dia: 9h, 12h, 15h</button><button type="button" class="sol-btn" data-baixar="ano">Prancha do ano: jun, mar, dez</button><button type="button" class="sol-btn" data-video hidden>Vídeo do dia (6h às 18h)</button></fieldset>' +
      '<p class="sol-nota">Sombras dos prédios (altura da Prefeitura, 2015; sem dado = 2 andares) e do terreno. Árvores, telhados, muros e obras depois de 2015 não entram. Prédios fora do raio não fazem sombra aqui. Não substitui estudo de insolação assinado.</p>' +
      '</div></div>';
    document.body.appendChild(raiz);
    var $ = function (s) { return raiz.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(raiz.querySelectorAll(s)); };
    $(".sol-end").textContent = ctx.endereco || "";
    var tela = $(".sol-tela"), info = $("[data-info]"), carregando = $("[data-carregando]");
    var anterior = document.activeElement, rolagem = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";

    var janela = null;
    function fechar(peloHistorico) {
      if (!raizEl) return;
      est.tocando = false; document.removeEventListener("keydown", tecla); window.removeEventListener("resize", pedir);
      if (janela && window.GabaritoJanela && !peloHistorico) window.GabaritoJanela.fechou(janela);
      var ext = gl && gl.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext();
      raiz.remove(); raizEl = null; document.documentElement.style.overflow = rolagem;
      if (anterior && anterior.focus) anterior.focus();
    }
    function tecla(e) { if (e.key === "Escape") fechar(false); }
    document.addEventListener("keydown", tecla);
    $("[data-fechar]").addEventListener("click", function () { fechar(false); });
    if (window.GabaritoJanela) janela = window.GabaritoJanela.abrir(function () { fechar(true); });
    requestAnimationFrame(function () { raiz.classList.add("aberto"); });
    $("[data-fechar]").focus();

    var gl = tela.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
    if (!gl) { carregando.textContent = "Este navegador não consegue desenhar o estudo (falta WebGL 2). Tente no Chrome, Edge, Firefox ou Safari atualizado."; return; }

    function prog(v, f) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (s) { var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); });
      gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
      var u = {}; ["cam", "luz", "cor", "dirSol", "opaco", "dia", "chapado", "mapa"].forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
      return { p: p, u: u };
    }
    var P = prog(VS, FS), S = prog(VSS, FSS);
    var LADO = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), window.matchMedia("(pointer: coarse)").matches ? 2048 : 4096);
    var tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, LADO, LADO);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    var fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    /* ---------- malhas ---------- */
    function vao(tri) {
      var a = gl.createVertexArray(), b = gl.createBuffer();
      gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
      return { a: a, b: b, n: tri.length / 3 };
    }
    function solta(m) { if (m) { gl.deleteBuffer(m.b); gl.deleteVertexArray(m.a); } }
    function triangulos(grupos, plano) {
      var t = [];
      grupos.forEach(function (g) {
        var v = g.malha.v;
        g.malha.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) { t.push(v[i][0], v[i][1], plano === undefined ? v[i][2] : plano); }); });
      });
      return t;
    }
    var M = {}, cena = null, blocos = [], aneisLote = [], chaoLote = 0, mapaHoras = null, pedido = 0, versaoCena = 0, sombraDe = "";

    function montarVolume() {
      solta(M.volume); M.volume = null; versaoCena++;
      if (!est.volume || !aneisLote.length) return;
      var m = new window.GabaritoExportar.nucleo.Malha();
      aneisLote.forEach(function (a) { m.prisma(a, est.volume, chaoLote); });
      M.volume = vao(triangulos([{ malha: m }]));
    }
    function carregar() {
      var meu = ++pedido;
      carregando.hidden = false;
      ctx.cena(est.raio).then(function (r) {
        if (meu !== pedido || !raizEl) return;
        cena = r; versaoCena++;
        cena.relevo = null;
        Object.keys(M).forEach(function (k) { solta(M[k]); }); M = {}; limparHoras();
        var por = { entorno: [], doLote: [], terreno: [], ruas: [], lote: [] };
        r.grupos.forEach(function (g) {
          por[g.camada === "PREDIOS_ENTORNO" ? "entorno" : g.camada === "PREDIO_DO_LOTE" ? "doLote" : g.camada === "TERRENO" ? "terreno" : g.camada === "RUAS" ? "ruas" : "lote"].push(g);
        });
        var comRelevo = est.terreno && por.terreno.length;
        /* sem relevo, tudo desce para o mesmo chão (z = 0) */
        if (!comRelevo) {
          var achata = function (g) { var v = g.malha.v, pe = Infinity; v.forEach(function (p) { pe = Math.min(pe, p[2]); }); return { camada: g.camada, malha: { f: g.malha.f, v: v.map(function (p) { return [p[0], p[1], g.bloco ? p[2] - pe : 0.05]; }) }, bloco: g.bloco }; };
          ["entorno", "doLote", "ruas", "lote"].forEach(function (k) { por[k] = por[k].map(achata); });
          por.terreno = [];
        }
        var R = est.raio;
        cena.relevo = por.terreno[0] || null;
        M.terreno = vao(por.terreno.length ? triangulos(por.terreno) : [-R, -R, 0, R, -R, 0, R, R, 0, -R, -R, 0, R, R, 0, -R, R, 0]);
        ["entorno", "doLote", "ruas", "lote"].forEach(function (k) { M[k] = vao(triangulos(por[k])); });
        /* contorno do lote: faixa vermelha um pouco acima do chão */
        var org = r.origem, g = ctx.lote.geometry, aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (q) { return q[0]; });
        aneisLote = aneis.map(function (a) { var l = a.map(function (p) { var u = ctx.utm(p[0], p[1]); return [u[0] - org[0], u[1] - org[1]]; }); if (l.length > 1 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]) l.pop(); return l; });
        var zs = []; por.lote.forEach(function (q) { q.malha.v.forEach(function (p) { zs.push(p[2]); }); });
        chaoLote = zs.length ? Math.min.apply(null, zs) - 0.2 : 0;
        var zTopo = zs.length ? Math.max.apply(null, zs) + 0.4 : 0.5, borda = [];
        aneisLote.forEach(function (a) {
          a.forEach(function (p, i) {
            var q = a[(i + 1) % a.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, ox = -dy / n * 0.45, oy = dx / n * 0.45;
            var z = comRelevo ? zTopo : 0.4;
            borda.push(p[0] + ox, p[1] + oy, z, p[0] - ox, p[1] - oy, z, q[0] - ox, q[1] - oy, z, p[0] + ox, p[1] + oy, z, q[0] - ox, q[1] - oy, z, q[0] + ox, q[1] + oy, z);
          });
        });
        M.borda = vao(borda);
        blocos = por.entorno.concat(por.doLote).map(function (q) {
          /* no prisma, os vértices vêm em pares (pé, topo) na ordem do anel */
          var v = q.malha.v, anel = [], cx = 0, cy = 0, rr = 0, i;
          for (i = 0; i + 1 < v.length; i += 2) anel.push([v[i][0], v[i][1]]);
          anel.forEach(function (p) { cx += p[0] / anel.length; cy += p[1] / anel.length; });
          anel.forEach(function (p) { rr = Math.max(rr, Math.hypot(p[0] - cx, p[1] - cy)); });
          return { anel: anel, cx: cx, cy: cy, r: rr, topo: v[1][2], pe: v[0][2], doLote: q.camada === "PREDIO_DO_LOTE" };
        });
        var mx = 0, my = 0, n = 0;
        aneisLote.forEach(function (a) { a.forEach(function (p) { mx += p[0]; my += p[1]; n++; }); });
        if (!cena.jaCentrou) est.alvo = [mx / n, my / n, comRelevo ? chaoLote : 0];
        montarVolume();
        carregando.hidden = true; pedir();
      }).catch(function (e) {
        if (meu !== pedido) return;
        carregando.textContent = "Não consegui montar o entorno (" + (e && e.message ? e.message : "erro") + "). Feche e tente de novo.";
      });
    }

    /* ---------- desenho ---------- */
    function dirCamera() {
      var el = est.el * RAD, az = est.az * RAD;   // az = de onde se olha, a partir do sul, para a direita
      return [-Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)];
    }
    function solAgora() { var s = sol(est.ano, est.mes, est.dia, est.min, lat, lon); s.v = vetorSol(s.alt, s.az - conv); return s; }
    function uma(m, cor, opaco, chapado) {
      if (!m || !m.n) return;
      gl.uniform3fv(P.u.cor, cor); gl.uniform1f(P.u.opaco, opaco); gl.uniform1f(P.u.chapado, chapado ? 1 : 0);
      gl.bindVertexArray(m.a); gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    function desenhar(larg, alto) {
      var s = solAgora(), R = est.raio, dirL = s.alt > 0.5 ? s.v : [0, 0, 1];
      var luz = paralela([0, 0, est.alvo[2]], dirL, R * 1.15, R * 1.15, R * 3).m;
      /* as sombras dependem do sol e da cena, não da câmera: girar e aproximar reaproveita o mapa de sombras pronto */
      var chaveS = [dirL.join(","), pedido, versaoCena, est.sombraViz, est.doLote, R].join("|");
      if (chaveS !== sombraDe) {
        sombraDe = chaveS;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, LADO, LADO);
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false);
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(S.p); gl.uniformMatrix4fv(S.u.luz, false, luz);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
        [M.terreno, est.sombraViz ? M.entorno : null, est.doLote ? M.doLote : null, M.volume].forEach(function (m) { if (m && m.n) { gl.bindVertexArray(m.a); gl.drawArrays(gl.TRIANGLES, 0, m.n); } });
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);

      }
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);

      var meiaA = R * 0.62 / est.zoom, asp = larg / alto, meiaL = meiaA * asp;
      if (asp < 1) { meiaL = R * 0.62 / est.zoom; meiaA = meiaL / asp; }
      var c = paralela(est.alvo, dirCamera(), meiaL, meiaA, R * 6);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, larg, alto);
      var noite = Math.max(0, Math.min(1, (s.alt + 4) / 10));
      var f = COR.fundo.map(function (v) { return v * (0.55 + 0.45 * noite); });
      gl.clearColor(f[0], f[1], f[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.cam, false, c.m); gl.uniformMatrix4fv(P.u.luz, false, luz);
      gl.uniform3fv(P.u.dirSol, dirL); gl.uniform1f(P.u.dia, Math.max(0, Math.min(1, s.alt / 6)));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.mapa, 0);
      var dim = 0.55 + 0.45 * noite;
      function k(cor) { return cor.map(function (v) { return v * dim; }); }
      uma(M.terreno, k(COR.terreno), 1);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
      uma(M.ruas, k(COR.ruas), 1); uma(M.lote, k(COR.lote), 1);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (mapaHoras) mapaHoras.forEach(function (h) { uma(h.m, h.cor, 1, true); });
      if (est.doLote) uma(M.doLote, k(COR.doLote), 1);
      uma(M.volume, k(COR.volume), 1);
      uma(M.borda, COR.borda, 1, true);
      if (est.opaco >= 0.999) uma(M.entorno, k(COR.entorno), 1);
      else if (est.opaco > 0.001) {                 // transparência limpa: primeiro só a profundidade, depois a face da frente
        gl.colorMask(false, false, false, false); uma(M.entorno, COR.entorno, 1); gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.EQUAL); gl.depthMask(false);
        uma(M.entorno, k(COR.entorno), est.opaco);
        gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
      return { s: s, meiaL: meiaL, x: c.x };
    }

    function carta(s) {
      var svg = $(".sol-carta");
      function pt(p) { var r = 48 * (90 - Math.max(0, p.alt)) / 90; return [(r * Math.sin(p.az * RAD)).toFixed(1), (-r * Math.cos(p.az * RAD)).toFixed(1)]; }
      function linha(mes, dia, cls) {
        var d = "", m;
        for (m = 300; m <= 1150; m += 10) { var p = sol(est.ano, mes, dia, m, lat, lon); if (p.alt < 0) continue; var q = pt(p); d += (d ? "L" : "M") + q[0] + " " + q[1]; }
        return '<path class="' + cls + '" d="' + d + '"/>';
      }
      var a = pt(s), giro = -est.az;
      svg.innerHTML = '<g transform="rotate(' + giro + ')"><circle class="fundo" r="48"/><circle class="anel" r="32"/><circle class="anel" r="16"/><path class="anel" d="M-48 0H48M0 -48V48"/>' +
        linha(6, 21, "outra") + linha(12, 21, "outra") + linha(est.mes, est.dia, "hoje") +
        (s.alt > 0 ? '<circle class="astro" cx="' + a[0] + '" cy="' + a[1] + '" r="4"/>' : "") +
        '<text y="-51" transform="rotate(0)">N</text></g>';
    }

    var fila = 0;
    function pedir() { if (!fila) fila = requestAnimationFrame(pintar); }
    function pintar() {
      fila = 0;
      if (!raizEl || !cena || gravando) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1), l = Math.max(2, Math.round(tela.clientWidth * dpr)), a = Math.max(2, Math.round(tela.clientHeight * dpr));
      if (tela.width !== l || tela.height !== a) { tela.width = l; tela.height = a; }
      var r = desenhar(l, a);
      info.textContent = dois(est.dia) + " " + MESES[est.mes - 1] + " · " + hora(est.min) + " · " + (r.s.alt > 0 ? "sol a " + Math.round(r.s.alt) + "° de altura, " + rumo(r.s.az) : "sol abaixo do horizonte");
      carta(r.s);
    }
    function rumo(az) { return ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"][Math.round(az / 45) % 8]; }

    /* ---------- horas de sol ---------- */
    function limparHoras() {
      if (mapaHoras) mapaHoras.forEach(function (h) { solta(h.m); });
      mapaHoras = null; $("[data-legenda]").hidden = true; $("[data-horas-res]").textContent = "";
      $("[data-horas]").textContent = "Calcular para este dia";
    }
    /* altura do chão em qualquer ponto, pelos mesmos triângulos do terreno desenhado (em caixas de 10 m) */
    function chaoDe(grupo) {
      var caixas = {};
      if (grupo) {
        var v = grupo.malha.v;
        grupo.malha.f.forEach(function (f) {
          for (var k = 1; k + 1 < f.length; k++) {
            var t = [v[f[0]], v[f[k]], v[f[k + 1]]];
            var xs = [t[0][0], t[1][0], t[2][0]], ys = [t[0][1], t[1][1], t[2][1]];
            for (var i = Math.floor(Math.min.apply(null, xs) / 10); i <= Math.floor(Math.max.apply(null, xs) / 10); i++)
              for (var j = Math.floor(Math.min.apply(null, ys) / 10); j <= Math.floor(Math.max.apply(null, ys) / 10); j++) (caixas[i + "_" + j] = caixas[i + "_" + j] || []).push(t);
          }
        });
      }
      return function (x, y) {
        var l = caixas[Math.floor(x / 10) + "_" + Math.floor(y / 10)] || [];
        for (var i = 0; i < l.length; i++) {
          var a = l[i][0], b = l[i][1], c = l[i][2], d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
          if (Math.abs(d) < 1e-9) continue;
          var u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, w = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
          if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) return u * a[2] + w * b[2] + (1 - u - w) * c[2];
        }
        return 0;
      };
    }
    function h1(v) { return v.toFixed(1).replace(".", ","); }
    function calcularHoras() {
      var xs = [], ys = [];
      aneisLote.forEach(function (a) { a.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); });
      var x0 = Math.min.apply(null, xs) - 25, x1 = Math.max.apply(null, xs) + 25, y0 = Math.min.apply(null, ys) - 25, y1 = Math.max.apply(null, ys) + 25;
      var passo = Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / 2500));
      var usa = blocos.filter(function (b) { return b.doLote ? est.doLote : est.sombraViz; });
      var vol = !est.volume ? [] : aneisLote.map(function (a) {
        var cx = 0, cy = 0, r = 0; a.forEach(function (p) { cx += p[0] / a.length; cy += p[1] / a.length; }); a.forEach(function (p) { r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy)); });
        return { anel: a, cx: cx, cy: cy, r: r, topo: chaoLote + est.volume };
      });
      var tempos = [], m;
      for (m = 300; m <= 1150; m += 15) { var s = sol(est.ano, est.mes, est.dia, m, lat, lon); if (s.alt > 3) tempos.push(vetorSol(s.alt, s.az - conv)); }
      var cls = 12, baldes = [], i, chao = chaoDe(cena.relevo);
      for (i = 0; i <= cls; i++) baldes.push([]);
      function coberto(lista, x, y) { return lista.some(function (b) { return Math.abs(b.cx - x) <= b.r && Math.abs(b.cy - y) <= b.r && dentro(x, y, b.anel); }); }
      var soma = 0, n = 0, antesV = 0, depoisV = 0, nv = 0, afetados = 0;
      for (var x = x0 + passo / 2; x < x1; x += passo) for (var y = y0 + passo / 2; y < y1; y += passo) {
        if (coberto(usa, x, y) || coberto(vol, x, y)) continue;
        var z = chao(x, y) + 0.5, sem = 0, com = 0;
        for (i = 0; i < tempos.length; i++) {
          if (tapado([x, y, z], tempos[i], usa)) continue;
          sem++;
          if (!vol.length || !tapado([x, y, z], tempos[i], vol)) com++;
        }
        var noLote = aneisLote.some(function (a) { return dentro(x, y, a); });
        if (noLote) { soma += com * 0.25; n++; } else if (vol.length) { antesV += sem * 0.25; depoisV += com * 0.25; nv++; if (sem - com >= 4) afetados++; }
        var h = passo * 0.5, zz = z - 0.2;
        baldes[Math.round((tempos.length ? com / tempos.length : 0) * cls)].push(x - h, y - h, zz, x + h, y - h, zz, x + h, y + h, zz, x - h, y - h, zz, x + h, y + h, zz, x - h, y + h, zz);
      }
      limparHoras();
      mapaHoras = baldes.map(function (t, k) { return { m: vao(t), cor: corHoras(k / cls) }; }).filter(function (q) { return q.m.n; });
      var total = tempos.length * 0.25, leg = $("[data-legenda]");
      est.horasDe = est.dia + "/" + est.mes; est.horasTotal = total;
      leg.innerHTML = "<span>0 h</span><i></i><span>" + String(total).replace(".", ",") + " h de sol</span>"; leg.hidden = false;
      var txt = [];
      if (n) txt.push("Chão livre do lote: em média " + h1(soma / n) + " h de sol direto neste dia, de " + String(total).replace(".", ",") + " h possíveis.");
      else txt.push(vol.length ? "O volume de teste cobre o lote; o mapa mostra o chão em volta." : "A construção cobre o lote todo: desmarque “Construção que existe no lote” para ver o chão do lote.");
      if (vol.length && nv) txt.push("Em volta (até 25 m), o volume de " + est.volume + " m baixa a média de " + h1(antesV / nv) + " para " + h1(depoisV / nv) + " h; " + Math.round(100 * afetados / nv) + "% do chão perde 1 h ou mais.");
      txt.push("Considera os prédios; não considera morros nem árvores.");
      $("[data-horas-res]").textContent = txt.join(" ");
      $("[data-horas]").textContent = "Tirar do mapa";
      pedir();
    }

    /* ---------- imagens ---------- */
    function quadro(larg, alto) { tela.width = larg; tela.height = alto; var r = desenhar(larg, alto); gl.finish(); return r; }
    function legendaQuadro(g, x, y, l, a, r) {
      var k = l / 1600;
      var texto = dois(est.dia) + " " + MESES[est.mes - 1] + " " + est.ano + "  ·  " + hora(est.min) + "  ·  " + (r.s.alt > 0 ? "altura " + Math.round(r.s.alt) + "°  azimute " + Math.round(r.s.az) + "°" : "sol abaixo do horizonte");
      g.font = "600 " + Math.round(30 * k) + "px Archivo, Arial, sans-serif"; var w = g.measureText(texto).width;
      g.fillStyle = "rgba(20,32,44,.9)"; g.fillRect(x + 20 * k, y + 20 * k, w + 36 * k, 56 * k);
      g.fillStyle = "#F7F3E8"; g.textBaseline = "middle"; g.fillText(texto, x + 38 * k, y + 49 * k);
      /* escala e norte: a projeção é paralela, então a barra vale para a imagem toda (medida no plano da vista) */
      var pxm = l / (2 * r.meiaL), m = [10, 20, 50, 100, 200].filter(function (v) { return v * pxm < l * 0.28; }).pop() || 10;
      g.fillStyle = "#14202C"; g.fillRect(x + 24 * k, y + a - 34 * k, m * pxm, 8 * k); g.fillText(m + " m", x + 24 * k, y + a - 58 * k);
      var az = est.az * RAD, cx = x + l - 70 * k, cy = y + a - 80 * k;
      var nx = -Math.sin(az), ny = -Math.cos(az) * Math.sin(est.el * RAD), nn = Math.hypot(nx, ny) || 1; nx /= nn; ny /= nn;
      g.strokeStyle = "#14202C"; g.lineWidth = 5 * k; g.beginPath(); g.moveTo(cx - nx * 32 * k, cy - ny * 32 * k); g.lineTo(cx + nx * 32 * k, cy + ny * 32 * k); g.stroke();
      g.beginPath(); g.moveTo(cx + nx * 46 * k, cy + ny * 46 * k); g.lineTo(cx + nx * 22 * k - ny * 12 * k, cy + ny * 22 * k + nx * 12 * k); g.lineTo(cx + nx * 22 * k + ny * 12 * k, cy + ny * 22 * k - nx * 12 * k); g.fill();
      g.textAlign = "center"; g.fillText("N", cx + nx * 66 * k, cy + ny * 66 * k); g.textAlign = "left";
    }
    function legendaHoras(g, x, y, l) {
      var k = l / 1600, w = 420 * k, x0 = x + l - w - 20 * k, y0 = y + 20 * k;
      g.fillStyle = "rgba(247,243,232,.94)"; g.fillRect(x0, y0, w, 74 * k);
      var gr = g.createLinearGradient(x0 + 20 * k, 0, x0 + w - 20 * k, 0);
      [0, 0.25, 0.5, 0.75, 1].forEach(function (f) { gr.addColorStop(f, "rgb(" + corHoras(f).map(function (v) { return Math.round(v * 255); }).join(",") + ")"); });
      g.fillStyle = gr; g.fillRect(x0 + 20 * k, y0 + 14 * k, w - 40 * k, 18 * k);
      g.fillStyle = "#14202C"; g.font = "600 " + Math.round(22 * k) + "px Archivo, Arial, sans-serif"; g.textBaseline = "middle";
      g.fillText("0 h", x0 + 20 * k, y0 + 52 * k); g.textAlign = "right"; g.fillText(String(est.horasTotal).replace(".", ",") + " h de sol no chão", x0 + w - 20 * k, y0 + 52 * k); g.textAlign = "left";
    }
    function baixar(tipo) {
      if (!cena || gravando) return;
      var guarda = { mes: est.mes, dia: est.dia, min: est.min };
      var datas = tipo === "ano" ? [[6, 21], [3, 21], [12, 21]] : [[est.mes, est.dia]];
      var horas = tipo === "1" ? [est.min] : [540, 720, 900];
      var ql = tipo === "1" ? 2400 : 1200, qa = tipo === "1" ? Math.round(2400 * Math.max(0.56, Math.min(1.3, tela.clientHeight / tela.clientWidth))) : 900;
      var cab = 110, pe = 90, vao_ = tipo === "1" ? 0 : 12;
      var c = document.createElement("canvas");
      c.width = horas.length * ql + (horas.length - 1) * vao_; c.height = cab + datas.length * qa + (datas.length - 1) * vao_ + pe;
      var g = c.getContext("2d");
      g.fillStyle = "#F7F3E8"; g.fillRect(0, 0, c.width, c.height);
      datas.forEach(function (d, i) {
        horas.forEach(function (h, j) {
          est.mes = d[0]; est.dia = d[1]; est.min = h;
          var guardaH = mapaHoras; if (mapaHoras && est.horasDe !== d[1] + "/" + d[0]) mapaHoras = null;
          var r = quadro(ql, qa), x = j * (ql + vao_), y = cab + i * (qa + vao_);
          g.drawImage(tela, x, y); legendaQuadro(g, x, y, ql, qa, r);
          if (mapaHoras) legendaHoras(g, x, y, ql);
          mapaHoras = guardaH;
        });
      });
      est.mes = guarda.mes; est.dia = guarda.dia; est.min = guarda.min;
      g.fillStyle = "#14202C"; g.textBaseline = "middle"; g.font = "700 44px Archivo, Arial, sans-serif";
      var titulo = "Gabarito · sol e sombra" + (ctx.endereco ? " · " + ctx.endereco : "");
      g.fillText(titulo, 30, cab / 2, c.width - 60);
      g.font = "26px Archivo, Arial, sans-serif"; g.fillStyle = "#4A5662";
      g.fillText("gabaritoarq.com.br · prédios: Overture Maps, OpenStreetMap e Prefeitura de BH (2015); terreno: Prefeitura de BH/Prodabel (2015), CC BY; ruas: OpenStreetMap (ODbL)" + (est.volume ? " · inclui volume de teste de " + est.volume + " m (não é o permitido)" : ""), 30, c.height - 58, c.width - 60);
      g.fillText("Sem árvores, telhados ou muros; prédio sem altura medida = 2 andares. Para estudo; não substitui análise de insolação assinada.", 30, c.height - 24, c.width - 60);
      pedir();
      c.toBlob(function (blob) {
        if (!blob) return;
        var nome = "gabarito-sol-" + (tipo === "1" ? dois(est.dia) + dois(est.mes) + "-" + hora(est.min) : "prancha-" + tipo) + ".png";
        entregar(blob, nome, $('[data-baixar="' + tipo + '"]'), "Salvar a imagem");
        try { if (window.gtag) window.gtag("event", "sol_baixar", { tipo: tipo }); } catch (e) {}
      }, "image/png");
    }

    /* vídeo: o dia passando nesta vista, com data e hora na imagem; gravado pelo próprio navegador */
    var gravando = false;
    var TIPOS = ["video/webm;codecs=vp9", "video/webm", "video/mp4;codecs=avc1", "video/mp4"];   // webm primeiro: onde há os dois, é o que grava de forma confiável
    var tipoVideo = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? TIPOS.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] : null;
    if (tipoVideo) $("[data-video]").hidden = false;
    /* Gravar ou montar a prancha passa do prazo do toque: se o navegador pedir outro (ou a pessoa fechar a folha do vídeo),
       o arquivo fica guardado no próprio botão, que vira "Salvar". */
    function entregar(blob, nome, botao, salvar) {
      if (!window.GabaritoEntregar) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); return; }
      window.GabaritoEntregar(blob, nome).then(function (como) {
        if (!botao || !(como === "precisa-toque" || (como === "cancelado" && /^video/.test(blob.type)))) return;
        if (!botao.pronto) botao.rotulo = botao.textContent;
        botao.pronto = [blob, nome, botao, salvar]; botao.textContent = salvar;
      });
    }
    function salvarPronto(botao) {
      var p = botao.pronto;
      if (!p) return false;
      botao.pronto = null; botao.textContent = botao.rotulo;
      entregar.apply(null, p);
      return true;
    }
    function gravar() {
      if (gravando || !cena) return;
      parar(); gravando = true;
      var botao = $("[data-video]"), min0 = est.min, l = 1280, a = 2 * Math.round(l * Math.max(0.56, Math.min(1, tela.clientHeight / tela.clientWidth)) / 2);
      var c = document.createElement("canvas"); c.width = l; c.height = a; var g = c.getContext("2d");
      var rec = new MediaRecorder(c.captureStream(30), { mimeType: tipoVideo, videoBitsPerSecond: 8000000 }), partes = [];
      rec.ondataavailable = function (e) { if (e.data.size) partes.push(e.data); };
      rec.onstop = function () {
        gravando = false; est.min = min0; botao.textContent = "Vídeo do dia (6h às 18h)";
        if (!raizEl) return;
        rotulos(); pedir();
        var filme = new Blob(partes, { type: tipoVideo.split(";")[0] });
        if (filme.size < 1000) { botao.textContent = "Este navegador não gravou o vídeo"; return; }
        entregar(filme, "gabarito-sol-" + dois(est.dia) + dois(est.mes) + "-video." + (tipoVideo.indexOf("mp4") > 0 ? "mp4" : "webm"), botao, "Salvar o vídeo");
        try { if (window.gtag) window.gtag("event", "sol_baixar", { tipo: "video" }); } catch (e) {}
      };
      var inicio = 0, DURA = 8000;
      function quadroV(t) {
        if (!raizEl) { rec.stop(); return; }
        if (!inicio) inicio = t;
        var f = Math.min(1, (t - inicio) / DURA);
        est.min = 360 + Math.round(f * 720);
        var r = quadro(l, a); g.drawImage(tela, 0, 0); legendaQuadro(g, 0, 0, l, a, r); if (mapaHoras) legendaHoras(g, 0, 0, l);
        botao.textContent = "Gravando… " + Math.round(f * 100) + "%";
        if (f < 1) requestAnimationFrame(quadroV); else setTimeout(function () { rec.stop(); }, 200);
      }
      rec.start(); requestAnimationFrame(quadroV);
    }
    $("[data-video]").addEventListener("click", function () { if (!salvarPronto(this)) gravar(); });

    /* ---------- controles ---------- */
    function rotulos() {
      $('[data-o="min"]').textContent = hora(est.min); $('[data-o="opaco"]').textContent = Math.round(est.opaco * 100) + "%";
      $('[data-o="volume"]').textContent = est.volume ? est.volume + " m (~" + Math.round(est.volume / 3) + " pav.)" : "sem volume";
      $('[data-data]').value = est.ano + "-" + dois(est.mes) + "-" + dois(est.dia);
    }
    $$('input[type="range"]').forEach(function (i) {
      i.addEventListener("input", function () {
        var k = i.getAttribute("data-k"), v = +i.value;
        if (k === "opaco") est.opaco = v / 100; else est[k] = v;
        if (k === "volume") { montarVolume(); limparHoras(); }
        if (k === "min") parar();
        rotulos(); pedir();
      });
    });
    $$("input[data-c]").forEach(function (i) {
      i.addEventListener("change", function () {
        var k = i.getAttribute("data-c"); est[k] = i.checked;
        if (k === "terreno") carregar(); else { limparHoras(); pedir(); }
      });
    });
    function marcar(sel, b) { $$(sel + " button").forEach(function (x) { x.classList.toggle("on", x === b); }); }
    $$(".sol-datas button").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = b.getAttribute("data-d");
        if (d === "hoje") { est.ano = hoje.getUTCFullYear(); est.mes = hoje.getUTCMonth() + 1; est.dia = hoje.getUTCDate(); }
        else { var p = d.split("-"); est.mes = +p[0]; est.dia = +p[1]; }
        marcar(".sol-datas", b); limparHoras(); rotulos(); pedir();
      });
    });
    $("[data-data]").addEventListener("change", function (e) {
      var p = e.target.value.split("-"); if (p.length !== 3 || !+p[0]) return;
      est.ano = +p[0]; est.mes = +p[1]; est.dia = +p[2]; marcar(".sol-datas", null); limparHoras(); rotulos(); pedir();
    });
    $$(".sol-raio button").forEach(function (b) { b.addEventListener("click", function () { est.raio = +b.getAttribute("data-r"); marcar(".sol-raio", b); carregar(); }); });
    $("[data-horas]").addEventListener("click", function () {
      if (mapaHoras) { limparHoras(); pedir(); return; }
      var b = this; b.textContent = "Calculando…";
      setTimeout(function () { if (raizEl && cena) calcularHoras(); }, 30);
    });
    $$("[data-baixar]").forEach(function (b) { b.addEventListener("click", function () { if (salvarPronto(b)) return; parar(); baixar(b.getAttribute("data-baixar")); }); });
    $$("[data-vista]").forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-vista");
        if (v === "iso") { est.az = 35; est.el = 42; }
        else if (v === "topo") { est.az = 0; est.el = 89.9; }
        else { var s = solAgora(); if (s.alt <= 1) return; est.az = ((s.az - conv) - 180 + 360) % 360; est.el = Math.max(5, s.alt); }
        pedir();
      });
    });
    $$("[data-zoom]").forEach(function (b) { b.addEventListener("click", function () { zoom(+b.getAttribute("data-zoom")); }); });
    function zoom(f) { est.zoom = Math.max(0.45, Math.min(8, est.zoom * f)); pedir(); }

    var relogio = 0, antes = 0;
    function parar() { est.tocando = false; $("[data-tocar]").textContent = "▶ Passar o dia"; }
    function andar(t) {
      if (!est.tocando || !raizEl) return;
      var dt = antes ? Math.min(100, t - antes) : 16; antes = t;
      relogio += dt * 0.06;                                   // ~1 hora de sol por segundo
      if (relogio >= 2) { est.min += Math.round(relogio); relogio = 0; if (est.min > 1110) est.min = 360; $('[data-k="min"]').value = est.min; rotulos(); pedir(); }
      requestAnimationFrame(andar);
    }
    $("[data-tocar]").addEventListener("click", function () {
      if (est.tocando) return parar();
      est.tocando = true; antes = 0; this.textContent = "❚❚ Parar"; requestAnimationFrame(andar);
    });

    /* arrastar gira; botão direito, Shift ou dois dedos movem; rolagem ou pinça aproximam */
    var dedos = {}, ultimo = null;
    function mover(dx, dy) {
      var m = 2 * est.raio * 0.62 / est.zoom / Math.min(tela.clientWidth, tela.clientHeight), az = est.az * RAD, se = Math.max(0.35, Math.sin(est.el * RAD));
      est.alvo[0] += (-Math.cos(az) * dx + Math.sin(az) * dy / se) * m;
      est.alvo[1] += (Math.sin(az) * dx + Math.cos(az) * dy / se) * m;
      cena.jaCentrou = true;
    }
    tela.addEventListener("pointerdown", function (e) { tela.setPointerCapture(e.pointerId); dedos[e.pointerId] = [e.clientX, e.clientY]; ultimo = null; });
    function solta_(e) { delete dedos[e.pointerId]; ultimo = null; }
    tela.addEventListener("pointerup", solta_); tela.addEventListener("pointercancel", solta_);
    tela.addEventListener("pointermove", function (e) {
      var d = dedos[e.pointerId]; if (!d || !cena) return;
      var dx = e.clientX - d[0], dy = e.clientY - d[1]; d[0] = e.clientX; d[1] = e.clientY;
      var ids = Object.keys(dedos);
      if (ids.length >= 2) {
        var a = dedos[ids[0]], b = dedos[ids[1]], dist = Math.hypot(a[0] - b[0], a[1] - b[1]), meio = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (ultimo) { zoom(dist / (ultimo.dist || dist)); mover(meio[0] - ultimo.meio[0], meio[1] - ultimo.meio[1]); }
        ultimo = { dist: dist, meio: meio };
      } else if (e.buttons === 2 || e.shiftKey) mover(dx, dy);
      else { est.az = (est.az + dx * 0.4 + 360) % 360; est.el = Math.max(8, Math.min(89.9, est.el + dy * 0.3)); }
      pedir();
    });
    tela.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    tela.addEventListener("wheel", function (e) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
    tela.addEventListener("keydown", function (e) {
      var k = e.key;
      if (k === "ArrowLeft") est.az = (est.az - 8 + 360) % 360; else if (k === "ArrowRight") est.az = (est.az + 8) % 360;
      else if (k === "ArrowUp") est.el = Math.min(89.9, est.el + 6); else if (k === "ArrowDown") est.el = Math.max(8, est.el - 6);
      else if (k === "+" || k === "=") return zoom(1.2); else if (k === "-") return zoom(0.83); else return;
      e.preventDefault(); pedir();
    });
    window.addEventListener("resize", pedir);

    rotulos(); carregar();
  }

  window.GabaritoSol = { abrir: abrir, nucleo: nucleo };
})();
