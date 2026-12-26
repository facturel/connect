<?php
/* Facturel Connect, ejemplo completo. PHP 8.1 o más nuevo, con curl. Sin dependencias.
   Para probar:  DEMO=1 DATOS=/una/carpeta/privada php -S 127.0.0.1:3000 facturel.php
   Cambiá lo marcado con TU SISTEMA. El resto se puede usar como está. */
declare(strict_types=1);

function falta(string $n): string { $v = getenv($n); if ($v === false || $v === '') { error_log("Falta la variable $n"); http_response_code(500); exit; } return $v; }
define('API', getenv('FACTUREL_API') ?: 'https://api.facturel.com.ar');
define('CLIENT_ID', falta('FACTUREL_CLIENT_ID'));
define('SECRETO', falta('FACTUREL_CLIENT_SECRET'));
define('ORIGEN', falta('MI_ORIGEN'));                 // http://localhost:3000 para probar, https://tu-sistema.com para publicar
define('VUELTA', ORIGEN . '/facturel/vuelta');        // cargada igual en Facturel

define('AVISOS', getenv('FACTUREL_AVISOS_SECRETO') ?: '');   // el «whsec_…» de Más > API. Vacío: no recibe avisos

class Corte extends Exception { public function __construct(public int $estado, public string $codigo) { parent::__construct($codigo); } }

/* ---------- TU SISTEMA ---------- */
/* Quién está logueado. Tiene que salir de TU sesión, nunca de un dato que mande el navegador. */
function empresaLogueada(): ?string {
  if (getenv('DEMO') === '1') return 'empresa-1';   // solo para ver andar el ejemplo: sacalo
  throw new Exception('Falta empresaLogueada: devolvé la empresa de la sesión');
}

/* Dónde guardás la conexión de cada empresa. En tu base y cifrado: acá es un archivo para que el ejemplo corra. */
function archivo(): string { return falta('DATOS') . '/conexiones.json'; }   // fuera de la carpeta pública
function conexiones(): array { return is_file(archivo()) ? (json_decode((string)file_get_contents(archivo()), true) ?: []) : []; }
function conexionLeer(string $empresa): ?array { return conexiones()[$empresa] ?? null; }
function conexionGuardar(string $empresa, ?array $datos): void { $t = conexiones(); if ($datos) $t[$empresa] = $datos; else unset($t[$empresa]); file_put_contents(archivo(), json_encode($t), LOCK_EX); @chmod(archivo(), 0600); }

function empresaDeCuenta(string $cuenta): ?string { foreach (conexiones() as $e => $c) if ($cuenta !== '' && ($c['cuenta'] ?? '') === $cuenta) return (string)$e; return null; }

/* Tus ventas. El id va de 8 a 58 caracteres y es lo que evita facturar dos veces. */
function buscarVenta(string $empresa, string $id): ?array {
  $ventas = ['V-000101' => ['empresa' => 'empresa-1', 'venta' => ['cliente' => ['dni' => '30111222', 'nombre' => 'Ana Prueba'], 'precio_final' => true, 'items' => [['descripcion' => 'Arreglo de campera', 'cantidad' => 1, 'precio_unitario' => 18000]]]]];
  return isset($ventas[$id]) && $ventas[$id]['empresa'] === $empresa ? $ventas[$id] : null;
}
function guardarFactura(string $empresa, string $idVenta, array $factura): void { /* guardala en la venta. Si ya tiene una con CAE y esta viene sin CAE, dejá la que está: es un aviso atrasado */ }
function marcarAbierta(string $empresa, string $idVenta): void { /* marcala «en facturación». Si estaba «rechazada», borrale ese estado: hay que volver a seguirla */ }
/* Los id de las ventas que se mandaron a facturar en los últimos 30 días y todavía no tienen un final. */
function ventasSinCerrar(string $empresa): array { return []; }

/* Tus productos, para el Mostrador. */
function buscarProductos(string $empresa, string $texto): array {
  $p = [['codigo' => '7790001', 'descripcion' => 'Yerba mate 1 kg', 'precio' => 4500], ['codigo' => '7790002', 'descripcion' => 'Azúcar 1 kg', 'precio' => 1200]];
  return array_slice(array_values(array_filter($p, fn($x) => $x['codigo'] === $texto || ($texto !== '' && stripos($x['descripcion'], $texto) !== false))), 0, 20);
}

/* Lo que ya sabés de esa empresa, para que no lo escriba de nuevo. Todo opcional: devolvé [] si no querés mandarlo. */
function datosDe(string $empresa): array { return []; }   // ['cuit' => '20-…', 'razon_social' => '…', 'email' => '…']
/* ---------- fin de TU SISTEMA ---------- */

