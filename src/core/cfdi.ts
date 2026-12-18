/** Lee un CFDI 4.0 a un modelo simple y lo revisa: estructura, catálogos, cuentas, certificado y sello. */
import { cadenaOriginal, CFDI4 } from './cadena';
import { leerCertificado, verificarSello, base64, type Certificado } from './certificado';
import {
  TIPO_COMPROBANTE, FORMA_PAGO, METODO_PAGO, USO_CFDI, REGIMEN_FISCAL, EXPORTACION, OBJETO_IMP, IMPUESTO,
  TIPO_FACTOR, TIPO_RELACION, RFC_GENERICOS, formatoRfc,
} from './catalogos';

const TFD = 'http://www.sat.gob.mx/TimbreFiscalDigital';
const PAGOS20 = 'http://www.sat.gob.mx/Pagos20';

export type Nivel = 'error' | 'aviso';
export interface Hallazgo {
  nivel: Nivel;
  /** Dónde: «Comprobante», «Concepto 2», «Timbre»… */
  donde: string;
  mensaje: string;
}

export interface Impuesto {
  impuesto: string;
  tipoFactor: string;
  tasa: number | null;
  base: number;
  importe: number;
}

export interface Concepto {
  clave: string;
  cantidad: number;
  unidad: string;
  descripcion: string;
  valorUnitario: number;
  importe: number;
  descuento: number;
  objetoImp: string;
  traslados: Impuesto[];
  retenciones: Impuesto[];
}

export interface PagoRelacionado {
  uuid: string;
  parcialidad: number;
  saldoAnterior: number;
  pagado: number;
  saldoInsoluto: number;
  moneda: string;
}

export interface Pago {
  fecha: string;
  formaPago: string;
  moneda: string;
  tipoCambio: number;
  monto: number;
  documentos: PagoRelacionado[];
}

export type EstadoSello = 'valido' | 'invalido' | 'sin-verificar';

export interface Factura {
  archivo: string;
  version: string;
  uuid: string;
  serie: string;
  folio: string;
  fecha: string;
  tipo: string;
  moneda: string;
  tipoCambio: number;
  subtotal: number;
  descuento: number;
  total: number;
  formaPago: string;
  metodoPago: string;
  lugar: string;
  exportacion: string;
  emisor: { rfc: string; nombre: string; regimen: string };
  receptor: { rfc: string; nombre: string; cp: string; regimen: string; uso: string };
  conceptos: Concepto[];
  traslados: Impuesto[];
  retenciones: Impuesto[];
  totalTrasladados: number;
  totalRetenidos: number;
  relacionados: { tipo: string; uuids: string[] }[];
  pagos: Pago[];
  timbre: { uuid: string; fecha: string; rfcPac: string; noCertificadoSat: string } | null;
  complementos: string[];
  certificado: Certificado | null;
  cadena: string;
  sello: EstadoSello;
  hallazgos: Hallazgo[];
}

const num = (s: string | null | undefined) => (s == null || s === '' ? 0 : Number(s));
/** Decimales con los que viene escrito un número, para saber cuánto redondeo es válido. */
const decimales = (s: string | null | undefined) => (s && s.includes('.') ? s.split('.')[1].length : 0);
const centavos = (x: number) => Math.round(x * 100);

function hijos(n: Element, uri: string, local: string): Element[] {
  return Array.from(n.childNodes).filter((c): c is Element => c.nodeType === 1 && (c as Element).namespaceURI === uri && (c as Element).localName === local);
}
const hijo = (n: Element | undefined, uri: string, local: string): Element | undefined => (n ? hijos(n, uri, local)[0] : undefined);
const at = (n: Element | undefined, nombre: string) => n?.getAttribute(nombre) ?? '';
const tiene = (n: Element, nombre: string) => n.hasAttribute(nombre);

function leerImpuestos(cont: Element | undefined, grupo: string, cada: string): Impuesto[] {
  const g = hijo(cont, CFDI4, grupo);
  if (!g) return [];
  return hijos(g, CFDI4, cada).map((t) => ({
    impuesto: at(t, 'Impuesto'),
    tipoFactor: at(t, 'TipoFactor'),
    tasa: tiene(t, 'TasaOCuota') ? num(at(t, 'TasaOCuota')) : null,
    base: num(at(t, 'Base')),
    importe: num(at(t, 'Importe')),
  }));
}

