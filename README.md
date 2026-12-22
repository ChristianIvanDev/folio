<img src="public/favicon.svg" width="72" height="72" alt="">

# Folio

**Revisa tus facturas CFDI 4.0 sin subirlas a ningún lado.** Sueltas los XML, o el ZIP de la descarga masiva del SAT, y Folio revisa cada factura:
- verifica su sello digital de verdad;
- comprueba sus cuentas y sus catálogos;
- arma el resumen por mes, por cliente y por proveedor, con las facturas a crédito que siguen sin pagarse;
- lo exporta todo a Excel.

Todo pasa en tu navegador: las facturas no salen de tu computadora.

🔗 **Pruébalo:** https://christianivandev.github.io/folio/ (trae facturas de ejemplo para verlo sin usar las tuyas)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/resumen-oscuro.png">
  <img alt="El resumen de 36 facturas: 35 sellos válidos, ingresos y gastos facturados, un aviso de una factura modificada, otra con errores y un archivo repetido, y la tabla de ingresos, IVA, gastos, cobros y pagos de julio a diciembre" src="docs/resumen-claro.png">
</picture>

## Qué revisa

- **El sello digital, de verdad.** Folio arma la cadena original con las hojas de transformación (XSLT) que publica el SAT, incluidas las de sus complementos. Luego comprueba la firma RSA con el certificado que viene dentro de la factura. Si alguien cambió un solo peso después de firmar, el sello ya no coincide.
- **El certificado:** que su número sea el de la factura, que sea del RFC del emisor y que estuviera vigente al facturar. También avisa si es un certificado de pruebas del SAT o si no lo emitió el SAT.
- **Las cuentas:**
  - que el importe de cada concepto sea cantidad × precio;
  - que cada impuesto salga de su base y su tasa;
  - que el subtotal sea la suma de los conceptos y que el total cuadre;
  - que los impuestos de toda la factura sean la suma de los de sus conceptos.

  Todo con las tolerancias de redondeo del Anexo 20.
- **Los catálogos y los formatos:** tipo de comprobante, forma y método de pago, uso del CFDI, régimen fiscal, impuestos, RFC, código postal y fechas.
- **Las reglas de cada tipo:**
  - un pago va en ceros y con moneda XXX;
  - una factura PPD lleva forma de pago 99;
  - en otra moneda hace falta el tipo de cambio;
  - en el complemento de pagos 2.0, los saldos de cada parcialidad deben cuadrar.
- **El timbre:** el formato del folio fiscal y que se haya timbrado a tiempo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/detalle-oscuro.png">
  <img alt="El detalle de una factura modificada: «El sello no coincide», el total que no cuadra con sus conceptos, el aviso de que el certificado no lo emitió el SAT, y los datos del emisor, el receptor y los conceptos" src="docs/detalle-claro.png">
</picture>

## Qué te da

- **Resumen por mes:**
  - ingresos y gastos antes de impuestos;
  - IVA trasladado y el de tus gastos;
  - lo que te retuvieron tus clientes;
  - lo cobrado y lo pagado según los complementos de pago.

  Las notas de crédito restan. Lo que viene en dólares u otra moneda se convierte a pesos con el tipo de cambio de la factura.
- **Facturas a crédito sin liquidar:** las PPD cuyo saldo no cubren los complementos de pago que cargaste.
- **Clientes y proveedores** ordenados por monto.
- **Archivos repetidos:** el mismo folio fiscal en más de un archivo, algo común al juntar descargas.
- **La lista de facturas**, con búsqueda por RFC, nombre, folio, UUID o concepto. Cada factura se abre con su detalle: conceptos, impuestos, certificado, timbre y la cadena original exacta que se firmó.
- **Excel (.xlsx)** con cinco hojas: resumen por mes, facturas, conceptos, PPD pendientes y revisión. También hay **CSV**.
- Folio detecta solo de qué RFC son tus facturas (el que más aparece) y separa emitidas de recibidas. Si no acierta, se cambia con un clic.
- Modo claro y oscuro.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/revision-oscuro.png">
  <img alt="La revisión: dos facturas con errores, una con el IVA mal calculado y otra modificada después de firmarse, los archivos repetidos y los avisos agrupados" src="docs/revision-claro.png">
