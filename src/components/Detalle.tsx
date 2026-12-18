import { useEffect, useRef, useState } from 'react';
import type { Factura } from '../core/cfdi';
import { TIPO_COMPROBANTE, FORMA_PAGO, METODO_PAGO, USO_CFDI, REGIMEN_FISCAL, IMPUESTO, TIPO_RELACION } from '../core/catalogos';
import { pesos, numero, fecha } from '../formato';
import { Estado, Sello } from './Estado';

const nombre = (cat: Record<string, string>, v: string) => (v ? `${v} · ${cat[v] ?? 'no está en el catálogo'}` : '—');

const EXPLICA = {
  valido: 'La cadena original calculada con las reglas del SAT coincide con la firma, verificada con el certificado que trae la factura: nadie la cambió después de firmarla.',
  invalido: 'La firma no corresponde a lo que dice la factura. Se modificó después de firmarse o se firmó mal; no la aceptes así.',
  'sin-verificar': 'No se pudo verificar porque falta el sello o el certificado.',
} as const;

export function Detalle({ f, rfc, alCerrar }: { f: Factura; rfc: string; alCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copiado, setCopiado] = useState('');

  useEffect(() => {
    const d = ref.current;
    // Sin cerrar al desmontar: cerrar dispara onClose, y en modo estricto React monta dos veces.
    if (d && !d.open) d.showModal();
  }, []);

  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(que);
      setTimeout(() => setCopiado(''), 1500);
    } catch { /* sin permiso para el portapapeles */ }
  };

  const emitida = f.emisor.rfc === rfc;

  return (
    <dialog ref={ref} className="detalle" aria-labelledby="detalle-titulo" onClose={alCerrar} onClick={(e) => { if (e.target === ref.current) alCerrar(); }}>
      <div className="detalle__cuerpo">
        <header className="detalle__cabecera">
          <div>
            <p className="etiqueta">{TIPO_COMPROBANTE[f.tipo] ?? f.tipo}{f.tipo !== 'P' && f.metodoPago ? ` · ${f.metodoPago}` : ''} · {emitida ? 'Emitida' : f.receptor.rfc === rfc ? 'Recibida' : 'Otro RFC'}</p>
            <h2 id="detalle-titulo">{f.serie}{f.serie && f.folio ? '-' : ''}{f.folio || 'Sin folio'} <span className="detalle__total">{f.tipo === 'P' ? pesos(f.pagos.reduce((s, p) => s + p.monto, 0)) : pesos(f.total)}</span></h2>
            <p className="detalle__uuid">
              <span className="mono">{f.uuid || 'Sin timbre'}</span>
              {f.uuid && <button type="button" className="enlace" onClick={() => copiar(f.uuid, 'uuid')}>{copiado === 'uuid' ? 'Copiado' : 'Copiar'}</button>}
            </p>
          </div>
          <button type="button" className="boton boton--quieto" onClick={alCerrar} aria-label="Cerrar">Cerrar</button>
        </header>

        <section className={`veredicto veredicto--${f.sello}`}>
          <div className="veredicto__linea"><Sello f={f} /> <Estado f={f} /></div>
          <p>{EXPLICA[f.sello]}</p>
        </section>

        {f.hallazgos.length > 0 && (
          <section className="detalle__bloque">
            <h3>Lo que encontró Folio</h3>
            <ul className="hallazgos">
              {f.hallazgos.map((h, i) => (
                <li key={i} className={`hallazgo hallazgo--${h.nivel}`}>
                  <span className="hallazgo__nivel">{h.nivel === 'error' ? 'Error' : 'Aviso'}</span>
                  <span className="hallazgo__donde">{h.donde}</span>
                  <span>{h.mensaje}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="dos">
          <section className="detalle__bloque">
            <h3>Emisor</h3>
            <p className="fuerte">{f.emisor.nombre}</p>
            <p className="mono">{f.emisor.rfc}</p>
            <p>{nombre(REGIMEN_FISCAL, f.emisor.regimen)}</p>
            <p>Expedida en el C.P. {f.lugar}</p>
          </section>
          <section className="detalle__bloque">
            <h3>Receptor</h3>
            <p className="fuerte">{f.receptor.nombre}</p>
            <p className="mono">{f.receptor.rfc}</p>
            <p>{nombre(REGIMEN_FISCAL, f.receptor.regimen)} · C.P. {f.receptor.cp}</p>
            <p>Uso: {nombre(USO_CFDI, f.receptor.uso)}</p>
          </section>
        </div>

        <section className="detalle__bloque">
          <dl className="datos">
            <div><dt>Fecha</dt><dd>{fecha(f.fecha)}</dd></div>
            <div><dt>Timbrada</dt><dd>{f.timbre ? fecha(f.timbre.fecha) : '—'}</dd></div>
            {f.tipo !== 'P' && <div><dt>Forma de pago</dt><dd>{nombre(FORMA_PAGO, f.formaPago)}</dd></div>}
            {f.tipo !== 'P' && <div><dt>Método</dt><dd>{nombre(METODO_PAGO, f.metodoPago)}</dd></div>}
            <div><dt>Moneda</dt><dd>{f.moneda}{f.moneda !== 'MXN' && f.moneda !== 'XXX' ? ` · tipo de cambio ${numero(f.tipoCambio)}` : ''}</dd></div>
            <div><dt>Archivo</dt><dd className="romper">{f.archivo}</dd></div>
          </dl>
          {f.relacionados.map((r) => (
            <p key={r.tipo} className="bloque__nota">Relacionada ({TIPO_RELACION[r.tipo] ?? r.tipo}): <span className="mono">{r.uuids.join(', ')}</span></p>
          ))}
        </section>

        {f.conceptos.length > 0 && f.tipo !== 'P' && (
          <section className="detalle__bloque">
            <h3>Conceptos</h3>
            <div className="tabla-envoltura">
              <table className="tabla tabla--compacta">
                <thead><tr><th scope="col">Descripción</th><th scope="col" className="num">Cantidad</th><th scope="col" className="num">Precio</th><th scope="col" className="num">Importe</th><th scope="col">Impuestos</th></tr></thead>
                <tbody>
                  {f.conceptos.map((k, i) => (
                    <tr key={i}>
                      <td>{k.descripcion}<span className="rfc-chico">{k.clave} · {k.unidad}</span></td>
                      <td className="num">{numero(k.cantidad)}</td>
                      <td className="num">{pesos(k.valorUnitario)}</td>
                      <td className="num">{pesos(k.importe)}</td>
                      <td>
                        {[...k.traslados.map((t) => `${IMPUESTO[t.impuesto] ?? t.impuesto} ${t.tipoFactor === 'Exento' ? 'exento' : `${numero((t.tasa ?? 0) * 100)} %: ${pesos(t.importe)}`}`),
                          ...k.retenciones.map((t) => `Ret. ${IMPUESTO[t.impuesto] ?? t.impuesto}: ${pesos(t.importe)}`)].join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="totales">
              <div><dt>Subtotal</dt><dd>{pesos(f.subtotal)}</dd></div>
              {f.descuento > 0 && <div><dt>Descuento</dt><dd>−{pesos(f.descuento)}</dd></div>}
              {f.traslados.filter((t) => t.tipoFactor !== 'Exento').map((t, i) => <div key={`t${i}`}><dt>{IMPUESTO[t.impuesto] ?? t.impuesto} {numero((t.tasa ?? 0) * 100)} %</dt><dd>{pesos(t.importe)}</dd></div>)}
              {f.retenciones.map((t, i) => <div key={`r${i}`}><dt>{IMPUESTO[t.impuesto] ?? t.impuesto} retenido</dt><dd>−{pesos(t.importe)}</dd></div>)}
              <div className="totales__final"><dt>Total</dt><dd>{pesos(f.total)}</dd></div>
            </dl>
          </section>
        )}

        {f.pagos.length > 0 && (
          <section className="detalle__bloque">
            <h3>Pagos</h3>
            {f.pagos.map((p, i) => (
              <div key={i}>
                <p>{fecha(p.fecha)} · {nombre(FORMA_PAGO, p.formaPago)} · <span className="fuerte">{pesos(p.monto)}</span> {p.moneda !== 'MXN' ? p.moneda : ''}</p>
                <table className="tabla tabla--compacta">
                  <thead><tr><th scope="col">Factura pagada</th><th scope="col" className="num">Parcialidad</th><th scope="col" className="num">Saldo anterior</th><th scope="col" className="num">Pagado</th><th scope="col" className="num">Queda</th></tr></thead>
                  <tbody>
                    {p.documentos.map((d) => (
                      <tr key={d.uuid + d.parcialidad}><td className="mono">{d.uuid}</td><td className="num">{d.parcialidad}</td><td className="num">{pesos(d.saldoAnterior)}</td><td className="num">{pesos(d.pagado)}</td><td className="num">{pesos(d.saldoInsoluto)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}

        <section className="detalle__bloque">
          <h3>Certificado y timbre</h3>
          <dl className="datos">
            {f.certificado && <>
              <div><dt>Certificado</dt><dd className="mono">{f.certificado.numero}</dd></div>
              <div><dt>Titular</dt><dd>{f.certificado.titular} · <span className="mono">{f.certificado.rfc}</span></dd></div>
              <div><dt>Vigente</dt><dd>{f.certificado.desde.toISOString().slice(0, 10)} a {f.certificado.hasta.toISOString().slice(0, 10)}</dd></div>
              <div><dt>Emitido por</dt><dd>{f.certificado.origen === 'sat' ? 'SAT' : f.certificado.origen === 'sat-pruebas' ? 'SAT, de pruebas' : f.certificado.emisor || 'Desconocido'}</dd></div>
            </>}
            {f.timbre && <>
              <div><dt>PAC</dt><dd className="mono">{f.timbre.rfcPac}</dd></div>
              <div><dt>Certificado del SAT</dt><dd className="mono">{f.timbre.noCertificadoSat}</dd></div>
            </>}
            {f.complementos.length > 0 && <div><dt>Complementos</dt><dd>{f.complementos.join(', ')}</dd></div>}
          </dl>
          <details className="cadena">
            <summary>Cadena original</summary>
            <p className="bloque__nota">Es exactamente el texto que el emisor firmó. Folio la arma con las hojas de transformación que publica el SAT.</p>
            <pre className="mono">{f.cadena}</pre>
            <button type="button" className="boton" onClick={() => copiar(f.cadena, 'cadena')}>{copiado === 'cadena' ? 'Copiada' : 'Copiar la cadena'}</button>
          </details>
        </section>
      </div>
    </dialog>
  );
}
