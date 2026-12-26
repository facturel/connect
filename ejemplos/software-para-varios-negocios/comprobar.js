'use strict';
/* Comprobador de la integración con Facturel Connect. Node 18 o más nuevo.  node comprobar.js
   Usa las mismas variables que el ejemplo y, si las cargás, prueba también:
     FACTUREL_TOKEN   token de un cliente conectado (cuenta de prueba)
     MI_PAGINA        dirección de tu pantalla, por ejemplo https://tu-sistema.com/facturacion.html
   No emite nada ni muestra secretos. Termina con código 0 si está todo bien. */
const API = process.env.FACTUREL_API || 'https://api.facturel.com.ar';
const { FACTUREL_CLIENT_ID: ID = '', FACTUREL_CLIENT_SECRET: SECRETO = '', MI_ORIGEN: ORIGEN = '', FACTUREL_TOKEN: TOKEN = '', MI_PAGINA: PAGINA = '' } = process.env;
const COMPONENTES = (process.env.COMPONENTES || 'comprobantes,facturador,mostrador,arca').split(',');
let mal = 0;
const bien = t => console.log('BIEN   ' + t), falta = (t, hacer) => { mal++; console.log('FALTA  ' + t + '\n       ' + hacer); }, salteo = t => console.log('SIN VER  ' + t);
const pedir = async (url, o) => { try { const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...o }); return { n: r.status, t: await r.text(), get j() { try { return JSON.parse(this.t); } catch (e) { return {}; } } }; } catch (e) { return { n: 0, t: '', j: {} }; } };
const QUE = {
  componente_no_aprobado: 'Pedilo en Facturel, en Más > API, o esperá que lo aprobemos.', no_habilitado: 'Pedí los bloques en Facturel, en Más > API.',
  origen_no_aprobado: 'Cargá ' + ORIGEN + ' en Facturel, en Más > API, escrito exactamente así.', componente_no_disponible: 'Está pausado por ahora. Probá más tarde.',
  apagado: 'Los bloques están apagados por ahora.', limite_sesiones: 'Hay demasiadas sesiones abiertas. Esperá unos minutos.', ocupado: 'Probá de nuevo en unos segundos.'
};
(async () => {
  if (!/^[0-9a-zA-Z_-]{16,}$/.test(ID)) falta('FACTUREL_CLIENT_ID', 'Cargá el client_id que te dio Facturel en Más > API.'); else bien('client_id cargado');
  if (/^http:\/\/127\./.test(ORIGEN)) falta('MI_ORIGEN', 'Usá http://localhost con el puerto: 127.0.0.1 no sirve.');
  else if (!/^https:\/\/[^/]+$|^http:\/\/localhost:\d+$/.test(ORIGEN)) falta('MI_ORIGEN', 'Va https://tu-sistema.com, o http://localhost:3000 para probar, sin barra ni ruta al final.');
  else if (/^http:/.test(ORIGEN)) bien('origen ' + ORIGEN + ': sirve solo en modo prueba. Para producción hace falta una dirección https'); else bien('origen ' + ORIGEN);
  if (!SECRETO) falta('FACTUREL_CLIENT_SECRET', 'Cargá el secreto en el servidor. Nunca en la página.');
  else {
    const r = await pedir(API + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(encodeURIComponent(ID) + ':' + encodeURIComponent(SECRETO)).toString('base64') }, body: 'grant_type=refresh_token&refresh_token=' + 'comprobador'.padEnd(43, '0') });
    if (!r.n) falta('llegar a ' + API, 'Tu servidor no puede salir a esa dirección: revisá la red.');
    else if (r.j.error === 'invalid_client') falta('el secreto no coincide', 'Copialo de nuevo o generá otro en Más > API.');
    else if (r.j.error === 'invalid_grant') bien('client_id y secreto correctos'); else salteo('el secreto: contestó ' + r.n + ' ' + (r.j.error || '') + '. Probá de nuevo.');
  }
  if (!TOKEN) salteo('los bloques: cargá FACTUREL_TOKEN con el token de una cuenta de prueba conectada');
  else {
    const h = { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, c = await pedir(API + '/v1/cuenta/estado', { headers: h });
    if (c.n === 401) falta('el token del cliente no sirve', 'Venció o cortó la conexión: renovalo o conectá de nuevo.');
    else if (c.n !== 200) salteo('la cuenta: contestó ' + c.n + ' ' + (c.j.error || ''));
    else {
      bien('cuenta conectada');
      if ((c.j.arca || {}).facturacion_electronica_activa) bien('la cuenta ya factura con ARCA'); else falta('la cuenta todavía no factura con ARCA', (c.j.proximo_paso || {}).texto || 'Que conecte ARCA en Facturel.');
      for (const comp of COMPONENTES) {
        const s = await pedir(API + '/v1/embed/sesiones', { method: 'POST', headers: h, body: JSON.stringify({ componente: comp, origen: ORIGEN }) });
        if (s.n === 201 && /^fes_/.test(s.j.token || '')) bien('bloque ' + comp); else falta('bloque ' + comp + ' (' + s.n + ' ' + (s.j.error || '') + ')', QUE[s.j.error] || s.j.mensaje || 'Revisá el pedido.');
      }
    }
  }
  if (!PAGINA) salteo('tu página: cargá MI_PAGINA');
  else {
    const p = await pedir(PAGINA);
    if (p.n !== 200) salteo('tu página contestó ' + p.n + ' (si pide ingresar, es lo esperado)');
    else {
      if (/facturel-embed-[\d.]+\.js/.test(p.t)) bien('la página carga el SDK'); else falta('la página no carga el SDK', 'Sumá el <script> de la guía.');
      if (/facturel-embed[^>]*integrity="sha384-/.test(p.t)) bien('con integrity'); else falta('el SDK no lleva integrity', 'Copiá el <script> completo de la guía.');
      if ((SECRETO && p.t.includes(SECRETO)) || (TOKEN && p.t.includes(TOKEN))) falta('HAY UN SECRETO EN LA PÁGINA', 'Sacalo ya y generá uno nuevo: va solo en el servidor.'); else bien('sin secretos a la vista');
    }
  }
  console.log(mal ? '\nFaltan ' + mal + ' cosas.' : '\nTodo lo que se pudo ver está bien.'); process.exitCode = mal ? 1 : 0;
})();