export function leerFactura(doc: Document, archivo: string): Omit<Factura, 'certificado' | 'sello' | 'hallazgos'> & { raiz: Element } {
  const c = doc.documentElement;
  const emisor = hijo(c, CFDI4, 'Emisor');
  const receptor = hijo(c, CFDI4, 'Receptor');
  const conceptos = hijos(hijo(c, CFDI4, 'Conceptos') ?? c, CFDI4, 'Concepto').map((k) => {
    const imp = hijo(k, CFDI4, 'Impuestos');
    return {
      clave: at(k, 'ClaveProdServ'),
      cantidad: num(at(k, 'Cantidad')),
      unidad: at(k, 'ClaveUnidad'),
      descripcion: at(k, 'Descripcion'),
      valorUnitario: num(at(k, 'ValorUnitario')),
      importe: num(at(k, 'Importe')),
      descuento: num(at(k, 'Descuento')),
      objetoImp: at(k, 'ObjetoImp'),
      traslados: leerImpuestos(imp, 'Traslados', 'Traslado'),
      retenciones: leerImpuestos(imp, 'Retenciones', 'Retencion'),
    };
  });
  const impuestos = hijo(c, CFDI4, 'Impuestos');
  const complemento = hijo(c, CFDI4, 'Complemento');
  const comps = complemento ? Array.from(complemento.childNodes).filter((n): n is Element => n.nodeType === 1) : [];
  const tfd = comps.find((e) => e.namespaceURI === TFD && e.localName === 'TimbreFiscalDigital');
  const pagosNodo = comps.find((e) => e.namespaceURI === PAGOS20 && e.localName === 'Pagos');
  const pagos: Pago[] = pagosNodo
    ? hijos(pagosNodo, PAGOS20, 'Pago').map((p) => ({
        fecha: at(p, 'FechaPago'),
        formaPago: at(p, 'FormaDePagoP'),
        moneda: at(p, 'MonedaP'),
        tipoCambio: num(at(p, 'TipoCambioP')) || 1,
        monto: num(at(p, 'Monto')),
        documentos: hijos(p, PAGOS20, 'DoctoRelacionado').map((d) => ({
          uuid: at(d, 'IdDocumento').toUpperCase(),
          parcialidad: num(at(d, 'NumParcialidad')),
          saldoAnterior: num(at(d, 'ImpSaldoAnt')),
          pagado: num(at(d, 'ImpPagado')),
          saldoInsoluto: num(at(d, 'ImpSaldoInsoluto')),
          moneda: at(d, 'MonedaDR'),
        })),
      }))
    : [];

  return {
    raiz: c,
    archivo,
    version: at(c, 'Version'),
    uuid: at(tfd, 'UUID').toUpperCase(),
    serie: at(c, 'Serie'),
    folio: at(c, 'Folio'),
    fecha: at(c, 'Fecha'),
    tipo: at(c, 'TipoDeComprobante'),
    moneda: at(c, 'Moneda'),
    tipoCambio: num(at(c, 'TipoCambio')) || 1,
    subtotal: num(at(c, 'SubTotal')),
    descuento: num(at(c, 'Descuento')),
    total: num(at(c, 'Total')),
    formaPago: at(c, 'FormaPago'),
    metodoPago: at(c, 'MetodoPago'),
    lugar: at(c, 'LugarExpedicion'),
    exportacion: at(c, 'Exportacion'),
    emisor: { rfc: at(emisor, 'Rfc'), nombre: at(emisor, 'Nombre'), regimen: at(emisor, 'RegimenFiscal') },
    receptor: {
      rfc: at(receptor, 'Rfc'),
      nombre: at(receptor, 'Nombre'),
      cp: at(receptor, 'DomicilioFiscalReceptor'),
      regimen: at(receptor, 'RegimenFiscalReceptor'),
      uso: at(receptor, 'UsoCFDI'),
    },
    conceptos,
    traslados: leerImpuestos(impuestos, 'Traslados', 'Traslado'),
    retenciones: leerImpuestos(impuestos, 'Retenciones', 'Retencion'),
    totalTrasladados: num(at(impuestos, 'TotalImpuestosTrasladados')),
    totalRetenidos: num(at(impuestos, 'TotalImpuestosRetenidos')),
    relacionados: hijos(c, CFDI4, 'CfdiRelacionados').map((r) => ({
      tipo: at(r, 'TipoRelacion'),
      uuids: hijos(r, CFDI4, 'CfdiRelacionado').map((u) => at(u, 'UUID').toUpperCase()),
    })),
    pagos,
    timbre: tfd
      ? { uuid: at(tfd, 'UUID').toUpperCase(), fecha: at(tfd, 'FechaTimbrado'), rfcPac: at(tfd, 'RfcProvCertif'), noCertificadoSat: at(tfd, 'NoCertificadoSAT') }
      : null,
    complementos: comps.map((e) => e.localName),
    cadena: '',
  };
}

