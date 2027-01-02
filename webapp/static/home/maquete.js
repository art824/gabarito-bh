/* A maquete de papel da home (WebGL2 puro): quarteirões e prédios reais, luz do noroeste com sombra suave,
   câmera a ~50 graus. Guia visual: docs/estetica_home.md. Dados: scripts/home/perto3d_gerar.py.
   Maquete(figura, { url, cidade, passos(cab) -> [...], troca(i, passo, cab), quadro(cena, passo, t) }) cuida de baixar perto da
   tela, desenhar só enquanto aparece, enquadrar cada passo, abas e etiquetas. */
(function () {
  "use strict";
  if (window.Maquete) return;

  function hex(s) { var n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  var C = { papel: hex("#FBF8EE"), chao: hex("#F0E8D6"), topo: hex("#DDD5BF"), lado: hex("#C6BCA2"), lado2: hex("#A59B80"), terra: hex("#B0402C"), tinta: hex("#14202C") };
  var LUZ = [-.56, .5, .66];   // de onde vem a luz: noroeste, alta
  (function () { var l = Math.hypot(LUZ[0], LUZ[1], LUZ[2]); LUZ = LUZ.map(function (v) { return v / l; }); })();

  /* m: 0 prédio, 1..9 lugar (acende), 254 quarteirão, 255 lote, 253 base da cidade */
  /* relevo: altitude em textura; tudo (chão, quarteirões, prédios) sobe junto com ele */
  var RELEVO = "uniform sampler2D alt;uniform vec4 gr;uniform vec2 gn;uniform float kr;float chaoz(vec2 w){vec2 g=clamp((w-gr.xy)/gr.z,vec2(0.),gn-1.001);ivec2 i=ivec2(g);vec2 f=g-vec2(i);" +
    "float a=texelFetch(alt,i,0).r,b=texelFetch(alt,i+ivec2(1,0),0).r,c=texelFetch(alt,i+ivec2(0,1),0).r,d=texelFetch(alt,i+ivec2(1,1),0).r;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}";
  var VS = "#version 300 es\nprecision highp float;" + RELEVO + "in vec3 p;in vec4 n;in float h;uniform mat4 M,S;uniform float zs,laje,massa;uniform vec3 papel,chao,topo,lado,lado2,terra,luz;uniform vec4 aceso;" +
    "out vec3 cor;out vec3 sp;out vec2 w;out float dl;" +
    "void main(){vec3 q=p*.5;float m=n.w<0.?n.w+256.:n.w;if(m<253.)q.z=laje+(q.z-laje)*zs;else if(m<254.5&&m>253.5&&q.z>laje)q.z=laje+(q.z-laje)*zs*massa;if(kr>0.)q.z+=h*.1*kr-(m>252.5&&m<253.5?5.*kr:0.);gl_Position=M*vec4(q,1.);vec3 nn=normalize(n.xyz);" +
    "float d=max(0.,dot(nn,luz));bool cima=nn.z>.5;vec3 c=cima?topo:mix(lado2,lado,smoothstep(0.,.62,d));" +
    "if(m>252.5&&m<253.5)c=cima?papel:lado;else if(m>253.5&&m<254.5)c=cima?chao:lado;" +
    "else{float a=m>254.5?1.:m<.5?0.:aceso[int(m)-1];vec3 t=cima?terra*1.04:terra*mix(.66,.9,smoothstep(0.,.62,d));c=mix(c,t,a);if(!cima)c*=mix(.93,1.,clamp(p.z/16.,0.,1.));}" +
    "if(kr>0.&&cima&&m>252.5&&m<254.5){float e=gr.z;vec3 g=normalize(vec3((chaoz(q.xy-vec2(e,0.))-chaoz(q.xy+vec2(e,0.)))*kr,(chaoz(q.xy-vec2(0.,e))-chaoz(q.xy+vec2(0.,e)))*kr,2.*e));c*=clamp(1.+(dot(g,luz)-luz.z)*.62,.74,1.05);}cor=min(c,vec3(1.));dl=cima?1.:smoothstep(.0,.3,d);w=q.xy;vec4 s=S*vec4(q+nn*.0,1.);sp=s.xyz*.5+.5;}";
  var FS = "#version 300 es\nprecision highp float;precision highp sampler2DShadow;in vec3 cor;in vec3 sp;in vec2 w;in float dl;uniform sampler2DShadow mapa;uniform vec3 papel;uniform vec4 foco;uniform float tx,vies,forte;uniform vec3 tom;uniform vec2 tela;uniform float leve;out vec4 o;" +
    "void main(){float s=0.;vec3 q=vec3(sp.xy,sp.z-vies);" +
    "if(leve>0.){for(int i=0;i<2;i++)for(int j=0;j<2;j++)s+=texture(mapa,vec3(q.xy+(vec2(i,j)-.5)*tx*1.8,q.z));s/=4.;}else{for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(mapa,vec3(q.xy+vec2(i,j)*tx*1.35,q.z));s/=9.;}" +
    "if(any(lessThan(q.xy,vec2(.002)))||any(greaterThan(q.xy,vec2(.998))))s=1.;" +
    "vec3 c=cor*mix(tom,mix(vec3(.765,.745,.72),vec3(.6,.59,.62),forte),(1.-s)*dl);float f=smoothstep(foco.z*.62,foco.z,length(w-foco.xy));vec2 e=gl_FragCoord.xy/tela;f=max(f,(1.-smoothstep(.12,.46,1.-e.y))*(1.-.6*smoothstep(.45,.95,e.x)));o=vec4(mix(c,papel,f),1.);}";
  var VSS = "#version 300 es\nprecision highp float;" + RELEVO + "in vec3 p;in vec4 n;in float h;uniform mat4 S;uniform float zs,laje,massa;void main(){vec3 q=p*.5;float m=n.w<0.?n.w+256.:n.w;if(m<253.)q.z=laje+(q.z-laje)*zs;else if(m<254.5&&m>253.5&&q.z>laje)q.z=laje+(q.z-laje)*zs*massa;if(kr>0.)q.z+=h*.1*kr-(m>252.5&&m<253.5?5.*kr:0.);gl_Position=S*vec4(q,1.);}";
  var FSS = "#version 300 es\nprecision mediump float;out vec4 o;void main(){o=vec4(1.);}";
  var VSL = "#version 300 es\nprecision highp float;in vec4 p;uniform mat4 M;out float a;void main(){gl_Position=M*vec4(p.xyz,1.);a=p.w;}";
  var FSL = "#version 300 es\nprecision mediump float;in float a;uniform vec4 c;out vec4 o;void main(){o=vec4(c.rgb,c.a*a);}";

  /* linhas e manchas paradas (rotas, bairros, regionais): vão uma vez para a placa de vídeo; a largura na tela é feita lá */
  var VSF = "#version 300 es\nprecision highp float;" + RELEVO + "in vec3 p;in vec2 n;uniform mat4 M;uniform float k;out float a;void main(){vec3 q=p;if(kr>0.)q.z+=chaoz(q.xy)*kr;float w=(M*vec4(q,1.)).w;gl_Position=M*vec4(q.xy+n*w*k,q.z,1.);a=1.;}";
  /* qualidade: 0 = cheia. Só sobe de nível em aparelho que não segura 60 quadros, e vale para todas as maquetes:
     1 = sombra com menos amostras; 2 e 3 = desenha com menos pontos e estica (o ganho maior em placa integrada) */
  var nivel = 0, ESCALA = [1, 1, .85, .72];

  /* tampa: corta "orelhas" (contornos pequenos, dá para fazer no aparelho) */
  function triangula(P) {
    var n = P.length, idx = [], T = [], area = 0, i, guarda = 0;
    for (i = 0; i < n; i++) { idx.push(i); area += P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1]; }
    var s = area > 0 ? 1 : -1;
    function lado(a, b, c) { return s * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); }
    i = 0;
    while (idx.length > 3 && guarda++ < 2 * idx.length + 4) {
      var m = idx.length, a = idx[(i + m - 1) % m], b = idx[i % m], c = idx[(i + 1) % m], v = lado(P[a], P[b], P[c]), ok = v > 0;
      for (var k = 0; ok && k < m; k++) {
        var q = idx[k];
        if (q !== a && q !== b && q !== c && lado(P[a], P[b], P[q]) >= 0 && lado(P[b], P[c], P[q]) >= 0 && lado(P[c], P[a], P[q]) >= 0) ok = false;
      }
      if (ok || v === 0) { if (ok) T.push(a, b, c); idx.splice(i % m, 1); guarda = 0; } else i++;
    }
    for (i = 1; i + 1 < idx.length; i++) T.push(idx[0], idx[i], idx[i + 1]);
    return { t: T, s: s };
  }

  /* monta a malha em unidades de meio metro: 12 bytes por vértice */
  function Malha() {
    var tam = 1 << 16, n = 0, B = new ArrayBuffer(tam * 12), I = new Int16Array(B), Y = new Int8Array(B);
    function v(x, y, z, nx, ny, nz, m) {
      if (n === tam) { tam *= 2; var N = new ArrayBuffer(tam * 12); new Uint8Array(N).set(new Uint8Array(B)); B = N; I = new Int16Array(B); Y = new Int8Array(B); }
      I[n * 6] = x; I[n * 6 + 1] = y; I[n * 6 + 2] = z; var k = n * 12 + 8; Y[k] = nx * 127; Y[k + 1] = ny * 127; Y[k + 2] = nz * 127; Y[k + 3] = m; n++;
    }
    return {
      bloco: function (P, z0, z1, m) {
        var t = triangula(P), i;
        for (i = 0; i < t.t.length; i++) v(P[t.t[i]][0], P[t.t[i]][1], z1, 0, 0, 1, m);
        for (i = 0; i < P.length; i++) {
          var a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (!L) continue;
          var x = t.s * dy / L, y = -t.s * dx / L;
          v(a[0], a[1], z0, x, y, 0, m); v(b[0], b[1], z0, x, y, 0, m); v(b[0], b[1], z1, x, y, 0, m);
          v(a[0], a[1], z0, x, y, 0, m); v(b[0], b[1], z1, x, y, 0, m); v(a[0], a[1], z1, x, y, 0, m);
        }
      },
      chao: function (x, y, l, m) { v(x, y, 0, 0, 0, 1, m); v(x + l, y, 0, 0, 0, 1, m); v(x + l, y + l, 0, 0, 0, 1, m); v(x, y, 0, 0, 0, 1, m); v(x + l, y + l, 0, 0, 0, 1, m); v(x, y + l, 0, 0, 0, 1, m); },
      fim: function () { return { d: new Uint8Array(B, 0, n * 12), n: n }; }
    };
  }

  function altura(g, A, x, y) {
    var u = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.passo)), v = Math.max(0, Math.min(g.ny - 1.001, (y - g.y0) / g.passo)), i = u | 0, j = v | 0, a = j * g.nx + i; u -= i; v -= j;
    return (A[a] * (1 - u) + A[a + 1] * u) * (1 - v) + (A[a + g.nx] * (1 - u) + A[a + g.nx + 1] * u) * v;
  }
  function le(dados, cidade) {
    var dv = new DataView(dados), o = 4 + dv.getUint32(0, true), cab = JSON.parse(new TextDecoder().decode(new Uint8Array(dados, 4, o - 4))), M = Malha(), i, k, x, y, n, P;
    var esc = cab.uq * 2, laje = cidade ? 8 : 3;
var g = cab.relevo, alt = null;
    if (g) {
      var by = new Uint8Array(dados, o, g.nx * g.ny), z0; o += g.nx * g.ny; alt = new Float32Array(by.length);
      for (i = 0; i < by.length; i++) alt[i] = by[i] * g.esc;
      z0 = altura(g, alt, 0, 0); for (i = 0; i < alt.length; i++) alt[i] -= z0;   // o lote é o zero
      for (k = 0; k + 1 < g.ny; k++) for (i = 0; i + 1 < g.nx; i++) { x = (g.x0 + i * g.passo) * 2; y = (g.y0 + k * g.passo) * 2; M.chao(x, y, g.passo * 2, 253); }
    }
    for (k = 0; k < cab.nq; k++) {
      var sobe = cab.alt ? dv.getUint8(o++) / cab.alt * 2 : 0;
      n = dv.getUint16(o, true); x = dv.getInt16(o + 2, true); y = dv.getInt16(o + 4, true); o += 6; P = [[x * esc, y * esc]];
      for (i = 1; i < n; i++) { x += dv.getInt8(o); y += dv.getInt8(o + 1); o += 2; P.push([x * esc, y * esc]); }
      M.bloco(P, 0, laje + Math.round(sobe), 254);
    }
    while (o < dados.byteLength) {
      if (cidade) {
        x = dv.getInt16(o, true) * 2; y = dv.getInt16(o + 2, true) * 2;
        var a = dv.getUint8(o + 4), b = dv.getUint8(o + 5), g = dv.getUint8(o + 6) / 256 * Math.PI, h = dv.getUint8(o + 7) * 2, ca = Math.cos(g), sa = Math.sin(g); o += 8;
        M.bloco([[-a, -b], [a, -b], [a, b], [-a, b]].map(function (p) { return [Math.round(x + p[0] * ca - p[1] * sa), Math.round(y + p[0] * sa + p[1] * ca)]; }), laje, laje + h, 0);
      } else {
        n = dv.getUint8(o); var hp = dv.getUint8(o + 1), m = dv.getUint8(o + 2); x = dv.getInt16(o + 3, true); y = dv.getInt16(o + 5, true); o += 7; P = [[x, y]];
        for (i = 1; i < n; i++) { x += dv.getInt8(o); y += dv.getInt8(o + 1); o += 2; P.push([x, y]); }
        if (m === 255) cab.pe = { P: P.map(function (p) { return [p[0] / 2, p[1] / 2]; }), h: (laje + hp) / 2 };   // a construção do lote, para a etiqueta e o enquadramento
        M.bloco(P, laje, laje + hp, m);
        (cab.predios || (cab.predios = [])).push({ P: P.map(function (p) { return [p[0] / 2, p[1] / 2]; }), h: hp / 2 });
      }
    }
    var malha = M.fim();
    if (alt) { var V = new Int16Array(malha.d.buffer, 0, malha.n * 6); for (i = 0; i < V.length; i += 6) V[i + 3] = Math.round(altura(cab.relevo, alt, V[i] * .5, V[i + 1] * .5) * 10); }
    return { cab: cab, malha: malha, alt: alt };
  }

  /* montar a malha leva centenas de milissegundos: vai para um trabalhador à parte, e a animação não para */
  function desempacota(dados, cidade) {
    return new Promise(function (ok, erro) {
      function aqui() { try { ok(le(dados, cidade)); } catch (e) { erro(e); } }
      try {
        var codigo = [triangula, Malha, altura, le].join("\n") + "\nonmessage=function(e){var L=le(e.data[0],e.data[1]),t=[L.malha.d.buffer];if(L.alt)t.push(L.alt.buffer);postMessage(L,t);};";
        var u = URL.createObjectURL(new Blob([codigo], { type: "text/javascript" })), w = new Worker(u);
        w.onmessage = function (e) { w.terminate(); URL.revokeObjectURL(u); ok(e.data); };
        w.onerror = function (e) { e.preventDefault(); w.terminate(); URL.revokeObjectURL(u); aqui(); };
        w.postMessage([dados, cidade]);
      } catch (e) { aqui(); }
    });
  }

  /* ---- matrizes (coluna a coluna) ---- */
  function vista(olho, alvo) {
    var zx = olho[0] - alvo[0], zy = olho[1] - alvo[1], zz = olho[2] - alvo[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    var xx = -zy, xy = zx; l = Math.hypot(xx, xy); xx /= l; xy /= l;
    var yx = -zz * xy, yy = zz * xx, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, 0, yz, zz, 0, -(xx * olho[0] + xy * olho[1]), -(yx * olho[0] + yy * olho[1] + yz * olho[2]), -(zx * olho[0] + zy * olho[1] + zz * olho[2]), 1];
  }
  function vezes(A, B) { var R = [], i, j; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) R.push(A[j] * B[i * 4] + A[4 + j] * B[i * 4 + 1] + A[8 + j] * B[i * 4 + 2] + A[12 + j] * B[i * 4 + 3]); return R; }
  var FOV = .5;
  function camera(c, asp) {
    var d = c.d, olho = [c.x + Math.cos(c.az) * Math.cos(c.el) * d, c.y + Math.sin(c.az) * Math.cos(c.el) * d, Math.sin(c.el) * d], f = 1 / Math.tan(FOV / 2), p = d * .25, g = d * 3.2;
    return vezes([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (g + p) / (p - g), -1, 0, 0, 2 * g * p / (p - g), 0], vista(olho, [c.x, c.y, 0]));
  }
  function projeta(M, p) { var x = p[0], y = p[1], z = p[2] || 0, w = M[3] * x + M[7] * y + M[11] * z + M[15]; return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w * .5 + .5, .5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w * .5, w]; }

  /* linha suave: arredonda os cantos e devolve pontos por igual */
  function suaviza(P, raio, voltas) {
    if (P.length < 3) return P;
    var S = [P[0]], i, k;
    for (i = 1; i < P.length - 1; i++) {   // canto vira curva, sem sair do caminho
      var a = P[i - 1], b = P[i], c = P[i + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, r = Math.min(raio, la * .5, lc * .5);
      var e = [b[0] + (a[0] - b[0]) / la * r, b[1] + (a[1] - b[1]) / la * r], s = [b[0] + (c[0] - b[0]) / lc * r, b[1] + (c[1] - b[1]) / lc * r];
      for (k = 0; k <= 8; k++) { var t = k / 8, u = 1 - t; S.push([u * u * e[0] + 2 * u * t * b[0] + t * t * s[0], u * u * e[1] + 2 * u * t * b[1] + t * t * s[1]]); }
    }
    S.push(P[P.length - 1]);
    return voltas > 1 ? suaviza(S.filter(function (p, j) { return !j || Math.hypot(p[0] - S[j - 1][0], p[1] - S[j - 1][1]) > .5; }), raio, voltas - 1) : S;
  }
  function mede(P) { var a = [0], i; for (i = 1; i < P.length; i++) a.push(a[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], (P[i][2] || 0) - (P[i - 1][2] || 0))); return a; }

  window.Maquete = function (fig, op) {
    var peq = window.innerWidth <= 760, forte = 0, solV = null;
    var tela = fig.querySelector("canvas"), cena = fig.querySelector(".arte-cena"), info = fig.querySelector(".arte-info"), abas = fig.querySelectorAll(".arte-abas button");
    var gl = tela.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl) { fig.classList.add("maq-sem"); return null; }
    var P1, PS, PL, PF, fixos, lentos = 0, medidos = 0, feito = 0, ruins = 0, dorme = false, comecou = false, vao, sombra, quadroS, TS = peq ? 1024 : 2048, solto, cab, malha, alt, texA, passos, W = 0, H = 0, passo = 0, desde = 0, pausado = 0, cam = null, de = null, chaveS = "", feita = null, aceso = [0, 0, 0, 0], etiq = {}, vivo = false, trocaT = 0;

    /* compila sem perguntar o resultado na hora: perguntar obriga a esperar e trava a página */
    function inicia(v, f) {
      var P = gl.createProgram(), S = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(P, o); return o; });
      gl.bindAttribLocation(P, 0, "p"); gl.bindAttribLocation(P, 1, "n"); gl.bindAttribLocation(P, 2, "h"); gl.linkProgram(P);
      return { p: P, s: S, u: {} };
    }
    function termina(g) {
      var k, nome;
      if (!gl.getProgramParameter(g.p, gl.LINK_STATUS) && !gl.isContextLost()) console.error("maquete", gl.getProgramInfoLog(g.p), g.s.map(function (o) { return gl.getShaderInfoLog(o); }));
      for (k = 0; k < gl.getProgramParameter(g.p, gl.ACTIVE_UNIFORMS); k++) { nome = gl.getActiveUniform(g.p, k).name; g.u[nome] = gl.getUniformLocation(g.p, nome); }
      return g;
    }
    var FONTES = [[VS, FS], [VSS, FSS], [VSL, FSL], [VSF, FSL]], prontos = null;
    /* compila em paralelo quando a placa deixa; sem isso, um programa por fatia */
    function compila() {
      var par = gl.getExtension("KHR_parallel_shader_compile"), G = [];
      return new Promise(function (ok) {
        (function passo() {
          if (G.length < FONTES.length) { do { G.push(inicia(FONTES[G.length][0], FONTES[G.length][1])); } while (par && G.length < FONTES.length); setTimeout(passo, 0); return; }
          if (par && !gl.isContextLost() && G.some(function (g) { return !gl.getProgramParameter(g.p, par.COMPLETION_STATUS_KHR); })) { setTimeout(passo, 16); return; }
          prontos = G; ok();
        })();
      });
    }
    function monta() {
      var G = (prontos || FONTES.map(function (f) { return inicia(f[0], f[1]); })).map(termina); prontos = null; P1 = G[0]; PS = G[1]; PL = G[2]; PF = G[3]; fixos = new WeakMap();
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, malha.d, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, false, 12, 8);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.SHORT, false, 12, 6);   // altitude do terreno no ponto, já calculada (decímetros)
      solto = { v: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(solto.v); gl.bindBuffer(gl.ARRAY_BUFFER, solto.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.bindVertexArray(null);
      sombra = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sombra);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, TS, TS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x[0], x[1]); });
      quadroS = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, quadroS); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sombra, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      texA = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texA); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, alt ? cab.relevo.nx : 1, alt ? cab.relevo.ny : 1, 0, gl.RED, gl.FLOAT, alt || new Float32Array(1)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      chaveS = ""; feita = null;
    }
    /* sobe o ponto com o relevo da distância d */
    function noChao(p, d) { return alt ? [p[0], p[1], (p[2] || 0) + altura(cab.relevo, alt, p[0], p[1]) * op.relevo(d)] : p; }
    function poeRelevo(u, kr) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA); gl.uniform1i(u.alt, 1); gl.uniform1f(u.kr, kr); if (alt) { var g = cab.relevo; gl.uniform4f(u.gr, g.x0, g.y0, g.passo, 0); gl.uniform2f(u.gn, g.nx, g.ny); } gl.activeTexture(gl.TEXTURE0); }
    function tamanho() {
      W = cena.clientWidth; H = cena.clientHeight; var d = Math.min(2, window.devicePixelRatio || 1); d *= ESCALA[nivel]; feito = nivel; var w = Math.round(W * d), h = Math.round(H * d);
      if (W && (tela.width !== w || tela.height !== h)) { tela.width = w; tela.height = h; }
      passos.forEach(function (p) { p.cam = null; });
      for (var id in etiq) etiq[id]._w = 0;
      if (pronta && W && H) desenha(performance.now());   // mudar o tamanho apaga o canvas: redesenha na hora
    }
    /* enquadra os pontos do passo na parte livre da cena (o número ocupa o alto, à esquerda) */
    function enquadra(p) {
      if (p.cam) return p.cam;
      var asp = W / H, livre = op.livre(p, W, H), c = { x: 0, y: 0, d: 1000, az: op.az, el: op.el }, k, v;
      p.pontos.forEach(function (q) { c.x += q[0] / p.pontos.length; c.y += q[1] / p.pontos.length; });
      for (k = 0; k < 9; k++) {
        var a = op.perto || 200, b = 60000, caixa;
        for (v = 0; v < 22; v++) {
          c.d = Math.sqrt(a * b); caixa = [9, 9, -9, -9]; var M = camera(c, asp);
          p.pontos.forEach(function (q) { var s = projeta(M, noChao(q, c.d)); caixa = [Math.min(caixa[0], s[0]), Math.min(caixa[1], s[1]), Math.max(caixa[2], s[0]), Math.max(caixa[3], s[1])]; });
          if (caixa[2] - caixa[0] < livre[2] - livre[0] && caixa[3] - caixa[1] < livre[3] - livre[1]) b = c.d; else a = c.d;
        }
        var ex = (caixa[0] + caixa[2]) / 2 - (livre[0] + livre[2]) / 2, ey = (caixa[1] + caixa[3]) / 2 - (livre[1] + livre[3]) / 2, alt = 2 * c.d * Math.tan(FOV / 2);
        var dx = ex * alt * asp, dy = -ey * alt / Math.sin(c.el);
        c.x += -Math.sin(c.az) * dx - Math.cos(c.az) * dy; c.y += Math.cos(c.az) * dx - Math.sin(c.az) * dy;
      }
      return (p.cam = c);
    }

    function forma(V, rgb, alfa) { if (!V.length) return; gl.bufferData(gl.ARRAY_BUFFER, V instanceof Float32Array ? V : new Float32Array(V), gl.DYNAMIC_DRAW); gl.uniform4f(PL.u.c, rgb[0], rgb[1], rgb[2], alfa); gl.drawArrays(gl.TRIANGLES, 0, V.length / 4); }
    /* fita de largura constante na tela, de "ini" a "fim" metros ao longo da linha */
    function fita(M, P, A, ini, fim, px, desl) {
      var V = [], i, n = P.length, ant = null, k = FOVk() * px / 2; desl = desl || [0, 0, 0];
      function ponto(t) { for (var j = 1; j < n - 1 && A[j] < t; j++); var f = (t - A[j - 1]) / (A[j] - A[j - 1] || 1); return [P[j - 1][0] + (P[j][0] - P[j - 1][0]) * f, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * f, (P[j - 1][2] || 0) + ((P[j][2] || 0) - (P[j - 1][2] || 0)) * f]; }
      var Q = [ponto(ini)]; for (i = 0; i < n; i++) if (A[i] > ini + .5 && A[i] < fim - .5) Q.push([P[i][0], P[i][1], P[i][2] || 0]); Q.push(ponto(fim));
      for (i = 0; i < Q.length; i++) {
        var a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, q = [Q[i][0] + desl[0], Q[i][1] + desl[1], Q[i][2] + desl[2]], r = projeta(M, q)[2] * k;
        var at = [q[0] - dy / L * r, q[1] + dx / L * r, q[0] + dy / L * r, q[1] - dx / L * r, q[2]];
        if (ant) V.push(ant[0], ant[1], ant[4], 1, ant[2], ant[3], ant[4], 1, at[2], at[3], at[4], 1, ant[0], ant[1], ant[4], 1, at[2], at[3], at[4], 1, at[0], at[1], at[4], 1);
        ant = at;
      }
      return V;
    }
    function grava(chave, monta) {
      var g = fixos.get(chave); if (g) return g;
      var d = monta(); g = { v: gl.createVertexArray(), n: d.V.length / 5, A: d.A };
      gl.bindVertexArray(g.v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d.V), gl.STATIC_DRAW);
      var ap = gl.getAttribLocation(PF.p, "p"), an = gl.getAttribLocation(PF.p, "n");
      gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(an); gl.vertexAttribPointer(an, 2, gl.FLOAT, false, 20, 12);
      gl.bindVertexArray(solto.v); gl.bindBuffer(gl.ARRAY_BUFFER, solto.b);   // quem desenha solto depois não pode escrever neste buffer
      fixos.set(chave, g); return g;
    }
    function pinta(g, quantos, M, kr, px, rgb, alfa) {
      gl.useProgram(PF.p); gl.uniformMatrix4fv(PF.u.M, false, M); gl.uniform1f(PF.u.k, FOVk() * px / 2); poeRelevo(PF.u, kr); gl.uniform4f(PF.u.c, rgb[0], rgb[1], rgb[2], alfa);
      gl.bindVertexArray(g.v); gl.drawArrays(gl.TRIANGLES, 0, quantos);
      gl.useProgram(PL.p); gl.bindVertexArray(solto.v); gl.bindBuffer(gl.ARRAY_BUFFER, solto.b);
    }
    /* P: pontos [x, y, z] sem relevo, que não mudam */
    function risco(M, kr, P, px, rgb, alfa, ate) {
      if (P.length < 2) return;
      var g = grava(P, function () {
        var V = [], ant = null, n = P.length, i;
        for (i = 0; i < n; i++) {
          var a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, x = P[i][0], y = P[i][1], z = P[i][2] || 0, nx = -dy / L, ny = dx / L;
          if (ant) V.push(ant[0], ant[1], ant[2], ant[3], ant[4], ant[0], ant[1], ant[2], -ant[3], -ant[4], x, y, z, -nx, -ny, ant[0], ant[1], ant[2], ant[3], ant[4], x, y, z, -nx, -ny, x, y, z, nx, ny);
          ant = [x, y, z, nx, ny];
        }
        return { V: V, A: mede(P) };
      });
      var q = g.n;
      if (ate != null && ate < 1) { var lim = g.A[g.A.length - 1] * ate, j = 0; while (j < g.A.length - 1 && g.A[j + 1] <= lim) j++; q = j * 6; }
      if (q) pinta(g, q, M, kr, px, rgb, alfa);
    }
    function mancha(M, kr, anel, z, rgb, alfa) {
      var g = grava(anel, function () { var V = []; triangula(anel).t.forEach(function (j) { V.push(anel[j][0], anel[j][1], z, 0, 0); }); return { V: V }; });
      pinta(g, g.n, M, kr, 0, rgb, alfa);
    }
    function FOVk() { return 2 * Math.tan(FOV / 2) / H; }
    function disco(M, p, px) { var V = [], r = projeta(M, p)[2] * FOVk() * px, i, n = 28, z = p[2] || 0; for (i = 0; i < n; i++) { var a = i / n * 6.28319, b = (i + 1) / n * 6.28319; V.push(p[0], p[1], z, 1, p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, z, 1, p[0] + Math.cos(b) * r, p[1] + Math.sin(b) * r, z, 1); } return V; }

    function etiqueta(id, texto, lote) { var e = etiq[id]; if (!e) { e = etiq[id] = document.createElement("span"); e.className = "arte-etq maq-etq" + (lote ? " lote" : ""); cena.appendChild(e); } if (e.textContent !== texto) { e.textContent = texto; e._w = 0; } return e; }
    function poe(M, id, p, alfa) {
      var e = etiq[id]; if (!e) return; if (!e._w) { e._w = e.offsetWidth; e._h = e.offsetHeight; }   // medir a cada quadro obrigava o navegador a recalcular a página
      var q = projeta(M, p), w = e._w / 2 + 6, x = Math.max(w, Math.min(W - w, q[0] * W)), y = Math.max(e._h + 24, q[1] * H);
      e.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) translate(-50%,-100%) translateY(-16px)"; e.style.opacity = alfa;
    }

    var suave = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }, antes = 0;
    function desenha(t) {
      var dt = Math.min(.05, (t - antes) / 1000 || .016), p = passos[passo], alvo = enquadra(p), k = de ? Math.max(0, Math.min(1, (t - desde) / (op.viagem || 1500))) : 1, e = suave(k); antes = t;
      if (!de) cam = { x: alvo.x, y: alvo.y, d: alvo.d };
      else { var lo = Math.log(de.d), l1 = Math.log(alvo.d), dd = Math.exp(lo + (l1 - lo) * e), f = Math.abs(l1 - lo) < .02 ? e : (dd - de.d) / (alvo.d - de.d); cam = { x: de.x + (alvo.x - de.x) * f, y: de.y + (alvo.y - de.y) * f, d: dd }; }
      cam.az = op.az + Math.sin(t / 1000 * .16) * .13; cam.el = op.el;
      var asp = W / H, M = camera(cam, asp), zs = op.zs ? op.zs(cam.d) : 1, massa = op.massa ? op.massa(cam.d) : 0, laje = op.cidade ? 4 : 1.5, kr = alt ? op.relevo(cam.d) : 0, R = cam.d * (op.raio || .62), i;
      for (i = 0; i < 4; i++) aceso[i] += ((p.acende === i + 1 ? 1 : 0) - aceso[i]) * (1 - Math.exp(-dt * 5));

      /* sombra: só refaz quando a câmera anda */
      /* estudo do sol (p.sol): a luz vira o sol de verdade, passando da luz de sempre para ele sem salto */
      var s = p.sol ? p.sol(Math.max(0, t - desde)) : null, luz = LUZ, tom = [1, 1, 1];
      forte += ((s ? 1 : 0) - forte) * (1 - Math.exp(-dt * 3)); if (forte < .004) forte = 0; if (s) solV = s.v;
      if (forte && solV) {
        luz = [0, 1, 2].map(function (j) { return LUZ[j] + (solV[j] - LUZ[j]) * forte; });
        var ln = Math.hypot(luz[0], luz[1], luz[2]) || 1; luz = luz.map(function (v) { return v / ln; });
        if (s) { var baixo = Math.max(0, 1 - s.v[2] / .6) * forte; tom = [1 + .04 * baixo, 1 - .04 * baixo, 1 - .16 * baixo]; }
      }
      var c0 = [cam.x, cam.y, 0], S = vista([c0[0] + luz[0], c0[1] + luz[1] - (Math.hypot(luz[0], luz[1]) < .01 ? .01 : 0), luz[2]], c0), F = R * 2.2;
      S = vezes([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / F, 0, 0, 0, 0, 1], S);
      var ch = [luz[0], luz[1], luz[2]].map(function (v) { return v.toFixed(3); }).join();
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(vao);
      var g_ = feita, passou = !g_ || ch !== chaveS || Math.hypot(cam.x - g_.x, cam.y - g_.y) > R * .012 || Math.abs(cam.d / g_.d - 1) > .012 || (k >= 1 && (cam.x !== g_.x || cam.y !== g_.y || cam.d !== g_.d));
      if (passou) {
        chaveS = ch; feita = { x: cam.x, y: cam.y, d: cam.d, S: S }; gl.bindFramebuffer(gl.FRAMEBUFFER, quadroS); gl.viewport(0, 0, TS, TS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(PS.p);
        gl.uniformMatrix4fv(PS.u.S, false, S); gl.uniform1f(PS.u.zs, zs); gl.uniform1f(PS.u.laje, laje); gl.uniform1f(PS.u.massa, massa); poeRelevo(PS.u, kr); gl.drawArrays(gl.TRIANGLES, 0, malha.n); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.viewport(0, 0, tela.width, tela.height); gl.clearColor(C.papel[0], C.papel[1], C.papel[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(P1.p); var u = P1.u; gl.uniformMatrix4fv(u.M, false, M); gl.uniformMatrix4fv(u.S, false, feita.S); gl.uniform1f(u.zs, zs); gl.uniform1f(u.laje, laje); gl.uniform1f(u.massa, massa); poeRelevo(u, kr); gl.uniform2f(u.tela, tela.width, tela.height);
      ["papel", "chao", "topo", "lado", "lado2", "terra"].forEach(function (n) { gl.uniform3fv(u[n], C[n]); }); gl.uniform3fv(u.luz, luz); gl.uniform3fv(u.tom, tom); gl.uniform1f(u.forte, forte * (s ? s.forca : 0)); gl.uniform4fv(u.aceso, aceso);
      gl.uniform4f(u.foco, cam.x, cam.y, R * .98, 0); gl.uniform1f(u.tx, 1 / TS); gl.uniform1f(u.vies, .0016); gl.uniform1f(u.leve, nivel ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sombra); gl.uniform1i(u.mapa, 0);
      gl.drawArrays(gl.TRIANGLES, 0, malha.n);

      gl.useProgram(PL.p); gl.uniformMatrix4fv(PL.u.M, false, M); gl.bindVertexArray(solto.v); gl.bindBuffer(gl.ARRAY_BUFFER, solto.b);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      op.quadro({ M: M, sol: s, az: cam.az, el: cam.el, peq: peq, dt: dt, gl: gl, cor: C, W: W, H: H, zs: zs, cab: cab, t: t, passado: Math.max(0, t - desde), aceso: aceso, d: cam.d, forma: forma, fita: fita, disco: disco, risco: function (P, px, rgb, alfa, ate) { risco(M, kr, P, px, rgb, alfa, ate); }, mancha: function (anel, z, rgb, alfa) { mancha(M, kr, anel, z, rgb, alfa); }, reenquadra: function () { p.cam = null; if (cam) { de = { x: cam.x, y: cam.y, d: cam.d }; desde = t; } }, chao: function (p) { return noChao(p, cam.d); }, etiqueta: etiqueta, poe: poe, triangula: triangula }, p, passo);
      gl.bindVertexArray(null);
    }

    function vai(i, t, seco) {
      seco = seco || !cam;
      if (!seco) { de = { x: cam.x, y: cam.y, d: cam.d }; }
      passo = i; desde = t;
      [].forEach.call(abas, function (b, j) { b.setAttribute("aria-pressed", j === i); });
      clearTimeout(trocaT);
      if (seco) { op.troca(info, passos[i]); return; }
      info.classList.add("arte-troca"); trocaT = setTimeout(function () { op.troca(info, passos[i]); info.classList.remove("arte-troca"); }, 260);
    }
    var visivel = false, rodando = 0, pronta = 0;
    function quadro(t) {
      if (!visivel || document.hidden || !vivo || (pronta && dorme)) { rodando = 0; return; }
      if (t > pausado && t - desde > (op.dura || 6500)) vai((passo + 1) % passos.length, t);
      /* saindo de cena (.fora) ou só aquecida (dorme): fica o último desenho, sem gastar quadro */
      if (pronta && fig.classList.contains("fora")) { antes = 0; rodando = requestAnimationFrame(quadro); return; }
      if (feito !== nivel) tamanho();
      /* mais de 1 quadro perdido a cada 5, em duas medidas seguidas: desce um nível */
      if (antes && !dorme) { medidos++; if (t - antes > 22) lentos++; if (medidos >= 45) { ruins = lentos > 9 ? ruins + 1 : 0; if (ruins >= 2 && nivel < 3) { nivel++; ruins = 0; tamanho(); } medidos = lentos = 0; } }
      if (W) { desenha(t); if (!pronta) { pronta = 1; fig.classList.add("maq-pronta"); } } rodando = requestAnimationFrame(quadro);   // só aparece depois do primeiro desenho
    }
    function liga() { if (!rodando && vivo && visivel && !document.hidden && !(pronta && dorme)) { var t = performance.now(); if (antes && desde < antes) desde += t - antes; antes = t;   /* vai() chamado com a cena parada já gravou um desde recente: somar o tempo parado jogava a câmera para longe (tela branca) */ rodando = requestAnimationFrame(quadro); } }

    function comeca() {
      if (comecou) return; comecou = true;
      fetch(op.url).then(function (r) { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then(function (d) { return desempacota(d, op.cidade); }).then(function (L) {
        cab = L.cab; malha = L.malha; alt = L.alt; return compila().then(function () { passos = op.passos(cab); monta(); tamanho();
        [].forEach.call(abas, function (b, i) { b.addEventListener("click", function () { var t = performance.now(); pausado = t + 14000; if (i !== passo) vai(i, t); }); });
        vivo = true; antes = 0; vai(0, performance.now(), true);
        if (dorme && W) { desenha(performance.now()); pronta = 1; fig.classList.add("maq-pronta"); antes = 0; }
        liga();
        new ResizeObserver(tamanho).observe(cena);
        });
      }).catch(function (e) { console.warn("maquete", e); fig.classList.add("maq-sem"); });
    }
    tela.addEventListener("webglcontextlost", function (e) { e.preventDefault(); vivo = false; });
    tela.addEventListener("webglcontextrestored", function () { monta(); vivo = true; liga(); });
    var perto = new IntersectionObserver(function (e) { if (e[e.length - 1].isIntersecting) { perto.disconnect(); comeca(); } }, { rootMargin: "700px 0px" }); perto.observe(fig);
    new IntersectionObserver(function (e) { visivel = e[e.length - 1].isIntersecting; liga(); }, { threshold: .05 }).observe(fig);
    document.addEventListener("visibilitychange", liga);
    return {
      /* baixa, monta e desenha uma vez antes de ser pedida, para a primeira troca não engasgar */
      aquece: function () { dorme = true; perto.disconnect(); comeca(); },
      acorda: function () { if (dorme) { dorme = false; antes = 0; desde = performance.now(); fig.recomeca = true; liga(); } }
    };
  };
  window.Maquete.suaviza = suaviza; window.Maquete.mede = mede;
})();
