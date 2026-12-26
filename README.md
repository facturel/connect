# Facturel Connect

**Facturel Connect es la pantalla de facturación de ARCA (ex AFIP) para incrustar en tu sistema.** Sirve para facturar las ventas de tu negocio o para que facture cada cliente de tu software, siempre con el CUIT de quien vende. Si preferís hacer tu propia pantalla, también tiene API.

**Connect ya funciona.** Se integra hoy, sin instalar ninguna librería: tu servidor pide una sesión y tu página muestra el bloque.

## Empezá por acá

- Qué es y demo: https://facturel.com.ar/connect/
- Si tu software lo usan varios negocios: https://facturel.com.ar/connect/para-tu-software.html
- Si es para tu propio negocio: https://facturel.com.ar/connect/para-tu-negocio.html
- Guía paso a paso, para un software que usan varios negocios: https://facturel.com.ar/connect/guia-de-bloques.html
- Cómo se programa para un solo negocio: https://facturel.com.ar/connect/para-tu-negocio.html#para-programar
- La guía para software de varios negocios, en un solo archivo, para asistentes de IA: https://facturel.com.ar/connect-ia.md
- Precios: https://facturel.com.ar/connect/precios.html

## Ejemplos

| Tu caso | Ejemplo |
|---|---|
| Una planilla de Excel | [Macro que hace una factura por fila](ejemplos/excel) |
| Un programa en Visual Basic 6, Access o .NET | [Módulo y ejemplo en C#](ejemplos/visual-basic-access-net) |
| Un flujo en n8n | [Conector y pedido por HTTP](ejemplos/n8n) |
| Un software web que usan varios negocios | [Servidor en Node y PHP](ejemplos/software-para-varios-negocios) |

Si no sabés cuál es el tuyo: https://facturel.com.ar/connect/#tu-caso

## Quién hace qué

| Tarea | Quién la resuelve |
|---|---|
| La venta, los productos y los datos del comprador | Tu sistema |
| La pantalla para facturar | Facturel Connect |
| Letra A, B o C, IVA, número y CAE | Facturel Connect |
| PDF y lista de facturas | Facturel Connect |
| Activar ARCA | El dueño del CUIT, en Facturel |

Integrarlo cuesta $0. Cada CUIT que factura tiene su cuenta de Facturel, que es gratis, y suma un adicional si factura más. Arrancás en modo prueba, sin emitir nada real. Para que facturen los clientes de tu software, Facturel aprueba tu sistema antes de pasar a producción.

## Este repositorio

Tiene los ejemplos de arriba. También va a estar acá la librería oficial para PHP (`facturel/connect`): todavía no tiene código y no hace falta para integrar.

Los paquetes de Facturel son `facturel-connect`, `@facturel/connect` y `n8n-nodes-facturel` en npm, y `facturel/connect` en Packagist. Si encontrás otro que diga ser nuestro, avisanos a hola@facturel.com.ar.
