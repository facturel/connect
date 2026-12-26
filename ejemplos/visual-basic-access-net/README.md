# Factura electrónica de ARCA desde Visual Basic 6, Access o .NET

Para que un programa instalado en la PC haga facturas de ARCA (ex AFIP) sin rehacerlo y sin certificados en cada máquina. Manda la venta a la API de Facturel y recibe el enlace de la factura.

## Antes de empezar

1. Creá la cuenta de Facturel del negocio y activá ARCA. Puede tardar hasta 24 horas.
2. En **Más > API > Para mi negocio**, creá la clave y elegí un máximo por factura y por día. La dirección queda vacía.
3. Probá en modo prueba. Cuando esté bien, tocá «Empezar a facturar de verdad» en esa misma pantalla.

## Visual Basic 6 y Access

Copiá [`Facturel.bas`](Facturel.bas) en un módulo y llamalo al cerrar la venta:

```vb
Dim cuerpo, r, idVenta
' Distinto en cada venta: código de la PC y número de venta. Nunca fijo
If Trim(numeroVenta & "") = "" Then Err.Raise 5, , "Falta el número de venta"
idVenta = "caja1-venta-" & numeroVenta

cuerpo = "{""simular"": true, ""precio_final"": true," & _
  """cliente"": {""dni"": ""30111222"", ""nombre"": " & Txt(nombre) & "}," & _
  """items"": [{""descripcion"": " & Txt(detalle) & _
  ", ""cantidad"": 1, ""precio_unitario"": " & Num(precio) & "}]}"

' clave: la que cargó el negocio. precio: un número, no el texto de un cuadro
r = PedirFactura(clave, idVenta, cuerpo)
```

Poné un `On Error GoTo` en el botón que cierra la venta: si se corta internet o el importe no es un número, estas funciones dan error.

## C# con .NET Framework

Usa el mismo cuerpo:

```csharp
// .NET Framework 4.5 o más nuevo
ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
using (var w = new WebClient())
{
    w.Encoding = Encoding.UTF8;
    w.Headers["Authorization"] = "Bearer " + clave;
    w.Headers["Content-Type"] = "application/json";
    w.Headers["Idempotency-Key"] = idVenta;   // distinto en cada venta: "caja1-venta-101"
    string respuesta = w.UploadString("https://api.facturel.com.ar/v1/facturas", cuerpo);
}
```

Un 4xx o 5xx llega como `WebException`: el mensaje está en su `Response`.

## Qué hacer con la respuesta

| Respuesta | Qué hacés |
|---|---|
| 200 con `"simulado": true` | Es una prueba. No se emitió nada |
| 201 con `ver_url` | Está lista. Guardá el enlace en la venta |
| 200 con `ver_url` y `"repetido": true` | Ese número ya tenía factura, y es la que vuelve. Si es una venta nueva, corregí la numeración |
| 202, o 200 y 201 sin `ver_url` ni `simulado` | ARCA todavía no dio el CAE. Repetí más tarde con el mismo número |
| 429, 5xx o corte de internet | Esperá y repetí con el mismo número |
| 400, 401, 403, 409 o 422 | Mostrá el mensaje y corregí |

**Nunca cambies el número de venta para reintentar:** con otro número sale una segunda factura.

Con `"simular": true` no se emite nada. Para facturar de verdad, sacalo.

Probado con el motor de Visual Basic de Windows (32 y 64 bits) y .NET Framework contra una API de prueba, no dentro de Visual Basic 6 ni de Access.

Guía completa: https://facturel.com.ar/connect/programa-de-escritorio.html
