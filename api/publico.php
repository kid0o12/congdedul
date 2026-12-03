<?php
declare(strict_types=1);
require __DIR__ . '/lib.php';

$accion = $_GET['accion'] ?? '';
$metodo = $_SERVER['REQUEST_METHOD'];

if ($accion === 'datos' && $metodo === 'GET') {
    $lista = array_values(array_filter(productos(), fn($p) => ($p['visible'] ?? true)));
    $a = ajustes();
    $disponibles = [];
    foreach (CATALOGOS as $k => $titulo) {
        $disponibles[$k] = !empty($a['catalogos'][$k]) && is_file(CAT_DIR . '/' . basename($a['catalogos'][$k]));
    }
    responder([
        'ok' => true,
        'productos' => array_map('producto_publico', $lista),
        'promos' => array_values(array_intersect($a['promos'] ?? [], array_column($lista, 'slug'))),
        'catalogos' => $disponibles,
    ]);
}

if ($metodo !== 'POST') error_api('Método no permitido', 405);
$in = entrada();

if (!empty($in['web'])) responder(['ok' => true]);

if ($accion === 'contacto' || $accion === 'catalogo') {
    limitar('form', 8, 600);
    $nombre = texto($in['nombre'] ?? '', 80);
    $email  = texto($in['email'] ?? '', 120);
    $tel    = texto($in['telefono'] ?? '', 30);
    if ($nombre === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || !preg_match('/^[0-9 +().-]{6,30}$/', $tel)) {
        error_api('Revisa nombre, email y teléfono.');
    }
    if (empty($in['legal'])) error_api('Debes aceptar el aviso legal.');

    $sol = [
        'id' => bin2hex(random_bytes(6)),
        'tipo' => $accion,
        'fecha' => date('c'),
        'leida' => false,
        'nombre' => $nombre,
        'apellidos' => texto($in['apellidos'] ?? '', 80),
        'email' => $email,
        'telefono' => $tel,
        'ciudad' => texto($in['ciudad'] ?? '', 80),
        'sector' => texto($in['sector'] ?? '', 80),
        'comentarios' => texto($in['comentarios'] ?? '', 2000),
        'catalogo' => '',
    ];

    $url = '';
    if ($accion === 'catalogo') {
        $k = texto($in['catalogo'] ?? 'general', 60);
        if (!isset(CATALOGOS[$k])) $k = 'general';
        $sol['catalogo'] = CATALOGOS[$k];
        $archivo = ajustes()['catalogos'][$k] ?? '';
        if ($archivo && is_file(CAT_DIR . '/' . basename($archivo))) $url = 'catalogos/' . rawurlencode(basename($archivo));
    }

    actualizar('solicitudes', function (&$d) use ($sol) { array_unshift($d, $sol); if (count($d) > 5000) $d = array_slice($d, 0, 5000); });
    actualizar('stats', function (&$s) use ($accion) {
        $dia = date('Y-m-d');
        $s['dias'][$dia][$accion === 'contacto' ? 'contactos' : 'catalogos'] = ($s['dias'][$dia][$accion === 'contacto' ? 'contactos' : 'catalogos'] ?? 0) + 1;
    });
    avisar(
        $accion === 'contacto' ? 'Nueva solicitud de contacto en la web' : 'Nueva descarga de catálogo en la web',
        "Nombre: {$sol['nombre']} {$sol['apellidos']}\nEmail: {$sol['email']}\nTeléfono: {$sol['telefono']}\nCiudad: {$sol['ciudad']}\nNegocio: {$sol['sector']}\nCatálogo: {$sol['catalogo']}\n\n{$sol['comentarios']}"
    );
    responder(['ok' => true, 'url' => $url]);
}

