'use strict';
/* Facturel Connect, ejemplo completo. Node 18 o más nuevo, sin dependencias.  node servidor.js
   Cambiá lo marcado con TU SISTEMA. El resto se puede usar como está. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const API = process.env.FACTUREL_API || 'https://api.facturel.com.ar';
const CLIENT_ID = falta('FACTUREL_CLIENT_ID'), SECRETO = falta('FACTUREL_CLIENT_SECRET');
const ORIGEN = falta('MI_ORIGEN');               // http://localhost:3000 para probar, https://tu-sistema.com para publicar
const VUELTA = ORIGEN + '/facturel/vuelta';      // cargada igual en Facturel
const AVISOS = process.env.FACTUREL_AVISOS_SECRETO || '';   // el «whsec_…» de Más > API. Vacío: no recibe avisos
function falta(n) { const v = process.env[n]; if (!v) { console.error('Falta la variable ' + n); process.exit(1); } return v; }

/* ---------- TU SISTEMA ---------- */
/* Quién está logueado. Tiene que salir de TU sesión, nunca de un dato que mande el navegador. */
function empresaLogueada(req) {
  if (process.env.DEMO === '1') return 'empresa-1';   // solo para ver andar el ejemplo: sacalo
  throw new Error('Falta empresaLogueada: devolvé la empresa de la sesión');
}

/* Dónde guardás la conexión de cada empresa. En tu base y cifrado: acá es un archivo para que el ejemplo corra. */
const ARCHIVO = path.join(process.env.DATOS || __dirname, 'conexiones.json');
const leerTodas = () => { try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { return {}; } };
const conexion = {
  leer: empresa => leerTodas()[empresa] || null,
  porCuenta(cuenta) { const t = leerTodas(); return Object.keys(t).find(e => cuenta && t[e].cuenta === cuenta) || null; },
  guardar(empresa, datos) { const t = leerTodas(); if (datos) t[empresa] = datos; else delete t[empresa]; fs.writeFileSync(ARCHIVO, JSON.stringify(t), { mode: 0o600 }); }
};

/* Tus ventas. El id va de 8 a 58 caracteres y es lo que evita facturar dos veces. */
const VENTAS = {
  'V-000101': { empresa: 'empresa-1', factura: null, venta: { cliente: { dni: '30111222', nombre: 'Ana Prueba' }, precio_final: true, items: [{ descripcion: 'Arreglo de campera', cantidad: 1, precio_unitario: 18000 }] } }
};
const buscarVenta = (empresa, id) => { const v = Object.hasOwn(VENTAS, id) ? VENTAS[id] : null; return v && v.empresa === empresa ? v : null; };

/* Las ventas que se mandaron a facturar en los últimos 30 días y todavía no tienen un final. */
const ventasSinCerrar = empresa => Object.keys(VENTAS).filter(id => VENTAS[id].empresa === empresa && VENTAS[id].abierta > Date.now() - 30 * 864e5 && !['emitida', 'con_nota_credito', 'anulada'].includes((VENTAS[id].factura || {}).estado));

/* Tus productos, para el Mostrador. */
const PRODUCTOS = [{ codigo: '7790001', descripcion: 'Yerba mate 1 kg', precio: 4500 }, { codigo: '7790002', descripcion: 'Azúcar 1 kg', precio: 1200 }];
const buscarProductos = (empresa, texto) => PRODUCTOS.filter(p => p.codigo === texto || p.descripcion.toLowerCase().includes(texto.toLowerCase())).slice(0, 20);

/* Lo que ya sabés de esa empresa, para que no lo escriba de nuevo. Todo opcional: devolvé {} si no querés mandarlo. */
function datosDe(empresa) { return {}; }   // { cuit: '20-…', razon_social: '…', email: '…' }
/* ---------- fin de TU SISTEMA ---------- */

const b64 = b => b.toString('base64url');
const error = (estado, codigo) => Object.assign(new Error(codigo), { estado, codigo });

