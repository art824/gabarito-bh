/* Artes da home (Mercado, A ficha, Potencial, Antes e depois): quatro cenas da mesma maquete de papel
   (docs/estetica_home.md). Um só WebGL desenha todas; cada figura recebe a cópia num canvas comum.
   Só monta perto da tela e só desenha enquanto aparece. */
(function () {
  "use strict";
  if (window.__vizuHome) return;
  window.__vizuHome = true;
  var BASE = document.currentScript.src.replace(/vizu\.js.*$/, "");
  var FUNDO = "#FBF8EE", PAPEL = "#F3ECDD", TINTA = "#14202C", PREDIO = "#DDD5BF", LINHA = "#A59B80", FINA = "#CFC5AD", TERRA = "#B0402C";

  function nitido(v) { var k = window.devicePixelRatio || 1; return Math.round(v * k) / k; }
  function hex(s) { var n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  function mistura(a, b, t) { a = hex(a); b = hex(b); return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  function milhar(n) { return Math.round(n).toLocaleString("pt-BR"); }
  /* a curva de todas as artes: cubic-bezier(.2,.7,.2,1) */
  function curva(x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var a = 0, b = 1, t = x, i;
    for (i = 0; i < 14; i++) { t = (a + b) / 2; if (3 * (1 - t) * (1 - t) * t * .2 + 3 * (1 - t) * t * t * .2 + t * t * t < x) a = t; else b = t; }
    return 3 * (1 - t) * (1 - t) * t * .7 + 3 * (1 - t) * t * t + t * t * t;
  }

  /* ---------- o desenhista (um para a página toda) ---------- */
  var gl, tela, perdeu = false, P1, P2, P0, sombraTex, sombraFbo, LADO = 1024, SOL = (function () { var v = [-.62, .5, .92], l = Math.hypot(v[0], v[1], v[2]); return v.map(function (a) { return a / l; }); })();
  var VS = "#version 300 es\nin vec3 p;in vec3 n;uniform mat4 M,S;uniform vec3 e,d;uniform vec2 r;out vec3 vs;out vec3 vn;" +
    "void main(){vec3 q=p*e;q=vec3(q.x*r.x-q.y*r.y,q.x*r.y+q.y*r.x,q.z)+d;vn=vec3(n.x*r.x-n.y*r.y,n.x*r.y+n.y*r.x,n.z);gl_Position=M*vec4(q,1.);vs=(S*vec4(q+vn*.35,1.)).xyz*.5+.5;}";
  var FS = "#version 300 es\nprecision highp float;precision highp sampler2DShadow;in vec3 vs;in vec3 vn;uniform vec3 c,sol;uniform float a,f;uniform sampler2DShadow T;out vec4 o;" +
    "void main(){float s=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)s+=texture(T,vec3(vs.xy+vec2(i,j)*.0021,vs.z-.0016));s/=25.;" +
    "if(vs.x<0.||vs.x>1.||vs.y<0.||vs.y>1.)s=1.;" +
    "vec3 k=vec3(1.);if(vn.z<.5){float l=dot(normalize(vn.xy),normalize(sol.xy));float t=smoothstep(-.25,.55,l);k=mix(vec3(.747,.728,.67),vec3(.87,.855,.81),t);s=mix(1.,s,t);}" +
    "s=mix(1.,s,f);o=vec4(c*k*mix(vec3(.80,.775,.73),vec3(1.),s),a);}";
  var VSs = "#version 300 es\nin vec3 p;uniform mat4 M;uniform vec3 e,d;uniform vec2 r;void main(){vec3 q=p*e;q=vec3(q.x*r.x-q.y*r.y,q.x*r.y+q.y*r.x,q.z)+d;gl_Position=M*vec4(q,1.);}";
  var FSs = "#version 300 es\nprecision mediump float;void main(){}";
  /* linha com espessura em pixels */
  var VSl = "#version 300 es\nin vec3 p;in vec3 q;in vec2 l;uniform mat4 M;uniform vec3 e,d;uniform vec2 r,px;uniform float w;" +
    "vec4 f(vec3 a){a*=e;return M*vec4(vec3(a.x*r.x-a.y*r.y,a.x*r.y+a.y*r.x,a.z)+d,1.);}" +
    "void main(){vec4 a=f(p),b=f(q);vec2 v=(b.xy/b.w-a.xy/a.w)*px;v=length(v)>0.?normalize(v):vec2(1.,0.);vec4 c=l.x<.5?a:b;" +
    "vec2 k=vec2(-v.y,v.x)*l.y+v*(l.x<.5?-.5:.5);c.xy+=k*w/px*c.w;c.z-=.0016*c.w;gl_Position=c;}";
  var FSl = "#version 300 es\nprecision mediump float;uniform vec4 c;out vec4 o;void main(){o=c;}";
  function programa(vs, fs, nomes) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(p, o); });
    nomes.forEach(function (n, i) { gl.bindAttribLocation(p, i, n); });
    gl.linkProgram(p);
    var u = {}, k, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (k = 0; k < n; k++) { var nome = gl.getActiveUniform(p, k).name; u[nome] = gl.getUniformLocation(p, nome); }
    return { p: p, u: u };
  }
  function liga() {
    if (gl) return true;
    tela = document.createElement("canvas");
    gl = tela.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) return false;
    tela.addEventListener("webglcontextlost", function () { perdeu = true; });   // a última imagem de cada arte fica no lugar
    P1 = programa(VS, FS, ["p", "n"]); P0 = programa(VSs, FSs, ["p"]); P2 = programa(VSl, FSl, ["p", "q", "l"]);
    sombraTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sombraTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, LADO, LADO, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x[0], x[1]); });
    sombraFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sombraFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sombraTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
  function triangula(P) {
    var n = P.length, idx = [], T = [], area = 0, i, guarda = 0;
    for (i = 0; i < n; i++) { idx.push(i); area += P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1]; }
    var s = area > 0 ? 1 : -1;
    function lado(a, b, c) { return s * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); }
    i = 0;
    while (idx.length > 3 && guarda++ < 4 * n) {
      var m = idx.length, a = idx[(i + m - 1) % m], b = idx[i % m], c = idx[(i + 1) % m], ok = lado(P[a], P[b], P[c]) > 0;
      for (var k = 0; ok && k < m; k++) {
        var q = idx[k];
        if (q !== a && q !== b && q !== c && lado(P[a], P[b], P[q]) >= 0 && lado(P[b], P[c], P[q]) >= 0 && lado(P[c], P[a], P[q]) >= 0) ok = false;
      }
      if (ok) { T.push(a, b, c); idx.splice(i % m, 1); guarda = 0; } else i++;
    }
    for (i = 1; i + 1 < idx.length; i++) T.push(idx[0], idx[i], idx[i + 1]);
    return { t: T, s: s };
  }
  function vao(dados, tams) {
    var v = gl.createVertexArray(), b = gl.createBuffer(), soma = tams.reduce(function (a, x) { return a + x; }, 0), o = 0;
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dados), gl.STATIC_DRAW);
    tams.forEach(function (t, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, t, gl.FLOAT, false, soma * 4, o * 4); o += t; });
    gl.bindVertexArray(null);
    return { v: v, n: dados.length / soma };
  }
  /* segmentos -> retângulos finos */
  function riscos(S) {
    var V = [];
    S.forEach(function (s) { [[0, -.5], [1, -.5], [1, .5], [0, -.5], [1, .5], [0, .5]].forEach(function (k) { V.push(s[0][0], s[0][1], s[0][2], s[1][0], s[1][1], s[1][2], k[0], k[1]); }); });
    return vao(V, [3, 3, 2]);
  }

  /* ---------- a cena: peças de papel, com movimento pela mesma curva ---------- */
  function Cena() { this.pecas = []; this.anda = []; this.t = 0; this.suja = true; }
  /* P: contorno; o: h, x, y, z, cor, linha (cor), w (px), quinas, a, sombra, giro */
  Cena.prototype.folha = function (P, o) {
    var V = [], n = P.length, tr = triangula(P), S = [], i;
    tr.t.forEach(function (k) { V.push(P[k][0], P[k][1], 1, 0, 0, 1); });
    for (i = 0; i < n; i++) {
      var a = P[i], b = P[(i + 1) % n], c = P[(i + n - 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (!L) continue;
      var nx = tr.s * dy / L, ny = -tr.s * dx / L;
      [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]].forEach(function (q) { V.push(q[0][0], q[0][1], q[1], nx, ny, 0); });
      S.push([[a[0], a[1], 1], [b[0], b[1], 1]]);
      if (o.quinas !== false) {
        S.push([[a[0], a[1], 0], [b[0], b[1], 0]]);
        var ex = a[0] - c[0], ey = a[1] - c[1], M = Math.hypot(ex, ey) || 1;
        if (Math.abs(ex * dy - ey * dx) / (M * L) > .3) S.push([[a[0], a[1], 0], [a[0], a[1], 1]]);
      }
    }
    return this.poe(o, vao(V, [3, 3]), o.linha ? riscos(S) : null, P);
  };
  /* risco solto: lista de contornos ou traços */
  Cena.prototype.risco = function (L, o) {
    var S = [];
    L.forEach(function (P) { for (var i = 0; i + 1 < P.length; i++) S.push([[P[i][0], P[i][1], P[i][2] || 0], [P[i + 1][0], P[i + 1][1], P[i + 1][2] || 0]]); });
    return this.poe(o, null, riscos(S), null);
  };
  Cena.prototype.poe = function (o, malha, linhas, P) {
    var p = { malha: malha, linhas: linhas, P: P, x: o.x || 0, y: o.y || 0, z: o.z || 0, h: o.h == null ? 1 : o.h, ex: 1, ey: 1, giro: o.giro || 0, a: o.a == null ? 1 : o.a,
      cor: typeof o.cor === "string" ? hex(o.cor) : o.cor || [1, 1, 1], linha: o.linha ? hex(o.linha) : null, w: o.w || 1.5, la: o.la == null ? 1 : o.la, sombra: o.sombra !== false };
    this.pecas.push(p); return p;
  };
  Cena.prototype.vai = function (p, alvo, ms, espera) {
    var eu = this;
    Object.keys(alvo).forEach(function (k) {
      var v = alvo[k]; if (typeof v === "string") v = hex(v);
      eu.anda = eu.anda.filter(function (m) { return m.p !== p || m.k !== k; });
      eu.anda.push({ p: p, k: k, de: p[k], ate: v, t0: eu.t + (espera || 0), ms: ms || 900 });
    });
  };
  Cena.prototype.avanca = function (dt) {
    var eu = this; this.t += dt;
    if (this.anda.length) this.suja = true;
    this.anda = this.anda.filter(function (m) {
      if (eu.t < m.t0) return true;
      if (!m.foi) { m.foi = true; m.de = m.p[m.k]; }
      var f = curva((eu.t - m.t0) / m.ms);
      m.p[m.k] = Array.isArray(m.ate) ? m.ate.map(function (v, i) { return m.de[i] + (v - m.de[i]) * f; }) : m.de + (m.ate - m.de) * f;
      return f < 1;
    });
  };
  function camera(c, asp, estreita) {   // no celular o número ocupa mais da cena: ela recua e desce
    var az = c.az, el = c.el, d = c.d * (estreita ? 1.12 : 1), sy = c.sy - (estreita ? .08 : 0), f = 1 / Math.tan(.21), perto = d * .3, longe = d * 2.4,
      o = [c.x + Math.sin(az) * -Math.cos(el) * d, c.y - Math.cos(az) * Math.cos(el) * d, c.z + Math.sin(el) * d];
    var zx = (o[0] - c.x) / d, zy = (o[1] - c.y) / d, zz = (o[2] - c.z) / d, l = Math.hypot(zx, zy), xx = -zy / l, xy = zx / l,
      yx = -zz * xy, yy = zz * xx, yz = zx * xy - zy * xx, A = (longe + perto) / (perto - longe), B = 2 * longe * perto / (perto - longe),
      tx = -(xx * o[0] + xy * o[1]), ty = -(yx * o[0] + yy * o[1] + yz * o[2]), tz = -(zx * o[0] + zy * o[1] + zz * o[2]),
      M = [f / asp * xx, f * yx, A * zx, -zx, f / asp * xy, f * yy, A * zy, -zy, 0, f * yz, A * zz, -zz, f / asp * tx, f * ty, A * tz + B, -tz];
    for (var i = 0; i < 16; i += 4) { M[i] += c.sx * M[i + 3]; M[i + 1] += sy * M[i + 3]; }
    return M;
  }
  function luz(c) {   // projeção reta a partir do sol, do tamanho da cena
    var R = c.raio, s = SOL, l = Math.hypot(s[0], s[1]), xx = -s[1] / l, xy = s[0] / l, yx = -s[2] * xy, yy = s[2] * xx, yz = s[0] * xy - s[1] * xx, k = 1 / R, z = -1 / (R * 2);
    var M = [xx * k, yx * k, s[0] * z, 0, xy * k, yy * k, s[1] * z, 0, 0, yz * k, s[2] * z, 0, 0, 0, 0, 1];
    for (var i = 0; i < 3; i++) M[12 + i] = -(M[i] * c.lx + M[4 + i] * c.ly);
    return M;
  }
  function projeta(M, x, y, z) {
    var w = M[3] * x + M[7] * y + M[11] * z + M[15];
    return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w * .5 + .5, .5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w * .5, w];
  }
  function noMundo(p, x, y, z) { var c = Math.cos(p.giro), s = Math.sin(p.giro); x *= p.ex; y *= p.ey; return [x * c - y * s + p.x, x * s + y * c + p.y, z * p.h + p.z]; }
  var chao;
  Cena.prototype.desenha = function (ctx, W, H) {
    var c = this.cam, M = camera(c, W / H, this.cssW < 420), S = luz(c), eu = this, PX = W / this.cssW;
    this.M = M;
    if (tela.width < W || tela.height < H) { tela.width = Math.max(tela.width, W); tela.height = Math.max(tela.height, H); }
    if (!chao) chao = vao([-1, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, -1, -1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, -1, 1, 0, 0, 0, 1], [3, 3]);
    function forma(u, p) { gl.uniform3f(u.e, p.ex, p.ey, p.h); gl.uniform3f(u.d, p.x, p.y, p.z); gl.uniform2f(u.r, Math.cos(p.giro), Math.sin(p.giro)); }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sombraFbo); gl.viewport(0, 0, LADO, LADO); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P0.p); gl.uniformMatrix4fv(P0.u.M, false, S);
    this.pecas.forEach(function (p) { if (!p.malha || !p.sombra || p.a < .5 || p.h <= 0 || p.ey <= 0) return; forma(P0.u, p); gl.bindVertexArray(p.malha.v); gl.drawArrays(gl.TRIANGLES, 0, p.malha.n); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    var f = hex(FUNDO); gl.clearColor(f[0], f[1], f[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    function solidos(lista) {
      gl.useProgram(P1.p); gl.uniformMatrix4fv(P1.u.M, false, M); gl.uniformMatrix4fv(P1.u.S, false, S); gl.uniform3fv(P1.u.sol, SOL); gl.uniform1f(P1.u.f, c.sombra == null ? 1 : c.sombra); gl.uniform1i(P1.u.T, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sombraTex);
      lista.forEach(function (p) { if (!p.malha || p.a <= .004 || p.h <= 0 || p.ey <= 0) return; forma(P1.u, p); gl.uniform3fv(P1.u.c, p.cor); gl.uniform1f(P1.u.a, p.a); gl.bindVertexArray(p.malha.v); gl.drawArrays(gl.TRIANGLES, 0, p.malha.n); });
    }
    function linhas(lista) {
      gl.useProgram(P2.p); gl.uniformMatrix4fv(P2.u.M, false, M); gl.uniform2f(P2.u.px, W / 2, H / 2);
      lista.forEach(function (p) { if (!p.linhas || p.a * p.la <= .004 || p.h <= 0 || p.ey <= 0) return; forma(P2.u, p); gl.uniform1f(P2.u.w, p.w * PX); gl.uniform4f(P2.u.c, p.linha[0], p.linha[1], p.linha[2], p.la * (p.a < 1 && p.malha ? Math.min(1, p.a * 3) : p.a)); gl.bindVertexArray(p.linhas.v); gl.drawArrays(gl.TRIANGLES, 0, p.linhas.n); });
    }
    var cheias = this.pecas.filter(function (p) { return p.a >= .995; }), leves = this.pecas.filter(function (p) { return p.a < .995; });
    solidos([{ malha: chao, x: 0, y: 0, z: -.02, h: 1, ex: 9999, ey: 9999, giro: 0, cor: f, a: 1 }].concat(cheias)); linhas(cheias);
    gl.depthMask(false); solidos(leves); linhas(leves); gl.depthMask(true);
    gl.bindVertexArray(null);
    ctx.drawImage(tela, 0, tela.height - H, W, H, 0, 0, W, H);
    this.suja = false;
  };

  function ret(w, h, x, y) { x = x || 0; y = y || 0; return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]; }
  function anel(P) { return P.concat([P[0]]); }
  function pares(a) { var P = [], i; for (i = 0; i < a.length; i += 2) P.push([a[i], a[i + 1]]); return P; }
  /* o quarteirão real do lote de exemplo (R. Célio de Castro, 777): metros, eixo do lote na vertical; de perto3d.bin */
  var LOTE = pares([6.1, 31.3, -6.5, 30.9, -6.2, 10.4, -6.5, -29.5, 6.1, -28.9]);
  var MEU = pares([-5.1, 24, 4.8, 23.5, 5.4, -.6, 2.8, -.3, 3.5, -24.9, -4.6, -25.5]);
  var VIZINHOS = [[12, 19.8, -27.9, 20.2, 25.9, 28.4, 26, 28, -27.8], [12, 8.7, 24.5, 16.3, 24.9, 17.2, -28.1, 9, -28.1], [6, -18.1, -31.1, -18.4, -8.4, -10.1, -8.3, -9.4, -30.9],
    [12, -29.9, -31.6, -30, -25.4, -33.5, -25.8, -34.2, -3.2, -30.6, -3.3, -30.9, 7.9, -22.8, 8.5, -21.6, -31.5], [6, -13.5, 8.4, -13.3, 17.7, -7.6, 17.7, -7.4, 8.9], [7, -15.9, 17.6, -15.6, 26.4, -7.7, 25.9, -7.1, 17.8]]
    .map(function (v) { return { h: v[0], P: pares(v.slice(1)) }; });

  /* ---------- as quatro cenas ----------
     cada uma recebe ui {num, rot, etiq(chave, texto, forte), ...} e devolve { escolhe(i), passo() } */
  var CENAS = {
    mercado: function (cena, ui, D) {
      var CH = ["apartamento", "casa", "terreno"], NOME = ["Apartamento", "Casa", "Terreno"], t = 0, sel = D.meu, K = 1 / 42, F = [], sobre = null;
      var foco = [250, 60];
      D.bairros.forEach(function (b) {
        var A = 0, cx = 0, cy = 0, Q = b.a[0];
        Q.forEach(function (p, i) { var q = Q[(i + 1) % Q.length], c = p[0] * q[1] - q[0] * p[1]; A += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c; });
        cx /= 3 * A; cy /= 3 * A;
        if (Math.hypot(cx - foco[0], cy - foco[1]) > 2350) return;
        b.a.forEach(function (a) {
          var P = a.slice(0, -1).map(function (p) { return [(p[0] - cx) * K, (p[1] - cy) * K]; });
          F.push({ b: b, p: cena.folha(P, { x: (cx - foco[0]) * K, y: (cy - foco[1]) * K, h: .1, cor: PAPEL, linha: FUNDO, w: 1.5, quinas: false }) });
        });
      });
      cena.cam = { x: 0, y: 0, z: 0, az: 0, el: .88, d: 372, sx: .12, sy: -.16, raio: 96, lx: 0, ly: 0 };
      function pinta(ms) {
        var com = F.filter(function (f) { return f.b.v[CH[t]]; }), vs = com.map(function (f) { return f.b.v[CH[t]][0]; }), mi = Math.min.apply(null, vs), ma = Math.max.apply(null, vs);
        F.forEach(function (f) {
          var v = f.b.v[CH[t]], eu = f.b.n === sel, k = v ? (v[0] - mi) / Math.max(1, ma - mi) : 0;
          cena.vai(f.p, { h: v ? v[0] / 430 + (eu ? 2 : 0) : 1.2, cor: eu ? TERRA : v ? mistura(PAPEL, TERRA, .14 + .36 * k) : "#EDE6D3" }, ms || 1100);
        });
        var meu = F.filter(function (f) { return f.b.n === sel; })[0].b.v[CH[t]];
        ui.numero(meu ? "R$ " + milhar(meu[0]) : "Poucas compras", meu ? "por m² · " + NOME[t].toLowerCase() + " · " + sel + (meu[2] ? " · poucos casos" : "") : NOME[t].toLowerCase() + " · " + sel + " · BH inteira: R$ " + milhar(D.tipos[CH[t]].cidade) + " por m²", !meu);
        ui.marca(t);
        etiquetas();
      }
      function etiquetas() {
        var com = F.filter(function (f) { return f.b.v[CH[t]] && f.b.n !== sel && !f.b.v[CH[t]][2]; }).sort(function (a, b) { return a.b.v[CH[t]][0] - b.b.v[CH[t]][0]; }), L = [];
        F.some(function (f) { if (f.b.n === sel) { L.push({ p: f.p, t: sel, extra: 1 }); return true; } });
        if (sobre && sobre.b.n !== sel) L.push({ p: sobre.p, t: texto(sobre) });
        else if (com.length > 1) L.push({ p: com[com.length - 1].p, t: texto(com[com.length - 1]) }, { p: com[0].p, t: texto(com[0]) });
        ui.etiquetas(L.map(function (l) { return { t: l.t, extra: l.extra, forte: l.forte, em: function () { return noMundo(l.p, 0, l.t === sel ? -7 : 0, 1); } }; }));
      }
      function texto(f) { var v = f.b.v[CH[t]]; return f.b.n + (v ? " · R$ " + milhar(v[0]) : " · poucas compras"); }
      function acha(x, y) {
        var melhor = null, w = 1e9;
        F.forEach(function (f) {
          var dentro = false, Q = f.p.P.map(function (q) { var m = noMundo(f.p, q[0], q[1], 1); return projeta(cena.M, m[0], m[1], m[2]); }), i, j;
          for (i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > y) !== (Q[j][1] > y) && x < (Q[j][0] - Q[i][0]) * (y - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) dentro = !dentro;
          if (dentro && Q[0][2] < w) { w = Q[0][2]; melhor = f; }
        });
        return melhor;
      }
      pinta(1600);
      return {
        escolhe: function (i) { t = i; pinta(); },
        toca: function (x, y) { var f = acha(x, y); if (!f) return false; sel = f.b.n; sobre = null; if (!f.b.v[CH[t]]) { var o = CH.findIndex(function (c) { return f.b.v[c]; }); if (o >= 0) t = o; } pinta(); return true; },
        passa: function (x, y) { var f = x == null ? null : acha(x, y); if (f !== sobre) { sobre = f; etiquetas(); } return !!f; },
        passo: function () { sel = D.meu; t = t ? 0 : 1; pinta(); }
      };
    },

    potencial: function (cena, ui, D, fig) {
      var Z = [["OP-3", 1, 5], ["OP-2", 1, 3.5], ["OM-2", 1, 1.3], ["PA-3", .8, 1]], z = 0, regua = document.getElementById("mq-area"), saida = document.getElementById("mq-area-valor"), area = +regua.value, V = [], N = 7, E = 2.3;
      cena.cam = { x: 0, y: 0, z: 0, az: -.5, el: .84, d: 190, sx: .10, sy: -.23, raio: 74, lx: 0, ly: 0 };
      var mesa = cena.folha(ret(1, 1), { h: .8, z: 0, cor: PAPEL, linha: FINA, w: 1 }), viz = [[12, 15, -1, 15, 9], [12, 18, -1, -6, 6], [12, 15, 1, 12, 7], [12, 20, 1, -8, 11]].map(function (v) {
        return { lado: v[2], w: v[0], o: v, p: cena.folha(ret(v[0], v[1]), { h: v[4], z: .8, y: v[3], cor: PREDIO, linha: LINHA, w: 1 }) };
      });
      var terreno = cena.folha(ret(1, 1), { h: .8, z: .8, cor: FUNDO, linha: TINTA });
      for (var i = 0; i < N; i++) V.push(cena.folha([[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]], { h: 0, z: 1.6, cor: FUNDO, linha: TINTA }));
      function pinta(ms) {
        var bas = Z[z][1], max = Z[z][2], L = Math.sqrt(area / 1.7), C = L * 1.7, cortes = [0], k, S = [];
        for (k = 1; k < max + 1e-6; k++) cortes.push(k);
        [bas, max].forEach(function (c) { if (!cortes.some(function (x) { return Math.abs(x - c) < 1e-6; })) cortes.push(c); });
        cortes = cortes.filter(function (c) { return c <= max + 1e-6; }).sort(function (a, b) { return a - b; });
        for (k = 0; k + 1 < cortes.length; k++) S.push([cortes[k], cortes[k + 1]]);
        cena.vai(terreno, { ex: L, ey: C }, ms); cena.vai(mesa, { ex: L + 46, ey: C + 12 }, ms);
        viz.forEach(function (v) { cena.vai(v.p, { x: v.lado * (L / 2 + 5 + v.w / 2), y: v.o[3] * C / 34 }, ms); });
        cena.vai(cena.cam, { d: 128 + C * 1.8, z: 4 + max * .9, raio: 46 + C * .7 }, ms);
        V.forEach(function (p, i) {
          var s = S[i];
          if (!s) return cena.vai(p, { h: 0, z: 1.6 + (S.length - 1) * 4.1, cor: TERRA }, ms);
          var andar = Math.floor(s[0] + 1e-6), terra = s[0] >= bas - 1e-6;
          if (p.h <= .01) { p.ey = C * (s[1] - s[0]); p.ex = L; p.y = -C / 2 + (s[0] - andar) * C; }
          cena.vai(p, { ex: L, ey: C * (s[1] - s[0]), y: -C / 2 + (s[0] - andar) * C, z: 1.6 + andar * 4.1, h: E, cor: terra ? TERRA : FUNDO }, ms, i * 70);
          p.linha = hex(terra ? "#7E2A1C" : TINTA);
        });
        saida.textContent = milhar(area) + " m²";
        ui.numero(milhar(area * max) + " m²", "no CA máximo " + Z[z][2].toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + ", zona " + Z[z][0]);
        ui.marca(z);
        ui.etiquetas([{ t: "Básico " + bas.toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + " · " + milhar(area * bas) + " m²", em: function () { return noMundo(V[0], .5, .35, .5); }, lado: 1 },
          { t: "Terreno · " + milhar(area) + " m²", em: function () { return noMundo(terreno, 0, -.5, .5); }, abaixo: 1 }]);
      }
      regua.addEventListener("input", function () { ui.pausa(); area = +regua.value; pinta(350); });
      pinta(1400);
      return { escolhe: function (i) { z = i; pinta(900); }, passo: function () { z = (z + 1) % 4; pinta(900); } };
    },

    ficha: function (cena, ui) {
      var fig = document.getElementById("a-ficha"), itens = [].slice.call(fig.querySelectorAll("[data-item]")), textos = [].slice.call(fig.querySelectorAll("[data-texto]"));
      cena.cam = { x: 0, y: 0, z: 26, az: -.42, el: .7, d: 362, sx: .14, sy: -.14, raio: 100, sombra: .35, lx: 0, ly: 0 };
      var QUADRA = ret(78, 74), camadas = [], sel = 0, parado = false, montado = false, PASSO = 15.5;
      function nova(nome, base) { var c = { nome: nome, base: base, P: [] }; camadas.push(c); return c; }
      function mete(c, p, z, cor) { c.P.push({ p: p, z: z, cor: hex(cor), linha: p.linha }); }
      var c = nova("Dados do lote", 0);
      mete(c, cena.folha(QUADRA, { h: .8, cor: FUNDO, linha: TINTA }), 0, FUNDO);
      mete(c, cena.risco(VIZINHOS.map(function (v) { return anel(v.P); }), { linha: LINHA, w: 1.2 }), .85, LINHA);
      mete(c, cena.folha(LOTE, { h: .5, cor: TERRA, linha: TERRA }), .8, TERRA);
      c = nova("Zoneamento", 1);
      mete(c, cena.folha(QUADRA, { h: .8, cor: PAPEL, linha: TINTA }), 0, "#EFE0CF");
      mete(c, cena.folha([[-39, -37], [-20, -37], [-20, 37], [-39, 37]], { h: .4, cor: PAPEL }), .8, "#DDB3A0");
      mete(c, cena.folha([[18.4, 4], [39, 4], [39, 37], [18.4, 37]], { h: .4, cor: PAPEL }), .8, "#E6CAB8");
      mete(c, cena.risco([anel(LOTE)], { linha: TERRA, w: 2 }), 1.3, TERRA);
      c = nova("Proteção cultural", 2);
      mete(c, cena.folha(QUADRA, { h: .8, cor: FUNDO, linha: TINTA }), 0, FUNDO);
      VIZINHOS.forEach(function (v) { mete(c, cena.folha(v.P, { h: v.h * .62, cor: PREDIO, linha: LINHA, w: 1 }), .8, PREDIO); });
      mete(c, cena.risco([anel(LOTE)], { linha: TERRA, w: 2 }), .9, TERRA);
      c = nova("Afastamentos", 3);
      mete(c, cena.folha(LOTE, { h: .8, cor: FUNDO, linha: TINTA }), 0, FUNDO);
      mete(c, cena.risco([anel(MEU), [[0, -29.2], [0, -25.2]], [[0, 31.1], [0, 23.8]], [[-6.3, 0], [-4.9, 0]], [[5.4, 0], [6.1, 0]]], { linha: TERRA, w: 2 }), .9, TERRA);
      c = nova("Potencial", 4);
      [0, 1, 2, 3].forEach(function (i) { mete(c, cena.folha(MEU, { h: 2.6, cor: TERRA, linha: "#7E2A1C", w: 1.2 }), i * 3, TERRA); });
      c = nova("Altura", 5);
      mete(c, cena.folha(ret(46, 74), { h: .3, cor: FUNDO, linha: TINTA, a: .34, sombra: false }), 0, "#E9DFC8");
      /* a ordem da lista ao lado: zona, patrimônio, potencial, afastamentos, altura, dados, CAD (montado), tudo */
      var QUAL = [1, 2, 4, 3, 5, 0, -1, -2];
      function pinta(ms) {
        var q = QUAL[sel]; montado = q === -1;
        camadas.forEach(function (c, i) {
          var z = montado ? (i < 3 ? i * .05 : i === 3 ? .95 : i === 4 ? 1.8 : 24) : c.base * PASSO + (q < 0 || i < q ? 0 : i > q ? 11 : 4.5);
          c.P.forEach(function (k, j) {
            var fora = q >= 0 && i !== q;
            cena.vai(k.p, { z: z + k.z, cor: fora ? k.cor.map(function (v, n) { return v + (hex(FUNDO)[n] - v) * .62; }) : k.cor, la: fora ? .38 : 1 }, ms || 1000, montado ? (5 - i) * 40 : i * 40);
          });
        });
        cena.vai(cena.cam, { z: montado ? 8 : 40, d: montado ? 268 : 362, sx: montado ? .1 : .14, sy: montado ? -.18 : -.14, sombra: montado ? 1 : .35 }, ms || 1000);
        itens.forEach(function (b, i) { b.setAttribute("aria-pressed", i === sel); }); textos.forEach(function (p, i) { p.classList.toggle("vale", i === sel); });
        ui.marca(montado ? 1 : 0);
      }
      itens.forEach(function (b, i) {
        b.addEventListener("click", function () { parado = true; sel = i; pinta(900); });
        b.addEventListener("pointerenter", function (e) { if (e.pointerType !== "mouse") return; ui.pausa(); if (sel !== i) { sel = i; pinta(700); } });
      });
      ui.numero("8 respostas", "sobre o lote, numa consulta");
      pinta(1);
      return { escolhe: function () {}, passo: function () { if (parado) return; sel = (sel + 1) % 8; pinta(900); } };
    },

    antes: function (cena, ui) {
      var NOMES = ["SIURBE", "GeoSiurbe", "Plantas CP", "BHMAP", "Anexo XII", "CINDACTA"], linhas = [].slice.call(document.querySelectorAll("#antes-depois [data-passo]")), depois = false, F = [], G = [];
      cena.cam = { x: 0, y: 0, z: 0, az: -.28, el: .84, d: 262, sx: .02, sy: -.2, raio: 84, lx: 0, ly: 0 };
      var LUGAR = [[-42, 22, .16], [-4, 27, -.12], [35, 20, .1], [-36, -17, -.14], [4, -13, .09], [42, -19, -.18]];
      LUGAR.forEach(function (l, i) {
        var o = { x: l[0], y: l[1], giro: l[2] }, texto = [], k;
        var p = cena.folha(ret(27, 33), { x: o.x, y: o.y, giro: o.giro, h: .8, cor: i % 2 ? PAPEL : FUNDO, linha: TINTA });
        /* cada folha tem o seu desenho: texto, mapa ou tabela */
        if (i % 3 === 0) for (k = 0; k < 7; k++) texto.push([[-9.5, 10 - k * 3.4], [k % 3 === 2 ? 2 : 9.5, 10 - k * 3.4]]);
        else if (i % 3 === 1) texto = [[[-13, 4], [13, 9]], [[-13, -7], [13, -2]], [[-5, 16], [-2, -16]], [[6, 16], [8, -16]]];
        else for (k = 0; k < 5; k++) texto.push([[-9.5, 10 - k * 5], [9.5, 10 - k * 5]], [[-9.5 + k * 4.75, 10], [-9.5 + k * 4.75, -10]]);
        var r = cena.risco(texto, { x: o.x, y: o.y, z: .9, giro: o.giro, linha: LINHA, w: 1.2 });
        F.push({ p: p, r: r, o: o });
      });
      /* a ficha: uma folha só, com o quarteirão em cima */
      var ESC = .72, f = function (P) { return P.map(function (q) { return [q[0] * ESC, q[1] * ESC]; }); };
      function g(p, z, h) { G.push({ p: p, z: z, h: h }); }
      g(cena.folha(ret(64, 58), { h: 0, cor: FUNDO, linha: TINTA }), 0, 1);
      VIZINHOS.forEach(function (v) { g(cena.folha(f(v.P), { h: 0, cor: PREDIO, linha: LINHA, w: 1 }), 1, v.h * ESC); });
      g(cena.folha(f(LOTE), { h: 0, cor: TERRA, linha: "#7E2A1C", w: 1.2 }), 1, .5);
      g(cena.folha(f(MEU), { h: 0, cor: TERRA, linha: "#7E2A1C", w: 1.2 }), 1.5, 13 * ESC);
      function pinta(ms) {
        F.forEach(function (k, i) {
          var o = k.o, a = depois ? { x: 0, y: 0, z: i * .12, giro: 0 } : { x: o.x, y: o.y, z: 0, giro: o.giro }, e = depois ? i * 70 : 260 + i * 70;
          cena.vai(k.p, a, ms, e); cena.vai(k.r, { x: a.x, y: a.y, z: a.z + .9, giro: a.giro, la: depois ? 0 : 1 }, ms, e);
          cena.vai(k.p, { h: depois ? .3 : .8 }, ms, e);
        });
        G.forEach(function (k, i) { cena.vai(k.p, { h: depois ? k.h : 0, z: depois ? k.z + 1.2 : 0 }, depois ? 900 : 500, depois ? 620 + i * 60 : 0); });
        cena.vai(cena.cam, { d: depois ? 212 : 262 }, 1200);
        ui.numero(depois ? "1 busca" : "6 consultas", depois ? "e a ficha do lote abre pronta" : "em lugares diferentes, para um lote só");
        ui.marca(depois ? 1 : 0);
        rotula(-1);
      }
      function rotula(q) { ui.etiquetas(depois ? [] : F.map(function (k, i) { return { t: NOMES[i], forte: i === q, em: function () { return noMundo(k.p, 0, -11, 1); } }; })); }
      linhas.forEach(function (l, i) {
        l.addEventListener("pointerenter", function (e) {
          if (e.pointerType !== "mouse") return; ui.pausa(); if (depois) { depois = false; pinta(1000); }
          F.forEach(function (k, j) { cena.vai(k.p, { z: j === i ? 9 : 0 }, 500); cena.vai(k.r, { z: j === i ? 9.9 : .9 }, 500); }); rotula(i);
        });
        l.addEventListener("pointerleave", function () { if (depois) return; F.forEach(function (k) { cena.vai(k.p, { z: 0 }, 500); cena.vai(k.r, { z: .9 }, 500); }); rotula(-1); });
      });
      pinta(1);
      return { escolhe: function (i) { depois = !!i; pinta(1100); }, passo: function () { depois = !depois; pinta(1100); } };
    }
  };
  var RITMO = { mercado: 5200, potencial: 4600, ficha: 4600, antes: 5600 };

  /* ---------- a figura: canvas, número, etiquetas e abas ---------- */
  function monta(fig) {
    var tipo = fig.getAttribute("data-mq"), caixa = fig.querySelector(".arte-cena"), canvas = caixa.querySelector("canvas"), ctx = canvas.getContext("2d"),
      num = caixa.querySelector(".arte-info"), abas = [].slice.call(fig.querySelectorAll(".arte-abas button")), etq = caixa.querySelector(".mq-etiquetas"),
      cena = null, ator, visivel = false, pausa = 0, quadro = 0, antes = 0, prox = 0, L = [], pedido = false;
    var ui = {
      pausa: function () { pausa = performance.now() + 9000; },
      marca: function (i) { abas.forEach(function (b, j) { b.setAttribute("aria-pressed", i === j); }); },
      numero: function (a, b, texto) {
        var n = num.querySelector(".arte-num"), s = num.querySelector(".arte-rotulo");
        if (num.alvo === a + b) return;
        num.alvo = a + b;
        num.classList.add("arte-troca"); clearTimeout(num.espera);
        num.espera = setTimeout(function () { n.innerHTML = a.replace(/ (m²|busca|consultas|respostas)$/, "<small>$1</small>"); s.textContent = b; n.classList.toggle("mq-frase", !!texto); num.classList.remove("arte-troca"); }, 250);
      },
      etiquetas: function (nova) {   // as que saem somem; as que ficam só mudam de lugar
        var velhas = L; L = nova;
        nova.forEach(function (n) {
          var v = velhas.filter(function (o) { return o.t === n.t && !o.usada; })[0];
          if (v) { v.usada = true; n.e = v.e; } else { n.e = document.createElement("span"); n.e.className = "arte-etq mq-etq"; n.e.textContent = n.t; n.e.style.opacity = 0; etq.appendChild(n.e); n.larg = 0; }
          n.e.classList.toggle("lote", !!n.forte); n.e.classList.toggle("mq-extra", !!n.extra); n.e.classList.toggle("mq-apagada", !!n.apagada);
          requestAnimationFrame(function () { n.e.style.opacity = ""; });
        });
        velhas.forEach(function (v) { if (!v.usada) { v.e.style.opacity = 0; setTimeout(function () { v.e.remove(); }, 400); } });
      }
    };
    function mede() {
      var w = caixa.clientWidth, h = caixa.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
      if (!w || !h) return;
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); L.forEach(function (l) { l.w = 0; }); cena.cssW = w; cena.cssH = h; pinta();
    }
    function pinta() {
      if (!cena.cssW || perdeu) return;
      cena.desenha(ctx, canvas.width, canvas.height);
      var W = cena.cssW, H = cena.cssH;
      fig.classList.toggle("mq-estreita", W < 420);
      /* etiquetas em coluna: encostadas à esquerda, na altura da camada, sem encavalar */
      var col = L.filter(function (l) { return l.coluna; }), base = H - 16;
      col.forEach(function (l) { var m = l.em(); l.yy = Math.min(base - 24, projeta(cena.M, m[0], m[1], m[2])[1] * H - 6); base = l.yy - 6; });
      L.forEach(function (l) {
        if (l.coluna) { l.e.style.transform = "translate(" + (W < 420 ? 14 : 20) + "px," + nitido(l.yy) + "px)"; return; }
        if (!l.w) { l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; }   // medir a cada quadro forçava recalcular o layout
        var m = l.em(), q = projeta(cena.M, m[0], m[1], m[2]), w = l.w, h = l.h, x = q[0] * W - w / 2, y = q[1] * H - h / 2;
        if (l.lado) x = q[0] * W + 12;
        if (l.abaixo) y = q[1] * H + 10;
        
        l.e.style.transform = "translate(" + nitido(Math.max(8, Math.min(W - w - 8, x))) + "px," + nitido(Math.max(8, Math.min(H - h - 8, y))) + "px)";
      });
    }
    function anda(t) {
      quadro = 0;
      if (!visivel || document.hidden) return;
      var dt = Math.min(50, t - antes || 16); antes = t;
      cena.avanca(dt);
      cena.cam.az = cena.az0 + Math.sin(cena.t / 26000 * 6.283) * .13;   // vai e volta, no máximo 1,8° por segundo
      if (t > prox && t > pausa) { if (prox) ator.passo(); prox = t + RITMO[tipo]; }
      pinta();
      quadro = requestAnimationFrame(anda);
    }
    function acorda() { if (cena && visivel && !quadro && !document.hidden) { antes = performance.now(); prox = antes + RITMO[tipo]; quadro = requestAnimationFrame(anda); } }
    function comeca(D) {
      if (!liga()) { num.querySelector(".arte-rotulo").textContent = "Este navegador não abre a maquete em 3D."; return; }
      cena = new Cena(); ator = CENAS[tipo](cena, ui, D, fig); cena.az0 = cena.cam.az;
      abas.forEach(function (b, i) { b.addEventListener("click", function () { ui.pausa(); ator.escolhe(i); }); });
      if (ator.toca) {
        var onde = function (e) { var r = caixa.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
        canvas.addEventListener("click", function (e) { var q = onde(e); if (ator.toca(q[0], q[1])) ui.pausa(); });
        canvas.addEventListener("pointermove", function (e) { if (e.pointerType !== "mouse") return; var q = onde(e); canvas.style.cursor = ator.passa(q[0], q[1]) ? "pointer" : ""; });
        canvas.addEventListener("pointerleave", function () { ator.passa(null); });
      }
      mede(); new ResizeObserver(mede).observe(caixa); acorda();
    }
    function carrega() {
      if (pedido) return; pedido = true;
      if (tipo !== "mercado") return comeca();
      fetch(BASE + "mercado.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(comeca)
        .catch(function () { num.querySelector(".arte-rotulo").textContent = "Não foi possível carregar a prévia."; });
    }
    new IntersectionObserver(function (es, o) { if (es[es.length - 1].isIntersecting) { o.disconnect(); carrega(); } }, { rootMargin: "500px" }).observe(fig);
    new IntersectionObserver(function (es) { visivel = es[es.length - 1].isIntersecting; acorda(); }, { threshold: .1 }).observe(fig);
    document.addEventListener("visibilitychange", acorda);
    return carrega;
  }
  /* as cenas são montadas numa folga do navegador (uma por vez), para a rolagem não parar no meio do caminho;
     quem rolar antes disso continua montando ao chegar perto */
  function inicia() {
    var fila = [].map.call(document.querySelectorAll("figure[data-mq]"), monta);
    if (!window.requestIdleCallback || (navigator.connection && navigator.connection.saveData)) return;
    function proxima() { var c = fila.shift(); if (!c) return; requestIdleCallback(function () { c(); setTimeout(proxima, 300); }, { timeout: 4000 }); }
    function espera() { setTimeout(proxima, 2000); }
    if (document.readyState === "complete") espera(); else window.addEventListener("load", espera, { once: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", inicia); else inicia();
})();
