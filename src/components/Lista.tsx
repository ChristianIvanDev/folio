import { useMemo, useState } from 'react';
import type { Factura } from '../core/cfdi';
import { TIPO_COMPROBANTE } from '../core/catalogos';
import { lado } from '../core/resumen';
import { pesos, fecha, entero } from '../formato';
import { Estado, semaforo } from './Estado';

type Filtro = 'todas' | 'emitida' | 'recibida' | 'problemas';
const FILTROS: [Filtro, string][] = [['todas', 'Todas'], ['emitida', 'Emitidas'], ['recibida', 'Recibidas'], ['problemas', 'Con problemas']];

export function Lista({ facturas, rfc, alAbrir }: { facturas: Factura[]; rfc: string; alAbrir: (f: Factura) => void }) {
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [tipo, setTipo] = useState('');
  const [busca, setBusca] = useState('');

  const visibles = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return facturas.filter((f) => {
      if (filtro === 'problemas' && semaforo(f) === 'bien') return false;
      if ((filtro === 'emitida' || filtro === 'recibida') && lado(f, rfc) !== filtro) return false;
      if (tipo && f.tipo !== tipo) return false;
      if (!q) return true;
      return [f.uuid, f.emisor.rfc, f.emisor.nombre, f.receptor.rfc, f.receptor.nombre, `${f.serie}${f.folio}`, f.archivo, ...f.conceptos.map((k) => k.descripcion)]
        .some((s) => s.toLowerCase().includes(q));
    });
  }, [facturas, filtro, tipo, busca, rfc]);

  const tipos = [...new Set(facturas.map((f) => f.tipo))].filter(Boolean).sort();

  return (
    <section className="bloque">
      <div className="filtros">
        <div className="segmentos" role="group" aria-label="Mostrar">
          {FILTROS.map(([id, t]) => (
            <button key={id} type="button" className="segmento" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t}</button>
          ))}
        </div>
        <label className="campo">
          <span>Tipo</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {tipos.map((t) => <option key={t} value={t}>{TIPO_COMPROBANTE[t] ?? t}</option>)}
          </select>
        </label>
        <label className="campo campo--busca">
          <span>Buscar</span>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="RFC, nombre, folio, UUID o concepto" />
        </label>
      </div>
      <p className="bloque__nota" role="status">{entero(visibles.length)} de {entero(facturas.length)} facturas</p>
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col"><span className="oculto">Estado</span></th>
              <th scope="col">Fecha</th>
              <th scope="col">Tipo</th>
              <th scope="col">Serie y folio</th>
              <th scope="col">Contraparte</th>
              <th scope="col" className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, i) => {
              const l = lado(f, rfc);
              const otro = l === 'recibida' ? f.emisor : f.receptor;
              return (
                <tr key={`${f.archivo}-${i}`} className="fila-clic" onClick={() => alAbrir(f)}>
                  <td><Estado f={f} compacto /></td>
                  <td className="nowrap">{fecha(f.fecha)}</td>
                  <td>
                    {TIPO_COMPROBANTE[f.tipo] ?? f.tipo}
                    <span className="rfc-chico">{l === 'emitida' ? 'Emitida' : l === 'recibida' ? 'Recibida' : 'Otro RFC'}{f.metodoPago === 'PPD' ? ' · PPD' : ''}</span>
                  </td>
                  <td><button type="button" className="enlace" onClick={(e) => { e.stopPropagation(); alAbrir(f); }}>{`${f.serie}${f.serie && f.folio ? '-' : ''}${f.folio}` || f.uuid.slice(0, 8) || f.archivo}</button></td>
                  <td>{otro.nombre}<span className="rfc-chico">{otro.rfc}</span></td>
                  <td className="num">{f.tipo === 'P' ? pesos(f.pagos.reduce((s, p) => s + p.monto, 0)) : pesos(f.total)}{f.moneda !== 'MXN' && f.moneda !== 'XXX' ? ` ${f.moneda}` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visibles.length === 0 && <p className="vacio">Ninguna factura coincide.</p>}
      </div>
    </section>
  );
}