function b64(string $b): string { return rtrim(strtr(base64_encode($b), '+/', '-_'), '='); }

function llamar(string $metodo, string $url, array $cabeceras, ?string $cuerpo): array {
  $c = curl_init($url);
  curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_HTTPHEADER => $cabeceras, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_FOLLOWLOCATION => false] + ($cuerpo === null ? [] : [CURLOPT_POSTFIELDS => $cuerpo]));
  $t = curl_exec($c); $n = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
  if ($t === false) throw new Corte(502, 'sin_respuesta');
  return [$n, json_decode((string)$t, true) ?: []];
}
function basic(): string { return 'Authorization: Basic ' . base64_encode(rawurlencode(CLIENT_ID) . ':' . rawurlencode(SECRETO)); }
function pedirToken(array $campos, ?string $previo = null): array {
  [$n, $j] = llamar('POST', API . '/oauth/token', ['Content-Type: application/x-www-form-urlencoded', basic()], http_build_query($campos));
  if ($n !== 200) throw new Corte($n, $j['error'] ?? 'token');
  return ['acceso' => $j['access_token'], 'renovar' => $j['refresh_token'] ?? $previo, 'vence' => time() + (int)$j['expires_in']];
}
/* Deja los datos en Facturel por 10 minutos y devuelve un id. Si falla, se conecta igual, sin datos puestos. */
function precargar(string $empresa): string {
  $datos = array_filter(datosDe($empresa)); if (!$datos) return '';
  try { [$n, $j] = llamar('POST', API . '/v1/connect/sesiones', ['Content-Type: application/json', basic()], json_encode(['redirect_uri' => VUELTA] + $datos, JSON_UNESCAPED_UNICODE)); }
  catch (Corte $e) { return ''; }
  if ($n === 201) return (string)$j['precarga'];
  error_log("Facturel precarga $n " . ($j['error'] ?? '') . ' ' . ($j['campo'] ?? '')); return '';
}
/* Un solo pedido de renovación por empresa a la vez. */
function renovar(string $empresa, string $usado): array {
  $f = fopen(sys_get_temp_dir() . '/facturel-' . hash('sha256', ORIGEN . $empresa) . '.lock', 'c'); flock($f, LOCK_EX);
  try {
    $c = conexionLeer($empresa);
    if (!$c) throw new Corte(409, 'sin_conexion');
    if ($c['acceso'] !== $usado) return $c;                       // ya la renovó otro pedido
    $n = pedirToken(['grant_type' => 'refresh_token', 'refresh_token' => $c['renovar']], $c['renovar']);
    $n['cuenta'] = $c['cuenta'] ?? '';
    conexionGuardar($empresa, $n); return $n;
  } catch (Corte $e) { if ($e->codigo === 'invalid_grant') { conexionGuardar($empresa, null); throw new Corte(409, 'sin_conexion'); } throw $e; }   // tu cliente cortó: que vuelva a conectar
  finally { flock($f, LOCK_UN); fclose($f); }
}
/* Llama a la API con el token de ESA empresa. Ante un 401 renueva una vez. */
function facturel(string $empresa, string $metodo, string $ruta, ?array $cuerpo = null): array {
  $c = conexionLeer($empresa);
  if (!$c) throw new Corte(409, 'sin_conexion');
  if ($c['vence'] - time() < 60) $c = renovar($empresa, $c['acceso']);
  for ($vez = 0, $renovado = false; ; $vez++) {
    [$n, $j] = llamar($metodo, API . $ruta, ['Authorization: Bearer ' . $c['acceso'], 'Content-Type: application/json'], $cuerpo === null ? null : json_encode($cuerpo, JSON_UNESCAPED_UNICODE));
    if ($n === 401 && !$renovado) { $renovado = true; $c = renovar($empresa, $c['acceso']); continue; }
    if (($j['error'] ?? '') === 'ocupado' && $vez < 2) { usleep(1500000); continue; }   // no hizo nada: se puede repetir
    if ($n < 200 || $n > 299) { error_log("Facturel $n " . ($j['error'] ?? '') . ' ' . ($j['mensaje'] ?? '')); throw new Corte($n === 401 ? 409 : 502, $j['error'] ?? 'facturel'); }
    return $j;
  }
}

/* Vuelve a mirar las ventas que quedaron sin confirmar: ARCA tardó, o se cerró la página antes del aviso.
   Acá corre al abrir la pantalla. Programala también cada 15 minutos para cada empresa conectada. */