if ($accion === 'pedido') {
    limitar('pedido', 6, 600);
    $nombre = texto($in['nombre'] ?? '', 80);
    $email  = texto($in['email'] ?? '', 120);
    $tel    = texto($in['telefono'] ?? '', 30);
    if ($nombre === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || !preg_match('/^[0-9 +().-]{6,30}$/', $tel)) {
        error_api('Revisa nombre, email y teléfono.');
    }
    if (empty($in['legal'])) error_api('Debes aceptar el aviso legal.');

    $visibles = [];
    foreach (productos() as $p) if ($p['visible'] ?? true) $visibles[$p['slug']] = $p;
    $lineas = [];
    foreach ((array)($in['items'] ?? []) as $it) {
        if (!is_array($it)) continue;
        $s = texto($it['slug'] ?? '', 120);
        $c = (int)($it['cantidad'] ?? 0);
        if (!isset($visibles[$s]) || $c < 1) continue;
        $c = min($c, 999);
        if (isset($lineas[$s])) { $lineas[$s]['cantidad'] = min(999, $lineas[$s]['cantidad'] + $c); continue; }
        $lineas[$s] = ['slug' => $s, 'nombre' => $visibles[$s]['nombre'], 'img' => $visibles[$s]['img'] ?? '', 'unidades' => $visibles[$s]['unidades'] ?? '', 'cantidad' => $c];
        if (count($lineas) >= 100) break;
    }
    if (!$lineas) error_api('El pedido está vacío.');
    $lineas = array_values($lineas);

    $sol = [
        'id' => bin2hex(random_bytes(6)),
        'numero' => 'P-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(2))),
        'tipo' => 'pedido',
        'estado' => 'nuevo',
        'fecha' => date('c'),
        'leida' => false,
        'nombre' => $nombre,
        'apellidos' => '',
        'empresa' => texto($in['empresa'] ?? '', 120),
        'email' => $email,
        'telefono' => $tel,
        'direccion' => texto($in['direccion'] ?? '', 200),
        'ciudad' => texto($in['ciudad'] ?? '', 80),
        'sector' => texto($in['sector'] ?? '', 80),
        'comentarios' => texto($in['comentarios'] ?? '', 2000),
        'catalogo' => '',
        'productos' => $lineas,
        'total_cajas' => array_sum(array_column($lineas, 'cantidad')),
    ];

    actualizar('solicitudes', function (&$d) use ($sol) { array_unshift($d, $sol); if (count($d) > 5000) $d = array_slice($d, 0, 5000); });
    actualizar('stats', function (&$s) use ($lineas) {
        $dia = date('Y-m-d');
        $s['dias'][$dia]['pedidos'] = ($s['dias'][$dia]['pedidos'] ?? 0) + 1;
        foreach ($lineas as $l) $s['pedidos_productos'][$l['slug']] = ($s['pedidos_productos'][$l['slug']] ?? 0) + $l['cantidad'];
    });
    $detalle = implode("\n", array_map(fn($l) => "- {$l['cantidad']} x {$l['nombre']}", $lineas));
    avisar(
        "Nuevo pedido {$sol['numero']} en la web",
        "Pedido: {$sol['numero']}\nNombre: {$sol['nombre']}\nEmpresa: {$sol['empresa']}\nEmail: {$sol['email']}\nTeléfono: {$sol['telefono']}\nDirección: {$sol['direccion']}\nCiudad: {$sol['ciudad']}\n\nProductos (cajas):\n$detalle\n\nTotal: {$sol['total_cajas']} cajas\n\n{$sol['comentarios']}"
    );
    responder(['ok' => true, 'numero' => $sol['numero']]);
}

if ($accion === 'evento') {
    $tipo  = texto($in['tipo'] ?? '', 20);
    $valor = texto($in['valor'] ?? '', 120);
    $validos = ['visita', 'producto', 'busqueda', 'promo', 'familia', 'sector'];
    if (!in_array($tipo, $validos, true)) error_api('Evento no válido');
    limitar('evento', 300, 600);

    actualizar('stats', function (&$s) use ($tipo, $valor, $in) {
        $dia = date('Y-m-d');
        $s['dias'][$dia] = ($s['dias'][$dia] ?? []) + ['visitas' => 0, 'unicos' => 0, 'movil' => 0, 'escritorio' => 0];
        if ($tipo === 'visita') {
            $s['dias'][$dia]['visitas']++;
            if (!empty($in['nuevo'])) $s['dias'][$dia]['unicos']++;
            $s['dias'][$dia][!empty($in['movil']) ? 'movil' : 'escritorio']++;
            $hora = (int)date('G');
            $s['horas'][$hora] = ($s['horas'][$hora] ?? 0) + 1;
            $ref = parse_url((string)($in['ref'] ?? ''), PHP_URL_HOST) ?: 'Directo';
            $ref = preg_replace('/^www\./', '', mb_substr((string)$ref, 0, 60));
            $s['origen'][$ref] = ($s['origen'][$ref] ?? 0) + 1;
            return;
        }
        if ($valor === '') return;
        $mapa = ['producto' => 'productos', 'busqueda' => 'busquedas', 'promo' => 'promos', 'familia' => 'familias', 'sector' => 'sectores'][$tipo];
        if ($tipo === 'busqueda') $valor = mb_strtolower($valor);
        $s[$mapa][$valor] = ($s[$mapa][$valor] ?? 0) + 1;
        $s['dias'][$dia][$mapa] = ($s['dias'][$dia][$mapa] ?? 0) + 1;
        if (count($s[$mapa]) > 400) { arsort($s[$mapa]); $s[$mapa] = array_slice($s[$mapa], 0, 300, true); }
    });
    responder(['ok' => true]);
}

error_api('Acción desconocida', 404);
