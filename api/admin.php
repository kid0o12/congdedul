<?php
declare(strict_types=1);
require __DIR__ . '/lib.php';

$accion = $_GET['accion'] ?? '';
$metodo = $_SERVER['REQUEST_METHOD'];
iniciar_sesion();

if ($accion === 'estado') {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
    responder([
        'ok' => true,
        'configurado' => is_file(DATA . '/usuario.json'),
        'logueado' => !empty($_SESSION['admin']),
        'csrf' => $_SESSION['csrf'],
    ]);
}

if ($accion === 'configurar' && $metodo === 'POST') {
    if (is_file(DATA . '/usuario.json')) error_api('El panel ya tiene contraseña.', 403);
    if (!hash_equals($_SESSION['csrf'] ?? '', $_SERVER['HTTP_X_CSRF'] ?? '')) error_api('Petición no válida.', 403);
    $pass = (string)(entrada()['password'] ?? '');
    if (mb_strlen($pass) < 8) error_api('La contraseña debe tener al menos 8 caracteres.');
    guardar('usuario', ['hash' => password_hash($pass, PASSWORD_DEFAULT), 'creado' => date('c')]);
    session_regenerate_id(true);
    $_SESSION['admin'] = true; $_SESSION['ultimo'] = time(); $_SESSION['csrf'] = bin2hex(random_bytes(16));
    responder(['ok' => true, 'csrf' => $_SESSION['csrf']]);
}

if ($accion === 'login' && $metodo === 'POST') {
    if (!hash_equals($_SESSION['csrf'] ?? '', $_SERVER['HTTP_X_CSRF'] ?? '')) error_api('Petición no válida.', 403);
    limitar('login', 8, 900);
    $u = leer('usuario', []);
    $pass = (string)(entrada()['password'] ?? '');
    if (empty($u['hash']) || !password_verify($pass, $u['hash'])) { usleep(400000); error_api('Contraseña incorrecta.', 401); }
    session_regenerate_id(true);
    $_SESSION['admin'] = true; $_SESSION['ultimo'] = time(); $_SESSION['csrf'] = bin2hex(random_bytes(16));
    responder(['ok' => true, 'csrf' => $_SESSION['csrf']]);
}

if ($accion === 'logout') {
    $_SESSION = [];
    session_destroy();
    responder(['ok' => true]);
}

exigir_login();

