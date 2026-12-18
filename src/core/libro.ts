/** Arma las hojas del Excel a partir de las facturas revisadas y su resumen. */
import type { Factura } from './cfdi';
import type { Hoja } from './exportar';
import { lado, type Resumen } from './resumen';
import { TIPO_COMPROBANTE, IMPUESTO } from './catalogos';

const ESTADO = { valido: 'Válido', invalido: 'No coincide', 'sin-verificar': 'Sin verificar' } as const;
const imp = (f: Factura, lista: 'traslados' | 'retenciones', clave: string) =>
  f[lista].filter((t) => t.impuesto === clave && t.tipoFactor !== 'Exento').reduce((s, t) => s + t.importe, 0);

export function hojaFacturas(facturas: Factura[], rfc: string): Hoja {
  return {
    nombre: 'Facturas',
    columnas: ['Folio fiscal (UUID)', 'Lado', 'Tipo', 'Fecha', 'Timbrado', 'Serie', 'Folio', 'RFC emisor', 'Emisor', 'RFC receptor', 'Receptor', 'Uso CFDI', 'Método de pago', 'Forma de pago', 'Moneda', 'Tipo de cambio', 'Subtotal', 'Descuento', 'IVA trasladado', 'IEPS trasladado', 'IVA retenido', 'ISR retenido', 'Total', 'Sello', 'Errores', 'Avisos', 'Archivo'],
    dinero: [16, 17, 18, 19, 20, 21, 22],
    filas: facturas.map((f) => [
      f.uuid, { emitida: 'Emitida', recibida: 'Recibida', ajena: 'Otro RFC' }[lado(f, rfc)], TIPO_COMPROBANTE[f.tipo] ?? f.tipo, f.fecha, f.timbre?.fecha ?? '', f.serie, f.folio,
      f.emisor.rfc, f.emisor.nombre, f.receptor.rfc, f.receptor.nombre, f.receptor.uso, f.metodoPago, f.formaPago, f.moneda, f.tipoCambio,
      f.subtotal, f.descuento, imp(f, 'traslados', '002'), imp(f, 'traslados', '003'), imp(f, 'retenciones', '002'), imp(f, 'retenciones', '001'), f.total,
      ESTADO[f.sello], f.hallazgos.filter((h) => h.nivel === 'error').length, f.hallazgos.filter((h) => h.nivel === 'aviso').length, f.archivo,
    ]),
  };
}

export function hojaConceptos(facturas: Factura[]): Hoja {
  return {
    nombre: 'Conceptos',
    columnas: ['Folio fiscal (UUID)', 'RFC emisor', 'Clave producto o servicio', 'Descripción', 'Cantidad', 'Unidad', 'Valor unitario', 'Importe', 'Descuento', 'Impuestos trasladados', 'Impuestos retenidos'],
    dinero: [6, 7, 8],
    filas: facturas.flatMap((f) => f.conceptos.map((k) => [
      f.uuid, f.emisor.rfc, k.clave, k.descripcion, k.cantidad, k.unidad, k.valorUnitario, k.importe, k.descuento,
      k.traslados.map((t) => `${IMPUESTO[t.impuesto] ?? t.impuesto} ${t.tipoFactor === 'Exento' ? 'exento' : `${(t.tasa ?? 0) * 100}%: ${t.importe.toFixed(2)}`}`).join('; '),
      k.retenciones.map((t) => `${IMPUESTO[t.impuesto] ?? t.impuesto}: ${t.importe.toFixed(2)}`).join('; '),
    ])),
  };
}

export function hojaMeses(r: Resumen): Hoja {
  return {
    nombre: 'Resumen por mes',
    columnas: ['Mes', 'Facturas emitidas', 'Ingresos (subtotal − descuento)', 'IVA trasladado', 'IVA retenido por clientes', 'ISR retenido por clientes', 'Facturas recibidas', 'Gastos (subtotal − descuento)', 'IVA acreditable', 'Cobrado (pagos)', 'Pagado (pagos)', 'Nómina'],
    dinero: [2, 3, 4, 5, 7, 8, 9, 10, 11],
    filas: r.meses.map((m) => [
      m.mes, m.ingresos.facturas, m.ingresos.subtotal - m.ingresos.descuento, m.ingresos.iva, m.ingresos.ivaRetenido, m.ingresos.isrRetenido,
      m.gastos.facturas, m.gastos.subtotal - m.gastos.descuento, m.gastos.iva, m.cobrado, m.pagado, m.nomina,
    ]),
  };
}

export function hojaPendientes(r: Resumen): Hoja {
  return {
    nombre: 'PPD por cobrar o pagar',
    columnas: ['Folio fiscal (UUID)', 'Lado', 'Fecha', 'Contraparte', 'RFC', 'Total', 'Pagado', 'Saldo', 'Parcialidades'],
    dinero: [5, 6, 7],
    filas: r.pendientes.map((p) => {
      const emitida = p.factura.emisor.rfc === r.rfc;
      const otro = emitida ? p.factura.receptor : p.factura.emisor;
      return [p.factura.uuid, emitida ? 'Por cobrar' : 'Por pagar', p.factura.fecha, otro.nombre, otro.rfc, p.factura.total, p.pagado, p.saldo, p.parcialidades];
    }),
  };
}

export function hojaRevision(facturas: Factura[]): Hoja {
  return {
    nombre: 'Revisión',
    columnas: ['Folio fiscal (UUID)', 'Archivo', 'Nivel', 'Dónde', 'Qué encontró Folio'],
    filas: facturas.flatMap((f) => f.hallazgos.map((h) => [f.uuid, f.archivo, h.nivel === 'error' ? 'Error' : 'Aviso', h.donde, h.mensaje])),
  };
}

export const libro = (facturas: Factura[], r: Resumen): Hoja[] => [
  hojaMeses(r), hojaFacturas(facturas, r.rfc), hojaConceptos(facturas), hojaPendientes(r), hojaRevision(facturas),
];