</picture>

## Lo que no hace

- **No consulta al SAT.** Por eso no sabe si una factura fue cancelada, ni comprueba el sello del SAT dentro del timbre: para eso está el verificador del SAT. Folio comprueba que la factura no se modificó y que sus números cuadran.
- No sustituye a tu contador: el resumen te ayuda a revisar, pero no es una declaración.

## Descargo de responsabilidad

Folio es una herramienta informativa y de apoyo; no es asesoría fiscal ni contable. Sus resultados pueden tener errores o no coincidir con la realidad. Por ejemplo, un sello válido no dice si la factura fue cancelada. Confirma siempre con el SAT o con tu contador. Se usa bajo tu responsabilidad, tal cual y sin garantía. La página pide aceptar este aviso antes de usarla.

## Privacidad

- Las facturas se leen en tu navegador y solo viven mientras la página esté abierta. Nada se sube. Lo único que se guarda, en el propio navegador, es la fecha en que aceptaste el descargo de responsabilidad.
- No hay cuentas, cookies, analítica ni servidor propio.
- Las fuentes se sirven desde el mismo sitio, así que ninguna visita se le avisa a un tercero.
- La versión publicada trae una política de seguridad del contenido: solo corre el código de la propia página y solo se conecta a ella misma.

## Las facturas de ejemplo

Son seis meses de una escuela ficticia: colegiaturas exentas de IVA, una factura global, la renta del auditorio, compras de equipo, honorarios con retenciones, un curso a crédito pagado en dos parcialidades, otro sin pagar y una nota de crédito.

- Las que emite la escuela están selladas con el **certificado de pruebas que publica el SAT** (RFC EKU9003173C9), así que sus sellos son auténticos.
- Las de los proveedores se sellaron con certificados de ejemplo, y Folio avisa que no son del SAT.
- El timbre es simulado.
- Tres vienen mal a propósito: una se modificó después de firmarse, otra calcula mal el IVA y otra es un archivo repetido.

Se rehacen con `npm run ejemplos`.

## Cómo está hecho

- **React y TypeScript**, con **Vite**. Los ZIP se leen y el Excel se escribe con **fflate**: un .xlsx es un ZIP con unas hojas XML, así que no hace falta una biblioteca de hojas de cálculo.
- **`scripts/reglas.mjs`** convierte las 34 hojas XSLT del SAT (en `scripts/xslt/`) en reglas JSON. Un intérprete pequeño en `src/core/cadena.ts` las aplica, así que la cadena original sale con las reglas oficiales y no con una copia a mano.
- **`src/core/certificado.ts`** lee el certificado X.509 con un lector ASN.1 mínimo y verifica el sello con WebCrypto.
- **`src/core/cfdi.ts`** lee la factura y la revisa; **`resumen.ts`** arma el resumen; **`libro.ts`** y **`exportar.ts`** el Excel y el CSV.

**Pruebas (Vitest):** 13. Revisan:
- que la cadena original y el sello coincidan en facturas reales de CfdiUtils, incluida una de pagos 2.0;
- que una factura alterada falle;
- los errores de cuentas, catálogos y reglas de cada tipo;
- que de las facturas de ejemplo solo fallen las que tienen errores a propósito;
- el resumen: RFC detectado, meses, cobros, notas de crédito, PPD pendientes y repetidas;
- que el Excel traiga sus cinco hojas.

## Fuentes y licencias

- Las hojas XSLT son las que publica el SAT para el CFDI 4.0 y sus complementos.
- Las facturas de prueba de `pruebas/muestras/` y el certificado de pruebas del SAT vienen de [CfdiUtils](https://github.com/eclipxe13/CfdiUtils) (MIT).
- Letras Geist y Geist Mono (SIL Open Font License).

## Desarrollo

```bash
npm install
npm run dev
npm test
npm run build
npm run reglas      # vuelve a convertir las XSLT del SAT
npm run ejemplos    # rehace las facturas de ejemplo (necesita openssl)
npm run capturas    # capturas del README, con npm run dev corriendo
```

---

Hecho por [Christian Ivan Espinoza Gaytan](https://github.com/ChristianIvanDev). Licencia MIT.
