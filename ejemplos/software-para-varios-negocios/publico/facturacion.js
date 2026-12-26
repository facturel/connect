/* La página. Solo conoce el id de la venta: ni el token ni el secreto pasan por acá.
   /facturacion.html                              lista de facturas
   /facturacion.html?componente=facturador&venta=V-000101    facturar una venta tuya
   /facturacion.html?componente=mostrador         caja
   /facturacion.html?componente=arca              activar ARCA, para tu pantalla de configuración */
(async function () {
  const q = new URLSearchParams(location.search), aviso = document.getElementById('aviso');
  const componente = q.get('componente') || 'comprobantes', venta = q.get('venta') || '';
  const json = (url, cuerpo) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'error ' + r.status), { codigo: j.error }); return j; });
  let manda = false;   // ¿tu servidor le pasa datos de tu cliente a Facturel? Hay que avisárselo
  const ofrecerConectar = () => { aviso.innerHTML = '<a href="/facturel/conectar">Conectar con Facturel</a>' + (manda ? ' <small>Al conectar le pasamos a Facturel tu CUIT, nombre y correo para que no los cargues de nuevo.</small>' : ''); };

  const estado = await json('/facturel/estado');
  manda = !!estado.manda;
  if (!estado.conectado) return ofrecerConectar();

  const opciones = {
    contenedor: '#facturel', componente, clientId: estado.clientId,
    /* Se llama cada vez que hace falta una sesión: siempre va al servidor, nunca se guarda. */
    obtenerSesion: () => json('/facturel/sesion', { componente, venta }).then(j => j.token)
  };
  /* Mostrador: los productos son los tuyos. Devolvé hasta 20 por búsqueda. */
  if (componente === 'mostrador') opciones.productos = texto => json('/facturel/productos', { texto }).then(j => j.productos);

  const c = FacturelEmbed.montar(opciones);
  c.on('factura_emitida', f => (f.id ? json('/facturel/confirmar', { id: f.id }) : Promise.resolve({}))   // sin id: es una falla de prueba
    .then(j => { aviso.textContent = { emitida: 'Factura emitida.', rechazada: 'ARCA no autorizó la factura. Revisá los datos y probá de nuevo.', anulada: 'Esa factura está anulada.', con_nota_credito: 'Esa factura ya tiene una nota de crédito.' }[j.estado] || 'La factura espera la autorización de ARCA.'; })
    .catch(() => { aviso.textContent = 'Todavía no pudimos confirmar la factura. No la hagas de nuevo: la revisamos al volver a abrir esta pantalla.'; }));
  c.on('cerrado', x => { if (x.motivo === 'conexion_revocada') ofrecerConectar(); });
  c.on('error', e => console.warn('Facturel:', e.codigo, e.motivo));
})().catch(() => { document.getElementById('aviso').textContent = 'No pudimos abrir la facturación. Probá de nuevo.'; });