const REQUERIDOS: Record<string, string[]> = {
  Comprobante: ['Version', 'Fecha', 'Sello', 'NoCertificado', 'Certificado', 'SubTotal', 'Moneda', 'Total', 'TipoDeComprobante', 'Exportacion', 'LugarExpedicion'],
  Emisor: ['Rfc', 'Nombre', 'RegimenFiscal'],
  Receptor: ['Rfc', 'Nombre', 'DomicilioFiscalReceptor', 'RegimenFiscalReceptor', 'UsoCFDI'],
  Concepto: ['ClaveProdServ', 'Cantidad', 'ClaveUnidad', 'Descripcion', 'ValorUnitario', 'Importe', 'ObjetoImp'],
};

const FECHA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
const dinero = (x: number) => x.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 6 });

/** Revisa una factura ya leída. Es asíncrona por la verificación del sello. */
export async function revisar(doc: Document, archivo: string): Promise<Factura> {
  const base = leerFactura(doc, archivo);
  const c = base.raiz;
  const h: Hallazgo[] = [];
  const error = (donde: string, mensaje: string) => h.push({ nivel: 'error', donde, mensaje });
  const aviso = (donde: string, mensaje: string) => h.push({ nivel: 'aviso', donde, mensaje });

  if (c.namespaceURI !== CFDI4 || c.localName !== 'Comprobante') {
    const v = c.getAttribute('Version') ?? c.getAttribute('version');
    error('Archivo', v === '3.3' ? 'Es un CFDI 3.3. Folio revisa la versión 4.0, la única vigente desde abril de 2023.' : 'No es un CFDI 4.0: falta el nodo cfdi:Comprobante.');
    return { ...base, certificado: null, sello: 'sin-verificar', hallazgos: h };
  }

  // Atributos obligatorios
  const revisarRequeridos = (n: Element | undefined, tipo: string, donde: string) => {
    if (!n) return error(donde, `Falta el nodo ${tipo}.`);
    for (const a of REQUERIDOS[tipo]) if (!tiene(n, a)) error(donde, `Falta el atributo obligatorio ${a}.`);
  };
  revisarRequeridos(c, 'Comprobante', 'Comprobante');
  revisarRequeridos(hijo(c, CFDI4, 'Emisor'), 'Emisor', 'Emisor');
  revisarRequeridos(hijo(c, CFDI4, 'Receptor'), 'Receptor', 'Receptor');
  const nodosConcepto = hijos(hijo(c, CFDI4, 'Conceptos') ?? c, CFDI4, 'Concepto');
  if (nodosConcepto.length === 0) error('Conceptos', 'La factura no tiene conceptos.');
  nodosConcepto.forEach((k, i) => revisarRequeridos(k, 'Concepto', `Concepto ${i + 1}`));

  // Catálogos y formatos
  const catalogo = (valor: string, cat: Record<string, string>, donde: string, campo: string, opcional = false) => {
    if (!valor) return;
    if (!cat[valor]) (opcional ? aviso : error)(donde, `${campo} «${valor}» no está en el catálogo del SAT.`);
  };
  if (base.version && base.version !== '4.0') error('Comprobante', `La versión es «${base.version}»; debe ser 4.0.`);
  if (base.fecha && !FECHA.test(base.fecha)) error('Comprobante', `La fecha «${base.fecha}» no tiene el formato AAAA-MM-DDThh:mm:ss.`);
  catalogo(base.tipo, TIPO_COMPROBANTE, 'Comprobante', 'El tipo de comprobante');
  catalogo(base.formaPago, FORMA_PAGO, 'Comprobante', 'La forma de pago');
  catalogo(base.metodoPago, METODO_PAGO, 'Comprobante', 'El método de pago');
  catalogo(base.exportacion, EXPORTACION, 'Comprobante', 'La clave de exportación');
  catalogo(base.emisor.regimen, REGIMEN_FISCAL, 'Emisor', 'El régimen fiscal');
  catalogo(base.receptor.regimen, REGIMEN_FISCAL, 'Receptor', 'El régimen fiscal');
  catalogo(base.receptor.uso, USO_CFDI, 'Receptor', 'El uso del CFDI');
  for (const r of base.relacionados) catalogo(r.tipo, TIPO_RELACION, 'CFDI relacionados', 'El tipo de relación');
  if (base.moneda && !/^[A-Z]{3}$/.test(base.moneda)) error('Comprobante', `La moneda «${base.moneda}» no es una clave de tres letras.`);
  if (base.lugar && !/^\d{5}$/.test(base.lugar)) error('Comprobante', `El lugar de expedición «${base.lugar}» no es un código postal de 5 dígitos.`);
  if (base.receptor.cp && !/^\d{5}$/.test(base.receptor.cp)) error('Receptor', `El domicilio fiscal «${base.receptor.cp}» no es un código postal de 5 dígitos.`);
  for (const [quien, rfc] of [['Emisor', base.emisor.rfc], ['Receptor', base.receptor.rfc]] as const) {
    if (rfc && !formatoRfc(rfc)) error(quien, `El RFC «${rfc}» no tiene un formato válido.`);
  }
  if (RFC_GENERICOS[base.receptor.rfc] && base.receptor.uso && base.receptor.uso !== 'S01' && base.tipo !== 'P') {
    aviso('Receptor', `Con el RFC genérico (${RFC_GENERICOS[base.receptor.rfc]}) el uso del CFDI debe ser S01.`);
  }

  // Moneda y tipo de cambio
  if (base.moneda === 'MXN' && tiene(c, 'TipoCambio') && base.tipoCambio !== 1) error('Comprobante', 'Con moneda MXN el tipo de cambio debe ser 1 o no ir.');
  if (base.moneda && !['MXN', 'XXX'].includes(base.moneda) && !tiene(c, 'TipoCambio')) error('Comprobante', `Con moneda ${base.moneda} falta el tipo de cambio.`);

  // Reglas por tipo de comprobante
  if (base.tipo === 'P') {
    if (base.subtotal !== 0 || base.total !== 0) error('Comprobante', 'En un comprobante de pago el subtotal y el total deben ser 0.');
    if (base.moneda !== 'XXX') error('Comprobante', 'En un comprobante de pago la moneda debe ser XXX.');
    if (base.pagos.length === 0) error('Complemento', 'Es un comprobante de pago pero no trae el complemento de pagos 2.0.');
  }
  if (base.tipo === 'I' || base.tipo === 'E') {
    if (!base.metodoPago) error('Comprobante', 'Falta el método de pago (PUE o PPD).');
    if (base.metodoPago === 'PPD' && base.formaPago && base.formaPago !== '99') error('Comprobante', 'Con método PPD la forma de pago debe ser 99 (por definir).');
  }

  // Cuentas de los conceptos
  base.conceptos.forEach((k, i) => {
    const nodo = nodosConcepto[i];
    const dCant = decimales(nodo.getAttribute('Cantidad'));
    const dVU = decimales(nodo.getAttribute('ValorUnitario'));
    const dImp = Math.max(decimales(nodo.getAttribute('Importe')), 2);
    // Límites del Anexo 20: el importe puede variar por el redondeo de cantidad y valor unitario.
    const inf = (k.cantidad - 10 ** -dCant / 2) * (k.valorUnitario - 10 ** -dVU / 2);
    const sup = (k.cantidad + 10 ** -dCant / 2 - 1e-12) * (k.valorUnitario + 10 ** -dVU / 2 - 1e-12);
    const tol = 10 ** -dImp;
    if (k.importe < Math.floor(inf / tol) * tol - 1e-9 || k.importe > Math.ceil(sup / tol) * tol + 1e-9) {
      error(`Concepto ${i + 1}`, `El importe ${dinero(k.importe)} no corresponde a cantidad × valor unitario (${dinero(k.cantidad * k.valorUnitario)}).`);
    }
    catalogo(k.objetoImp, OBJETO_IMP, `Concepto ${i + 1}`, 'El objeto de impuesto');
    if (k.objetoImp === '02' && k.traslados.length === 0 && k.retenciones.length === 0) {
      error(`Concepto ${i + 1}`, 'Dice ser objeto de impuesto (02) pero no desglosa impuestos.');
    }
    for (const t of [...k.traslados, ...k.retenciones]) {
      catalogo(t.impuesto, IMPUESTO, `Concepto ${i + 1}`, 'El impuesto');
      if (t.tipoFactor) catalogo(t.tipoFactor, TIPO_FACTOR, `Concepto ${i + 1}`, 'El tipo de factor');
      if (t.tasa != null && t.tipoFactor !== 'Cuota') {
        const esperado = t.base * t.tasa;
        if (Math.abs(esperado - t.importe) > 0.01 + 1e-9) {
          error(`Concepto ${i + 1}`, `El ${IMPUESTO[t.impuesto] ?? t.impuesto} de ${dinero(t.importe)} no corresponde a ${dinero(t.base)} × ${t.tasa} (${dinero(esperado)}).`);
        }
      }
    }
  });

  // Totales del comprobante
  if (base.tipo === 'I' || base.tipo === 'E' || base.tipo === 'N') {
    const suma = base.conceptos.reduce((s, k) => s + k.importe, 0);
    if (centavos(suma) !== centavos(base.subtotal)) error('Comprobante', `El subtotal ${dinero(base.subtotal)} no es la suma de los conceptos (${dinero(suma)}).`);
    const desc = base.conceptos.reduce((s, k) => s + k.descuento, 0);
    if (centavos(desc) !== centavos(base.descuento)) error('Comprobante', `El descuento ${dinero(base.descuento)} no es la suma de los descuentos de los conceptos (${dinero(desc)}).`);
    const tras = base.traslados.reduce((s, t) => s + t.importe, 0);
    const ret = base.retenciones.reduce((s, t) => s + t.importe, 0);
    if (base.traslados.length && centavos(tras) !== centavos(base.totalTrasladados)) error('Impuestos', `El total trasladado ${dinero(base.totalTrasladados)} no es la suma de los traslados (${dinero(tras)}).`);
    if (base.retenciones.length && centavos(ret) !== centavos(base.totalRetenidos)) error('Impuestos', `El total retenido ${dinero(base.totalRetenidos)} no es la suma de las retenciones (${dinero(ret)}).`);
    if (base.tipo !== 'N') {
      const esperado = base.subtotal - base.descuento + base.totalTrasladados - base.totalRetenidos;
      if (centavos(esperado) !== centavos(base.total)) {
        error('Comprobante', `El total ${dinero(base.total)} no cuadra: subtotal − descuento + impuestos trasladados − retenidos da ${dinero(esperado)}.`);
      }
    }
    // Los traslados del comprobante deben agrupar los de los conceptos
    const agrupar = (lista: Impuesto[]) => {
      const m = new Map<string, number>();
      for (const t of lista) {
        if (t.tipoFactor === 'Exento') continue;
        const k = `${t.impuesto}|${t.tipoFactor}|${t.tasa}`;
        m.set(k, (m.get(k) ?? 0) + t.importe);
      }
      return m;
    };
    const deConceptos = agrupar(base.conceptos.flatMap((k) => k.traslados));
    const delComprobante = agrupar(base.traslados);
    for (const [k, v] of deConceptos) {
      const w = delComprobante.get(k) ?? 0;
      if (Math.abs(v - w) > 0.01 * Math.max(1, base.conceptos.length)) {
        const [imp, , tasa] = k.split('|');
        aviso('Impuestos', `El ${IMPUESTO[imp] ?? imp} a tasa ${tasa} suma ${dinero(v)} en los conceptos y ${dinero(w)} en el resumen de impuestos.`);
      }
    }
  }

  // Pagos 2.0: los saldos de cada documento deben cuadrar
  base.pagos.forEach((p, i) => {
    for (const d of p.documentos) {
      if (centavos(d.saldoAnterior - d.pagado) !== centavos(d.saldoInsoluto)) {
        error(`Pago ${i + 1}`, `En el documento ${d.uuid.slice(0, 8)}…, saldo anterior ${dinero(d.saldoAnterior)} − pagado ${dinero(d.pagado)} no da el saldo insoluto ${dinero(d.saldoInsoluto)}.`);
      }
    }
  });

  // Timbre
  if (!base.timbre) {
    aviso('Timbre', 'No está timbrada: sin el timbre fiscal digital de un PAC no es una factura válida ante el SAT.');
  } else {
    if (!UUID.test(base.timbre.uuid)) error('Timbre', `El folio fiscal «${base.timbre.uuid}» no tiene el formato de un UUID.`);
    if (base.fecha && base.timbre.fecha) {
      const horas = (Date.parse(`${base.timbre.fecha}Z`) - Date.parse(`${base.fecha}Z`)) / 3_600_000;
      if (horas < 0) error('Timbre', 'Se timbró antes de la fecha de la factura.');
      else if (horas > 72) aviso('Timbre', `Se timbró ${Math.round(horas)} horas después de emitirse; el límite es de 72 horas.`);
    }
  }

  // Certificado y sello
  let certificado: Certificado | null = null;
  let sello: EstadoSello = 'sin-verificar';
  const { cadena, desconocidos } = cadenaOriginal(doc);
  const extra = desconocidos.filter((d) => !d.endsWith('TimbreFiscalDigital'));
  if (extra.length) aviso('Complemento', `Trae elementos que las reglas del SAT no describen (${extra.join(', ')}); se tratan como lo haría el SAT, copiando su texto.`);
  try {
    if (tiene(c, 'Certificado')) {
      certificado = leerCertificado(base64(c.getAttribute('Certificado')!));
      if (certificado.numero !== c.getAttribute('NoCertificado')) error('Certificado', `El número de certificado ${c.getAttribute('NoCertificado')} no es el del certificado incluido (${certificado.numero}).`);
      if (certificado.origen === 'sat-pruebas') aviso('Certificado', 'Es un certificado de pruebas del SAT: sirve para ensayar, no para facturar de verdad.');
      if (certificado.origen === 'otro') aviso('Certificado', 'El certificado no lo emitió el SAT, así que la factura no tiene validez fiscal.');
      if (certificado.rfc && certificado.rfc !== base.emisor.rfc) error('Certificado', `El certificado es del RFC ${certificado.rfc}, no del emisor ${base.emisor.rfc}.`);
      const cuando = Date.parse(`${base.fecha}Z`);
      if (!Number.isNaN(cuando) && (cuando < certificado.desde.getTime() || cuando > certificado.hasta.getTime())) {
        error('Certificado', 'La factura se emitió fuera de la vigencia del certificado.');
      }
      if (tiene(c, 'Sello')) {
        try {
          sello = (await verificarSello(certificado.spki, cadena, c.getAttribute('Sello')!)) ? 'valido' : 'invalido';
        } catch {
          sello = 'invalido';
        }
        if (sello === 'invalido') error('Sello', 'El sello digital no corresponde al contenido: la factura se modificó después de firmarse o se firmó mal.');
      }
    }
  } catch (e) {
    error('Certificado', `No se pudo leer el certificado: ${(e as Error).message}.`);
  }

  return { ...base, cadena, certificado, sello, hallazgos: h };
}

export function parsearXml(texto: string, parser: { parseFromString(s: string, t: string): Document }): Document | string {
  const doc = parser.parseFromString(texto.replace(/^﻿/, ''), 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err || !doc.documentElement) return 'El archivo no es un XML bien formado.';
  return doc;
}
