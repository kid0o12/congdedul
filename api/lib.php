<?php
declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);
date_default_timezone_set('Europe/Madrid');

const RAIZ      = __DIR__ . '/..';
const DATA      = RAIZ . '/data';
const IMG_DIR   = RAIZ . '/img/productos';
const CAT_DIR   = RAIZ . '/catalogos';
const MAX_IMG   = 5 * 1024 * 1024;
const MAX_PDF   = 40 * 1024 * 1024;

const SECTORES = [
    'panaderia-y-punto-caliente'      => 'Panadería y Punto caliente',
    'bar-cafeteria-restaurantes'      => 'Bar, Cafetería y Restaurantes',
    'hotel-catering-y-colectividades' => 'Hotel, Catering y Colectividades',
];
const FAMILIAS = [
    'panaderia' => 'Panadería', 'bolleria' => 'Bollería', 'pasteleria' => 'Pastelería',
    'empanadas' => 'Empanadas', 'pizzas' => 'Pizzas', 'salados' => 'Salados',
    'descongelar' => 'Descongelar', 'heladeria' => 'Tartas', 'palettas' => 'Heladería',
    'complementos' => 'Complementos', 'temporada' => 'Temporada',
];
const CATALOGOS = [
    'general'                         => 'Catálogo general 2026',
    'panaderia-y-punto-caliente'      => 'Panadería y Punto caliente',
    'bar-cafeteria-restaurantes'      => 'Bar, Cafetería y Restaurantes',
    'hotel-catering-y-colectividades' => 'Hotel, Catering y Colectividades',
];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function responder($datos, int $codigo = 200): void {
    http_response_code($codigo);
    echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function error_api(string $msg, int $codigo = 400): void {
    responder(['ok' => false, 'error' => $msg], $codigo);
}

function leer(string $nombre, $defecto = []) {
    $ruta = DATA . "/$nombre.json";
    if (!is_file($ruta)) return $defecto;
    $fp = fopen($ruta, 'r');
    if (!$fp) return $defecto;
    flock($fp, LOCK_SH);
    $txt = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    $d = json_decode((string)$txt, true);
    return is_array($d) ? $d : $defecto;
}
function guardar(string $nombre, $datos): void {
    if (!is_dir(DATA)) mkdir(DATA, 0755, true);
    $ruta = DATA . "/$nombre.json";
    $tmp = $ruta . '.' . bin2hex(random_bytes(4)) . '.tmp';
    file_put_contents($tmp, json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), LOCK_EX);
    rename($tmp, $ruta);
}
function actualizar(string $nombre, callable $fn, $defecto = []) {
    if (!is_dir(DATA)) mkdir(DATA, 0755, true);
    $ruta = DATA . "/$nombre.json";
    $fp = fopen($ruta, 'c+');
    if (!$fp) error_api('No se pudo abrir el almacenamiento', 500);
    flock($fp, LOCK_EX);
    $txt = stream_get_contents($fp);
    $d = json_decode((string)$txt, true);
    if (!is_array($d)) $d = $defecto;
    $res = $fn($d);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $res;
}

function entrada(): array {
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($ct, 'application/json') !== false) {
        $d = json_decode((string)file_get_contents('php://input'), true);
        return is_array($d) ? $d : [];
    }
    return $_POST;
}
function texto($v, int $max = 500): string {
    $v = is_scalar($v) ? (string)$v : '';
    $v = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '');
    return mb_substr($v, 0, $max);
}
function slug(string $t): string {
    $t = mb_strtolower($t);
    $t = strtr($t, ['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ü'=>'u','ñ'=>'n','ç'=>'c']);
    $t = preg_replace('/[^a-z0-9]+/', '-', $t) ?? '';
    return trim($t, '-') ?: 'producto';
}

function iniciar_sesion(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name('congedul_admin');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Strict',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    session_start();
}
function exigir_login(): void {
    iniciar_sesion();
    if (empty($_SESSION['admin'])) error_api('Sesión caducada. Vuelve a entrar.', 401);
    if (time() - ($_SESSION['ultimo'] ?? 0) > 4 * 3600) { session_destroy(); error_api('Sesión caducada. Vuelve a entrar.', 401); }
    $_SESSION['ultimo'] = time();
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        $t = $_SERVER['HTTP_X_CSRF'] ?? '';
        if (!hash_equals($_SESSION['csrf'] ?? '', $t)) error_api('Petición no válida (CSRF).', 403);
    }
}

function productos(): array { return leer('productos', []); }
function producto_publico(array $p): array {
    return [
        'nombre' => $p['nombre'] ?? '', 'slug' => $p['slug'] ?? '', 'img' => $p['img'] ?? '',
        'desc' => $p['desc'] ?? '', 'cats' => array_values($p['cats'] ?? []), 'tags' => array_values($p['tags'] ?? []),
        'peso' => $p['peso'] ?? '', 'unidades' => $p['unidades'] ?? '', 'descongelar' => $p['descongelar'] ?? '',
        'tiempo' => $p['tiempo'] ?? '', 'temperatura' => $p['temperatura'] ?? '',
    ];
}
function ajustes(): array {
    return leer('ajustes', ['promos' => [], 'catalogos' => [], 'email_avisos' => '']) + ['promos' => [], 'catalogos' => [], 'email_avisos' => ''];
}

function avisar(string $asunto, string $cuerpo): void {
    $email = ajustes()['email_avisos'] ?? '';
    if ($email && filter_var($email, FILTER_VALIDATE_EMAIL) && function_exists('mail')) {
        @mail($email, '=?UTF-8?B?' . base64_encode($asunto) . '?=', $cuerpo,
              "Content-Type: text/plain; charset=UTF-8\r\nFrom: web@" . preg_replace('/[^a-z0-9.\-]/i', '', $_SERVER['HTTP_HOST'] ?? 'localhost'));
    }
}

function limitar(string $clave, int $max, int $segundos): void {
    $ip = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . $clave);
    $ahora = time();
    $bloqueado = actualizar('limites', function (&$d) use ($ip, $ahora, $max, $segundos) {
        foreach ($d as $k => $v) if ($v['t'] < $ahora - $segundos) unset($d[$k]);
        $d[$ip] = $d[$ip] ?? ['t' => $ahora, 'n' => 0];
        $d[$ip]['n']++;
        return $d[$ip]['n'] > $max;
    });
    if ($bloqueado) error_api('Demasiados intentos. Espera unos minutos.', 429);
}
