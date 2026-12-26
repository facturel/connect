# Facturar con ARCA desde Excel

Macro para hacer facturas electrónicas de ARCA (ex AFIP) desde una planilla de Excel: una fila, una factura. Viene en modo prueba y no emite nada hasta que lo cambies.

## La planilla

La primera fila lleva los títulos. Desde la segunda, una venta por fila:

| Columna | Qué va | Ejemplo |
|---|---|---|
| A | Número de venta. No lo repitas nunca | `2026-12-0001` |
| B | DNI, o CUIT si compra para su negocio. Sin datos: `CF` | `30111222` |
| C | Nombre | Ana Pérez |
| D | Qué vendiste | Reparación de motor |
| E | Cantidad, con hasta dos decimales | 1 |
| F | Precio final, con IVA | 12100,50 |
| G y H | Los completa la macro: resultado y enlace de la factura | |

## Cómo se instala

1. En Excel, Alt + F11 y **Insertar > Módulo**.
2. Copiá todo [`FacturarPlanilla.bas`](FacturarPlanilla.bas) y pegalo ahí. No uses «Importar archivo»: rompe las tildes.
3. Guardá como «Libro de Excel habilitado para macros».
4. Alt + F8 y elegí `FacturarPlanilla`. Pide la clave cada vez y no la guarda.

Para facturar de verdad, cambiá `MODO_PRUEBA` a `False`.

## Antes de empezar

1. Creá la cuenta de Facturel del negocio y activá ARCA. Puede tardar hasta 24 horas.
2. En **Más > API > Para mi negocio**, creá la clave y elegí un máximo por factura y por día. La dirección queda vacía.
3. Probá en modo prueba. Cuando esté bien, tocá «Empezar a facturar de verdad» en esa misma pantalla.

## Límites

- Excel de escritorio en Windows 10 u 11. No anda en Mac ni en Excel web.
- Un renglón por factura, con IVA del 21 % si sos responsable inscripto.
- La probamos con el motor de Visual Basic de Windows y una API de prueba, no dentro de Excel. Empezá con pocas filas.
- Si dice REVISAR, ese número de venta ya tenía factura: abrí el enlace y fijate que sea la misma venta.

Guía completa: https://facturel.com.ar/connect/facturar-desde-excel.html
