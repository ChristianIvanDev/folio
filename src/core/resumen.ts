/** Resumen de un lote de facturas: emitidas y recibidas, por mes, por contraparte y pagos pendientes. */
import type { Factura } from './cfdi';

export type Lado = 'emitida' | 'recibida' | 'ajena';

/** El RFC que más aparece entre emisores y receptores: casi siempre es el dueño de las facturas. */
export function rfcProbable(facturas: Factura[]): string {
  const cuenta = new Map<string, number>();
  for (const f of facturas) {
    for (const r of [f.emisor.rfc, f.receptor.rfc]) if (r) cuenta.set(r, (cuenta.get(r) ?? 0) + 1);
  }
  let mejor = '';
  let n = 0;
  for (const [r, c] of cuenta) if (c > n) { mejor = r; n = c; }
  return mejor;
}

export function lado(f: Factura, rfc: string): Lado {
  if (f.emisor.rfc === rfc) return 'emitida';
  if (f.receptor.rfc === rfc) return 'recibida';
  return 'ajena';
}

/** Importes en pesos: los de otra moneda se convierten con el tipo de cambio de la factura. */
const mxn = (f: Factura, x: number) => (f.moneda === 'MXN' || f.moneda === 'XXX' ? x : x * f.tipoCambio);

const sumaImp = (lista: { impuesto: string; importe: number; tipoFactor: string }[], imp: string) =>
  lista.filter((t) => t.impuesto === imp && t.tipoFactor !== 'Exento').reduce((s, t) => s + t.importe, 0);

export interface Totales {
  facturas: number;
  subtotal: number;
  descuento: number;
  iva: number;
  ieps: number;
  ivaRetenido: number;
  isrRetenido: number;
  total: number;
}

const vacio = (): Totales => ({ facturas: 0, subtotal: 0, descuento: 0, iva: 0, ieps: 0, ivaRetenido: 0, isrRetenido: 0, total: 0 });

function sumar(t: Totales, f: Factura, signo = 1) {
  t.facturas += 1;
  t.subtotal += signo * mxn(f, f.subtotal);
  t.descuento += signo * mxn(f, f.descuento);
  t.iva += signo * mxn(f, sumaImp(f.traslados, '002'));
  t.ieps += signo * mxn(f, sumaImp(f.traslados, '003'));
  t.ivaRetenido += signo * mxn(f, sumaImp(f.retenciones, '002'));
  t.isrRetenido += signo * mxn(f, sumaImp(f.retenciones, '001'));
  t.total += signo * mxn(f, f.total);
}

export interface Mes {
  mes: string; // AAAA-MM
  ingresos: Totales; // facturas de ingreso emitidas, menos notas de crédito emitidas
  gastos: Totales; // facturas de ingreso recibidas, menos notas de crédito recibidas
  cobrado: number; // pagos 2.0 emitidos (en pesos)
  pagado: number; // pagos 2.0 recibidos
  nomina: number; // recibos de nómina emitidos o recibidos (total)
}

export interface Contraparte {
  rfc: string;
  nombre: string;
  facturas: number;
  total: number;
  lado: 'cliente' | 'proveedor';
}

export interface Pendiente {
  factura: Factura;
  pagado: number;
  saldo: number;
  parcialidades: number;
}

export interface Resumen {
  rfc: string;
  emitidas: number;
  recibidas: number;
  ajenas: number;
  conErrores: number;
  conAvisos: number;
  sellosInvalidos: number;
  duplicadas: string[];
  meses: Mes[];
  ingresos: Totales;
  gastos: Totales;
  contrapartes: Contraparte[];
  pendientes: Pendiente[];
}

export function resumir(facturas: Factura[], rfc: string): Resumen {
  const meses = new Map<string, Mes>();
  const mes = (f: Factura) => {
    const clave = (f.timbre?.fecha || f.fecha).slice(0, 7) || 'sin fecha';
    let m = meses.get(clave);
    if (!m) {
      m = { mes: clave, ingresos: vacio(), gastos: vacio(), cobrado: 0, pagado: 0, nomina: 0 };
      meses.set(clave, m);
    }
    return m;
  };
  const ingresos = vacio();
  const gastos = vacio();
  const partes = new Map<string, Contraparte>();
  const vistos = new Map<string, number>();
  let emitidas = 0;
  let recibidas = 0;
  let ajenas = 0;

  for (const f of facturas) {
    if (f.uuid) vistos.set(f.uuid, (vistos.get(f.uuid) ?? 0) + 1);
    const l = lado(f, rfc);
    if (l === 'emitida') emitidas++;
    else if (l === 'recibida') recibidas++;
    else { ajenas++; continue; }
    const m = mes(f);
    if (f.tipo === 'I' || f.tipo === 'E') {
      const signo = f.tipo === 'E' ? -1 : 1;
      if (l === 'emitida') { sumar(m.ingresos, f, signo); sumar(ingresos, f, signo); }
      else { sumar(m.gastos, f, signo); sumar(gastos, f, signo); }
      const otro = l === 'emitida' ? f.receptor : f.emisor;
      const clave = `${l}|${otro.rfc}`;
      const p = partes.get(clave) ?? { rfc: otro.rfc, nombre: otro.nombre, facturas: 0, total: 0, lado: l === 'emitida' ? 'cliente' : 'proveedor' };
      p.facturas += 1;
      p.total += signo * mxn(f, f.total);
      partes.set(clave, p);
    } else if (f.tipo === 'P') {
      const monto = f.pagos.reduce((s, p) => s + (p.moneda === 'MXN' ? p.monto : p.monto * p.tipoCambio), 0);
      if (l === 'emitida') m.cobrado += monto;
      else m.pagado += monto;
    } else if (f.tipo === 'N') {
      m.nomina += f.total;
    }
  }

  // Facturas a crédito (PPD): cuánto se ha pagado según los complementos de pago cargados.
  const pagosPorUuid = new Map<string, { pagado: number; parcialidades: number }>();
  for (const f of facturas) {
    for (const p of f.pagos) {
      for (const d of p.documentos) {
        const x = pagosPorUuid.get(d.uuid) ?? { pagado: 0, parcialidades: 0 };
        x.pagado += d.pagado;
        x.parcialidades += 1;
        pagosPorUuid.set(d.uuid, x);
      }
    }
  }
  const pendientes: Pendiente[] = [];
  for (const f of facturas) {
    if (f.tipo !== 'I' || f.metodoPago !== 'PPD' || lado(f, rfc) === 'ajena') continue;
    const x = pagosPorUuid.get(f.uuid) ?? { pagado: 0, parcialidades: 0 };
    const saldo = Math.round((f.total - x.pagado) * 100) / 100;
    if (saldo > 0.005) pendientes.push({ factura: f, pagado: x.pagado, saldo, parcialidades: x.parcialidades });
  }
  pendientes.sort((a, b) => a.factura.fecha.localeCompare(b.factura.fecha));

  return {
    rfc,
    emitidas,
    recibidas,
    ajenas,
    conErrores: facturas.filter((f) => f.hallazgos.some((h) => h.nivel === 'error')).length,
    conAvisos: facturas.filter((f) => !f.hallazgos.some((h) => h.nivel === 'error') && f.hallazgos.length > 0).length,
    sellosInvalidos: facturas.filter((f) => f.sello === 'invalido').length,
    duplicadas: [...vistos].filter(([, n]) => n > 1).map(([u]) => u),
    meses: [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    ingresos,
    gastos,
    contrapartes: [...partes.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total)),
    pendientes,
  };
}