function revisarPendientes(string $empresa): void {
  $faltan = array_fill_keys(ventasSinCerrar($empresa), true);
  for ($pagina = 1; $faltan && $pagina <= 10; $pagina++) {
    $r = facturel($empresa, 'GET', '/v1/cn/comprobantes?pagina=' . $pagina);   // del más nuevo al más viejo
    foreach ($r['comprobantes'] as $f) {
      $id = (string)preg_replace('/\.r\d+$/', '', (string)($f['clave'] ?? ''));
      if (isset($faltan[$id])) { guardarFactura($empresa, $id, ['id' => $f['id'], 'punto_venta' => $f['punto_venta'] ?? 0, 'numero' => $f['numero'] ?? 0, 'cae' => $f['cae'] ?? '', 'estado' => $f['estado']]); unset($faltan[$id]); }
    }
    if (empty($r['hay_mas'])) break;
  }
}

/* TU SISTEMA: una venta que nació en el Mostrador, o una factura hecha a mano. $j['items'] trae descripcion, cantidad y total.
   Llega más de una vez: si ya tenés ese id, actualizá el estado; si está rechazada, no bajes stock. Guardala ya facturada: si después la mandás a facturar como venta tuya, sale otra factura. */
function ventaDeFacturel(string $empresa, int $id, string $estado, array $j): void {}

/* Le pregunta a Facturel cómo está la factura y la guarda. La venta se busca por la clave, nunca por el importe. */
function confirmar(string $empresa, int $nro): string {
  $j = facturel($empresa, 'GET', '/v1/comprobantes/' . $nro); $f = $j['comprobante'] ?? []; $cae = $f['cae'] ?? '';
  $estado = ($f['estado'] ?? '') === 'X' ? 'anulada' : (!empty($j['anulado']) ? 'con_nota_credito' : ($cae ? 'emitida' : (($f['estado'] ?? '') === 'R' ? 'rechazada' : 'pendiente')));
  $id = (string)preg_replace('/\.r\d+$/', '', (string)($j['clave'] ?? ''));
  if (buscarVenta($empresa, $id)) guardarFactura($empresa, $id, ['id' => $nro, 'punto_venta' => $f['punto_venta'] ?? 0, 'numero' => $f['numero'] ?? 0, 'cae' => $cae, 'estado' => $estado]);
  elseif (str_starts_with((string)($j['clave'] ?? ''), 'emb-')) ventaDeFacturel($empresa, $nro, $estado, $j);
  return $estado;
}
/* Con la cuenta se sabe de quién es cada aviso. */
function anotarCuenta(string $empresa, string $cuenta = ''): void {
  if ($cuenta === '') $cuenta = (string)(facturel($empresa, 'GET', '/v1/cuenta/estado')['cuenta'] ?? '');
  $c = conexionLeer($empresa);
  if ($c && $cuenta !== '' && ($c['cuenta'] ?? '') !== $cuenta) conexionGuardar($empresa, ['cuenta' => $cuenta] + $c);
}
/* Los avisos de Facturel a tu servidor. Los firma con tu secreto: sin la firma buena, no se mira nada.
   El aviso dice que algo cambió; cómo quedó se pregunta por API, así un aviso repetido o atrasado no molesta. */
function recibirAviso(): array {
  if (AVISOS === '') throw new Corte(404, 'no_encontrado');
  $crudo = (string)file_get_contents('php://input', false, null, 0, 100000);
  if (!preg_match('/^t=(\d{1,12}),v1=([0-9a-f]{64})$/D', $_SERVER['HTTP_FACTUREL_FIRMA'] ?? '', $m) || abs(time() - (int)$m[1]) > 300 || !hash_equals(hash_hmac('sha256', $m[1] . '.' . $crudo, AVISOS), $m[2])) throw new Corte(401, 'firma');
  $a = json_decode($crudo, true); $d = $a['datos'] ?? []; $empresa = empresaDeCuenta((string)($d['cuenta'] ?? ''));
  if ($empresa !== null && isset($d['comprobante'])) confirmar($empresa, (int)$d['comprobante']['id']);
  /* Si cortó, esta consulta lo descubre y borra la conexión. Si ya volvió a conectar, no pasa nada. */
  if ($empresa !== null && ($a['tipo'] ?? '') === 'conexion.revocada') try { facturel($empresa, 'GET', '/v1/cuenta/estado'); } catch (Corte $e) { if ($e->estado !== 409) throw $e; }
  return ['ok' => true];   // un 2xx cierra el aviso; con otra cosa, Facturel lo manda de nuevo
}

