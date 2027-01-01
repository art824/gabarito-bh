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

  var VS = "#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in float alt; uniform mat4 cam, luz; uniform float achata, base; out vec3 vp; out vec4 vl; out float vh; void main(){ vh = alt; vec3 r = vec3(p.xy, mix(p.z, base, achata)); vp = r; vl = luz * vec4(r,1.0); gl_Position = cam * vec4(r,1.0); }";
  var FS = "#version 300 es\nprecision highp float; precision highp sampler2DShadow; in vec3 vp; in vec4 vl; in float vh; uniform vec3 cor, dirSol; uniform float opaco, dia, chapado, neutro, realce; uniform vec3 tintaSombra; uniform sampler2DShadow mapa, mapaV; out vec4 o;\n" +
    "void main(){ if (chapado > 1.5 && mod(gl_FragCoord.x + gl_FragCoord.y, 14.0) > 2.5) discard;\n" +
    " if (chapado > 0.5) { o = vec4(cor * opaco, opaco); return; }\n" +
    " vec3 n = normalize(cross(dFdx(vp), dFdy(vp))); float inc = dot(n, dirSol); float nl = abs(inc);\n" +
    " vec3 q = vl.xyz / vl.w * 0.5 + 0.5; float luz = 0.0; float t = 1.0 / float(textureSize(mapa, 0).x);\n" +
    " float vies = 0.0003 + 0.0011 * (1.0 - nl);\n" +
    " const vec2 D[8] = vec2[8](vec2(-0.33,-0.12), vec2(0.21,-0.40), vec2(0.43,0.17), vec2(-0.14,0.45), vec2(-0.93,0.26), vec2(-0.29,-0.91), vec2(0.90,-0.33), vec2(0.34,0.89));\n" +
    " for (int i = 0; i < 8; i++) luz += texture(mapa, vec3(q.xy + D[i] * (2.4 * t), q.z - vies)); luz /= 8.0;\n" +
    " if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) luz = 1.0;\n" +
    " float lv = 1.0; if (realce > 0.5 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float tv = 1.0 / float(textureSize(mapaV, 0).x); lv = 0.0; for (int i = 0; i < 8; i++) lv += texture(mapaV, vec3(q.xy + D[i] * (2.4 * tv), q.z - vies)); lv /= 8.0; }\n" +
    " float direta = dia * luz * lv * clamp(0.35 + 0.65 * nl, 0.0, 1.0);\n" +
    " float ceu = abs(n.z); vec3 amb = mix(vec3(0.49, 0.47, 0.46), vec3(0.54, 0.57, 0.64), ceu) + 0.02 * abs(n.x);\n" +
    " float ao = vh > 0.5 && ceu < 0.5 ? mix(0.76, 1.0, smoothstep(0.0, 7.0, vh - 1.0)) : 1.0;\n" +
    " vec3 c = (cor * amb + cor * direta * vec3(0.56, 0.50, 0.39)) * ao;\n" +
    " c = mix(c, tintaSombra, 0.58 * dia * luz * (1.0 - lv));\n" +
    " c = mix(c, cor * (0.66 + 0.30 * nl + 0.06 * abs(n.z)) * ao, neutro);\n" +
    " o = vec4(min(c, vec3(1.0)) * opaco, opaco); }";
  var VSS = "#version 300 es\nin vec3 p; uniform mat4 luz; uniform float achata, base; void main(){ gl_Position = luz * vec4(p.xy, mix(p.z, base, achata), 1.0); }";
  var FSS = "#version 300 es\nprecision highp float; void main(){}";

  var COR_CLARO = { terreno: [0.87, 0.84, 0.78], ruas: [0.36, 0.36, 0.37], entorno: [0.83, 0.81, 0.77], doLote: [0.80, 0.40, 0.29], lote: [0.95, 0.72, 0.40], borda: [0.69, 0.19, 0.12], volume: [0.88, 0.55, 0.30], fundo: [0.955, 0.94, 0.90] };
  /* 28/12: no tema escuro o estudo da aba Estudos fica escuro como o mapa, a Viabilidade e o Vento (fundo = --papel #121212);
     o chão continua mais claro que a sombra. As imagens baixadas (pranchas) saem sempre no claro */
  var COR_ESCURO = { terreno: [0.20, 0.20, 0.195], ruas: [0.11, 0.11, 0.115], entorno: [0.40, 0.39, 0.36], doLote: [0.74, 0.38, 0.28], lote: [0.58, 0.40, 0.25], borda: [0.88, 0.54, 0.44], volume: [0.86, 0.52, 0.32], fundo: [0.071, 0.071, 0.071] };
  var COR = COR_CLARO;
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  function hora(m) { return dois(Math.floor(m / 60)) + "h" + dois(Math.round(m % 60)); }
  function corHoras(f) {   // 0 = sem sol (azul escuro) até 1 = sol o dia todo (amarelo)
    var p = [[0.17, 0.20, 0.38], [0.33, 0.35, 0.60], [0.75, 0.45, 0.45], [0.94, 0.66, 0.28], [0.99, 0.88, 0.42]], x = Math.max(0, Math.min(0.9999, f)) * 4, i = Math.floor(x), k = x - i;
    return [0, 1, 2].map(function (c) { return p[i][c] * (1 - k) + p[i + 1][c] * k; });
  }

  /* ---------- peças de WebGL usadas pela janela e pelo desenho embutido ---------- */
  function criarPrograma(gl, v, f) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (s) { var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); });
    gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
    var u = {}; ["cam", "luz", "cor", "dirSol", "opaco", "dia", "chapado", "mapa", "neutro", "achata", "base", "mapaV", "realce", "tintaSombra"].forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
    return { p: p, u: u };
  }
  function criarSombra(gl, lado) {
    var tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, lado, lado);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    var fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex: tex, fbo: fbo };
  }
  function vao(gl, tri) {
    var a = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return { a: a, b: b, n: tri.length / 3 };
  }
  function comAltura(gl, m, grupos) {   // atributo 1: altura acima do pé do prédio + 1, para escurecer a base
    var h = [];
    grupos.forEach(function (g) { var v = g.malha.v, pe = Infinity; v.forEach(function (p) { pe = Math.min(pe, p[2]); });
      g.malha.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) { h.push(v[i][2] - pe + 1); }); }); });
    m.h = gl.createBuffer(); gl.bindVertexArray(m.a); gl.bindBuffer(gl.ARRAY_BUFFER, m.h); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(h), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return m;
  }
  function solta(gl, m) { if (m) { if (m.h) gl.deleteBuffer(m.h); gl.deleteBuffer(m.b); gl.deleteVertexArray(m.a); } }
  function triangulos(grupos, plano) {
    var t = [];
    grupos.forEach(function (g) {
      var v = g.malha.v;
      g.malha.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) { t.push(v[i][0], v[i][1], plano === undefined ? v[i][2] : plano); }); });
    });
    return t;
  }
  /* separa a cena por camada; sem relevo, tudo desce para o mesmo chão (z = 0). Devolve também os anéis e o chão do lote */
  function separar(r, relevo, ctx) {
    var por = { entorno: [], doLote: [], terreno: [], ruas: [], lote: [] };
    r.grupos.forEach(function (g) {
      por[g.camada === "PREDIOS_ENTORNO" ? "entorno" : g.camada === "PREDIO_DO_LOTE" ? "doLote" : g.camada === "TERRENO" ? "terreno" : g.camada === "RUAS" ? "ruas" : "lote"].push(g);
    });
    var comRelevo = relevo && por.terreno.length;
    if (!comRelevo) {
      var achata = function (g) { var predio = g.camada === "PREDIOS_ENTORNO" || g.camada === "PREDIO_DO_LOTE"; var v = g.malha.v, pe = Infinity; v.forEach(function (p) { pe = Math.min(pe, p[2]); }); return { camada: g.camada, malha: { f: g.malha.f, v: v.map(function (p) { return [p[0], p[1], predio ? p[2] - pe : 0.05]; }) }, bloco: g.bloco }; };
      ["entorno", "doLote", "ruas", "lote"].forEach(function (k) { por[k] = por[k].map(achata); });
      por.terreno = [];
    }
    var org = r.origem, g = ctx.lote.geometry, aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (q) { return q[0]; });
    aneis = aneis.map(function (a) { var l = a.map(function (p) { var u = ctx.utm(p[0], p[1]); return [u[0] - org[0], u[1] - org[1]]; }); if (l.length > 1 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]) l.pop(); return l; });
    var zs = []; por.lote.forEach(function (q) { q.malha.v.forEach(function (p) { zs.push(p[2]); }); });
    return { por: por, comRelevo: comRelevo, aneisLote: aneis, zs: zs, chaoLote: zs.length ? Math.min.apply(null, zs) - 0.2 : 0 };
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

  var raizEl = null;
  function abrir(ctx) {   // ctx: { cena(raio) -> Promise, centro:[lon,lat], lote (GeoJSON), utm, endereco }
    if (raizEl) return;
    var lon = ctx.centro[0], lat = ctx.centro[1], conv = convergencia(lat, lon);
    var hoje = new Date(Date.now() - 3 * 3600000);
    var est = { ano: hoje.getUTCFullYear(), mes: hoje.getUTCMonth() + 1, dia: hoje.getUTCDate(), min: 9 * 60, opaco: 1, raio: 300, doLote: true, terreno: true, sombraViz: true, volume: 0, horas: false, az: 35, el: 42, zoom: 1, alvo: [0, 0, 0], tocando: false };

    /* o que estava no estudo da ficha vem junto: dia, hora e o volume pelos recuos (o mesmo contorno e a mesma altura) */
    var ini = ctx.inicial || (window.GabaritoEstudo ? window.GabaritoEstudo() : null), daLei = null;
    if (ini) { est.ano = ini.ano; est.mes = ini.mes; est.dia = ini.dia; est.min = ini.min; if (ini.anel && ini.h) { daLei = ini.anel; est.volume = Math.round(ini.h * 10) / 10; est.doLote = false; } }

    var emb = ctx.embutido || null;   /* aba Estudos: o mesmo estudo dentro da página, desenho de um lado e controles do outro */
    var CAM = emb && window.GabaritoEstudoCamera, enquadrado = false;   // a mesma câmera da Viabilidade e do Vento (v2.js)
    if (CAM) { est.el = CAM.el; est.az = CAM.az; }
    var raiz = raizEl = document.createElement("div");
    raiz.className = emb ? "sol-embutido" : "sol-fundo"; raiz.setAttribute("aria-label", "Estudo de sol e sombra");
    if (!emb) { raiz.setAttribute("role", "dialog"); raiz.setAttribute("aria-modal", "true"); }
    function faixa(k, rot, min, max, passo, val) { return '<label class="sol-faixa est-faixa"><span>' + rot + ' <output data-o="' + k + '"></output></span><input type="range" data-k="' + k + '" min="' + min + '" max="' + max + '" step="' + passo + '" value="' + val + '"></label>'; }
    function chave(k, rot, on) { return '<label class="exportar-chave"><input type="checkbox" data-c="' + k + '"' + (on ? " checked" : "") + '><span>' + rot + '</span></label>'; }
    raiz.innerHTML =
      '<div class="sol-topo"><strong>Sol e sombra</strong><span class="mono sol-end"></span><button type="button" class="exportar-fechar" data-fechar aria-label="Fechar">×</button></div>' +
      '<div class="sol-corpo"><div class="sol-palco"><canvas class="sol-tela" tabindex="0" aria-label="Modelo 3D do entorno com as sombras. Arraste para girar."></canvas>' +
      '<p class="sol-carregando mono" data-carregando>Montando o entorno em 3D…</p>' +
      '<div class="sol-sobre mono" data-info aria-live="polite"></div>' +
      '<svg class="sol-arco" aria-hidden="true"></svg>' +
      '<svg class="sol-carta" viewBox="-60 -60 120 120" aria-label="Carta solar do dia" role="img"></svg>' +
      '<div class="sol-mapa-bts"><button type="button" data-norte aria-label="Norte para cima" title="Norte para cima"><svg viewBox="-10 -10 20 20" aria-hidden="true"><g data-agulha><path d="M0 -8L4 1H-4Z" fill="#B0402C"/><path d="M0 8L4 1H-4Z" fill="currentColor" opacity=".5"/></g></svg></button><button type="button" data-zoom="1.3" aria-label="Aproximar">+</button><button type="button" data-zoom="0.77" aria-label="Afastar">−</button></div>' +
      '<div class="sol-vistas"><button type="button" data-vista="iso" aria-pressed="true">Perspectiva</button><button type="button" data-vista="topo" aria-pressed="false">De cima</button><button type="button" data-vista="sol" aria-pressed="false">Vista do sol</button></div>' +
      '<div class="sol-legenda mono" data-legenda hidden></div></div>' +
      '<div class="sol-painel">' +
      /* aba Estudos: o mesmo cabeçalho da Viabilidade e do Vento (v2.css, "os três estudos com a mesma montagem") */
      (emb ? '<header class="fsec-cab est-cab"><h3>Sol e sombra</h3><span class="fonte mono">sol calculado · prédios de 2015</span></header><div class="est-resposta sol-resposta"></div>' : "") +
      '<div class="est-duas"><div>' +
      '<fieldset><legend>Hora</legend>' + faixa("min", "Hora do dia", 300, 1140, 5, est.min) + '<button type="button" class="sol-btn" data-tocar>▶ Passar o dia</button></fieldset>' +
      '<fieldset><legend>Dia</legend><div class="exportar-seg est-seg sol-datas"><button type="button" data-d="hoje" class="on">Hoje</button><button type="button" data-d="6-21">21 jun</button><button type="button" data-d="3-21">21 mar</button><button type="button" data-d="12-21">21 dez</button></div>' +
      '<input type="date" data-data class="sol-data" aria-label="Escolher outra data"><label class="exportar-chave"><input type="checkbox" data-arco checked><span>Caminho do sol no céu</span></label></fieldset>' +
      (emb ? '<details class="est-dobra"><summary>Ajustar o entorno (prédios, relevo, raio)</summary>' : "") +
      '<fieldset><legend>Prédios ao redor</legend>' + faixa("opaco", "Opacidade", 0, 100, 5, 100) + chave("sombraViz", "Sombra dos vizinhos", true) + chave("doLote", "Construção que existe no lote", true) + chave("terreno", "Relevo do terreno", true) +
      '<div class="exportar-seg est-seg sol-raio"><button type="button" data-r="150">150 m</button><button type="button" data-r="300" class="on">300 m</button><button type="button" data-r="500">500 m</button></div></fieldset>' + (emb ? "</details>" : "") +
      '<fieldset><legend>Altura no lote</legend>' + (emb && ctx.envelope ? '<button type="button" class="sol-btn" data-lei-vol>Usar o volume que a lei permite</button>' : "") + faixa("volume", "Altura", 0, 90, 3, 0) +'<p class="sol-nota" data-nota-vol></p></fieldset>' +
      '<fieldset><legend>Horas de sol no chão</legend><button type="button" class="sol-btn" data-horas>Calcular para este dia</button><p class="sol-nota" data-horas-res></p></fieldset>' +
      '</div><div class="sol-col-carta"></div></div>' +
      (emb ? '<details class="est-dobra sol-baixar-dobra"><summary>Baixar imagens e vídeo</summary>' : "") +
      '<fieldset><legend>Baixar imagens</legend><button type="button" class="sol-btn sol-forte" data-baixar="1">Esta vista (PNG)</button><button type="button" class="sol-btn" data-baixar="dia">Prancha do dia: 9h, 12h, 15h</button><button type="button" class="sol-btn" data-baixar="ano">Prancha do ano: jun, mar, dez</button><button type="button" class="sol-btn" data-video hidden>Vídeo do dia (6h às 18h)</button></fieldset>' + (emb ? "</details>" : "") +
      (emb ? '<p class="est-aviso">Estudo preliminar de sol e sombra. Não substitui estudo de insolação assinado.</p>' +
        '<details class="fsec-fontes"><summary><span class="fsec-fontes-btn">De onde vêm estes dados?</span></summary><div class="fontes-corpo"><ul>' +
        '<li><b>Sol</b>: posição calculada pelo Gabarito para Belo Horizonte, na data e na hora escolhidas.</li>' +
        '<li><b>Prédios</b>: sombras com a altura da Prefeitura (2015); sem dado, 2 andares.</li>' +
        '<li><b>Terreno</b>: curvas de nível da Prefeitura.</li>' +
        '<li><b>Não entram</b>: árvores, telhados, muros, obras depois de 2015 e prédios fora do raio escolhido.</li></ul></div></details>'
      : '<p class="sol-nota">Sombras dos prédios (altura da Prefeitura, 2015; sem dado = 2 andares) e do terreno. Árvores, telhados, muros e obras depois de 2015 não entram. Prédios fora do raio não fazem sombra aqui. Não substitui estudo de insolação assinado.</p>') +
      '</div></div>';
    var fora = null;   // embutido: os controles moram na ficha, fora da raiz do desenho
    if (emb) { emb.palco.appendChild(raiz); fora = raiz.querySelector(".sol-painel"); emb.painel.appendChild(fora); raiz.querySelector(".sol-topo").hidden = true; }
    else document.body.appendChild(raiz);
    var $ = function (s) { return raiz.querySelector(s) || (fora && fora.querySelector(s)); }, $$ = function (s) { return Array.prototype.slice.call(raiz.querySelectorAll(s)).concat(fora ? Array.prototype.slice.call(fora.querySelectorAll(s)) : []); };
    $(".sol-end").textContent = ctx.endereco || "";
    var tela = $(".sol-tela"), info = $("[data-info]"), carregando = $("[data-carregando]");
    var anterior = document.activeElement, rolagem = document.documentElement.style.overflow;
    if (!emb) document.documentElement.style.overflow = "hidden";

    var janela = null;
    function fechar(peloHistorico) {
      if (!raizEl) return;
      est.tocando = false; document.removeEventListener("keydown", tecla); window.removeEventListener("resize", pedir);
      if (janela && window.GabaritoJanela && !peloHistorico) window.GabaritoJanela.fechou(janela);
      var ext = gl && gl.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext();
      raiz.remove(); raizEl = null; document.documentElement.style.overflow = rolagem;
      if (anterior && anterior.focus) anterior.focus();
      if (ctx.aoFechar) ctx.aoFechar();
    }
    function tecla(e) { if (e.key === "Escape") fechar(false); }
    if (!emb) {
      document.addEventListener("keydown", tecla);
      $("[data-fechar]").addEventListener("click", function () { fechar(false); });
      if (window.GabaritoJanela) janela = window.GabaritoJanela.abrir(function () { fechar(true); });
      $("[data-fechar]").focus();
    }
    requestAnimationFrame(function () { raiz.classList.add("aberto"); });

    var gl = tela.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
    if (!gl) { carregando.textContent = "Este navegador não consegue desenhar o estudo (falta WebGL 2). Tente no Chrome, Edge, Firefox ou Safari atualizado."; return; }

    var P = criarPrograma(gl, VS, FS), S = criarPrograma(gl, VSS, FSS);
    var LADO = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), window.matchMedia("(pointer: coarse)").matches ? 2048 : 4096);
    var sombra = criarSombra(gl, LADO), tex = sombra.tex, fbo = sombra.fbo;

    /* ---------- malhas ---------- */
    var M = {}, cena = null, blocos = [], aneisLote = [], chaoLote = 0, mapaHoras = null, pedido = 0, versaoCena = 0, sombraDe = "";

    function montarVolume() {
      solta(gl, M.volume); M.volume = null; versaoCena++;
      if (!est.volume || !aneisLote.length) return;
      var m = new window.GabaritoExportar.nucleo.Malha();
      (daLei ? [daLei] : aneisLote).forEach(function (a) { m.prisma(a, est.volume, chaoLote); });
      M.volume = comAltura(gl, vao(gl, triangulos([{ malha: m }])), [{ malha: m }]);
    }
    function carregar() {
      var meu = ++pedido;
      carregando.hidden = false;
      ctx.cena(est.raio).then(function (r) {
        if (meu !== pedido || !raizEl) return;
        cena = r; versaoCena++;
        cena.relevo = null;
        Object.keys(M).forEach(function (k) { solta(gl, M[k]); }); M = {}; limparHoras();
        var sep = separar(r, est.terreno, ctx), por = sep.por, comRelevo = sep.comRelevo;
        var R = est.raio;
        cena.relevo = por.terreno[0] || null;
        M.terreno = vao(gl, por.terreno.length ? triangulos(por.terreno) : [-R, -R, 0, R, -R, 0, R, R, 0, -R, -R, 0, R, R, 0, -R, R, 0]);
        ["entorno", "doLote", "ruas", "lote"].forEach(function (k) { M[k] = vao(gl, triangulos(por[k])); if (k === "entorno" || k === "doLote") comAltura(gl, M[k], por[k]); });
        /* contorno do lote: faixa vermelha um pouco acima do chão */
        aneisLote = sep.aneisLote; chaoLote = sep.chaoLote;
        var zs = sep.zs;
        var zTopo = zs.length ? Math.max.apply(null, zs) + 0.4 : 0.5, borda = [];
        aneisLote.forEach(function (a) {
          a.forEach(function (p, i) {
            var q = a[(i + 1) % a.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, ox = -dy / n * 0.45, oy = dx / n * 0.45;
            var z = comRelevo ? zTopo : 0.4;
            borda.push(p[0] + ox, p[1] + oy, z, p[0] - ox, p[1] - oy, z, q[0] - ox, q[1] - oy, z, p[0] + ox, p[1] + oy, z, q[0] - ox, q[1] - oy, z, q[0] + ox, q[1] + oy, z);
          });
        });
        M.borda = vao(gl, borda);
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
        /* o primeiro enquadramento: o lote do mesmo tamanho na tela nos três estudos (o raio de 150/300/500 m muda o que entra na
           conta e afasta a câmera junto, como antes) */
        if (CAM && !enquadrado && n) {
          enquadrado = true;
          var rl = 0; aneisLote.forEach(function (a) { a.forEach(function (p) { rl = Math.max(rl, Math.hypot(p[0] - mx / n, p[1] - my / n)); }); });
          est.zoom = Math.max(0.45, Math.min(8, est.raio * 0.62 / CAM.meia(rl)));
        }
        montarVolume();
        carregando.hidden = true; pedir();
        /* o estudo de vento usa o mesmo lote e os mesmos vizinhos */
        window.GabaritoBlocos = { lote: aneisLote[0], predios: blocos.filter(function (b) { return !b.doLote; }).map(function (b) { return { anel: b.anel, h: b.topo - chaoLote }; }) };
        document.dispatchEvent(new CustomEvent("gab:blocos"));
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
    function desenhar(larg, alto, naTela) {
      COR = emb && naTela && document.documentElement.getAttribute("data-tema") === "escuro" ? COR_ESCURO : COR_CLARO;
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
      /* ao lado, o lote no meio da parte que a ficha não cobre (a projeção é paralela: deslocar a imagem é somar em x) */
      if (CAM && naTela) c.m[12] += 2 * CAM.desloc(tela) / Math.max(1, tela.clientWidth);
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
      return { s: s, meiaL: meiaL, meiaA: meiaA, x: c.x, m: c.m };
    }

    /* o caminho do sol desenhado sobre o modelo, com a mesma matriz da cena: gira, inclina e aproxima junto */
    function arcoNoCeu(r) {
      var svg = $(".sol-arco"), W = tela.clientWidth, H = tela.clientHeight;
      $("[data-agulha]").setAttribute("transform", "rotate(" + (-est.az).toFixed(1) + ")");
      if (!$("[data-arco]").checked) { svg.innerHTML = ""; return; }
      var R = Math.min(r.meiaL, r.meiaA) * 0.82, M4 = r.m;
      function pt(v) {
        var x = est.alvo[0] + v[0] * R, y = est.alvo[1] + v[1] * R, z = est.alvo[2] + v[2] * R;
        return ((M4[0] * x + M4[4] * y + M4[8] * z + M4[12] + 1) / 2 * W).toFixed(1) + " " + ((1 - (M4[1] * x + M4[5] * y + M4[9] * z + M4[13])) / 2 * H).toFixed(1);
      }
      function linha(mes, dia, cls) {
        var d = "", m;
        for (m = 270; m <= 1200; m += 10) { var p = sol(est.ano, mes, dia, m, lat, lon); if (p.alt >= 0) d += (d ? "L" : "M") + pt(vetorSol(p.alt, p.az - conv)); }
        return '<path class="' + cls + '" d="' + d + '"/>';
      }
      var anel = "", i;
      for (i = 0; i <= 72; i++) anel += (i ? "L" : "M") + pt(vetorSol(0, i * 5 - conv));
      var h = '<path class="anel" d="' + anel + '"/>' + linha(6, 21, "outro") + linha(12, 21, "outro") + linha(est.mes, est.dia, "dia");
      [["N", 0], ["L", 90], ["S", 180], ["O", 270]].forEach(function (c) { var q = pt(vetorSol(0, c[1] - conv)).split(" "); h += '<text x="' + q[0] + '" y="' + q[1] + '">' + c[0] + "</text>"; });
      if (r.s.alt > 0) { var a = pt(r.s.v).split(" "); h += '<circle class="astro" cx="' + a[0] + '" cy="' + a[1] + '" r="10"/>'; }
      svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.innerHTML = h;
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
      /* escondido, ou com a caixa voando entre as vistas (v2.js) e o desenho coberto: não refaz a tela a cada quadro; o resize do fim do voo pede de novo */
      if (emb && (!tela.clientWidth || tela.closest(".voando"))) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1), l = Math.max(2, Math.round(tela.clientWidth * dpr)), a = Math.max(2, Math.round(tela.clientHeight * dpr));
      if (tela.width !== l || tela.height !== a) { tela.width = l; tela.height = a; }
      var r = desenhar(l, a, true);
      info.textContent = dois(est.dia) + " " + MESES[est.mes - 1] + " · " + hora(est.min) + " · " + (r.s.alt > 0 ? "sol a " + Math.round(r.s.alt) + "° de altura, " + rumo(r.s.az) : "sol abaixo do horizonte");
      carta(r.s);
      arcoNoCeu(r);
    }
    function rumo(az) { return ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"][Math.round(az / 45) % 8]; }

    /* ---------- horas de sol ---------- */
    function limparHoras() {
      if (mapaHoras) mapaHoras.forEach(function (h) { solta(gl, h.m); });
      mapaHoras = null; $("[data-legenda]").hidden = true; $("[data-horas-res]").textContent = "";
      $("[data-horas]").textContent = "Calcular para este dia";
    }
    function h1(v) { return v.toFixed(1).replace(".", ","); }
    function calcularHoras() {
      var xs = [], ys = [];
      aneisLote.forEach(function (a) { a.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); });
      var x0 = Math.min.apply(null, xs) - 25, x1 = Math.max.apply(null, xs) + 25, y0 = Math.min.apply(null, ys) - 25, y1 = Math.max.apply(null, ys) + 25;
      var passo = Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / 2500));
      var usa = blocos.filter(function (b) { return b.doLote ? est.doLote : est.sombraViz; });
      var vol = !est.volume ? [] : (daLei ? [daLei] : aneisLote).map(function (a) {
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
      mapaHoras = baldes.map(function (t, k) { return { m: vao(gl, t), cor: corHoras(k / cls) }; }).filter(function (q) { return q.m.n; });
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
    /* marca (e, no vídeo, o crédito) no pé de cada quadro, à esquerda do norte e longe da escala: recortar o rodapé não tira */
    function marcaCanto(g, x, y, l, a, comCredito) {
      var k = l / 1600, x1 = x + l - 150 * k, y1 = y + a - 16 * k;
      var f1 = "600 " + Math.round(24 * k) + "px Archivo, Arial, sans-serif", f2 = Math.max(14, Math.round(17 * k)) + "px Archivo, Arial, sans-serif";
      var t1 = "gabaritoarq.com.br", t2 = "Dados: PBH/Prodabel (CC BY 4.0) · © OpenStreetMap e Overture Maps (ODbL)", t3 = "Para estudo; não substitui análise de insolação.";
      g.font = f1; var w = g.measureText(t1).width;
      if (comCredito) { g.font = f2; w = Math.max(w, g.measureText(t2).width, g.measureText(t3).width); }
      var alto = comCredito ? 84 * k + 6 : 40 * k;
      g.fillStyle = "rgba(247,243,232,.85)"; g.fillRect(x1 - w - 24 * k, y1 - alto, w + 24 * k, alto);
      g.fillStyle = "#14202C"; g.textAlign = "right"; g.textBaseline = "middle";
      g.font = f1; g.fillText(t1, x1 - 12 * k, comCredito ? y1 - alto + 20 * k : y1 - alto / 2);
      if (comCredito) { g.font = f2; g.fillText(t2, x1 - 12 * k, y1 - 40 * k); g.fillText(t3, x1 - 12 * k, y1 - 18 * k); }
      g.textAlign = "left";
    }
    function baixar(tipo) {
      if (!cena || gravando) return;
      var P = window.GabaritoPrancha; if (!P) return;
      var guarda = { mes: est.mes, dia: est.dia, min: est.min };
      var datas = tipo === "ano" ? [[6, 21], [3, 21], [12, 21]] : [[est.mes, est.dia]];
      var horas = tipo === "1" ? [est.min] : [540, 720, 900];
      var W = tipo === "1" ? 2400 : 3600, k = W / 2400, vao_ = 24 * k, ql = Math.floor((W - 200 * k - (horas.length - 1) * vao_) / horas.length);
      var qa = tipo === "1" ? Math.round(ql * Math.max(0.56, Math.min(1.1, tela.clientHeight / tela.clientWidth))) : Math.round(ql * 0.75);
      var rot = tipo === "1" ? 0 : 100 * k, quadros = [], comHoras = !!mapaHoras, totalHoras = est.horasTotal;
      datas.forEach(function (d, i) {
        horas.forEach(function (h, j) {
          est.mes = d[0]; est.dia = d[1]; est.min = h;
          var guardaH = mapaHoras; if (mapaHoras && est.horasDe !== d[1] + "/" + d[0]) mapaHoras = null;
          var r = quadro(ql, qa), c = document.createElement("canvas"), g = c.getContext("2d");
          c.width = ql; c.height = qa; g.drawImage(tela, 0, 0);
          var az = est.az * RAD, pxm = ql / (2 * r.meiaL), m = [10, 20, 50, 100, 200].filter(function (v) { return v * pxm < ql * 0.28; }).pop() || 10, u = Math.max(1, ql / 1150);
          P.norte(g, ql - 70 * u, 70 * u, 50 * u, -Math.sin(az), -Math.cos(az) * Math.sin(est.el * RAD));
          g.fillStyle = "rgba(242,237,224,.94)"; g.fillRect(20 * u, qa - 96 * u, m * pxm + 44 * u, 76 * u);
          g.fillStyle = "#14202C"; g.fillRect(42 * u, qa - 40 * u, m * pxm, 7 * u);
          g.font = "600 " + Math.round(26 * u) + "px Archivo, Arial, sans-serif"; g.textBaseline = "middle"; g.fillText(m + " m", 42 * u, qa - 68 * u);
          var s = r.s;
          quadros.push({ c: c, i: i, j: j, data: dois(d[1]) + " " + MESES[d[0] - 1], h: hora(h), s: s.alt > 0 ? "altura " + Math.round(s.alt) + "° · azimute " + Math.round(s.az) + "°" : "sol abaixo do horizonte", alt: s.alt, az: s.az });
          mapaHoras = guardaH;
        });
      });
      est.mes = guarda.mes; est.dia = guarda.dia; est.min = guarda.min;
      pedir();
      var um = quadros[0];
      var fonte = "gabaritoarq.com.br · limite do lote e terreno: Prefeitura de BH/Prodabel, CC BY 4.0; alturas: Prefeitura de BH (2015), CC BY 4.0; prédios e ruas: OpenStreetMap e Overture Maps (ODbL)" + (!est.volume ? "" : daLei ? " · volume de " + m1(est.volume) + " m pelos recuos da lei (preliminar; o CA pode limitar mais)" : " · inclui volume de teste de " + est.volume + " m (não é o permitido)");
      P.montar({
        largura: W, estudo: tipo === "1" ? "Estudo de sol e sombra" : tipo === "dia" ? "Sol e sombra · prancha do dia" : "Sol e sombra · prancha do ano",
        dataRotulo: tipo === "ano" ? "Datas" : "Data", data: tipo === "ano" ? "Jun · Mar · Dez " + est.ano : dois(guarda.dia) + " " + MESES[guarda.mes - 1] + " " + est.ano,
        numeros: tipo !== "1" ? null : [[um.h, "hora"], [um.alt > 0 ? Math.round(um.alt) + "°" : "0°", um.alt > 0 ? "altura do sol" : "sol abaixo do horizonte"], um.alt > 0 ? [Math.round(um.az) + "°", "azimute, a partir do norte"] : null],
        alto: datas.length * (qa + rot) + (datas.length - 1) * vao_,
        miolo: function (g, x, y) {
          quadros.forEach(function (q) {
            var qx = x + q.j * (ql + vao_), qy = y + q.i * (qa + rot + vao_);
            g.drawImage(q.c, qx, qy); g.strokeStyle = "#14202C"; g.lineWidth = 2 * k; g.strokeRect(qx, qy, ql, qa);
            if (!rot) return;
            g.textBaseline = "middle"; g.fillStyle = "#14202C"; g.font = "700 " + Math.round(46 * k) + "px Fraunces, Georgia, serif";
            var t = (tipo === "ano" ? q.data + " · " : "") + q.h; g.fillText(t, qx, qy + qa + 52 * k);
            g.textAlign = "right"; g.fillStyle = "#4A5662"; g.font = "500 " + Math.round(24 * k) + 'px "IBM Plex Mono", Consolas, monospace';
            g.fillText(q.s, qx + ql, qy + qa + 54 * k); g.textAlign = "left";
          });
        },
        legenda: function (g, x, y) {
          var fim = x;
          g.fillStyle = "#14202C"; g.font = "400 " + Math.round(30 * k) + "px Archivo, Arial, sans-serif"; g.textBaseline = "middle";
          g.fillText("Norte e escala indicados em cada vista.", fim, y);
          if (!comHoras) return;
          var w = 520 * k, x0 = x + (W - 200 * k) - w, gr = g.createLinearGradient(x0, 0, x0 + w, 0);
          [0, 0.25, 0.5, 0.75, 1].forEach(function (f) { gr.addColorStop(f, "rgb(" + corHoras(f).map(function (v) { return Math.round(v * 255); }).join(",") + ")"); });
          g.fillStyle = gr; g.fillRect(x0, y - 30 * k, w, 30 * k);
          g.fillStyle = "#14202C"; g.fillText("0 h", x0, y + 28 * k); g.textAlign = "right";
          g.fillText(String(totalHoras).replace(".", ",") + " h de sol no chão", x0 + w, y + 28 * k); g.textAlign = "left";
        },
        fontes: [fonte],
        aviso: "Sem árvores, telhados ou muros; prédio sem altura medida = 2 andares. Para estudo; não substitui análise de insolação assinada."
      }).then(function (c) {
        c.toBlob(function (blob) {
          if (!blob) return;
          var nome = "gabarito-sol-" + (tipo === "1" ? dois(guarda.dia) + dois(guarda.mes) + "-" + hora(guarda.min) : "prancha-" + tipo) + ".png";
          entregar(blob, nome, $('[data-baixar="' + tipo + '"]'), "Salvar a imagem");
          try { if (window.gtag) window.gtag("event", "sol_baixar", { tipo: tipo }); } catch (e) {}
        }, "image/png");
      });
    }

    /* vídeo: o dia passando nesta vista, com data e hora na imagem; gravado pelo próprio navegador */
    var gravando = false;
    var TIPOS = ["video/webm;codecs=vp9", "video/webm", "video/mp4;codecs=avc1", "video/mp4"];   // webm primeiro: onde há os dois, é o que grava de forma confiável
    /* iPhone e iPad: o Fotos e o WhatsApp não tratam webm como vídeo, então MP4 vem primeiro neles */
    if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) TIPOS = TIPOS.slice(2).concat(TIPOS.slice(0, 2));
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
        var r = quadro(l, a); g.drawImage(tela, 0, 0); legendaQuadro(g, 0, 0, l, a, r); if (mapaHoras) legendaHoras(g, 0, 0, l); marcaCanto(g, 0, 0, l, a, true);
        botao.textContent = "Gravando… " + Math.round(f * 100) + "%";
        if (f < 1) requestAnimationFrame(quadroV); else setTimeout(function () { rec.stop(); }, 200);
      }
      rec.start(); requestAnimationFrame(quadroV);
    }
    $("[data-video]").addEventListener("click", function () { if (!salvarPronto(this)) gravar(); });

    /* ---------- controles ---------- */
    function rotulos() {
      $$("[data-baixar], [data-video]").forEach(function (b) { if (b.pronto) { b.pronto = null; b.textContent = b.rotulo; } });
      $('[data-o="min"]').textContent = hora(est.min); $('[data-o="opaco"]').textContent = Math.round(est.opaco * 100) + "%";
      $('[data-o="volume"]').textContent = est.volume ? m1(est.volume) + " m (~" + Math.max(1, Math.round(est.volume / 3)) + " pav.)" + (daLei ? " pelos recuos" : "") : "sem volume";
      $("[data-nota-vol]").textContent = daLei ? "Este é o volume do estudo, pelos recuos da lei. Mexa na altura para testar o lote inteiro, sem recuos." : "Ocupa o lote inteiro, sem recuos. É um teste de sombra, não é o que a lei permite.";
      $('[data-data]').value = est.ano + "-" + dois(est.mes) + "-" + dois(est.dia);
    }
    $$('input[type="range"]').forEach(function (i) {
      i.addEventListener("input", function () {
        var k = i.getAttribute("data-k"), v = +i.value;
        if (k === "opaco") est.opaco = v / 100; else est[k] = v;
        if (k === "volume") { daLei = null; montarVolume(); limparHoras(); }
        if (k === "min") parar();
        rotulos(); pedir();
      });
    });
    $("[data-arco]").addEventListener("change", pedir);
    $("[data-norte]").addEventListener("click", function () { est.az = 0; pedir(); });
    var botaoLei = $("[data-lei-vol]");
    if (botaoLei) botaoLei.addEventListener("click", function () {
      botaoLei.textContent = "Calculando…";
      ctx.envelope(90).then(function (e) {
        daLei = e.mancha || e.anel;
        if (!daLei) throw new Error("sem área");
        est.volume = Math.round(e.altura * 10) / 10; est.doLote = false; $('[data-c="doLote"]').checked = false;
        $('[data-k="volume"]').value = est.volume; montarVolume(); limparHoras(); rotulos(); pedir();
        botaoLei.textContent = "Usar o volume que a lei permite";
      }).catch(function () { botaoLei.textContent = "Não verificado para este lote"; });
    });
    if (emb && window.ResizeObserver) new ResizeObserver(pedir).observe(tela);
    if (emb && window.MutationObserver) new MutationObserver(function (ms) { pedir(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema", "class"] });   // tema, e a vista lateral muda o centro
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
      setTimeout(function () {
        if (!raizEl || !cena) return;
        try { calcularHoras(); } catch (e) { b.textContent = "Não consegui calcular. Tentar de novo"; }
      }, 30);
    });
    $$("[data-baixar]").forEach(function (b) { b.addEventListener("click", function () { if (salvarPronto(b)) return; parar(); baixar(b.getAttribute("data-baixar")); }); });
    $$("[data-vista]").forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-vista");
        if (v === "iso") { est.az = CAM ? CAM.az : 35; est.el = CAM ? CAM.el : 42; }
        else if (v === "topo") { est.az = 0; est.el = 89.9; }
        else { var s = solAgora(); if (s.alt <= 1) return; est.az = ((s.az - conv) - 180 + 360) % 360; est.el = Math.max(5, s.alt); }
        $$("[data-vista]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });   // a vista escolhida fica marcada, como no Vento e na Viabilidade
        pedir();
      });
    });
    $$("[data-zoom]").forEach(function (b) { b.addEventListener("click", function () { zoom(+b.getAttribute("data-zoom")); }); });
    function zoom(f) { est.zoom = Math.max(0.45, Math.min(8, est.zoom * f)); pedir(); }

    var relogio = 0, antes = 0;
    function parar() { est.tocando = false; $("[data-tocar]").textContent = "▶ Passar o dia"; }
    function andar(t) {
      if (!est.tocando || !raizEl) return;
      if (emb && !tela.clientWidth) return parar();   // saiu da aba Estudos: o dia para de passar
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

    if (ini && !(ini.mes === hoje.getUTCMonth() + 1 && ini.dia === hoje.getUTCDate())) marcar(".sol-datas", null);
    if (daLei) { $('[data-c="doLote"]').checked = false; $('[data-k="volume"]').value = est.volume; }
    $('[data-k="min"]').value = est.min;
    rotulos(); carregar();
  }

  /* ====================================================================================================
     Desenho embutido (abas Estudar e Levar): o mesmo renderizador, dentro de um elemento da página.
     montar(el, ctx) -> h. Modos: "estudar" (sol + volume que a lei permite), "entorno" e "planta".
     ==================================================================================================== */
  var CSS_URL = (document.currentScript && document.currentScript.src || "/static/sol.js").replace(/sol\.js(\?.*)?$/, "estudo3d.css$1");
  /* ---------- o estudo sobre o mapa da ficha (abas Estudar e Levar) ----------
     O mapa não é trocado por outro desenho: ele continua vivo, com a cidade, as ruas e os nomes, e a câmera dele é que anda. Isto aqui
     é uma camada DENTRO do MapLibre (mesmo contexto WebGL, mesma matriz) que só ACRESCENTA: sombras no chão e nas fachadas, o volume que
     a lei permite, o recorte e a planta. Os controles são HTML por cima.
     O mapa é plano; as sombras são calculadas com o relevo (posição p) e mostradas sobre o chão plano (altura zf). */
  var TEMAS = {
    claro: { tinta: [0.08, 0.125, 0.17], sombra: [0.09, 0.12, 0.19], sombraVol: [0.36, 0.17, 0.45], forca: 0.48, sol: [1.0, 0.86, 0.55], brilho: 0.07, volume: [0.90, 0.53, 0.33], aresta: [0.50, 0.17, 0.10], env: [0.69, 0.25, 0.17], mancha: [0.69, 0.25, 0.17], permeavel: [0.22, 0.40, 0.56], chao: [0.93, 0.80, 0.68], borda: [0.69, 0.25, 0.17], veu: [0.949, 0.929, 0.878], predio: [0.84, 0.80, 0.70] },
    escuro: { tinta: [0.96, 0.94, 0.90], sombra: [0.0, 0.0, 0.015], sombraVol: [0.22, 0.04, 0.30], forca: 0.7, sol: [1.0, 0.85, 0.58], brilho: 0.23, volume: [0.88, 0.48, 0.30], aresta: [1.00, 0.74, 0.62], env: [0.91, 0.55, 0.43], mancha: [0.91, 0.55, 0.43], permeavel: [0.45, 0.65, 0.85], chao: [0.36, 0.22, 0.18], borda: [0.91, 0.55, 0.43], veu: [0.078, 0.078, 0.078], predio: [0.36, 0.34, 0.30] }
  };
  var CIRC = 40075016.686;
  var VS_S = "#version 300 es\nlayout(location=0) in vec3 p; uniform mat4 luz; void main(){ gl_Position = luz * vec4(p, 1.0); }";
  var VS_O = "#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in float zf; uniform mat4 cam, luz; uniform float usaZ; out vec3 vp; out vec4 vl; void main(){ vp = p; vl = luz * vec4(p, 1.0); gl_Position = cam * vec4(p.xy, mix(zf, p.z, usaZ), 1.0); }";
  var FS_O = "#version 300 es\nprecision highp float; precision highp sampler2DShadow; in vec3 vp; in vec4 vl; out vec4 o;\n" +
    "uniform int modo; uniform vec3 cor, corV, corSol, dirSol; uniform float a, dia, brilho, meia, temV, quadrado; uniform vec2 giro; uniform int taps; uniform sampler2DShadow mapa, mapaV;\n" +
    "float tapa(sampler2DShadow m, vec3 q, float vies){ if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;\n" +
    " const vec2 D[8] = vec2[8](vec2(-0.33,-0.12), vec2(0.21,-0.40), vec2(0.43,0.17), vec2(-0.14,0.45), vec2(-0.93,0.26), vec2(-0.29,-0.91), vec2(0.90,-0.33), vec2(0.34,0.89));\n" +
    " float t = 2.2 / float(textureSize(m, 0).x), l = 0.0; for (int i = 0; i < taps; i++) l += texture(m, vec3(q.xy + D[i] * t, q.z - vies)); return l / float(taps); }\n" +
    "void main(){\n" +
    " if (modo == 2 && mod(gl_FragCoord.x + gl_FragCoord.y, 14.0) > 2.5) discard;\n" +
    " if (modo == 1 || modo == 2) { o = vec4(cor * a, a); return; }\n" +
    " vec2 rg = vec2(giro.x * vp.x - giro.y * vp.y, giro.y * vp.x + giro.x * vp.y);\n" +
    " float longe = quadrado > 0.5 ? max(abs(rg.x), abs(rg.y)) : length(vp.xy);\n" +
    " if (modo == 4) { float v = a * smoothstep(meia - 2.0, meia + 2.0, longe); o = vec4(cor * v, v); return; }\n" +
    " vec3 n = normalize(cross(dFdx(vp), dFdy(vp))); float nl = abs(dot(n, dirSol));\n" +
    " if (modo == 5) { float z = vp.z / brilho, w = fwidth(z); float risco = (1.0 - smoothstep(0.7 * w, 1.7 * w, abs(fract(z - 0.5) - 0.5))) * step(0.002, w) * (1.0 - smoothstep(0.25, 0.5, w)); float v = a * risco * step(longe, meia); o = vec4(cor * v, v); return; }\n" +
    " if (modo == 6) { vec3 cc = cor * (abs(n.z) > 0.7 ? 1.0 : 0.66 + 0.24 * abs(dot(n, vec3(0.8, 0.6, 0.0)))); float ab = a * (1.0 - smoothstep(0.72 * meia, meia, longe)); o = vec4(cc * ab, ab); return; }\n" +
    " vec3 q = vl.xyz / vl.w * 0.5 + 0.5; float vies = 0.0004 + 0.0014 * (1.0 - nl);\n" +
    " float luz = tapa(mapa, q, vies), lv = temV > 0.5 ? tapa(mapaV, q, vies) : 1.0;\n" +
    " if (modo == 3) { float ceu = abs(n.z); vec3 amb = mix(vec3(0.60, 0.57, 0.56), vec3(0.64, 0.66, 0.72), ceu);\n" +
    "   vec3 c = cor * amb + cor * dia * luz * clamp(0.35 + 0.65 * nl, 0.0, 1.0) * vec3(0.50, 0.45, 0.35); o = vec4(min(c, vec3(1.0)) * a, a); return; }\n" +
    " float perto = 1.0 - smoothstep(0.7 * meia, meia, longe);\n" +
    " float s = dia * (1.0 - luz), sv = dia * luz * (1.0 - lv), face = dia * (1.0 - nl) * 0.3 * (1.0 - s) * step(abs(n.z), 0.5);\n" +
    " float al = corV.x < 0.0 ? 0.0 : clamp(s + sv + face + 0.85 * (1.0 - dia), 0.0, 1.0) * a * perto;\n" +
    " vec3 c = mix(cor, corV, sv / max(0.001, s + sv));\n" +
    " float sb = brilho * dia * luz * lv * nl * a * perto / max(a, 0.001);\n" +
    " o = vec4(c * al + corSol * sb * (1.0 - al) * a, al + sb * (1.0 - al) * a); }";

  function m1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace(".", ",").replace(",0", ""); }
  function ehNum(v) { return typeof v === "number" && isFinite(v); }   // isFinite(null) é true e virava "0 m"
  function inteiro(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function suave(f) { return f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2; }
  function semFecho(a) {
    if (!a || a.length < 3) return null;
    var l = a.slice();
    if (l.length > 1 && Math.abs(l[0][0] - l[l.length - 1][0]) < 1e-6 && Math.abs(l[0][1] - l[l.length - 1][1]) < 1e-6) l.pop();
    return l.length > 2 ? l : null;
  }
  /* faixa de largura w ao longo do anel; z(x, y) dá a altura; traco > 0 = tracejado (metros) */
  function faixaAnel(t, anel, w, z, traco, vao_) {
    var resto = traco || 0, liga = true;
    anel.forEach(function (p, i) {
      var q = anel[(i + 1) % anel.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy);
      if (n < 1e-6) return;
      var ux = dx / n, uy = dy / n, ox = -uy * w / 2, oy = ux * w / 2, s = 0;
      function peca(a, b) {
        var ax = p[0] + ux * a, ay = p[1] + uy * a, bx = p[0] + ux * b, by = p[1] + uy * b, za = z(ax, ay), zb = z(bx, by);
        t.push(ax + ox, ay + oy, za, ax - ox, ay - oy, za, bx - ox, by - oy, zb, ax + ox, ay + oy, za, bx - ox, by - oy, zb, bx + ox, by + oy, zb);
      }
      while (s < n - 1e-6) {
        var passo = Math.min(n - s, traco ? resto : 4);
        if (liga) peca(Math.max(0, s - (s === 0 ? w / 2 : 0)), Math.min(n + w / 2, s + passo));
        s += passo;
        if (traco) { resto -= passo; if (resto <= 1e-6) { liga = !liga; resto = liga ? traco : vao_; } }
      }
    });
  }
  function areaPlana(anel, z) {
    var m = new window.GabaritoExportar.nucleo.Malha();
    m.placa(anel, z);
    return triangulos([{ malha: m }]);
  }
  /* triângulos com a posição de verdade (p) e a altura no mapa plano (zf) */
  function vao2(gl, pos, zf) {
    var m = vao(gl, pos);
    m.h = gl.createBuffer(); gl.bindVertexArray(m.a); gl.bindBuffer(gl.ARRAY_BUFFER, m.h); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(zf), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return m;
  }
  function alturas(grupos) {   // no prisma os vértices vêm em pares (pé, topo): no mapa o pé é 0 e o topo é a altura do prédio
    var z = [];
    grupos.forEach(function (g) {
      var h = g.h || 6;
      g.malha.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) { z.push(i % 2 ? h : 0); }); });
    });
    return z;
  }
  var PROG = typeof WeakMap === "function" ? new WeakMap() : null;

  function montar(el, ctx) {
    if (!document.querySelector('link[href*="estudo3d.css"]')) { var lk = document.createElement("link"); lk.rel = "stylesheet"; lk.href = CSS_URL; document.head.appendChild(lk); }
    var map = ctx.map, lon = ctx.centro[0], lat = ctx.centro[1], conv = convergencia(lat, lon);
    var hoje = new Date(Date.now() - 3 * 3600000);
    var est = { modo: "estudar", ano: hoje.getUTCFullYear(), mes: hoje.getUTCMonth() + 1, dia: hoje.getUTCDate(), min: 9 * 60, raio: 300, forma: "circulo", giro: 0, camadas: { lote: true, predios: true, terreno: true, ruas: true, envelope: true, projecao: true, permeavel: true, existente: true }, atual: null, tocando: false, pausado: false };
    var lei = { tem: typeof ctx.envelope === "function", env: null, anel: null, mancha: null, pedida: 9, max: null, erro: false, carregando: false, seq: 0, timer: 0 };

    /* o lote em metros, na origem da cena (mapa-exportar.js, montar): não precisa esperar a cena para enquadrar */
    var org = ctx.utm(lon, lat), origem = [Math.round(org[0]), Math.round(org[1])], desvio = [origem[0] - org[0], origem[1] - org[1]];
    var geom = ctx.lote.geometry, aneis = (geom.type === "Polygon" ? [geom.coordinates[0]] : geom.coordinates.map(function (q) { return q[0]; })).map(function (a) {
      return semFecho(a.map(function (p) { var u = ctx.utm(p[0], p[1]); return [u[0] - origem[0], u[1] - origem[1]]; })) || [];
    });
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    aneis.forEach(function (a) { a.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); });
    var caixa = [(x1 - x0) / 2, (y1 - y0) / 2], raioLote = Math.hypot(caixa[0], caixa[1]);

    var raiz = document.createElement("div");
    raiz.className = "e3d e3d-estudar e3d-fora";
    /* o modelo do sol: céu, caminho do dia e pontos cardeais, desenhados com a mesma matriz do mapa (SVG, leve) */
    raiz.innerHTML =
      '<svg class="e3d-ceu" aria-hidden="true"></svg><svg class="e3d-ceu e3d-astro" aria-hidden="true"></svg>' +
      '<p class="e3d-carregando" data-carregando role="status"><i></i><span>Calculando as sombras…</span></p>' +
      '<div class="e3d-alto"><div class="e3d-info"><span class="e3d-pill mono" data-info hidden></span><button type="button" class="e3d-chip" data-atual aria-pressed="false" hidden>Construção atual</button></div></div>' +
      '<div class="e3d-vistas"><button type="button" class="e3d-bussola" data-vista aria-label="Alternar entre vista de cima e perspectiva" title="De cima / perspectiva"><svg viewBox="-20 -20 40 40" aria-hidden="true"><g data-agulha><path class="n" d="M0 -5L5 2H-5Z"/><path class="s" d="M0 13L5 2H-5Z"/><text y="-6.5">N</text></g><circle class="sol" r="3.2" data-astro/></svg></button>' +
      '<button type="button" data-zoom="1.3" aria-label="Aproximar">+</button><button type="button" data-zoom="0.77" aria-label="Afastar">−</button></div>' +
      '<div class="e3d-dica mono" data-dica>Ctrl + rolagem aproxima</div>' +
      '<div class="e3d-legenda" data-legenda></div>' +
      '<div class="e3d-escala mono" data-escala><i></i><span></span></div>';
    el.appendChild(raiz);
    /* os controles ficam ABAIXO do mapa (no painel da aba Estudar); o desenho fica só com o que é desenho */
    var painel = ctx.painel, doca = document.createElement("div");
    function data_(d, nome, sub) { return '<button type="button" data-d="' + d + '"' + (d === "hoje" ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '><b>' + nome + '</b><small>' + sub + '</small></button>'; }
    doca.className = "e3d-doca";
    doca.innerHTML =
      '<div class="est-col est-sol"><p class="est-k">Sol: hora e dia</p>' +
        '<div class="e3d-hora"><button type="button" data-tocar aria-label="Passar o dia">▶</button><input type="range" data-k="min" min="360" max="1110" step="5" aria-label="Hora do dia"><output data-hora></output></div>' +
        '<div class="e3d-datas" role="group" aria-label="Dia do estudo">' + data_("hoje", "Hoje", hoje.getUTCDate() + " " + MESES[hoje.getUTCMonth()]) + data_("6-21", "21 jun", "inverno") + data_("3-21", "21 mar", "outono") + data_("12-21", "21 dez", "verão") + '</div>' +
      '</div>' +
      '<div class="est-col e3d-lei" data-lei>' +
        '<p class="est-k">Altura do seu prédio<span class="e3d-max" data-max></span></p>' +
        '<div class="e3d-alt"><div class="e3d-cab"><b data-alt>—</b><em data-pav></em></div>' +
        '<input type="range" class="e3d-altura" data-k="altura" min="3" max="12" step="0.1" value="12" aria-label="Altura do volume permitido, em metros"></div>' +
        '<p class="e3d-num" data-num></p>' +
        '<p class="e3d-aviso" data-aviso></p>' +
      '</div>' +
      '<div class="est-col est-ler"><p class="est-k">O que o desenho mostra</p>' +
        '<div class="est-texto"><p data-frase></p><p data-mudou></p></div>' +
        '<p class="est-leg"><span><i class="vol"></i>Seu prédio</span><span><i class="sv"></i>Sombra dele</span><span><i class="se"></i>Sombra que já existe</span></p>' +
      '</div>';
    painel.textContent = ""; painel.appendChild(doca);
    var acoes = painel.parentNode.querySelector(".estudo-acoes");
    if (acoes) doca.querySelector(".est-ler").appendChild(acoes);
    var $ = function (s) { return raiz.querySelector(s) || doca.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(doca.querySelectorAll(s)).concat(Array.prototype.slice.call(raiz.querySelectorAll(s))); };
    var carregando = $("[data-carregando]"), inAlt = $('[data-k="altura"]'), inMin = $('[data-k="min"]'), ceu = $(".e3d-ceu"), astro_ = $(".e3d-astro");

    var resolver, rejeitar, pronto = new Promise(function (a, b) { resolver = a; rejeitar = b; });
    pronto.catch(function () {});
    var gl = null, P = null, S = null, U = {}, sombra = null, sombraVol = null, din = null, veuQuad = null;
    var M = null, cena = null, cenas = {}, chaveCena = "", sombraDe = "", versao = 0, morto = false, fila = 0, volume = null, arestas = null, volDe = "", jaDesenhou = false, gravaAntes = 0, relogio = 0;
    var meiaSombra = 240;
    var dentroDoMapa = false, altoMapa = 0;
    /* o quanto cada coisa está presente: k = a camada inteira (0 na "A lei"); os outros, o modo. sombras = a cena acabou de chegar */
    var peso = { k: 0, estudar: 1, entorno: 0, planta: 0, cena: 0, vol: 0, ceu: 1 }, anim = {};

    function tema() { return TEMAS[document.documentElement.getAttribute("data-tema") === "escuro" ? "escuro" : "claro"]; }
    function redesenhar() { if (!morto) map.triggerRepaint(); }
    function para(nome, valor, ms) {
      if (!ms || document.hidden) { delete anim[nome]; peso[nome] = valor; redesenhar(); return; }
      anim[nome] = { de: peso[nome], ate: valor, t0: performance.now(), ms: ms }; pedir();
    }
    function pedir() { if (!fila && !morto) fila = requestAnimationFrame(quadro); }
    function quadro(t) {
      fila = 0;
      if (morto) return;
      var mais = false, agora = performance.now();
      if (voo) mais = voar(agora) || mais;
      Object.keys(anim).forEach(function (n) {
        var a = anim[n], f = Math.min(1, Math.max(0, (agora - a.t0) / a.ms));
        peso[n] = a.de + (a.ate - a.de) * suave(f);
        if (f >= 1) delete anim[n]; else mais = true;
      });
      if (est.tocando && !est.pausado) {
        var dt = gravaAntes ? Math.min(100, t - gravaAntes) : 16; gravaAntes = t;
        relogio += dt * 0.07;
        if (relogio >= 2) { est.min += Math.round(relogio); relogio = 0; if (est.min > 1110) est.min = 360; rotulos(); }
        mais = true;
      }
      sobrepor();
      if (!voo) redesenhar();
      if (mais || voo) pedir();
    }

    /* ---------- o mapa: o que muda nele enquanto o estudo está aberto (tudo com transição, e tudo volta) ---------- */
    var guardado = {};
    function tinta(id, prop, valor) {
      if (!map.getLayer(id)) return;
      var k = id + "|" + prop;
      try {
        if (!(k in guardado)) guardado[k] = map.getPaintProperty(id, prop);
        map.setPaintProperty(id, prop + "-transition", { duration: 650 });
        map.setPaintProperty(id, prop, valor === null ? guardado[k] : valor);
      } catch (e) {}
    }
    function ajustarMapa() {
      if (!dentroDoMapa) return;
      var m = est.modo, c = est.camadas, predios, sel;
      if (m === "link") devolver();
      /* o nome do bairro caía em cima do lote e do volume: some por fade enquanto o estudo está aberto */
      (map.getStyle().layers || []).forEach(function (l) {
        if (l.type === "symbol" && (l["source-layer"] === "place" || l["source-layer"] === "poi")) { tinta(l.id, "text-opacity", 0); tinta(l.id, "icon-opacity", 0); }
      });
      if (m === "link") return;
      if (m === "planta") { predios = 0.1; sel = 0; }
      else if (m === "entorno") { predios = c.predios ? 0.95 : 0; sel = c.lote ? 1 : 0; }
      else { predios = 0.96; sel = atual() || !M ? 1 : 0; }
      ["predios-3d", "predios-perto", "predios-g1", "predios-g2", "predios-g3", "predios-g4"].forEach(function (id) { tinta(id, "fill-extrusion-opacity", predios); });
      tinta("predios-sel", "fill-extrusion-opacity", sel);
      var lote = m !== "entorno" || c.lote;
      tinta("lote-preenchimento", "fill-opacity", lote ? null : 0);
      tinta("lote-contorno", "line-opacity", lote ? null : 0);
      var ruas = m !== "entorno" || c.ruas;
      (map.getStyle().layers || []).forEach(function (l) {
        if (l.type === "line" && l["source-layer"] === "transportation") tinta(l.id, "line-opacity", ruas ? null : 0);
      });
    }
    function devolver() {
      Object.keys(guardado).forEach(function (k) {
        var q = k.split("|");
        try { map.setPaintProperty(q[0], q[1], guardado[k]); } catch (e) {}
      });
    }
    function atual() { return est.atual === null ? !temVolume() : est.atual; }
    var aoTema = function () { setTimeout(function () { ajustarMapa(); sombraDe = ""; redesenhar(); }, 0); };
    document.addEventListener("gabarito-tema", aoTema);

    /* ---------- a câmera (é a do mapa) ---------- */
    function alvo(H) {
      var cont = map.getContainer(), v2 = window.gabVoo, W = v2 ? v2.width : cont.clientWidth, m = est.modo;   // caixa voando entre as vistas: conta pelo destino
      H = H || altoMapa || cont.clientHeight;
      var pe = parseFloat(getComputedStyle(cont).getPropertyValue("--faixa-b")) || 0;
      var h = temVolume() ? (lei.carregando ? lei.pedida : lei.env.altura) : 0;
      var nw, nh, ft, fb, fr = 0, fl = 0, pitch = 48, giro = map.getBearing();
      /* ao lado, a ficha cobre a esquerda do mapa: o recorte e a planta ficam no meio do que se vê */
      var f = m !== "estudar" && document.documentElement.classList.contains("lado") && document.querySelector(".ficha");
      if (f) fl = Math.max(0, Math.min(W * 0.6, f.offsetLeft + f.offsetWidth - (v2 ? v2.left : cont.getBoundingClientRect().left)));
      raiz.style.setProperty("--e3d-esq", fl + "px");
      if (m === "planta") { nw = caixa[0] * 1.2 + 3; nh = caixa[1] * 1.2 + 3; ft = 16; fb = 74 + pe; pitch = 0; giro = 0; }
      else if (m === "entorno") { var rw = est.raio * (est.forma === "quadrado" ? 1.36 : 1.03) * (W < 600 ? 1.2 : 1.1) /* em perspectiva o lado de perto alarga */; nw = rw; nh = rw * 0.66 + 12; ft = 16; fb = 34 + pe; pitch = 42; }
      else {
        var justo = W < 600 ? 0.7 : 1;                    // no celular a tela é estreita: chega mais perto
        nw = Math.max(75, raioLote * 2.8, h * 1.1) * justo; nh = Math.max(56, h * 0.6 + raioLote * 1.7 + 14) * justo;
        ft = Math.min(46, H * 0.08); fb = pe + 8;                 // os controles ficam fora do desenho: o quadro é todo do lote e do céu
        if (H - fb < 420) { nw *= 0.8; nh *= 0.8; }              // desenho baixo: chega mais perto, o lote não pode virar um risco
      }
      var livre = Math.max(120, H - ft - fb), mpp = Math.max(nw / (Math.max(160, W - fr - fl) / 2 - 8), nh / (livre / 2));
      var zoom = Math.log2(CIRC * Math.cos(lat * RAD) / (512 * mpp));
      return { center: [lon, lat], zoom: Math.max(13.6, Math.min(19.4, zoom)), pitch: pitch, bearing: giro, padding: { top: ft, bottom: fb, left: fl, right: fr } };
    }
    var ultimoZoom = 0, voo = null, margem = null;
    /* Redimensionar a tela do mapa a cada quadro custa caro (metade dos quadros num celular). Durante a passagem a tela fica na altura
       MAIOR, uma vez só, e a caixa apenas a revela. Para a imagem ser a mesma de uma tela do tamanho da caixa, a distância focal (pelo
       campo de visão) e a margem de baixo acompanham a altura da caixa. No fim a tela volta ao tamanho dela, sem diferença visível. */
    var FOV0 = 0.6435011087932844, telaAlta = 0;
    function caixaH() { return map.getContainer().clientHeight; }
    function margemAgora() {
      var p = map.getPadding(), sobra = telaAlta ? telaAlta - caixaH() : 0;
      return margem || { top: p.top, bottom: Math.max(0, p.bottom - sobra), left: p.left, right: p.right };
    }
    function focal() {
      if (!telaAlta) return;
      var f = 2 * Math.atan(telaAlta / 2 / (caixaH() * 0.5 / Math.tan(FOV0 / 2)));
      map.transform.fov = f * 180 / Math.PI;                     // o MapLibre limita a 60 graus
    }
    function comMargem(m, H) { return { top: m.top, bottom: m.bottom + (telaAlta ? Math.max(0, telaAlta - H) : 0), left: m.left, right: m.right }; }
    function fixarTela(h) {
      var cont = map.getContainer(), m = margemAgora();
      telaAlta = Math.max(h, telaAlta, cont.clientHeight);
      cont.classList.add("tela-fixa");                            // mapa.js não mexe no tamanho enquanto isso
      map._containerDimensions = function () { return [cont.clientWidth, telaAlta]; };
      margem = m; map.resize(); focal(); map.setPadding(comMargem(m, cont.clientHeight));
      try { map.redraw(); } catch (e) {}
    }
    function soltarTela() {
      if (!telaAlta) return;
      var cont = map.getContainer(), m = margem || margemAgora();
      telaAlta = 0; margem = null;
      delete map._containerDimensions; map.transform.fov = FOV0 * 180 / Math.PI;
      cont.classList.remove("tela-fixa"); map.resize(); map.setPadding(m);
      try { map.redraw(); } catch (e) {}
    }
    /* o movimento é nosso, quadro a quadro: o easeTo do MapLibre erra o destino quando a margem (padding) muda junto com o centro */
    function ir(c, ms, alto) {
      map.stop();
      var p = margemAgora();
      if (alto) fixarTela(alto);
      var o = map.getCenter(), giro = ((c.bearing === undefined ? map.getBearing() : c.bearing) - map.getBearing() + 540) % 360 - 180;
      var fim = c.padding || p;
      voo = { t0: performance.now(), ms: document.hidden ? 0 : ms, de: [o.lng, o.lat, map.getZoom(), map.getPitch(), p.top, p.bottom, p.left, p.right], ate: [c.center[0], c.center[1], c.zoom, c.pitch, fim.top, fim.bottom, fim.left, fim.right], giro0: map.getBearing(), giro: c.bearing === undefined ? null : giro };
      if (!voo.ms) voar(performance.now()); else pedir();
    }
    function voar(agora) {
      var v = voo, f = v.ms ? Math.min(1, Math.max(0, (agora - v.t0) / v.ms)) : 1, s = suave(f);
      var n = v.de.map(function (x, i) { return x + (v.ate[i] - x) * s; });
      var H = caixaH();
      margem = { top: n[4], bottom: n[5], left: n[6], right: n[7] };
      focal();
      var j = { center: [n[0], n[1]], zoom: n[2], pitch: n[3], padding: comMargem(margem, H) };
      if (v.giro !== null) j.bearing = v.giro0 + v.giro * s;
      map.jumpTo(j);
      /* termina quando a câmera E a caixa chegaram */
      if (f >= 1 && voo === v && !map.getContainer().classList.contains("palco-anima")) { voo = null; soltarTela(); margem = null; sobrepor(); limite(); }
      else try { map.redraw(); } catch (e) {}
      return !!voo;
    }
    function mover(ms, H) {
      if (!dentroDoMapa) return;
      if (est.modo === "link") {                                 // o cartão do link não move a câmera; só acompanha a caixa
        var o = map.getCenter(); return ir({ center: [o.lng, o.lat], zoom: map.getZoom(), pitch: map.getPitch() }, ms, H || altoMapa);
      }
      var c = alvo(H); ultimoZoom = c.zoom;
      if (est.modo !== "planta") delete c.bearing;               // o rumo é o que a pessoa (ou o giro) deixou
      ir(c, ms, H || altoMapa);
    }

    /* ---------- a camada ---------- */
    function compilar(g) {
      var guardados = PROG && PROG.get(g);
      if (guardados) return guardados;
      var paralelo = g.getExtension("KHR_parallel_shader_compile");   // sem perguntar o resultado, a compilação não trava a câmera
      function prog(v, f, nomes) {
        var p = g.createProgram(), u = {}, pronto = false;
        [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]].forEach(function (s) { var sh = g.createShader(s[0]); g.shaderSource(sh, s[1]); g.compileShader(sh); g.attachShader(p, sh); });
        g.linkProgram(p);
        return { p: p, u: u, pronto: function () {
          if (pronto) return true;
          if (paralelo && !g.getProgramParameter(p, paralelo.COMPLETION_STATUS_KHR)) return false;
          if (!g.getProgramParameter(p, g.LINK_STATUS)) { console.error(g.getProgramInfoLog(p)); return false; }
          nomes.forEach(function (n) { u[n] = g.getUniformLocation(p, n); });
          return (pronto = true);
        } };
      }
      var r = { O: prog(VS_O, FS_O, ["cam", "luz", "usaZ", "modo", "cor", "corV", "corSol", "dirSol", "a", "dia", "brilho", "meia", "temV", "quadrado", "giro", "mapa", "mapaV", "taps"]), S: prog(VS_S, FSS, ["luz"]) };
      if (PROG) PROG.set(g, r);
      return r;
    }
    var camada = {
      id: "estudo-3d", type: "custom", renderingMode: "3d",
      onAdd: function (m, g) {
        gl = g;
        var c = compilar(g); P = c.O; S = c.S;
        sombra = criarSombra(g, 2048); sombraVol = criarSombra(g, 1024);
        din = vao(g, []);
        veuQuad = vao(g, [-4000, -4000, 0, 4000, -4000, 0, 4000, 4000, 0, -4000, -4000, 0, 4000, 4000, 0, -4000, 4000, 0]);
        g.bindVertexArray(null);
        sombraDe = ""; volDe = "";
        if (cena) usarCena(cena);
      },
      onRemove: function () { soltarCena(); },
      prerender: function (g) { if (M && S.pronto() && peso.k * peso.estudar > 0.002) sombras(g); },
      render: function (g, matriz) {
        if (!P || peso.k <= 0.002) { limparCeu(); return; }
        if (!P.pronto() || !S.pronto()) return void setTimeout(redesenhar, 40);
        desenhar(g, matriz);
      }
    };
    var glMapa = map.painter && map.painter.context.gl;
    var semGL = !(window.WebGL2RenderingContext && glMapa instanceof window.WebGL2RenderingContext);
    function ligarCamada() {
      if (semGL || map.getLayer(camada.id)) return;
      var simbolo = (map.getStyle().layers || []).filter(function (l) { return l.type === "symbol"; })[0];   // os nomes das ruas continuam por cima
      map.addLayer(camada, simbolo && simbolo.id);
    }

    /* ---------- cena ---------- */
    function soltarCena() { if (!M) return; [M.chao, M.entorno, M.doLote].forEach(function (m) { solta(gl, m); }); M = null; solta(gl, volume); solta(gl, arestas); volume = arestas = null; }
    function usarCena(r) {
      cena = r;
      if (!gl) return;
      soltarCena(); versao++;
      if (r.pronto) {
        var d = r.pronto;
        M = { chao: vao2(gl, d.chao, new Float32Array(d.chao.length / 3)), entorno: vao2(gl, d.entorno, d.entornoZ), doLote: vao2(gl, d.doLote, d.doLoteZ), base: d.base };
        $("[data-atual]").hidden = !d.doLote.length;
        volDe = ""; sombraDe = ""; gl.bindVertexArray(null);
        return;
      }
      var s = separar(r, true, ctx), R = est.raio;
      var terreno = s.por.terreno.length ? triangulos(s.por.terreno) : areaPlana(window.GabaritoExportar.nucleo.contorno(est.forma, [0, 0], R), 0);
      var zeros = []; for (var i = 0; i < terreno.length / 3; i++) zeros.push(0);
      M = { chao: vao2(gl, terreno, zeros), entorno: vao2(gl, triangulos(s.por.entorno), alturas(s.por.entorno)), doLote: vao2(gl, triangulos(s.por.doLote), alturas(s.por.doLote)),
        base: s.chaoLote };
      $("[data-atual]").hidden = !s.por.doLote.length;
      volDe = ""; sombraDe = "";
      gl.bindVertexArray(null);
    }
    /* o quadrado gira sem montar a cena de novo: ela vem redonda, até o canto, e o desenho corta o quadrado no ângulo pedido */
    function chave() { return est.modo !== "entorno" ? "300|circulo" : est.forma === "quadrado" ? Math.ceil(est.raio * 1.42) + "|circulo" : est.raio + "|circulo"; }
    function carregar() {
      var k = chave();
      if (semGL) {                                  // não adianta pedir para tentar de novo: este navegador não desenha em 3D
        carregando.classList.add("erro"); carregando.querySelector("span").textContent = "Este navegador não mostra as sombras em 3D. A planta do lote e o link funcionam.";
        if (!jaDesenhou) { jaDesenhou = true; resolver(); }
        return;
      }
      if (k === chaveCena) return;
      chaveCena = k;
      var q = k.split("|");
      carregando.classList.remove("erro", "some"); carregando.querySelector("span").textContent = "Calculando as sombras…";
      var p = cenas[k] || (cenas[k] = ctx.cena(+q[0], q[1]));
      p.then(function (r) {
        if (morto || k !== chaveCena) return;
        usarCena(r); ajustarMapa();
        carregando.classList.add("some");
        peso.cena = 0; para("cena", 1, 700);
        if (!jaDesenhou) { jaDesenhou = true; resolver(); }
      }).catch(function (e) {
        delete cenas[k];
        if (morto || k !== chaveCena) return;
        chaveCena = "";
        carregando.classList.remove("some"); carregando.classList.add("erro");
        carregando.querySelector("span").innerHTML = 'Não consegui calcular as sombras. <button type="button" data-denovo>Tentar de novo</button>';
        carregando.querySelector("[data-denovo]").addEventListener("click", carregar);
        if (!jaDesenhou) rejeitar(e);
      });
    }

    /* ---------- o que a lei permite ---------- */
    function temVolume() { return !!(lei.env && !lei.env.inconstruivel && (lei.mancha || lei.anel)); }
    function pedirEnvelope(espera) {
      if (!lei.tem || morto) return;
      var meu = ++lei.seq;
      lei.carregando = true; lei.erro = false; lei.motivo = ""; textosLei();
      clearTimeout(lei.timer);
      lei.timer = setTimeout(function () {
        var h = lei.pedida;
        Promise.resolve().then(function () { return ctx.envelope(h); }).then(function (env) {
          if (morto || meu !== lei.seq) return;                 // resposta velha
          var primeiro = !lei.env;
          lei.carregando = false;
          if (!env || (!env.inconstruivel && (!semFecho(env.anel) || !ehNum(env.altura)))) { lei.env = null; lei.anel = lei.mancha = null; }
          else {
            lei.env = env; lei.anel = semFecho(env.anel); lei.mancha = semFecho(env.mancha); lei.permeavel = semFecho(env.permeavel); lei.existente = (env.existente || []).map(semFecho).filter(Boolean);
            if (ehNum(env.altura_maxima)) lei.max = env.altura_maxima;
            lei.limite = env.limite || null;
            if (lei.max > 0) {
              inAlt.min = Math.min(3, lei.max); inAlt.max = lei.max;
              if (ehNum(env.altura)) lei.pedida = Math.min(env.altura, lei.max);
              else lei.pedida = Math.min(lei.pedida, lei.max);
              inAlt.value = lei.pedida;
            }
          }
          if (!base_ && lei.env && !lei.env.inconstruivel && ehNum(lei.env.altura)) base_ = { h: lei.env.altura, mancha: lei.mancha ? lei.env.area_mancha : null };
          volDe = ""; textosLei(); ajustarMapa();
          if (primeiro) { peso.vol = 0; para("vol", 1, 700); if (dentroDoMapa && !voo && Math.abs(alvo().zoom - ultimoZoom) > 0.2) mover(600); }
          redesenhar();
        }).catch(function (x) {
          if (morto || meu !== lei.seq) return;
          /* frase em português = a lei não deixa calcular neste lote (não adianta tentar de novo) */
          lei.motivo = x && /^[A-ZÀ-Ú].+\.$/.test(x.message) && !/fetch|network/i.test(x.message) ? x.message : "";
          lei.carregando = false; lei.erro = !lei.motivo; lei.env = null; lei.anel = lei.mancha = null; volDe = ""; textosLei(); redesenhar();
        });
      }, espera);
    }
    function textosLei() {
      var e = lei.env, alt = $("[data-alt]"), pav = $("[data-pav]"), max = $("[data-max]"), num = $("[data-num]"), aviso = $("[data-aviso]"), caixaLei = $("[data-lei]");
      if (est.modo === "planta") legendaPlanta();
      frases();
      var semDado = !lei.tem || (!e && !lei.carregando);
      caixaLei.classList.toggle("sem", semDado);
      caixaLei.classList.toggle("esperando", lei.carregando);
      inAlt.hidden = semDado || !(lei.max > 0);
      var h = e && !lei.carregando && ehNum(e.altura) ? e.altura : lei.pedida;
      if (semDado) {
        alt.textContent = "Não verificado"; pav.textContent = ""; max.textContent = ""; num.textContent = "";
        if (lei.erro) aviso.innerHTML = 'Não consegui calcular agora. <button type="button" data-denovo>Tentar de novo</button>';
        else aviso.textContent = lei.motivo || "Não verificado para este lote. O estudo mostra só o sol no que já existe.";   // texto do servidor: nunca como HTML
        var b = aviso.querySelector("[data-denovo]"); if (b) b.addEventListener("click", function () { pedirEnvelope(0); });
        return;
      }
      if (!e) { alt.textContent = "Calculando o volume…"; pav.textContent = ""; max.textContent = ""; num.textContent = ""; aviso.textContent = ""; return; }
      alt.textContent = m1(h) + " m";
      pav.textContent = "≈ " + Math.max(1, Math.round(h / 3)) + " pav.";
      max.title = lei.limite ? "Limite do " + lei.limite : "";
      max.textContent = lei.limite && lei.max > 0 ? "teto do lote: " + m1(lei.max) + " m" : lei.max >= 100 ? "recuos deixam 100 m+" : lei.max > 0 ? "recuos deixam até " + m1(lei.max) + " m" : "";
      if (e.inconstruivel) {
        num.textContent = "";
        aviso.textContent = lei.max > 0 ? "Nesta altura os recuos consomem o lote: não sobra área. Baixe a altura." : "Com os recuos da lei não sobra área para construir neste lote.";
        return;
      }
      function item(r, v) { return "<span>" + r + " <b>" + v + "</b></span>"; }
      num.innerHTML = item("Recuo das divisas", ehNum(e.lateral_m) ? m1(e.lateral_m) + " m" : "Não verificado") +
        item("Dentro dos recuos", ehNum(e.area) ? inteiro(e.area) + " m²" : "Não verificado") +
        item("Ocupa no chão", ehNum(e.area_mancha) && lei.mancha ? inteiro(e.area_mancha) + " m²" : "Não verificado");
      aviso.textContent = lei.limite ? "Preliminar. Altura limitada pelo " + lei.limite + "; o coeficiente (CA) pode limitar mais (veja a Viabilidade)." : "Preliminar, só pelos recuos: o coeficiente (CA) pode limitar mais (veja a Viabilidade).";
    }
    function alturaVolume() { return temVolume() ? (lei.carregando ? lei.pedida : lei.env.altura) : 0; }
    /* prisma da projeção máxima, com as linhas de pavimento (3 m) e as arestas */
    function refazerVolume() {
      var h = alturaVolume(), chao = M.base;
      var k = [h.toFixed(2), versao, lei.seq].join("|");
      if (k === volDe) return;
      volDe = k;
      solta(gl, volume); solta(gl, arestas); volume = arestas = null;
      var anel = lei.mancha || lei.anel;
      if (!temVolume() || h < 0.05 || !anel) return;
      var m = new window.GabaritoExportar.nucleo.Malha();
      m.prisma(anel, h, chao);
      var t = triangulos([{ malha: m }]), z = [];
      for (var i = 2; i < t.length; i += 3) z.push(t[i] - chao);
      volume = vao2(gl, t, z);
      var l = [], a2 = 0;
      anel.forEach(function (p, i) { var q = anel[(i + 1) % anel.length]; a2 += p[0] * q[1] - q[0] * p[1]; });
      var sentido = a2 > 0 ? 1 : -1;
      anel.forEach(function (p, i) {
        var q = anel[(i + 1) % anel.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, ox = dy / n * 0.06 * sentido, oy = -dx / n * 0.06 * sentido;
        function linha(z) { l.push(p[0] + ox, p[1] + oy, z, q[0] + ox, q[1] + oy, z); }
        for (var z = 3; z < h - 0.6; z += 3) linha(z);
        linha(h + 0.05);
        /* aresta vertical só nos cantos de verdade (curva fatiada não vira um código de barras) */
        var a = anel[(i + anel.length - 1) % anel.length], vx = p[0] - a[0], vy = p[1] - a[1], v = Math.hypot(vx, vy) || 1;
        if ((vx * dx + vy * dy) / (v * n) < 0.94) l.push(p[0] + ox, p[1] + oy, 0, p[0] + ox, p[1] + oy, h);
      });
      arestas = vao(gl, l);
    }

    /* ---------- desenho ---------- */
    function solAgora() { var s = sol(est.ano, est.mes, est.dia, est.min, lat, lon); s.v = vetorSol(s.alt, s.az - conv); return s; }
    function luzDe(s) { return paralela([0, 0, M ? M.base : 0], s.alt > 0.5 ? s.v : [0, 0, 1], meiaSombra, meiaSombra, meiaSombra * 4).m; }
    function faz(g, m) { if (m && m.n) { g.bindVertexArray(m.a); g.drawArrays(g.TRIANGLES, 0, m.n); } }
    function sombras(g) {
      var s = solAgora(), a = atual();
      refazerVolume();
      var k = [s.v.join(","), versao, volDe, a].join("|");
      if (k === sombraDe) return;
      sombraDe = k;
      g.useProgram(S.p); g.uniformMatrix4fv(S.u.luz, false, luzDe(s));
      g.enable(g.DEPTH_TEST); g.depthMask(true); g.depthFunc(g.LEQUAL); g.depthRange(0, 1); g.disable(g.BLEND); g.disable(g.STENCIL_TEST); g.disable(g.CULL_FACE); g.disable(g.SCISSOR_TEST);
      g.colorMask(false, false, false, false);
      g.bindFramebuffer(g.FRAMEBUFFER, sombra.fbo); g.viewport(0, 0, 2048, 2048); g.clearDepth(1); g.clear(g.DEPTH_BUFFER_BIT);
      g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(1.5, 3);
      faz(g, M.chao); faz(g, M.entorno); if (a) faz(g, M.doLote);
      g.bindFramebuffer(g.FRAMEBUFFER, sombraVol.fbo); g.viewport(0, 0, 1024, 1024); g.clear(g.DEPTH_BUFFER_BIT);
      faz(g, volume);                               // o volume vai num mapa só dele: a sombra que ELE faz sai destacada
      g.disable(g.POLYGON_OFFSET_FILL); g.colorMask(true, true, true, true);
      g.bindVertexArray(null); g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight);
    }
    /* metros da cena -> mercator do mapa (a grade UTM é girada ~0,4 grau do norte verdadeiro) */
    function matrizDe(matriz) {
      var mc = window.maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0), e = mc.meterInMercatorCoordinateUnits();
      var co = Math.cos(conv * RAD), se = Math.sin(conv * RAD);
      var mod = [e * co, e * se, 0, 0, e * se, -e * co, 0, 0, 0, 0, e, 0, mc.x + (desvio[0] * co + desvio[1] * se) * e, mc.y + (desvio[0] * se - desvio[1] * co) * e, 0, 1];
      var o = new Float32Array(16);
      for (var c = 0; c < 4; c++) for (var l = 0; l < 4; l++) o[c * 4 + l] = matriz[l] * mod[c * 4] + matriz[4 + l] * mod[c * 4 + 1] + matriz[8 + l] * mod[c * 4 + 2] + matriz[12 + l] * mod[c * 4 + 3];
      return o;
    }
    function desenhar(g, matriz) {
      var T = tema(), s = solAgora(), u = P.u, R = est.raio, a = atual();
      desenharCeu(matrizDe(matriz), s);
      var ke = M ? peso.k * peso.estudar * peso.cena : 0, kr = peso.k * peso.entorno, kp = peso.k * peso.planta;
      if (M) refazerVolume();
      var h = alturaVolume(), kv = peso.k * peso.estudar * peso.vol;
      var mpp = CIRC * Math.cos(lat * RAD) / (512 * Math.pow(2, map.getZoom()));
      g.bindVertexArray(null); g.useProgram(P.p);
      g.uniformMatrix4fv(u.cam, false, matrizDe(matriz)); g.uniformMatrix4fv(u.luz, false, luzDe(s));
      g.uniform3fv(u.dirSol, s.alt > 0.5 ? s.v : [0, 0, 1]); g.uniform1f(u.dia, Math.max(0, Math.min(1, s.alt / 6)));
      g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, sombraVol.tex); g.uniform1i(u.mapaV, 1);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, sombra.tex); g.uniform1i(u.mapa, 0);
      g.uniform1i(u.taps, voo || map.isMoving() ? 3 : 8);   // menos amostras de sombra com a câmera andando
      g.uniform2f(u.giro, Math.cos(est.giro * RAD), Math.sin(est.giro * RAD));
      g.disable(g.STENCIL_TEST); g.disable(g.CULL_FACE); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL);
      /* 1º só a profundidade dos nossos triângulos (chão e prédios), depois a tinta em cima deles */
      g.depthMask(true); g.clearDepth(1); g.clear(g.DEPTH_BUFFER_BIT); g.colorMask(false, false, false, false);
      g.uniform1f(u.usaZ, 0); g.uniform1i(u.modo, 1); g.uniform1f(u.a, 0);
      var comPredios = peso.planta < 0.5 && (est.modo !== "entorno" || est.camadas.predios);
      if (M) { g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(2, 2); faz(g, M.chao); g.disable(g.POLYGON_OFFSET_FILL); }
      if (M && comPredios) { faz(g, M.entorno); if (a || est.modo === "entorno") faz(g, M.doLote); }
      g.colorMask(true, true, true, true); g.depthMask(false);
      /* lote grande ou sem 3D: o mapa não tem prédios em pé, então eles entram aqui, por fade, antes das sombras */
      var kpr = M && !map.getLayer("predios-3d") ? peso.k * peso.cena * (1 - peso.planta) * (est.modo !== "entorno" || est.camadas.predios ? 1 : 0) : 0;
      if (kpr > 0.002) {
        g.uniform1i(u.modo, 6); g.uniform1f(u.a, kpr); g.uniform1f(u.meia, R); g.uniform1f(u.quadrado, est.forma === "quadrado" && est.modo === "entorno" ? 1 : 0); g.uniform3fv(u.cor, T.predio); faz(g, M.entorno);
        if (a || est.modo === "entorno") { g.uniform3fv(u.cor, T.borda); faz(g, M.doLote); }
      }
      if (ke > 0.002) {
        g.uniform1i(u.modo, 0); g.uniform3fv(u.cor, T.sombra); g.uniform3fv(u.corV, T.sombraVol); g.uniform3fv(u.corSol, T.sol);
        g.uniform1f(u.a, T.forca * ke); g.uniform1f(u.brilho, T.brilho); g.uniform1f(u.meia, meiaSombra); g.uniform1f(u.temV, volume ? 1 : 0); g.uniform1f(u.quadrado, 0); 
        g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(2, 2); faz(g, M.chao); g.disable(g.POLYGON_OFFSET_FILL);
        faz(g, M.entorno); if (a) faz(g, M.doLote);
      }
      var t;
      function dinamica(t, cor, alfa, modo) {
        if (!t.length || alfa <= 0.003) return;
        g.bindVertexArray(din.a); g.bindBuffer(g.ARRAY_BUFFER, din.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(t), g.DYNAMIC_DRAW);
        g.uniform1f(u.usaZ, 1); g.uniform1i(u.modo, modo || 1); g.uniform3fv(u.cor, cor); g.uniform1f(u.a, alfa);
        g.drawArrays(g.TRIANGLES, 0, t.length / 3);
      }
      function chaoZero() { return 0.15; }
      if (kr > 0.002) {                                   // o recorte: a borda marcada e o resto esmaecido (não apagado)
        var quad = est.forma === "quadrado" ? 1 : 0;
        if (M && est.camadas.terreno) {
          g.uniform1f(u.usaZ, 0); g.uniform1i(u.modo, 5); g.uniform3fv(u.cor, T.tinta); g.uniform1f(u.a, kr * 0.34); g.uniform1f(u.meia, R); g.uniform1f(u.quadrado, quad);
          g.uniform1f(u.brilho, R > 200 ? 5 : 2);               // curvas de nível: o relevo aparece no mapa plano sem manchar
          faz(g, M.chao);
        }
        g.uniform1f(u.quadrado, quad); g.uniform1f(u.meia, R);
        g.bindVertexArray(veuQuad.a); g.uniform1f(u.usaZ, 1); g.uniform1i(u.modo, 4); g.uniform3fv(u.cor, T.veu); g.uniform1f(u.a, 0.62 * kr); g.drawArrays(g.TRIANGLES, 0, 6);
        t = []; faixaAnel(t, window.GabaritoExportar.nucleo.contorno(est.forma, [0, 0], R, est.giro), 2.6 * mpp, chaoZero);
        g.depthFunc(g.ALWAYS); dinamica(t, T.borda, kr); g.depthFunc(g.LEQUAL);
      }
      if (kp > 0.002) {                                   // planta: envelope, projeção, permeável e construções sobre o próprio mapa
        g.depthFunc(g.ALWAYS);
        var ver = est.camadas, cheio = lei.env && !lei.env.inconstruivel;
        aneis.forEach(function (an) { dinamica(areaPlana(an, 0), T.chao, kp * 0.85); });
        if (cheio && ver.permeavel && lei.permeavel) { dinamica(areaPlana(lei.permeavel, 0), T.permeavel, kp * 0.34); t = []; faixaAnel(t, lei.permeavel, 1.2 * mpp, chaoZero); dinamica(t, T.permeavel, kp); }
        if (ver.existente && lei.existente) lei.existente.forEach(function (an) { dinamica(areaPlana(an, 0), T.tinta, kp * 0.14); var te = []; faixaAnel(te, an, 1.2 * mpp, chaoZero, 3 * mpp, 3 * mpp); dinamica(te, T.tinta, kp * 0.6); });
        if (cheio && ver.projecao && lei.mancha) { dinamica(areaPlana(lei.mancha, 0), T.mancha, kp * 0.16); dinamica(areaPlana(lei.mancha, 0), T.mancha, kp * 0.5, 2); t = []; faixaAnel(t, lei.mancha, 1.6 * mpp, chaoZero); dinamica(t, T.mancha, kp); }
        if (cheio && ver.envelope && lei.anel) { t = []; faixaAnel(t, lei.anel, 1.8 * mpp, chaoZero, 8 * mpp, 5 * mpp); dinamica(t, T.tinta, kp * 0.85); }
        if (ver.lote) { t = []; aneis.forEach(function (an) { faixaAnel(t, an, 2.6 * mpp, chaoZero); }); dinamica(t, T.tinta, kp); }
        g.depthFunc(g.LEQUAL);
      }
      if (M && kv > 0.002 && volume && temVolume()) {
        var alfa = kv * (lei.carregando && lei.pedida > (lei.env.altura || 0) + 0.2 ? 0.62 : 1);
        t = []; if (lei.anel) { faixaAnel(t, lei.anel, 1.6 * mpp, chaoZero, 7 * mpp, 4 * mpp); faixaAnel(t, lei.anel, 1.6 * mpp, function () { return h; }, 7 * mpp, 4 * mpp); dinamica(t, T.env, kv); }
        g.depthMask(true); g.uniform1f(u.usaZ, 0); g.uniform1i(u.modo, 3); g.uniform3fv(u.cor, T.volume); g.uniform1f(u.a, alfa); g.uniform1f(u.temV, 0);
        g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(1, 1); faz(g, volume); g.disable(g.POLYGON_OFFSET_FILL);
        if (arestas) { g.bindVertexArray(arestas.a); g.uniform1f(u.usaZ, 1); g.uniform1i(u.modo, 1); g.uniform3fv(u.cor, T.aresta); g.uniform1f(u.a, 0.55 * alfa); g.drawArrays(g.LINES, 0, arestas.n); }
      }
      g.depthMask(true); g.bindVertexArray(null);
    }

    /* ---------- o modelo do sol sobre o lote ----------
       Uma cúpula em volta do lote com o caminho do sol no dia escolhido (e, apagados, os de junho e dezembro). Cada ponto sai da
       mesma conta que faz a sombra (sol + vetorSol), projetado pela matriz do próprio mapa: gira e inclina junto com ele. O raio é
       dado em pixels de tela, para a cúpula caber no desenho em qualquer aproximação. */
    var ceuDe = "", astroDe = "", arcos = {};
    function limparCeu() { if (ceuDe || astroDe) { ceu.textContent = astro_.textContent = ""; ceuDe = astroDe = ""; } }
    function arco(mes, dia) {
      var k = est.ano + "-" + mes + "-" + dia, m, p, l = [];
      if (arcos[k]) return arcos[k];
      for (m = 270; m <= 1200; m += 10) { p = sol(est.ano, mes, dia, m, lat, lon); if (p.alt >= 0) l.push({ v: vetorSol(p.alt, p.az - conv), m: m, alt: p.alt }); }
      return (arcos[k] = l);
    }
    function desenharCeu(M4, s) {
      var tela = map.getCanvas(), W = tela.clientWidth, H = tela.clientHeight, cont = map.getContainer(), livre = cont.clientHeight - (parseFloat(cont.style.getPropertyValue("--faixa-b")) || 0);
      var forca = peso.k * peso.estudar * peso.ceu;
      ceu.style.opacity = astro_.style.opacity = forca.toFixed(2);
      if (forca < 0.02 || livre < 150) return limparCeu();
      var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mpp = CIRC * Math.cos(lat * RAD) / (512 * Math.pow(2, map.getZoom()));
      var Rpx = Math.min(W * 0.36, livre * 0.46, 330), R = Rpx * mpp;
      /* duas folhas: a do céu (arcos, rosa dos ventos) só muda com a câmera ou o dia; a do sol muda com a hora. Arrastar a hora
         redesenha só a segunda, que é pequena */
      var vista = [est.mes, est.dia, W, H, livre, M4[0].toFixed(3), M4[1].toFixed(3), M4[5].toFixed(3), M4[12].toFixed(4), M4[13].toFixed(4), M4[15].toFixed(4)].join("|");
      var some = arco(est.mes, est.dia).filter(function (q) { return q.m % 180 === 0 && Math.abs(q.m - est.min) <= 75; }).map(function (q) { return q.m; }).join(",");
      var fazCeu = vista + "|" + some !== ceuDe, fazAstro = vista + "|" + est.min !== astroDe;
      if (!fazCeu && !fazAstro) return;
      function pt(x, y, z) {
        var w = M4[3] * x + M4[7] * y + M4[11] * z + M4[15];
        if (w <= 0) return null;
        return [((M4[0] * x + M4[4] * y + M4[8] * z + M4[12]) / w + 1) / 2 * W, (1 - (M4[1] * x + M4[5] * y + M4[9] * z + M4[13]) / w) / 2 * H];
      }
      function noCeu(v, r) { return pt(cx + v[0] * (r || R), cy + v[1] * (r || R), v[2] * (r || R)); }
      function xy(p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }
      function linha(pontos, cls) {
        var d = "", ant = false;
        pontos.forEach(function (p) { if (!p) { ant = false; return; } d += (ant ? "L" : "M") + xy(p); ant = true; });
        return d ? '<path class="' + cls + '" d="' + d + '"/>' : "";
      }
      function texto(p, t, cls) {   // nunca sai da tela
        if (!p) return "";
        var x = Math.max(16, Math.min(W - 16, p[0])), y = Math.max(12, Math.min(livre - 8, p[1]));
        return '<text class="' + (cls || "") + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '">' + t + "</text>";
      }
      var svg = "", i;
      function folha(el, html) { el.setAttribute("viewBox", "0 0 " + W + " " + H); el.style.width = W + "px"; el.style.height = H + "px"; el.innerHTML = html; }
      if (fazCeu) { ceuDe = vista + "|" + some;
      var anel = [];
      for (i = 0; i <= 72; i++) { var v0 = vetorSol(0, i * 5 - conv); anel.push(noCeu(v0)); }
      svg += linha(anel, "anel");
      [["N", 0], ["L", 90], ["S", 180], ["O", 270]].forEach(function (c) {
        var v = vetorSol(0, c[1] - conv), a = noCeu(v, R * 0.94), b = noCeu(v, R);
        if (a && b) svg += linha([a, b], "marca");
        svg += texto(noCeu(v, R * 1.09), c[0], c[0] === "N" ? "card n" : "card");
      });
      [[6, 21, "jun"], [12, 21, "dez"]].forEach(function (d) {
        if (Math.abs((est.mes - d[0]) * 30 + est.dia - d[1]) < 8) return;
        var l = arco(d[0], d[1]), alto = l.reduce(function (m, q) { return q.alt > m.alt ? q : m; }, l[0]);
        var rot = l[Math.round(l.length * (d[2] === "jun" ? 0.72 : 0.28))] || alto;
        svg += linha(l.map(function (q) { return noCeu(q.v); }), "outro") + texto(noCeu(rot.v, R * 1.1), d[2], "mes");
      });
      var hojeArco = arco(est.mes, est.dia), pts = hojeArco.map(function (q) { return noCeu(q.v); });
      svg += linha(pts, "dia-fundo") + linha(pts, "dia");
      hojeArco.forEach(function (q, k) {
        if (q.m % 180 !== 0) return;                              // 6h, 9h, 12h, 15h, 18h
        var p = pts[k], f = noCeu(q.v, R * 1.11);
        if (p) svg += '<circle class="tique" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.6"/>';
        if (Math.abs(q.m - est.min) > 75) svg += texto(f, q.m / 60 + "h", "hora");
      });
      folha(ceu, svg);
      }
      if (!fazAstro) return;
      astroDe = vista + "|" + est.min; svg = "";
      if (s.alt > 0) {
        var p = noCeu(s.v), pe_ = noCeu([s.v[0], s.v[1], 0]), meio = noCeu(s.v, R * 0.3), centro = pt(cx, cy, 0);
        if (p && pe_) svg += linha([p, pe_], "prumo") + linha([pe_, centro], "prumo");
        if (p && meio) {
          var dx = meio[0] - p[0], dy = meio[1] - p[1], n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
          svg += linha([[p[0] + ux * 17, p[1] + uy * 17], meio], "raio") + '<path class="ponta" d="M' + xy(meio) + "L" + xy([meio[0] - ux * 9 - uy * 5, meio[1] - uy * 9 + ux * 5]) + "L" + xy([meio[0] - ux * 9 + uy * 5, meio[1] - uy * 9 - ux * 5]) + 'Z"/>';
        }
        if (p) {
          var raios = "";
          for (i = 0; i < 8; i++) { var an = i * Math.PI / 4; raios += "M" + xy([p[0] + 12 * Math.cos(an), p[1] + 12 * Math.sin(an)]) + "L" + xy([p[0] + 17 * Math.cos(an), p[1] + 17 * Math.sin(an)]); }
          svg += '<g class="astro" data-x="' + p[0].toFixed(1) + '" data-y="' + p[1].toFixed(1) + '"><path d="' + raios + '"/><circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="9"/></g>';
          svg += texto([p[0], p[1] - 27], hora(est.min), "agora");
        }
      }
      folha(astro_, svg);
    }

    function rumo(a) { return ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"][Math.round(a / 45) % 8]; }
    /* ---------- em palavras ---------- */
    var base_ = null;   // a primeira altura mostrada: é contra ela que se compara
    function sombraM(h, alt) { return h / Math.tan(alt * RAD); }
    function metros_(v) { return v < 10 ? m1(Math.round(v * 2) / 2) : inteiro(v); }
    var fraseDe = "";
    function frases() {
      var s = solAgora(), h = alturaVolume(), e = lei.env, f, m = "";
      if (s.alt <= 0.3) f = "<b>Às " + hora(est.min) + " o sol " + (est.min < 720 ? "ainda não nasceu" : "já se pôs") + ".</b> Sem sol, não há sombra para comparar.";
      else {
        var onde = s.alt > 80 ? "O sol está quase a pino" : "O sol vem do " + rumo(s.az) + (s.alt < 20 ? ", baixo" : s.alt < 50 ? ", a meia altura" : ", alto");
        f = "<b>Às " + hora(est.min) + ": " + onde.charAt(0).toLowerCase() + onde.slice(1) + "</b> (" + Math.round(s.alt) + "°).";
        if (s.alt > 80) f += " As sombras quase somem debaixo dos prédios.";
        else f += " Sombras para o " + rumo((s.az + 180) % 360) + (h > 0 ? (s.alt < 5 ? ", muito compridas." : "; a do seu prédio: uns <b>" + metros_(sombraM(h, s.alt)) + " m</b> em chão plano.") : ".");
      }
      if (h > 0 && base_ && !lei.carregando) {
        if (Math.abs(h - base_.h) < 0.15) m = lei.max > base_.h + 0.5 ? "Aumente a altura para ver o que muda." : "";
        else {
          m = "<b>De " + m1(base_.h) + " para " + m1(h) + " m:</b> ";
          if (s.alt >= 5 && s.alt <= 80) m += "sombra de " + metros_(sombraM(base_.h, s.alt)) + " para " + metros_(sombraM(h, s.alt)) + " m";
          else m += (h > base_.h ? "prédio mais alto" : "prédio mais baixo");
          var a0 = base_.mancha, a1 = e && lei.mancha ? e.area_mancha : null;
          if (a0 != null && a1 != null && Math.abs(a1 - a0) >= 1) m += "; no chão, de " + inteiro(a0) + " para " + inteiro(a1) + " m²";
          m += ".";
        }
      } else if (h > 0 && lei.carregando) m = "Refazendo o volume…";
      if (f + m === fraseDe) return;
      fraseDe = f + m;
      $("[data-frase]").innerHTML = f; $("[data-mudou]").innerHTML = m;
    }
    var textoInfo = "";
    function sobrepor() {
      if (!dentroDoMapa) return;
      var s = solAgora(), giro = map.getBearing();
      var txt = est.modo === "estudar" ? "" :
        est.modo === "entorno" ? (est.forma === "quadrado" ? "Recorte quadrado · " + 2 * est.raio + " m de lado" + (est.giro ? " · girado " + est.giro + "°" : "") : "Recorte · raio de " + est.raio + " m") : "Planta vista de cima";
      if (txt !== textoInfo) { textoInfo = txt; $("[data-info]").textContent = txt; $("[data-info]").hidden = !txt; }
      var botao = $("[data-atual]"), a = String(atual());
      if (botao.getAttribute("aria-pressed") !== a) botao.setAttribute("aria-pressed", a);
      // a cada movimento do mapa: só grava no DOM o que mudou (agulha, sol e escala costumam ficar iguais de um quadro ao outro)
      var an = (s.az - giro) * RAD, an2 = "rotate(" + (-giro).toFixed(1) + ")", cx = (16 * Math.sin(an)).toFixed(1), cy = (-16 * Math.cos(an)).toFixed(1);
      var vis = est.modo === "estudar" && s.alt > 0 ? "" : "none";
      var mpp = CIRC * Math.cos(lat * RAD) / (512 * Math.pow(2, map.getZoom()));
      var metros = [2, 5, 10, 20, 50, 100, 200].filter(function (v) { return v / mpp <= 90; }).pop() || 2, larg = Math.round(metros / mpp) + "px";
      var o = sobreposto;
      if (o.ag !== an2) { o.ag = an2; $("[data-agulha]").setAttribute("transform", an2); }
      if (o.cx !== cx || o.cy !== cy || o.vis !== vis) {
        var astro = $("[data-astro]"); o.cx = cx; o.cy = cy; o.vis = vis;
        astro.setAttribute("cx", cx); astro.setAttribute("cy", cy); astro.style.display = vis;
      }
      if (o.larg !== larg || o.m !== metros) { var esc = $("[data-escala]"); o.larg = larg; o.m = metros; esc.firstChild.style.width = larg; esc.lastChild.textContent = metros + " m"; }
    }
    var sobreposto = {};
    var aoMover = function () { if (!voo) sobrepor(); };          // durante a passagem os textos esperam a câmera parar
    map.on("move", aoMover);
    function legendaPlanta() {
      var semEnv = !(lei.env && !lei.env.inconstruivel);
      $("[data-legenda]").innerHTML = '<span><i class="lote"></i>Lote</span>' + (semEnv ?
        "<span>" + (lei.env ? "Sem área que sobre após os recuos" : "Afastamentos: Não verificado") + "</span>" :
        (est.camadas.envelope ? '<span><i class="env"></i>Afastamentos</span>' : "") + (lei.mancha && est.camadas.projecao ? '<span><i class="mancha"></i>Projeção máxima</span>' : "") + (lei.permeavel && est.camadas.permeavel ? '<span><i class="perm"></i>Permeável</span>' : "") + (lei.existente && lei.existente.length && est.camadas.existente ? '<span><i class="exist"></i>Construções de 2015</span>' : "") + "<span class=\"mono\">para " + m1(lei.env.altura) + " m</span>");
    }

    /* ---------- controles ---------- */
    function rotulos() {
      inMin.value = est.min; $("[data-hora]").textContent = hora(est.min); frases();
    }
    function parar() { est.tocando = false; var b = $("[data-tocar]"); b.textContent = "▶"; b.setAttribute("aria-label", "Passar o dia"); }
    $("[data-tocar]").addEventListener("click", function () {
      if (est.tocando) return parar();
      est.tocando = true; gravaAntes = 0; this.textContent = "❚❚"; this.setAttribute("aria-label", "Parar"); pedir();
    });
    inMin.addEventListener("input", function () { parar(); est.min = +inMin.value; rotulos(); pedir(); });
    inAlt.addEventListener("input", function () {
      lei.pedida = +inAlt.value;
      pedirEnvelope(200);                                          // o volume acompanha o dedo; a projeção chega do servidor
      pedir();
    });
    $$("[data-d]").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = b.getAttribute("data-d");
        if (d === "hoje") { est.ano = hoje.getUTCFullYear(); est.mes = hoje.getUTCMonth() + 1; est.dia = hoje.getUTCDate(); }
        else { var q = d.split("-"); est.mes = +q[0]; est.dia = +q[1]; }
        $$("[data-d]").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
        frases(); pedir();
      });
    });
    $("[data-atual]").addEventListener("click", function () {
      est.atual = this.getAttribute("aria-pressed") !== "true";
      this.setAttribute("aria-pressed", String(est.atual)); ajustarMapa(); pedir();
    });
    function zoom(f, ms) { if (voo) return; map.easeTo({ zoom: Math.max(13.6, Math.min(19.5, map.getZoom() + Math.log2(f))), duration: ms === undefined ? 300 : ms, essential: true }); }
    $$("[data-zoom]").forEach(function (b) { b.addEventListener("click", function () { zoom(+b.getAttribute("data-zoom")); }); });
    $("[data-vista]").addEventListener("click", function () {
      if (voo) return;
      var cima = map.getPitch() > 8;
      map.easeTo({ pitch: cima ? 0 : est.modo === "entorno" ? 42 : 48, bearing: cima ? 0 : map.getBearing(), duration: 600, essential: true });
    });
    var sumirDica = 0;
    var cont = map.getContainer();
    function roda(e) {
      if (!dentroDoMapa) return;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.004), 0); return; }
      $("[data-dica]").classList.add("ve"); clearTimeout(sumirDica); sumirDica = setTimeout(function () { $("[data-dica]").classList.remove("ve"); }, 1100);
    }
    cont.addEventListener("wheel", roda, { passive: false });
    function trocar() { if (chave() !== chaveCena) { para("cena", 0, 200); carregar(); } }
    window.GabaritoEstudo = function () {      // fora de GabaritoSol: este arquivo pode ser carregado de novo pela outra janela
      return { ano: est.ano, mes: est.mes, dia: est.dia, min: est.min, anel: temVolume() ? (lei.mancha || lei.anel) : null, h: alturaVolume() };
    };

    /* o limite de zoom do estudo (13,5) volta assim que a câmera não está mais longe: entrar vindo do Mercado o baixa por um momento */
    function limite() { if (dentroDoMapa && map.getMinZoom() < 13.5) try { map.setMinZoom(Math.min(13.5, map.getZoom())); } catch (e) {} }
    var api = {
      pronto: pronto,
      /* a câmera do mapa sai de onde está e vai até o enquadramento; a camada entra junto. alto = altura final da caixa */
      entrar: function (alto, ms) {
        if (morto) return;
        dentroDoMapa = true; altoMapa = alto; est.pausado = false;
        ligarCamada();
        raiz.classList.remove("e3d-fora");
        try { map.touchZoomRotate.enable(); } catch (e) {}
        map.setMinZoom(Math.min(13.5, map.getZoom()));   // vindo de longe (Mercado), o limite não dá um pulo de zoom; volta a 13,5 no fim do movimento
        ajustarMapa(); para("k", 1, ms); mover(ms, alto); pedir();
      },
      /* para um movimento em andamento onde ele está: quem for mandar na câmera agora (o Mercado, a "A lei") não é atropelado */
      largar: function () { if (morto) return; voo = null; soltarTela(); margem = null; limite(); },
      /* volta para a pose dada (a da "A lei"), sem mexer no rumo: a câmera só se afasta e deita de novo */
      sair: function (pose, ms) {
        if (morto) return;
        dentroDoMapa = false; parar(); devolver();
        raiz.classList.add("e3d-fora");
        try { map.touchZoomRotate.disable(); } catch (e) {}
        para("k", 0, ms);
        if (pose) ir({ center: pose.center, zoom: pose.zoom, pitch: pose.pitch, padding: pose.padding }, ms, Math.max(caixaH(), window.gabAltoDe || 0));   // a caixa ainda sai do tamanho antigo (v2.js voa)
        else api.largar();
      },
      modo: function (nome) {
        if (["estudar", "entorno", "planta", "link"].indexOf(nome) < 0 || morto) return;
        if (nome === est.modo) return;
        est.modo = nome;
        if (nome !== "estudar") parar();
        raiz.className = "e3d e3d-" + nome + (dentroDoMapa ? "" : " e3d-fora");
        if (nome === "planta") legendaPlanta();
        $("[data-legenda]").hidden = semGL;
        ["estudar", "entorno", "planta"].forEach(function (n) { para(n, n === nome ? 1 : 0, dentroDoMapa ? 700 : 0); });
        if (nome !== "link") trocar();
        ajustarMapa(); mover(900); pedir();
      },
      ceu: function (ver) { if (!morto && (ver ? 1 : 0) !== peso.ceu) para("ceu", ver ? 1 : 0, dentroDoMapa ? 500 : 0); },
      camadas: function (c) { Object.keys(est.camadas).forEach(function (k) { if (c && k in c) est.camadas[k] = !!c[k]; }); ajustarMapa(); if (est.modo === "planta") legendaPlanta(); pedir(); },
      raio: function (m) { m = +m; if (!(m > 0) || m === est.raio) return; est.raio = m; if (est.modo === "entorno") { trocar(); mover(700); } pedir(); },
      forma: function (f) { f = f === "quadrado" ? "quadrado" : "circulo"; if (f === est.forma) return; est.forma = f; if (est.modo === "entorno") { trocar(); mover(700); } pedir(); },
      girar: function (g) { g = +g || 0; if (g === est.giro) return; est.giro = g; if (est.modo === "entorno") sobrepor(); redesenhar(); },
      pausar: function () { est.pausado = true; parar(); },
      retomar: function () { if (morto) return; est.pausado = false; pedir(); },
      redimensionar: function (alto, ms) { if (morto || !dentroDoMapa) return; limite(); if (alto) altoMapa = alto; mover(ms === undefined ? 300 : ms); pedir(); },
      destruir: function () {
        if (morto) return;
        devolver(); voo = null; soltarTela(); morto = true; clearTimeout(lei.timer); clearTimeout(sumirDica); if (fila) cancelAnimationFrame(fila);
        map.off("move", aoMover); cont.removeEventListener("wheel", roda); document.removeEventListener("gabarito-tema", aoTema);
        try { if (map.getLayer(camada.id)) map.removeLayer(camada.id); } catch (e) {}
        raiz.remove(); doca.remove(); delete window.GabaritoEstudo;
      }
    };
    rotulos(); textosLei(); carregar(); pedirEnvelope(0);
    return api;
  }

  window.GabaritoSol = { abrir: abrir, montar: montar, nucleo: nucleo };
})();
