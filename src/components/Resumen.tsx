import type { Factura } from '../core/cfdi';
import type { Resumen as R } from '../core/resumen';
import { pesos, nombreMes, fecha, plural, entero } from '../formato';

interface Props {
  r: R;
  facturas: Factura[];
  alAbrir: (f: Factura) => void;
  alVerRevision: () => void;
}

export function Resumen({ r, facturas, alAbrir, alVerRevision }: Props) {
  const validos = facturas.filter((f) => f.sello === 'valido').length;
  const netoIngresos = r.ingresos.subtotal - r.ingresos.descuento;
  const netoGastos = r.gastos.subtotal - r.gastos.descuento;
  const clientes = r.contrapartes.filter((c) => c.lado === 'cliente').slice(0, 6);
  const proveedores = r.contrapartes.filter((c) => c.lado === 'proveedor').slice(0, 6);
  const alertas: string[] = [];
  if (r.sellosInvalidos) alertas.push(`${plural(r.sellosInvalidos, 'factura tiene', 'facturas tienen')} un sello que no corresponde a su contenido.`);
  if (r.conErrores - r.sellosInvalidos > 0) alertas.push(`${plural(r.conErrores - r.sellosInvalidos, 'factura más tiene', 'facturas más tienen')} errores de cuentas, catálogos o estructura.`);
  if (r.duplicadas.length) alertas.push(`${plural(r.duplicadas.length, 'folio fiscal aparece', 'folios fiscales aparecen')} más de una vez: se cuentan una vez por archivo.`);
  if (r.ajenas) alertas.push(`${plural(r.ajenas, 'factura no es', 'facturas no son')} de ${r.rfc} ni como emisor ni como receptor, y no entran en el resumen.`);

  return (
    <div className="resumen">
      <section className="cifras" aria-label="Cifras del lote">
        <div className="cifra">
          <p className="cifra__nombre">Facturas revisadas</p>
          <p className="cifra__valor">{entero(facturas.length)}</p>
          <p className="cifra__nota">{entero(r.emitidas)} emitidas · {entero(r.recibidas)} recibidas</p>
        </div>
        <div className="cifra">
          <p className="cifra__nombre">Sellos válidos</p>
          <p className="cifra__valor">{entero(validos)} <span className="cifra__de">de {entero(facturas.length)}</span></p>
          <p className="cifra__nota">{r.conErrores ? plural(r.conErrores, 'con errores', 'con errores') : 'Ninguna con errores'}</p>
        </div>
        <div className="cifra">
          <p className="cifra__nombre">Ingresos facturados</p>
          <p className="cifra__valor">{pesos(netoIngresos)}</p>
          <p className="cifra__nota">IVA trasladado {pesos(r.ingresos.iva)}</p>
        </div>
        <div className="cifra">
          <p className="cifra__nombre">Gastos facturados</p>
          <p className="cifra__valor">{pesos(netoGastos)}</p>
          <p className="cifra__nota">IVA de gastos {pesos(r.gastos.iva)}</p>
        </div>
      </section>

      {alertas.length > 0 && (
        <section className="alertas" aria-label="Qué revisar">
          <ul>{alertas.map((a) => <li key={a}>{a}</li>)}</ul>
          <button type="button" className="boton" onClick={alVerRevision}>Ver la revisión</button>
        </section>
      )}

      <section className="bloque">
        <h2>Por mes</h2>
        <p className="bloque__nota">Importes antes de impuestos y en pesos. Las notas de crédito se restan del mes en que se emitieron; los cobros y pagos salen de los complementos de pago.</p>
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Mes</th>
                <th scope="col" className="num">Ingresos</th>
                <th scope="col" className="num">IVA trasladado</th>
                <th scope="col" className="num">Retenciones de clientes</th>
                <th scope="col" className="num">Gastos</th>
                <th scope="col" className="num">IVA de gastos</th>
                <th scope="col" className="num">Cobrado</th>
                <th scope="col" className="num">Pagado</th>
              </tr>
            </thead>
            <tbody>
              {r.meses.map((m) => (
                <tr key={m.mes}>
                  <th scope="row">{nombreMes(m.mes)}</th>
                  <td className="num">{pesos(m.ingresos.subtotal - m.ingresos.descuento)}</td>
                  <td className="num">{pesos(m.ingresos.iva)}</td>
                  <td className="num">{pesos(m.ingresos.ivaRetenido + m.ingresos.isrRetenido)}</td>
                  <td className="num">{pesos(m.gastos.subtotal - m.gastos.descuento)}</td>
                  <td className="num">{pesos(m.gastos.iva)}</td>
                  <td className="num">{m.cobrado ? pesos(m.cobrado) : '—'}</td>
                  <td className="num">{m.pagado ? pesos(m.pagado) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{pesos(netoIngresos)}</td>
                <td className="num">{pesos(r.ingresos.iva)}</td>
                <td className="num">{pesos(r.ingresos.ivaRetenido + r.ingresos.isrRetenido)}</td>
                <td className="num">{pesos(netoGastos)}</td>
                <td className="num">{pesos(r.gastos.iva)}</td>
                <td className="num">{pesos(r.meses.reduce((s, m) => s + m.cobrado, 0))}</td>
                <td className="num">{pesos(r.meses.reduce((s, m) => s + m.pagado, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className="bloque">
        <h2>A crédito y sin liquidar</h2>
        <p className="bloque__nota">Facturas con método PPD cuyo saldo no cubren los complementos de pago que cargaste.</p>
        {r.pendientes.length === 0 ? <p className="vacio">No hay facturas PPD pendientes.</p> : (
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead>
                <tr><th scope="col">Fecha</th><th scope="col">Por</th><th scope="col">Contraparte</th><th scope="col" className="num">Total</th><th scope="col" className="num">Pagado</th><th scope="col" className="num">Saldo</th></tr>
              </thead>
              <tbody>
                {r.pendientes.map((p) => {
                  const emitida = p.factura.emisor.rfc === r.rfc;
                  const otro = emitida ? p.factura.receptor : p.factura.emisor;
                  return (
                    <tr key={p.factura.uuid + p.factura.archivo} className="fila-clic" onClick={() => alAbrir(p.factura)}>
                      <td>{fecha(p.factura.fecha)}</td>
                      <td>{emitida ? 'Cobrar' : 'Pagar'}</td>
                      <td><button type="button" className="enlace" onClick={(e) => { e.stopPropagation(); alAbrir(p.factura); }}>{otro.nombre}</button><span className="rfc-chico">{otro.rfc}</span></td>
                      <td className="num">{pesos(p.factura.total)}</td>
                      <td className="num">{pesos(p.pagado)}</td>
                      <td className="num fuerte">{pesos(p.saldo)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="dos">
        {[['Clientes', clientes], ['Proveedores', proveedores]].map(([t, lista]) => (
          <section className="bloque" key={t as string}>
            <h2>{t as string}</h2>
            {(lista as typeof clientes).length === 0 ? <p className="vacio">Sin facturas.</p> : (
              <table className="tabla tabla--compacta">
                <thead><tr><th scope="col">Nombre</th><th scope="col" className="num">Facturas</th><th scope="col" className="num">Total</th></tr></thead>
                <tbody>
                  {(lista as typeof clientes).map((c) => (
                    <tr key={c.rfc}><td>{c.nombre}<span className="rfc-chico">{c.rfc}</span></td><td className="num">{c.facturas}</td><td className="num">{pesos(c.total)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
