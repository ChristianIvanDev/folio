import type { Factura } from '../core/cfdi';
import type { Fallida } from '../core/lote';
import { plural } from '../formato';
import { semaforo } from './Estado';

interface Props {
  facturas: Factura[];
  fallidas: Fallida[];
  ignorados: string[];
  duplicadas: string[];
  alAbrir: (f: Factura) => void;
}

export function Revision({ facturas, fallidas, ignorados, duplicadas, alAbrir }: Props) {
  const conErrores = facturas.filter((f) => semaforo(f) === 'error');
  const conAvisos = facturas.filter((f) => semaforo(f) === 'aviso');
  const repetidas = facturas.filter((f) => duplicadas.includes(f.uuid));

  // Avisos que se repiten en muchas facturas (como «certificado de pruebas») se agrupan.
  const comunes = new Map<string, Factura[]>();
  for (const f of conAvisos) for (const h of f.hallazgos) {
    const l = comunes.get(h.mensaje) ?? [];
    l.push(f);
    comunes.set(h.mensaje, l);
  }

  const nada = !conErrores.length && !conAvisos.length && !fallidas.length && !ignorados.length && !repetidas.length;

  return (
    <div className="revision">
      {nada && <p className="vacio">Todo en orden: ninguna factura tiene errores ni avisos.</p>}

      {conErrores.length > 0 && (
        <section className="bloque">
          <h2>Con errores <span className="cuenta">{conErrores.length}</span></h2>
          <ul className="tarjetas">
            {conErrores.map((f, i) => (
              <li key={`${f.archivo}-${i}`} className="tarjeta tarjeta--error">
                <button type="button" className="tarjeta__titulo" onClick={() => alAbrir(f)}>
                  {f.serie}{f.folio ? `-${f.folio}` : ''} · {f.emisor.nombre} → {f.receptor.nombre}
                </button>
                <p className="rfc-chico">{f.archivo}</p>
                <ul className="hallazgos">
                  {f.hallazgos.filter((h) => h.nivel === 'error').map((h, j) => (
                    <li key={j} className="hallazgo hallazgo--error"><span className="hallazgo__donde">{h.donde}</span><span>{h.mensaje}</span></li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {repetidas.length > 0 && (
        <section className="bloque">
          <h2>Archivos repetidos <span className="cuenta">{repetidas.length}</span></h2>
          <p className="bloque__nota">El mismo folio fiscal viene en más de un archivo. Si sumas a mano, cuéntalo una vez.</p>
          <ul className="lista-simple">
            {repetidas.map((f, i) => <li key={i}><button type="button" className="enlace" onClick={() => alAbrir(f)}>{f.archivo}</button> <span className="mono rfc-chico">{f.uuid}</span></li>)}
          </ul>
        </section>
      )}

      {comunes.size > 0 && (
        <section className="bloque">
          <h2>Avisos <span className="cuenta">{conAvisos.length}</span></h2>
          <p className="bloque__nota">No impiden usar la factura, pero conviene saberlos.</p>
          <ul className="hallazgos">
            {[...comunes].map(([mensaje, lista]) => (
              <li key={mensaje} className="hallazgo hallazgo--aviso">
                <span className="hallazgo__donde">{plural(lista.length, 'factura', 'facturas')}</span>
                <span>{mensaje}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(fallidas.length > 0 || ignorados.length > 0) && (
        <section className="bloque">
          <h2>No se pudieron leer <span className="cuenta">{fallidas.length + ignorados.length}</span></h2>
          <ul className="lista-simple">
            {fallidas.map((f) => <li key={f.archivo}><span className="fuerte">{f.archivo}</span>: {f.motivo}</li>)}
            {ignorados.map((n) => <li key={n}><span className="fuerte">{n}</span>: no es XML ni ZIP.</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