$ruta = (string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH); $pedido = $_SERVER['REQUEST_METHOD'] . ' ' . $ruta;
if (!str_starts_with($ruta, '/facturel/')) {                       // en tu sistema esto lo sirve tu servidor web
  $f = __DIR__ . '/../publico/' . basename($ruta); $t = ['html' => 'text/html', 'js' => 'text/javascript'][pathinfo($f, PATHINFO_EXTENSION)] ?? '';
  if ($t === '' || !is_file($f)) { http_response_code(404); exit; }
  header("Content-Type: $t; charset=utf-8"); readfile($f); exit;
}
header('Cache-Control: no-store');
try {
  if ($pedido === 'POST /facturel/avisos') { $r = recibirAviso(); header('Content-Type: application/json'); echo json_encode($r); exit; }   // no trae sesión ni origen: vale la firma
  session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => str_starts_with(ORIGEN, 'https://')]); session_start();
  $empresa = empresaLogueada() ?? throw new Corte(401, 'sin_sesion');
  $d = [];
  if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (($_SERVER['HTTP_ORIGIN'] ?? '') !== ORIGEN) throw new Corte(403, 'origen');   // CSRF: sumá la protección que ya uses
    $d = json_decode((string)file_get_contents('php://input', false, null, 0, 10000), true); if (!is_array($d)) throw new Corte(400, 'json');
  }
  switch ($pedido) {
    case 'GET /facturel/conectar':                                 // 1. lleva a tu cliente a Facturel
      $v = b64(random_bytes(48)); $s = b64(random_bytes(24));
      $_SESSION['facturel'] = ['state' => $s, 'verificador' => $v, 'empresa' => $empresa, 'vence' => time() + 7200];   // el alta y ARCA pueden ir en el medio
      $pre = precargar($empresa);
      header('Location: ' . API . '/oauth/authorize?' . http_build_query(($pre ? ['precarga' => $pre] : []) + ['client_id' => CLIENT_ID, 'redirect_uri' => VUELTA, 'response_type' => 'code', 'scope' => 'connect:emitir', 'resource' => 'https://api.facturel.com.ar', 'state' => $s, 'code_challenge_method' => 'S256', 'code_challenge' => b64(hash('sha256', $v, true))]), true, 302); exit;
    case 'GET /facturel/vuelta':                                   // 2. cambia el código por el token, en el servidor
      $p = $_SESSION['facturel'] ?? null; unset($_SESSION['facturel']);
      if (!$p || $p['empresa'] !== $empresa || $p['vence'] < time() || !hash_equals($p['state'], (string)($_GET['state'] ?? ''))) throw new Corte(400, 'pedido_vencido');
      if (!empty($_GET['code'])) {
        conexionGuardar($empresa, pedirToken(['grant_type' => 'authorization_code', 'code' => (string)$_GET['code'], 'redirect_uri' => VUELTA, 'code_verifier' => $p['verificador']]));
        try { anotarCuenta($empresa); } catch (Corte $e) { error_log('Facturel cuenta ' . $e->codigo); }   // si falla, se anota al abrir una pantalla
      }
      header('Location: /facturacion.html', true, 302); exit;       // sin code: tu cliente canceló
    case 'POST /facturel/estado':
      if (conexionLeer($empresa)) try { revisarPendientes($empresa); } catch (Corte $e) { error_log('Facturel pendientes ' . $e->codigo); }
      $r = ['conectado' => (bool)conexionLeer($empresa), 'clientId' => CLIENT_ID, 'manda' => (bool)datosDe($empresa)]; break;
    case 'POST /facturel/sesion':                                  // 3. una sesión por apertura; al navegador va solo el token fes_
      $q = ['componente' => (string)($d['componente'] ?? ''), 'origen' => ORIGEN];
      if (!empty($d['venta'])) {
        $v = buscarVenta($empresa, (string)$d['venta']) ?? throw new Corte(404, 'venta');
        $q['prefill'] = ['id_venta' => (string)$d['venta']] + $v['venta']; $q['prefill_fijo'] = true;
        marcarAbierta($empresa, (string)$d['venta']);
      }
      $s = facturel($empresa, 'POST', '/v1/embed/sesiones', $q); anotarCuenta($empresa, $s['cuenta'] ?? '');
      $r = ['token' => $s['token']]; break;
    case 'POST /facturel/productos': $r = ['productos' => buscarProductos($empresa, substr((string)($d['texto'] ?? ''), 0, 160))]; break;
    case 'POST /facturel/confirmar':                               // 4. la página avisa solo el id; acá se confirma
      if (!is_int($d['id'] ?? null) || $d['id'] < 1) throw new Corte(400, 'id');
      $r = ['estado' => confirmar($empresa, $d['id'])]; break;
    default: throw new Corte(404, 'no_encontrado');
  }
  header('Content-Type: application/json'); echo json_encode($r, JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
  if (!$e instanceof Corte) error_log($e->getMessage());
  http_response_code($e instanceof Corte ? $e->estado : 500); header('Content-Type: application/json'); echo json_encode(['error' => $e instanceof Corte ? $e->codigo : 'interno']);
}
