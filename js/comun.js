(function () {
  var CLAVE = 'congedul-cookies';
  var conServidor = location.protocol.indexOf('http') === 0;

  function consentimiento() { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } }
  function guardar(v) { try { localStorage.setItem(CLAVE, v); } catch (e) {} }

  function enviarEvento(datos) {
    if (!conServidor || consentimiento() !== 'si') return;
    var body = JSON.stringify(datos);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon('api/publico.php?accion=evento', new Blob([body], { type: 'application/json' }));
      } else {
        fetch('api/publico.php?accion=evento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
      }
    } catch (e) {}
  }
  window.congedulEvento = function (tipo, valor) { enviarEvento({ tipo: tipo, valor: valor }); };

  function registrarVisita() {
    var hoy = new Date().toISOString().slice(0, 10), nuevo = false;
    try { if (localStorage.getItem('congedul-dia') !== hoy) { nuevo = true; localStorage.setItem('congedul-dia', hoy); } } catch (e) {}
    var ref = document.referrer && document.referrer.indexOf(location.host) === -1 ? document.referrer : '';
    enviarEvento({ tipo: 'visita', nuevo: nuevo, movil: matchMedia('(max-width: 768px)').matches, ref: ref });
  }

  function mostrarAviso() {
    var bar = document.createElement('div');
    bar.className = 'cookie-bar';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Aviso de cookies');
    bar.innerHTML =
      '<p>Usamos cookies propias para obtener estadísticas anónimas de uso y mejorar la web. ' +
      'Puedes aceptarlas o rechazarlas. <a href="cookies.html">Más información</a>.</p>' +
      '<div class="row"><button class="btn btn-primary" data-v="si">Aceptar</button>' +
      '<button class="btn btn-line" data-v="no">Rechazar</button></div>';
    document.body.appendChild(bar);
    requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.add('show'); }); });
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]');
      if (!b) return;
      guardar(b.getAttribute('data-v'));
      bar.classList.remove('show');
      setTimeout(function () { bar.remove(); }, 500);
      if (b.getAttribute('data-v') === 'si') registrarVisita();
    });
  }

  function arrancar() {
    var c = consentimiento();
    if (!c) setTimeout(mostrarAviso, 900);
    else if (c === 'si') registrarVisita();

    var reset = document.getElementById('cookie-reset');
    if (reset) reset.addEventListener('click', function () {
      try { localStorage.removeItem(CLAVE); } catch (e) {}
      if (!document.querySelector('.cookie-bar')) mostrarAviso();
    });

    var toc = document.querySelectorAll('.toc a');
    if (toc.length) {
      var secciones = Array.prototype.map.call(toc, function (a) { return document.querySelector(a.getAttribute('href')); });
      var marcar = function () {
        var cur = 0;
        secciones.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < 160) cur = i; });
        toc.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
      };
      addEventListener('scroll', marcar, { passive: true });
      marcar();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar); else arrancar();
})();
