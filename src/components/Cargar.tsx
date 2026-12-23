export function Cargar({ alElegir, alEjemplos, sinEjemplos }: { alElegir: (f: File[]) => void; alEjemplos: () => void; sinEjemplos: boolean }) {
  return (
    <main className="inicio">
      <section className="inicio__texto">
        <p className="etiqueta">Facturas CFDI 4.0</p>
        <h1>Revisa tus facturas sin subirlas a ningún lado.</h1>
        <p className="inicio__lead">
          Suelta los XML o el ZIP de la descarga masiva del SAT. Folio verifica el sello digital de cada factura, revisa sus
          cuentas y sus catálogos, y te da el resumen por mes, por cliente y por proveedor, listo para Excel.
        </p>
        <div className="inicio__acciones">
          <label className="boton boton--principal boton--grande">
            Elegir archivos
            <input type="file" multiple accept=".xml,.zip" hidden onChange={(e) => { if (e.target.files) alElegir([...e.target.files]); e.target.value = ''; }} />
          </label>
          <button type="button" className="boton boton--grande" onClick={alEjemplos}>Probar con facturas de ejemplo</button>
        </div>
        <p className="nota" role="status">{sinEjemplos && <strong>No se pudieron bajar las facturas de ejemplo. Revisa tu conexión; tus propios archivos sí se revisan sin internet.</strong>}</p>
        <p className="nota">Todo pasa en este navegador. Puedes desconectarte de internet después de abrir la página y sigue funcionando.</p>
      </section>

      <ul className="inicio__puntos">
        <li>
          <h2>El sello, de verdad</h2>
          <p>Calcula la cadena original con las reglas oficiales del SAT, incluidos sus complementos, y comprueba la firma con el certificado de la factura. Si alguien cambió un peso después de firmar, se nota.</p>
        </li>
        <li>
          <h2>Cuentas y catálogos</h2>
          <p>Que el subtotal sea la suma de los conceptos, que el IVA salga de su base, que el total cuadre y que el uso, el régimen y la forma de pago existan en el catálogo.</p>
        </li>
        <li>
          <h2>Lo que te importa del mes</h2>
          <p>Ingresos, gastos, IVA trasladado y retenido, notas de crédito, facturas a crédito que siguen sin pagarse y archivos repetidos.</p>
        </li>
      </ul>
    </main>
  );
}
