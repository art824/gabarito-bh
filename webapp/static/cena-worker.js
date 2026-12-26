/* Monta a cena do estudo de sol (prédios e terreno) fora da página, para não travar a tela enquanto a câmera anda.
   Usa as mesmas funções puras de mapa-exportar.js (GabaritoExportar.nucleo) e devolve os triângulos prontos para a placa de vídeo:
   posição com relevo (p) e a altura no mapa plano (zf). Chamado por mapa-exportar.js (cenaSol, modo leve). */
"use strict";
var N = null;
self.onmessage = function (ev) {
  var d = ev.data;
  try {
    if (!N) { self.module = { exports: {} }; importScripts(d.js); N = self.module.exports; }
    var alt = d.terreno ? N.amostrador(d.terreno.q, d.terreno.meta) : null;
    var r = N.montar(d.pedacos, d.lote, d.cod, d.centro, { raio: d.raio, forma: d.forma, lotePlaca: true, predios: true, utmReal: false, alt: alt, passo: 10, ruas: null });
    var chao = [], entorno = [], entornoZ = [], doLote = [], doLoteZ = [], base = Infinity;
    r.grupos.forEach(function (g) {
      var v = g.malha.v, lote = g.camada === "PREDIO_DO_LOTE", predio = lote || g.camada === "PREDIOS_ENTORNO", h = g.h || 6;
      if (g.camada === "LOTE") v.forEach(function (p) { base = Math.min(base, p[2]); });
      if (!predio && g.camada !== "TERRENO") return;
      g.malha.f.forEach(function (f) {
        for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) {
          var p = v[i];
          if (!predio) return void chao.push(p[0], p[1], p[2]);
          (lote ? doLote : entorno).push(p[0], p[1], p[2]);
          (lote ? doLoteZ : entornoZ).push(i % 2 ? h : 0);          // no prisma os vértices vêm em pares (pé, topo)
        });
      });
    });
    if (!chao.length) {                                            // sem relevo: um chão plano do tamanho do recorte
      var m = new N.Malha();
      m.placa(N.contorno(d.forma, [0, 0], d.raio), 0);
      m.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) [f[0], f[k], f[k + 1]].forEach(function (i) { chao.push(m.v[i][0], m.v[i][1], 0); }); });
    }
    var saida = { chao: new Float32Array(chao), entorno: new Float32Array(entorno), entornoZ: new Float32Array(entornoZ),
      doLote: new Float32Array(doLote), doLoteZ: new Float32Array(doLoteZ), base: isFinite(base) ? base - 0.2 : 0 };
    self.postMessage({ pronto: saida }, [saida.chao.buffer, saida.entorno.buffer, saida.entornoZ.buffer, saida.doLote.buffer, saida.doLoteZ.buffer]);
  } catch (e) {
    self.postMessage({ erro: String(e && e.message || e) });
  }
};