const BASIC = 'Basic ' + Buffer.from(encodeURIComponent(CLIENT_ID) + ':' + encodeURIComponent(SECRETO)).toString('base64');
async function pedirToken(campos) {
  const r = await fetch(API + '/oauth/token', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: BASIC },
    body: new URLSearchParams(campos)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw error(r.status, j.error || 'token');
  return j;
}
/* Deja los datos en Facturel por 10 minutos y devuelve un id. Si falla, se conecta igual, sin datos puestos. */
async function precargar(empresa) {
  if (!Object.values(datosDe(empresa)).some(Boolean)) return '';
  try {
    const r = await fetch(API + '/v1/connect/sesiones', { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'Content-Type': 'application/json', Authorization: BASIC }, body: JSON.stringify({ redirect_uri: VUELTA, ...datosDe(empresa) }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 201) return j.precarga;
    console.error('Facturel precarga', r.status, j.error, j.campo || '');
  } catch (e) { console.error('Facturel precarga', e.message); }
  return '';
}
const aGuardar = (j, c = {}) => ({ cuenta: c.cuenta || '', acceso: j.access_token, renovar: j.refresh_token || c.renovar, vence: Date.now() + j.expires_in * 1000 });

/* Un solo pedido de renovación por empresa a la vez. */
const renovando = new Map();
function renovar(empresa) {
  if (!renovando.has(empresa)) renovando.set(empresa, (async () => {
    const c = conexion.leer(empresa);
    if (!c) throw error(409, 'sin_conexion');
    try { const n = aGuardar(await pedirToken({ grant_type: 'refresh_token', refresh_token: c.renovar }), c); conexion.guardar(empresa, n); return n; }
    catch (e) { if (e.codigo === 'invalid_grant') { conexion.guardar(empresa, null); throw error(409, 'sin_conexion'); } throw e; }   // tu cliente cortó: que vuelva a conectar
  })().finally(() => renovando.delete(empresa)));
  return renovando.get(empresa);
}

/* Llama a la API con el token de ESA empresa. Ante un 401 renueva una vez. */
async function facturel(empresa, metodo, ruta, cuerpo) {
  let c = conexion.leer(empresa);
  if (!c) throw error(409, 'sin_conexion');
  if (c.vence - Date.now() < 60000) c = await renovar(empresa);
  for (let vez = 0, renovado = false; ; vez++) {
    const r = await fetch(API + ruta, { method: metodo, signal: AbortSignal.timeout(20000), headers: { Authorization: 'Bearer ' + c.acceso, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    if (r.status === 401 && !renovado) { renovado = true; c = await renovar(empresa); continue; }
    const j = await r.json().catch(() => ({}));
    if (j.error === 'ocupado' && vez < 2) { await new Promise(s => setTimeout(s, 1500)); continue; }   // no hizo nada: se puede repetir
    if (!r.ok) { console.error('Facturel', r.status, j.error, j.mensaje); throw error(r.status === 401 ? 409 : 502, j.error || 'facturel'); }
    return j;
  }
}

/* Vuelve a mirar las ventas que quedaron sin confirmar: ARCA tardó, o se cerró la página antes del aviso.
   Acá corre al abrir la pantalla. Programala también cada 15 minutos para cada empresa conectada. */
async function revisarPendientes(empresa) {
  const faltan = new Set(ventasSinCerrar(empresa));
  for (let pagina = 1; faltan.size && pagina <= 10; pagina++) {
    const r = await facturel(empresa, 'GET', '/v1/cn/comprobantes?pagina=' + pagina);   // del más nuevo al más viejo
    for (const f of r.comprobantes) {
      const id = String(f.clave || '').replace(/\.r\d+$/, '');
      if (faltan.delete(id)) buscarVenta(empresa, id).factura = { id: f.id, punto_venta: f.punto_venta, numero: f.numero, cae: f.cae || null, estado: f.estado };   // TU SISTEMA: guardalo en la venta
    }
    if (!r.hay_mas) break;
  }
}

/* TU SISTEMA: una venta que nació en el Mostrador, o una factura hecha a mano. r.items trae descripcion, cantidad y total.
   Llega más de una vez: si ya tenés ese id, actualizá el estado; si está rechazada, no bajes stock. Guardala ya facturada: si después la mandás a facturar como venta tuya, sale otra factura. */
function ventaDeFacturel(empresa, id, estado, r) {}

/* Le pregunta a Facturel cómo está la factura y la guarda. La venta se busca por la clave, nunca por el importe. */
async function confirmar(empresa, id) {
  const r = await facturel(empresa, 'GET', '/v1/comprobantes/' + id), f = r.comprobante || {};
  const venta = buscarVenta(empresa, String(r.clave || '').replace(/\.r\d+$/, ''));
  const estado = f.estado === 'X' ? 'anulada' : r.anulado ? 'con_nota_credito' : f.cae ? 'emitida' : f.estado === 'R' ? 'rechazada' : 'pendiente';
  /* Un aviso atrasado de un intento rechazado no pisa la factura que sí salió. */
  if (venta && (f.cae || !(venta.factura && venta.factura.cae))) venta.factura = { id, punto_venta: f.punto_venta, numero: f.numero, cae: f.cae || null, estado };   // TU SISTEMA: guardalo en la venta
  if (!venta && /^emb-/.test(r.clave || '')) ventaDeFacturel(empresa, id, estado, r);
  return estado;
}

/* Con la cuenta se sabe de quién es cada aviso. */
async function anotarCuenta(empresa, cuenta) {
  if (!cuenta) cuenta = (await facturel(empresa, 'GET', '/v1/cuenta/estado')).cuenta;
  const c = conexion.leer(empresa);
  if (c && cuenta && c.cuenta !== cuenta) conexion.guardar(empresa, { ...c, cuenta });
}

/* Los avisos de Facturel a tu servidor. Los firma con tu secreto: sin la firma buena, no se mira nada.
   El aviso dice que algo cambió; cómo quedó se pregunta por API, así un aviso repetido o atrasado no molesta. */
async function recibirAviso(req) {
  if (!AVISOS) throw error(404, 'no_encontrado');
  const partes = []; let largo = 0;
  for await (const x of req) { largo += x.length; if (largo > 100000) throw error(413, 'largo'); partes.push(x); }
  const crudo = Buffer.concat(partes), m = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(req.headers['facturel-firma'] || '');
  const buena = m && crypto.createHmac('sha256', AVISOS).update(m[1] + '.').update(crudo).digest();
  if (!m || Math.abs(Date.now() / 1000 - Number(m[1])) > 300 || !crypto.timingSafeEqual(buena, Buffer.from(m[2], 'hex'))) throw error(401, 'firma');
  const a = JSON.parse(crudo), d = a.datos || {}, empresa = conexion.porCuenta(d.cuenta);
  if (empresa && d.comprobante) await confirmar(empresa, d.comprobante.id);
  /* Si cortó, esta consulta lo descubre y borra la conexión. Si ya volvió a conectar, no pasa nada. */
  if (empresa && a.tipo === 'conexion.revocada') await facturel(empresa, 'GET', '/v1/cuenta/estado').catch(e => { if (e.estado !== 409) throw e; });
  return { ok: true };   // un 2xx cierra el aviso; con otra cosa, Facturel lo manda de nuevo
}

const pedidos = new Map();   // conexiones empezadas: state -> { empresa, verificador, vence }. Con más de un proceso, guardalas en tu base
const rutas = {
  /* 1. Conectar: lleva a tu cliente a Facturel. */
  async 'GET /facturel/conectar'(req, res, empresa) {
    for (const [k, v] of pedidos) if (v.vence < Date.now()) pedidos.delete(k);
    const state = b64(crypto.randomBytes(24)), verificador = b64(crypto.randomBytes(48));
    pedidos.set(state, { empresa, verificador, vence: Date.now() + 2 * 3600e3 });   // el alta y ARCA pueden ir en el medio
    const u = new URL(API + '/oauth/authorize');
    u.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: VUELTA, response_type: 'code', scope: 'connect:emitir', resource: 'https://api.facturel.com.ar', state, code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verificador).digest()) });
    const pre = await precargar(empresa);
    if (pre) u.searchParams.set('precarga', pre);
    res.writeHead(302, { Location: u.href, 'Cache-Control': 'no-store' }).end();
  },
  /* 2. La vuelta: cambia el código por el token, en el servidor. */
  async 'GET /facturel/vuelta'(req, res, empresa, q) {
    const p = pedidos.get(q.get('state')); pedidos.delete(q.get('state'));
    if (!p || p.empresa !== empresa || p.vence < Date.now()) throw error(400, 'pedido_vencido');
    if (q.get('code')) {
      conexion.guardar(empresa, aGuardar(await pedirToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: VUELTA, code_verifier: p.verificador })));
      await anotarCuenta(empresa).catch(e => console.error('Facturel cuenta', e.message));   // si falla, se anota al abrir una pantalla
    }
    res.writeHead(302, { Location: '/facturacion.html', 'Cache-Control': 'no-store' }).end();   // sin code: tu cliente canceló
  },
  'POST /facturel/estado'(req, res, empresa) {
    if (conexion.leer(empresa)) revisarPendientes(empresa).catch(e => console.error('Facturel pendientes', e.message));
    return { conectado: !!conexion.leer(empresa), clientId: CLIENT_ID, manda: Object.keys(datosDe(empresa)).length > 0 };
  },
  /* 3. Una sesión por apertura. Al navegador va solo el token fes_, que sirve una vez y dura 60 segundos. */
  async 'POST /facturel/sesion'(req, res, empresa, q, d) {
    const pedido = { componente: String(d.componente || ''), origen: ORIGEN };
    if (d.venta) {
      const v = buscarVenta(empresa, String(d.venta));
      if (!v) throw error(404, 'venta');
      if (v.factura && v.factura.estado === 'rechazada') v.factura = null;   // se intenta de nuevo: hay que volver a seguirla
      v.abierta = Date.now();                            // TU SISTEMA: marcala «en facturación»
      pedido.prefill = { id_venta: String(d.venta), ...v.venta }; pedido.prefill_fijo = true;
    }
    const s = await facturel(empresa, 'POST', '/v1/embed/sesiones', pedido);
    await anotarCuenta(empresa, s.cuenta);
    return { token: s.token };
  },
  'POST /facturel/productos'(req, res, empresa, q, d) { return { productos: buscarProductos(empresa, String(d.texto || '').slice(0, 80)) }; },
  /* 4. La página avisa solo el id. El servidor lo confirma. */
  async 'POST /facturel/confirmar'(req, res, empresa, q, d) {
    if (!Number.isSafeInteger(d.id) || d.id < 1) throw error(400, 'id');
    return { estado: await confirmar(empresa, d.id) };
  }
};

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const PUBLICO = path.join(__dirname, '..', 'publico');
http.createServer(async (req, res) => {
  const mandar = (n, j) => { if (!res.headersSent) res.writeHead(n, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(j)); };
  try {
    const u = new URL(req.url, ORIGEN), ruta = Object.hasOwn(rutas, req.method + ' ' + u.pathname) ? rutas[req.method + ' ' + u.pathname] : null;
    if (req.method + ' ' + u.pathname === 'POST /facturel/avisos') return mandar(200, await recibirAviso(req));   // no trae sesión ni origen: vale la firma
    if (!ruta) {
      const f = path.join(PUBLICO, path.basename(u.pathname));
      if (req.method !== 'GET' || !TIPOS[path.extname(f)] || !fs.existsSync(f)) return mandar(404, { error: 'no_encontrado' });
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] }); return res.end(fs.readFileSync(f));
    }
    const empresa = empresaLogueada(req);
    if (!empresa) throw error(401, 'sin_sesion');
    let d = {};
    if (req.method === 'POST') {
      if (req.headers.origin !== ORIGEN) throw error(403, 'origen');   // CSRF: sumá la protección que ya uses
      let c = ''; for await (const x of req) { c += x; if (c.length > 10000) throw error(413, 'largo'); }
      try { d = JSON.parse(c || '{}') || {}; } catch (e) { throw error(400, 'json'); }
    }
    const r = await ruta(req, res, empresa, u.searchParams, d);
    if (r) mandar(200, r);
  } catch (e) { if (!e.estado) console.error(e.message); mandar(e.estado || 500, { error: e.codigo || 'interno' }); }
}).listen(Number(process.env.PORT || 3000), '127.0.0.1', () => console.log('Listo en el puerto ' + (process.env.PORT || 3000)));