switch ($accion) {

case 'resumen':
    $sol = leer('solicitudes', []);
    responder([
        'ok' => true,
        'stats' => leer('stats', []),
        'total_productos' => count(productos()),
        'visibles' => count(array_filter(productos(), fn($p) => $p['visible'] ?? true)),
        'promos' => count(ajustes()['promos'] ?? []),
        'solicitudes_nuevas' => count(array_filter($sol, fn($s) => empty($s['leida']))),
        'pedidos_pendientes' => count(array_filter($sol, fn($s) => ($s['tipo'] ?? '') === 'pedido' && in_array($s['estado'] ?? 'nuevo', ['nuevo', 'preparando'], true))),
        'ultimas' => array_slice($sol, 0, 6),
    ]);

case 'productos':
    responder(['ok' => true, 'productos' => productos(), 'familias' => FAMILIAS, 'sectores' => SECTORES]);

case 'producto_guardar':
    $in = $_POST;
    $original = texto($in['slug_original'] ?? '', 120);
    $nombre = texto($in['nombre'] ?? '', 140);
    if ($nombre === '') error_api('El nombre es obligatorio.');
    $cats = array_values(array_intersect(array_keys(SECTORES), (array)json_decode((string)($in['cats'] ?? '[]'), true)));
    $tags = array_values(array_intersect(array_keys(FAMILIAS), (array)json_decode((string)($in['tags'] ?? '[]'), true)));
    if (!$cats) error_api('Elige al menos un sector.');

    $lista = productos();
    $idx = null;
    foreach ($lista as $i => $p) if (($p['slug'] ?? '') === $original && $original !== '') $idx = $i;
    $existentes = array_column($lista, 'slug');

    if ($idx === null) {
        $base = slug($nombre); $s = $base; $n = 2;
        while (in_array($s, $existentes, true)) $s = $base . '-' . $n++;
        $p = ['slug' => $s, 'img' => '', 'visible' => true, 'creado' => date('c')];
    } else {
        $p = $lista[$idx];
    }
    $p['nombre'] = $nombre;
    $p['desc'] = texto($in['desc'] ?? '', 600);
    $p['cats'] = $cats;
    $p['tags'] = $tags;
    foreach (['peso', 'unidades', 'descongelar', 'tiempo', 'temperatura'] as $c) $p[$c] = texto($in[$c] ?? '', 40);
    $p['visible'] = ($in['visible'] ?? '1') === '1';
    $p['modificado'] = date('c');

    if (!empty($_FILES['imagen']) && $_FILES['imagen']['error'] !== UPLOAD_ERR_NO_FILE) {
        $f = $_FILES['imagen'];
        if ($f['error'] !== UPLOAD_ERR_OK) error_api('No se pudo subir la imagen.');
        if ($f['size'] > MAX_IMG) error_api('La imagen pesa más de 5 MB.');
        $info = @getimagesize($f['tmp_name']);
        if (!is_array($info)) error_api('El archivo no es una imagen válida (JPG, PNG, WEBP o GIF).');
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'][$info['mime'] ?? ''] ?? null;
        if (!$ext) error_api('El archivo no es una imagen válida (JPG, PNG, WEBP o GIF).');
        if (!is_dir(IMG_DIR)) mkdir(IMG_DIR, 0755, true);
        $nombreArchivo = $p['slug'] . '-' . substr(bin2hex(random_bytes(3)), 0, 6) . '.' . $ext;
        if (!move_uploaded_file($f['tmp_name'], IMG_DIR . '/' . $nombreArchivo)) error_api('No se pudo guardar la imagen.', 500);
        $vieja = $p['img'] ?? '';
        $p['img'] = 'img/productos/' . $nombreArchivo;
        if ($vieja && str_starts_with($vieja, 'img/productos/')) {
            $enUso = array_filter($lista, fn($o) => ($o['img'] ?? '') === $vieja && ($o['slug'] ?? '') !== $p['slug']);
            if (!$enUso) @unlink(RAIZ . '/' . $vieja);
        }
    }

    if ($idx === null) array_unshift($lista, $p); else $lista[$idx] = $p;
    guardar('productos', $lista);
    responder(['ok' => true, 'producto' => $p]);

case 'producto_visible':
    $in = entrada(); $s = texto($in['slug'] ?? '', 120); $v = !empty($in['visible']);
    actualizar('productos', function (&$l) use ($s, $v) { foreach ($l as &$p) if ($p['slug'] === $s) $p['visible'] = $v; });
    responder(['ok' => true]);

case 'producto_borrar':
    $s = texto(entrada()['slug'] ?? '', 120);
    $lista = productos(); $img = '';
    $lista = array_values(array_filter($lista, function ($p) use ($s, &$img) { if ($p['slug'] === $s) { $img = $p['img'] ?? ''; return false; } return true; }));
    guardar('productos', $lista);
    if ($img && str_starts_with($img, 'img/productos/') && !in_array($img, array_column($lista, 'img'), true)) @unlink(RAIZ . '/' . $img);
    actualizar('ajustes', function (&$a) use ($s) { $a['promos'] = array_values(array_diff($a['promos'] ?? [], [$s])); });
    responder(['ok' => true]);

case 'promos_actuales':
    responder(['ok' => true, 'promos' => array_values(ajustes()['promos'] ?? [])]);

case 'promos':
    $slugs = array_values(array_unique(array_map(fn($x) => texto($x, 120), (array)(entrada()['promos'] ?? []))));
    $validos = array_column(productos(), 'slug');
    $slugs = array_values(array_filter($slugs, fn($s) => in_array($s, $validos, true)));
    actualizar('ajustes', function (&$a) use ($slugs) { $a['promos'] = $slugs; });
    responder(['ok' => true, 'promos' => $slugs]);

case 'solicitudes':
    responder(['ok' => true, 'solicitudes' => leer('solicitudes', [])]);

case 'solicitud_leida':
    $in = entrada(); $id = texto($in['id'] ?? '', 20); $v = !empty($in['leida']);
    actualizar('solicitudes', function (&$l) use ($id, $v) { foreach ($l as &$s) if ($s['id'] === $id || $id === '*') $s['leida'] = $v; });
    responder(['ok' => true]);

case 'solicitud_estado':
    $in = entrada(); $id = texto($in['id'] ?? '', 20); $e = texto($in['estado'] ?? '', 20);
    if (!in_array($e, ['nuevo', 'preparando', 'entregado', 'cancelado'], true)) error_api('Estado no válido.');
    actualizar('solicitudes', function (&$l) use ($id, $e) { foreach ($l as &$s) if ($s['id'] === $id && ($s['tipo'] ?? '') === 'pedido') { $s['estado'] = $e; $s['leida'] = true; } });
    responder(['ok' => true]);

case 'solicitud_borrar':
    $id = texto(entrada()['id'] ?? '', 20);
    actualizar('solicitudes', function (&$l) use ($id) { $l = array_values(array_filter($l, fn($s) => $s['id'] !== $id)); });
    responder(['ok' => true]);

case 'solicitudes_csv':
    $l = leer('solicitudes', []);
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="solicitudes-congedul-' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, ['Fecha', 'Tipo', 'Nº pedido', 'Estado', 'Nombre', 'Apellidos', 'Empresa', 'Email', 'Teléfono', 'Dirección', 'Ciudad', 'Negocio', 'Catálogo', 'Productos (cajas)', 'Total cajas', 'Comentarios', 'Leída'], ';');
    foreach ($l as $s) {
        $prod = implode(' | ', array_map(fn($p) => $p['cantidad'] . ' x ' . $p['nombre'], $s['productos'] ?? []));
        $fila = [$s['fecha'], $s['tipo'], $s['numero'] ?? '', $s['estado'] ?? '', $s['nombre'], $s['apellidos'] ?? '', $s['empresa'] ?? '', $s['email'], $s['telefono'], $s['direccion'] ?? '', $s['ciudad'] ?? '', $s['sector'] ?? '', $s['catalogo'] ?? '', $prod, $s['total_cajas'] ?? '', $s['comentarios'] ?? '', $s['leida'] ? 'Sí' : 'No'];
        $fila = array_map(fn($v) => preg_match('/^[=+\-@]/', (string)$v) ? "'" . $v : $v, $fila);
        fputcsv($out, $fila, ';');
    }
    exit;

case 'catalogos':
    $a = ajustes(); $r = [];
    foreach (CATALOGOS as $k => $t) {
        $f = $a['catalogos'][$k] ?? '';
        $ok = $f && is_file(CAT_DIR . '/' . basename($f));
        $r[] = ['clave' => $k, 'titulo' => $t, 'archivo' => $ok ? basename($f) : '', 'tam' => $ok ? filesize(CAT_DIR . '/' . basename($f)) : 0,
                'fecha' => $ok ? date('c', filemtime(CAT_DIR . '/' . basename($f))) : ''];
    }
    responder(['ok' => true, 'catalogos' => $r]);

case 'catalogo_subir':
    $k = texto($_POST['clave'] ?? '', 60);
    if (!isset(CATALOGOS[$k])) error_api('Catálogo no válido.');
    $f = $_FILES['pdf'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) error_api('No se pudo subir el archivo.');
    if ($f['size'] > MAX_PDF) error_api('El PDF pesa más de 40 MB.');
    $cab = file_get_contents($f['tmp_name'], false, null, 0, 5);
    if ($cab !== '%PDF-') error_api('El archivo no es un PDF.');
    if (!is_dir(CAT_DIR)) mkdir(CAT_DIR, 0755, true);
    $nombre = 'catalogo-' . $k . '-' . date('Ymd-His') . '.pdf';
    if (!move_uploaded_file($f['tmp_name'], CAT_DIR . '/' . $nombre)) error_api('No se pudo guardar el PDF.', 500);
    $viejo = actualizar('ajustes', function (&$a) use ($k, $nombre) { $v = $a['catalogos'][$k] ?? ''; $a['catalogos'][$k] = $nombre; return $v; });
    if ($viejo) @unlink(CAT_DIR . '/' . basename($viejo));
    responder(['ok' => true]);

case 'catalogo_borrar':
    $k = texto(entrada()['clave'] ?? '', 60);
    $viejo = actualizar('ajustes', function (&$a) use ($k) { $v = $a['catalogos'][$k] ?? ''; unset($a['catalogos'][$k]); return $v; });
    if ($viejo) @unlink(CAT_DIR . '/' . basename($viejo));
    responder(['ok' => true]);

case 'ajustes':
    if ($metodo === 'GET') responder(['ok' => true, 'email_avisos' => ajustes()['email_avisos'] ?? '']);
    $email = texto(entrada()['email_avisos'] ?? '', 120);
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) error_api('Email no válido.');
    actualizar('ajustes', function (&$a) use ($email) { $a['email_avisos'] = $email; });
    responder(['ok' => true]);

case 'password':
    $in = entrada();
    $u = leer('usuario', []);
    if (!password_verify((string)($in['actual'] ?? ''), $u['hash'] ?? '')) error_api('La contraseña actual no es correcta.');
    $nueva = (string)($in['nueva'] ?? '');
    if (mb_strlen($nueva) < 8) error_api('La nueva contraseña debe tener al menos 8 caracteres.');
    guardar('usuario', ['hash' => password_hash($nueva, PASSWORD_DEFAULT), 'creado' => $u['creado'] ?? date('c'), 'cambiado' => date('c')]);
    responder(['ok' => true]);

case 'reiniciar_stats':
    guardar('stats', []);
    responder(['ok' => true]);
}

error_api('Acción desconocida', 404);
