# Facturar con ARCA desde n8n

Con n8n en tu servidor, usá el conector [`n8n-nodes-facturel`](https://github.com/facturel/n8n-nodes-facturel): trae flujos de ejemplo para Mercado Pago y Google Sheets.

En n8n Cloud, mientras n8n verifica el conector, usá el nodo **HTTP Request**: `POST https://api.facturel.com.ar/v1/facturas`, con [`pedido.json`](pedido.json) como cuerpo y estos encabezados:

| Encabezado | Valor |
|---|---|
| `Authorization` | `Bearer` y tu token, cargado como credencial de n8n y no escrito en el nodo |
| `Idempotency-Key` | El número de la venta, de 8 a 64 caracteres: `pedido-1043` |
| `Facturel-Integracion` | `n8n`. Si repetís un número con otros datos, da error en vez de devolver la factura anterior |

El token se crea en **Más > API**, con la opción «Para Zapier o Make» y permiso para emitir.

Con `"simular": true` no se emite nada. Al sacarlo, factura de verdad siempre, también si corrés el flujo a mano. Mandale la factura a tu cliente solo si la respuesta trae `ver_url`.

Guía completa: https://facturel.com.ar/connect/n8n.html
