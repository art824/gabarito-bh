/* lab-rua.js: experimento, fora do site. Voo cinematográfico: órbita no lote e descida até a altura da rua.
   Uso: LabRua.rodar() ; LabRua.parar() */
(function () {
  var atual = null;

  function suave(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function misto(a, b, t) { return a + (b - a) * t; }

  function parar() { if (atual) atual.fim(false); }

  /* opções: orbita, descida, rua (durações em ms), giro (graus da órbita), voltar (retorna à câmera de antes) */
  function rodar(op) {
    op = op || {};
    var c = window.GabaritoCena;
    if (!c || !c.map) return Promise.reject(new Error("GabaritoCena.map ainda não existe (abra a ficha de um lote)."));
    parar();
    var map = c.map, centro = c.centro;
    var orbita = op.orbita || 9000, descida = op.descida || 3500, rua = op.rua || 5000, giro = op.giro || 360;
    var antes = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    var tetoAntes = map.getMaxPitch(), zoomTeto = map.getMaxZoom();
    map.stop();
    map.setMaxPitch(Math.max(tetoAntes, 80));

    var zAlto = Math.min(zoomTeto, 18), zRua = Math.min(zoomTeto, 20);
    var b0 = antes.bearing, b1 = b0 + giro, b2 = b1 + 30, b3 = b2 + 45;
    var entrada = 1500;

    function quadro(t) {
      var k, p;
      if (t < entrada) {                       // aproxima do lote
        k = suave(t / entrada);
        return { center: [misto(antes.center.lng, centro[0], k), misto(antes.center.lat, centro[1], k)],
          zoom: misto(antes.zoom, zAlto, k), pitch: misto(antes.pitch, 55, k), bearing: b0 };
      }
      t -= entrada;
      if (t < orbita) {                        // órbita
        return { center: centro, zoom: zAlto, pitch: 55, bearing: misto(b0, b1, suave(t / orbita)) };
      }
      t -= orbita;
      if (t < descida) {                       // desce
        k = suave(t / descida);
        return { center: centro, zoom: misto(zAlto, zRua, k), pitch: misto(55, 80, k), bearing: misto(b1, b2, k) };
      }
      k = suave(Math.min(1, (t - descida) / rua));   // olhar baixo, passando de lado
      return { center: centro, zoom: zRua, pitch: 80, bearing: misto(b2, b3, k) };
    }

    return new Promise(function (ok) {
      var total = entrada + orbita + descida + rua, inicio = null, id = 0;
      var alvo = map.getCanvasContainer();
      var eventos = ["mousedown", "touchstart", "wheel", "keydown"];
      function interromper() { fim(false); }
      function fim(completo) {
        if (!atual || atual.fim !== fim) return;
        atual = null;
        cancelAnimationFrame(id);
        eventos.forEach(function (e) { alvo.removeEventListener(e, interromper); });
        function restaurar() { map.setMaxPitch(tetoAntes); }
        if (op.voltar) { map.once("moveend", restaurar); map.easeTo(Object.assign({ duration: 1200 }, antes)); }
        else if (map.getPitch() <= tetoAntes) restaurar();
        ok(completo);
      }
      function passo(agora) {
        if (inicio === null) inicio = agora;
        var t = agora - inicio;
        map.jumpTo(quadro(Math.min(t, total)));
        if (t >= total) return fim(true);
        id = requestAnimationFrame(passo);
      }
      atual = { fim: fim };
      eventos.forEach(function (e) { alvo.addEventListener(e, interromper, { passive: true }); });
      id = requestAnimationFrame(passo);
    });
  }

  window.LabRua = { rodar: rodar, parar: parar };
})();
