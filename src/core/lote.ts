/** Revisa muchas facturas en tandas, cediendo el turno al navegador para que la página no se congele. */
import { revisar, parsearXml, type Factura } from './cfdi';
import type { Entrada } from './archivos';

export interface Fallida {
  archivo: string;
  motivo: string;
}

export async function revisarLote(
  entradas: Entrada[],
  parser: { parseFromString(s: string, t: string): Document },
  alAvanzar?: (hechas: number, total: number) => void,
): Promise<{ facturas: Factura[]; fallidas: Fallida[] }> {
  const facturas: Factura[] = [];
  const fallidas: Fallida[] = [];
  const TANDA = 25;
  for (let i = 0; i < entradas.length; i++) {
    const e = entradas[i];
    const doc = parsearXml(e.texto, parser);
    if (typeof doc === 'string') fallidas.push({ archivo: e.nombre, motivo: doc });
    else {
      try {
        facturas.push(await revisar(doc, e.nombre));
      } catch (err) {
        fallidas.push({ archivo: e.nombre, motivo: `No se pudo leer: ${(err as Error).message}` });
      }
    }
    if ((i + 1) % TANDA === 0) {
      alAvanzar?.(i + 1, entradas.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  alAvanzar?.(entradas.length, entradas.length);
  facturas.sort((a, b) => (a.timbre?.fecha || a.fecha).localeCompare(b.timbre?.fecha || b.fecha));
  return { facturas, fallidas };
}
