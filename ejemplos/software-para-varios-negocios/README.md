# Pantalla de facturación de ARCA dentro de tu software (Node y PHP)

Para un sistema web que usan varios negocios: cada cliente conecta su cuenta de Facturel y factura con su CUIT, sin salir de tu sistema.

| Archivo | Qué es |
|---|---|
| [`node/servidor.js`](node/servidor.js) | El servidor en Node |
| [`php/facturel.php`](php/facturel.php) | Lo mismo en PHP |
| [`publico/`](publico) | La página que muestra la pantalla de Facturel |
| [`comprobar.js`](comprobar.js) | Revisa tu configuración sin emitir nada |

Las variables que hay que cargar están al principio de cada archivo. El secreto va solo en el servidor, nunca en la página.

Guía paso a paso: https://facturel.com.ar/connect/guia-de-bloques.html
