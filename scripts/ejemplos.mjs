/**
 * Facturas de ejemplo para la demo: medio año (julio a diciembre de 2026) de una empresa ficticia.
 *
 * - Las facturas que emite la empresa usan el RFC y el certificado de PRUEBA que publica el SAT
 *   (EKU9003173C9, Escuela Kemper Urgate): sus sellos son auténticos y Folio los verifica.
 * - Las de sus proveedores se sellan con certificados de ejemplo hechos aquí con openssl (Folio
 *   avisa que no los emitió el SAT).
 * - Clientes y proveedores usan los RFC de prueba que el SAT publica en su documentación.
 * - El timbre es simulado: el folio fiscal se arma con números fijos y el sello del SAT es de relleno.
 *
 * Dos facturas traen errores a propósito: una se modificó después de sellarse y otra calcula mal
 * el IVA. También hay un archivo repetido.
 *
 * Uso: npm run ejemplos (necesita openssl y conexión para bajar el certificado de prueba del SAT).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSign } from 'node:crypto';
import { createServer } from 'vite';
import { DOMParser } from '@xmldom/xmldom';

const aqui = dirname(fileURLToPath(import.meta.url));
const salida = join(aqui, '..', 'public', 'ejemplos');
const tmp = mkdtempSync(join(tmpdir(), 'folio-'));

// ── Certificados ─────────────────────────────────────────────────────────────────────────
const CFDIUTILS = 'https://raw.githubusercontent.com/eclipxe13/CfdiUtils/master/tests/assets/certs';
async function bajar(nombre) {
  const r = await fetch(`${CFDIUTILS}/${nombre}`);
  if (!r.ok) throw new Error(`No se pudo bajar ${nombre}`);
  return r.text();
}
/** Solo el bloque CERTIFICATE (el .cer.pem de CfdiUtils trae antes la llave pública). */
const derDePem = (pem) => {
  const m = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(pem);
  if (!m) throw new Error('El PEM no trae un certificado');
  return m[1].replace(/\s+/g, '');
};

const certs = {
  EKU9003173C9: { llave: await bajar('EKU9003173C9.key.pem'), cer: derDePem(await bajar('EKU9003173C9.cer.pem')), numero: '30001000000500003416' },
};

/** Certificado de ejemplo (no del SAT) con el serial y el RFC como los pone el SAT. */
function certificadoDeEjemplo(rfc, nombre, numero) {
  const llave = join(tmp, `${rfc}.key`);
  const cer = join(tmp, `${rfc}.cer`);
  const serial = `0x${Buffer.from(numero, 'ascii').toString('hex')}`;
  const sujeto = `/CN=${nombre}/O=${nombre}/x500UniqueIdentifier=${rfc}`;
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', llave, '-out', cer, '-days', '730',
    '-subj', sujeto, '-set_serial', serial, '-sha256', '-not_before', '20260101000000Z', '-not_after', '20271231235959Z',
    '-addext', 'basicConstraints=CA:FALSE', '-addext', 'keyUsage=digitalSignature,nonRepudiation'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  return { llave: readFileSync(llave, 'utf8'), cer: derDePem(readFileSync(cer, 'utf8')), numero };
}
certs.IIA040805DZ4 = certificadoDeEjemplo('IIA040805DZ4', 'INDISTRIA ILUSORIA', '00001000000700000001');
certs.KAHO641101B39 = certificadoDeEjemplo('KAHO641101B39', 'OSCAR KALA HAAK', '00001000000700000002');

// ── Cadena original con el mismo motor de la app ─────────────────────────────────────────
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { cadenaOriginal } = await vite.ssrLoadModule('/src/core/cadena.ts');

// ── Datos ficticios ──────────────────────────────────────────────────────────────────────
const EMPRESA = { rfc: 'EKU9003173C9', nombre: 'ESCUELA KEMPER URGATE', regimen: '601', cp: '42501' };
const CLIENTES = {
  ure: { rfc: 'URE180429TM6', nombre: 'UNIVERSIDAD ROBOTICA ESPAÑOLA', cp: '86991', regimen: '601', uso: 'G03' },
  xoch: { rfc: 'CACX7605101P8', nombre: 'XOCHILT CASAS CHAVEZ', cp: '10740', regimen: '605', uso: 'D10' },
  ingrid: { rfc: 'XOJI740919U48', nombre: 'INGRID XODAR JIMENEZ', cp: '76028', regimen: '605', uso: 'D10' },
  publico: { rfc: 'XAXX010101000', nombre: 'PUBLICO EN GENERAL', cp: '42501', regimen: '616', uso: 'S01' },
};
const PROVEEDORES = {
  iia: { rfc: 'IIA040805DZ4', nombre: 'INDISTRIA ILUSORIA', regimen: '601', cp: '06000' },
  oscar: { rfc: 'KAHO641101B39', nombre: 'OSCAR KALA HAAK', regimen: '612', cp: '03100' },
};
const COMPRADOR = { rfc: EMPRESA.rfc, nombre: EMPRESA.nombre, cp: EMPRESA.cp, regimen: EMPRESA.regimen };

const r2 = (x) => Math.round(x * 100) / 100;
const m2 = (x) => r2(x).toFixed(2);
const tasa = (x) => x.toFixed(6);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');

let semilla = 20261218;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const hex = (n) => Array.from({ length: n }, () => Math.floor(azar() * 16).toString(16)).join('').toUpperCase();
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-A${hex(3)}-${hex(12)}`;
const masMinutos = (fecha, min) => new Date(Date.parse(`${fecha}Z`) + min * 60_000).toISOString().slice(0, 19);

/**
 * conceptos: [{ clave, unidad, desc, cant, precio, iva?: 0.16 | 'exento', ret?: { isr, iva } }]
 */
function factura({ emisor, receptor, fecha, serie, folio, tipo = 'I', metodo = 'PUE', forma = '03', conceptos = [], relacion, global, pagos, ivaMal = false }) {
  let subtotal = 0;
  const traslados = new Map();
  const retenciones = new Map();
  const nodosConcepto = conceptos.map((k) => {
    const importe = r2(k.cant * k.precio);
    subtotal += importe;
    let impuestos = '';
    let objeto = '01';
    if (k.iva !== undefined) {
      objeto = '02';
      let t;
      if (k.iva === 'exento') t = `<cfdi:Traslado Base="${m2(importe)}" Impuesto="002" TipoFactor="Exento"/>`;
      else {
        let imp = r2(importe * k.iva);
        if (ivaMal) imp = r2(importe * 0.15);
        const clave = `002|${tasa(k.iva)}`;
        const ac = traslados.get(clave) ?? { base: 0, imp: 0 };
        ac.base += importe; ac.imp += imp; traslados.set(clave, ac);
        t = `<cfdi:Traslado Base="${m2(importe)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa(k.iva)}" Importe="${m2(imp)}"/>`;
      }
      if (k.iva === 'exento') {
        const ac = traslados.get('002|exento') ?? { base: 0, imp: 0 };
        ac.base += importe; traslados.set('002|exento', ac);
      }
      let rets = '';
      if (k.ret) {
        const lista = [];
        for (const [imp, clave] of [['isr', '001'], ['iva', '002']]) {
          if (!k.ret[imp]) continue;
          const v = r2(importe * k.ret[imp]);
          retenciones.set(clave, (retenciones.get(clave) ?? 0) + v);
          lista.push(`<cfdi:Retencion Base="${m2(importe)}" Impuesto="${clave}" TipoFactor="Tasa" TasaOCuota="${tasa(k.ret[imp])}" Importe="${m2(v)}"/>`);
        }
        rets = `<cfdi:Retenciones>${lista.join('')}</cfdi:Retenciones>`;
      }
      impuestos = `<cfdi:Impuestos><cfdi:Traslados>${t}</cfdi:Traslados>${rets}</cfdi:Impuestos>`;
    }
    return `<cfdi:Concepto${attrs({ ClaveProdServ: k.clave, Cantidad: k.cant, ClaveUnidad: k.unidad, Descripcion: k.desc, ValorUnitario: m2(k.precio), Importe: m2(importe), ObjetoImp: objeto })}>${impuestos}</cfdi:Concepto>`;
  });

  const totalTras = r2([...traslados.values()].reduce((s, t) => s + t.imp, 0));
  const totalRet = r2([...retenciones.values()].reduce((s, t) => s + t, 0));
  let impuestos = '';
  if (traslados.size || retenciones.size) {
    const rets = retenciones.size ? `<cfdi:Retenciones>${[...retenciones].map(([k, v]) => `<cfdi:Retencion Impuesto="${k}" Importe="${m2(v)}"/>`).join('')}</cfdi:Retenciones>` : '';
    const tras = traslados.size
      ? `<cfdi:Traslados>${[...traslados].map(([k, v]) => {
          const [imp, t] = k.split('|');
          return t === 'exento'
            ? `<cfdi:Traslado Base="${m2(v.base)}" Impuesto="${imp}" TipoFactor="Exento"/>`
            : `<cfdi:Traslado Base="${m2(v.base)}" Impuesto="${imp}" TipoFactor="Tasa" TasaOCuota="${t}" Importe="${m2(v.imp)}"/>`;
        }).join('')}</cfdi:Traslados>`
      : '';
    const totales = { TotalImpuestosRetenidos: retenciones.size ? m2(totalRet) : undefined, TotalImpuestosTrasladados: [...traslados.keys()].some((k) => !k.endsWith('exento')) ? m2(totalTras) : undefined };
    impuestos = `<cfdi:Impuestos${attrs(totales)}>${rets}${tras}</cfdi:Impuestos>`;
  }

  const esPago = tipo === 'P';
  const total = esPago ? 0 : r2(subtotal + totalTras - totalRet);
  const cert = certs[emisor.rfc];
  const comp = {
    'xmlns:cfdi': 'http://www.sat.gob.mx/cfd/4',
    'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    'xmlns:pago20': pagos ? 'http://www.sat.gob.mx/Pagos20' : undefined,
    'xsi:schemaLocation': `http://www.sat.gob.mx/cfd/4 http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd${pagos ? ' http://www.sat.gob.mx/Pagos20 http://www.sat.gob.mx/sitio_internet/cfd/Pagos/Pagos20.xsd' : ''}`,
    Version: '4.0', Serie: serie, Folio: folio, Fecha: fecha,
    FormaPago: esPago ? undefined : (metodo === 'PPD' ? '99' : forma),
    NoCertificado: cert.numero, Certificado: cert.cer,
    SubTotal: esPago ? '0' : m2(subtotal), Moneda: esPago ? 'XXX' : 'MXN', Total: esPago ? '0' : m2(total),
    TipoDeComprobante: tipo, Exportacion: '01', MetodoPago: esPago ? undefined : metodo, LugarExpedicion: emisor.cp,
    Sello: '',
  };
  const info = global ? `<cfdi:InformacionGlobal Periodicidad="04" Meses="${global.mes}" Año="${global.anio}"/>` : '';
  const rel = relacion ? `<cfdi:CfdiRelacionados TipoRelacion="${relacion.tipo}"><cfdi:CfdiRelacionado UUID="${relacion.uuid}"/></cfdi:CfdiRelacionados>` : '';
  const xmlPagos = pagos ? pagos.xml : '';
  const sinSello = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante${attrs(comp)}>${info}${rel}<cfdi:Emisor${attrs({ Rfc: emisor.rfc, Nombre: emisor.nombre, RegimenFiscal: emisor.regimen })}/><cfdi:Receptor${attrs({ Rfc: receptor.rfc, Nombre: receptor.nombre, DomicilioFiscalReceptor: receptor.cp, RegimenFiscalReceptor: receptor.regimen, UsoCFDI: esPago ? 'CP01' : receptor.uso })}/><cfdi:Conceptos>${nodosConcepto.join('')}</cfdi:Conceptos>${impuestos}<cfdi:Complemento>${xmlPagos}</cfdi:Complemento></cfdi:Comprobante>`;

  const doc = new DOMParser().parseFromString(sinSello, 'text/xml');
  const { cadena } = cadenaOriginal(doc);
  const firma = createSign('RSA-SHA256').update(cadena, 'utf8').sign(cert.llave, 'base64');
  const id = uuid();
  const tfd = `<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" xsi:schemaLocation="http://www.sat.gob.mx/TimbreFiscalDigital http://www.sat.gob.mx/sitio_internet/cfd/TimbreFiscalDigital/TimbreFiscalDigitalv11.xsd" Version="1.1" UUID="${id}" FechaTimbrado="${masMinutos(fecha, 3)}" RfcProvCertif="SPR190613I52" SelloCFD="${firma}" NoCertificadoSAT="30001000000500003456" SelloSAT="${Buffer.from(`ejemplo de Folio ${id}`).toString('base64')}"/>`;
  const xml = sinSello.replace('Sello=""', `Sello="${firma}"`).replace('</cfdi:Complemento>', `${tfd}</cfdi:Complemento>`);
  return { xml, uuid: id, total, subtotal: r2(subtotal), iva: totalTras, serie, folio };
}

/** Complemento de pagos 2.0 para un abono a una factura PPD con IVA al 16 %. */
function pago({ fecha, origen, parcialidad, saldoAnt, monto }) {
  const base = r2(monto / 1.16);
  const iva = r2(monto - base);
  const xml = `<pago20:Pagos Version="2.0"><pago20:Totales TotalTrasladosBaseIVA16="${m2(base)}" TotalTrasladosImpuestoIVA16="${m2(iva)}" MontoTotalPagos="${m2(monto)}"/><pago20:Pago FechaPago="${fecha}" FormaDePagoP="03" MonedaP="MXN" TipoCambioP="1" Monto="${m2(monto)}"><pago20:DoctoRelacionado IdDocumento="${origen.uuid}" Serie="${origen.serie}" Folio="${origen.folio}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="${parcialidad}" ImpSaldoAnt="${m2(saldoAnt)}" ImpPagado="${m2(monto)}" ImpSaldoInsoluto="${m2(saldoAnt - monto)}" ObjetoImpDR="02"><pago20:ImpuestosDR><pago20:TrasladosDR><pago20:TrasladoDR BaseDR="${m2(base)}" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="0.160000" ImporteDR="${m2(iva)}"/></pago20:TrasladosDR></pago20:ImpuestosDR></pago20:DoctoRelacionado><pago20:ImpuestosP><pago20:TrasladosP><pago20:TrasladoP BaseP="${m2(base)}" ImpuestoP="002" TipoFactorP="Tasa" TasaOCuotaP="0.160000" ImporteP="${m2(iva)}"/></pago20:TrasladosP></pago20:ImpuestosP></pago20:Pago></pago20:Pagos>`;
  return { xml };
}

const PAGO_CONCEPTO = [{ clave: '84111506', unidad: 'ACT', desc: 'Pago', cant: 1, precio: 0 }];

// ── Medio año de operaciones ─────────────────────────────────────────────────────────────
const archivos = [];
const guardar = (nombre, f) => { archivos.push({ nombre, xml: f.xml }); return f; };
let folioA = 101;
const colegiatura = (alumno) => ({ clave: '86121700', unidad: 'E48', desc: `Colegiatura mensual de ${alumno}`, cant: 1, precio: 4850, iva: 'exento' });
const meses = ['07', '08', '09', '10', '11', '12'];
const facturasClave = {};

for (const [i, mes] of meses.entries()) {
  const dia = (d) => `2026-${mes}-${String(d).padStart(2, '0')}`;
  // Colegiaturas a las familias (exentas de IVA)
  guardar(`2026-${mes}-A${folioA}.xml`, factura({ emisor: EMPRESA, receptor: CLIENTES.xoch, fecha: `${dia(5)}T09:12:00`, serie: 'A', folio: String(folioA++), forma: '03', conceptos: [colegiatura('Mateo Casas')] }));
  const xi = guardar(`2026-${mes}-A${folioA}.xml`, factura({ emisor: EMPRESA, receptor: CLIENTES.ingrid, fecha: `${dia(5)}T09:20:00`, serie: 'A', folio: String(folioA++), forma: '04', conceptos: [colegiatura('Sofía Xodar'), { clave: '86121700', unidad: 'E48', desc: 'Taller de robótica', cant: 1, precio: 950, iva: 'exento' }] }));
  if (mes === '09') facturasClave.ingridSep = xi;
  // Renta del auditorio a la universidad, con IVA
  if (i % 2 === 0) {
    guardar(`2026-${mes}-A${folioA}.xml`, factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: `${dia(14)}T12:40:00`, serie: 'A', folio: String(folioA++), conceptos: [{ clave: '80131500', unidad: 'E48', desc: 'Renta de auditorio por evento', cant: 2, precio: 6500, iva: 0.16 }] }));
  }
  // Compras de equipo a Indistria Ilusoria
  guardar(`2026-${mes}-proveedor-IIA.xml`, factura({
    emisor: PROVEEDORES.iia, receptor: { ...COMPRADOR, uso: i % 2 ? 'G03' : 'I04' }, fecha: `${dia(18)}T16:05:00`, serie: 'F', folio: String(2300 + i), forma: '03',
    conceptos: i % 2
      ? [{ clave: '44121600', unidad: 'H87', desc: 'Material de papelería', cant: 12, precio: 189.5, iva: 0.16 }]
      : [{ clave: '43211503', unidad: 'H87', desc: 'Computadora portátil para laboratorio', cant: 2, precio: 14999, iva: 0.16 }, { clave: '43211708', unidad: 'H87', desc: 'Ratón inalámbrico', cant: 2, precio: 349, iva: 0.16 }],
  }));
  // Honorarios del maestro de robótica, con retenciones
  guardar(`2026-${mes}-honorarios-KAHO.xml`, factura({
    emisor: PROVEEDORES.oscar, receptor: { ...COMPRADOR, uso: 'G03' }, fecha: `${dia(28)}T18:30:00`, serie: 'H', folio: String(40 + i), forma: '03',
    conceptos: [{ clave: '86101700', unidad: 'E48', desc: 'Honorarios por clases de robótica', cant: 1, precio: 12000, iva: 0.16, ret: { isr: 0.1, iva: 0.106667 } }],
  }));
}

// Factura global de julio al público en general
guardar('2026-07-global.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.publico, fecha: '2026-07-31T19:00:00', serie: 'G', folio: '7', forma: '01', global: { mes: '07', anio: '2026' }, conceptos: [{ clave: '01010101', unidad: 'ACT', desc: 'Venta', cant: 1, precio: 3480, iva: 0.16 }] }));

// Curso a la universidad a crédito (PPD), pagado en dos parcialidades
const curso = guardar('2026-08-A-curso-PPD.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: '2026-08-20T10:00:00', serie: 'A', folio: String(folioA++), metodo: 'PPD', conceptos: [{ clave: '86101700', unidad: 'E48', desc: 'Curso de formación docente en robótica', cant: 1, precio: 60000, iva: 0.16 }] }));
const totalCurso = curso.total;
guardar('2026-09-pago-1.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: '2026-09-15T11:00:00', serie: 'P', folio: '1', tipo: 'P', conceptos: PAGO_CONCEPTO, pagos: pago({ fecha: '2026-09-14T12:00:00', origen: curso, parcialidad: 1, saldoAnt: totalCurso, monto: 34800 }) }));
guardar('2026-10-pago-2.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: '2026-10-15T11:00:00', serie: 'P', folio: '2', tipo: 'P', conceptos: PAGO_CONCEPTO, pagos: pago({ fecha: '2026-10-14T12:00:00', origen: curso, parcialidad: 2, saldoAnt: totalCurso - 34800, monto: totalCurso - 34800 }) }));

// Otro curso a crédito en noviembre, todavía sin pagar
guardar('2026-11-A-curso-PPD.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: '2026-11-10T10:00:00', serie: 'A', folio: String(folioA++), metodo: 'PPD', conceptos: [{ clave: '86101700', unidad: 'E48', desc: 'Curso de programación para docentes', cant: 1, precio: 38000, iva: 0.16 }] }));

// Nota de crédito: descuento a una familia sobre la colegiatura de septiembre
guardar('2026-10-nota-credito.xml', factura({ emisor: EMPRESA, receptor: CLIENTES.ingrid, fecha: '2026-10-02T13:00:00', serie: 'NC', folio: '1', tipo: 'E', forma: '03', relacion: { tipo: '01', uuid: facturasClave.ingridSep.uuid }, conceptos: [{ clave: '84111506', unidad: 'ACT', desc: 'Beca del 20 % sobre la colegiatura de septiembre', cant: 1, precio: 970, iva: 'exento' }] }));

// Errores a propósito
const malIva = factura({ emisor: EMPRESA, receptor: CLIENTES.ure, fecha: '2026-12-16T12:00:00', serie: 'A', folio: String(folioA++), ivaMal: true, conceptos: [{ clave: '80131500', unidad: 'E48', desc: 'Renta de auditorio para la posada', cant: 1, precio: 6500, iva: 0.16 }] });
guardar('2026-12-error-iva.xml', malIva);
const original = archivos.find((a) => a.nombre === '2026-12-proveedor-IIA.xml');
archivos.push({ nombre: '2026-12-proveedor-IIA-modificada.xml', xml: original.xml.replace(/ Total="([\d.]+)"/, (_m, v) => ` Total="${(Number(v) + 1000).toFixed(2)}"`).replace(/UUID="[^"]+"/, `UUID="${uuid()}"`) });
const repetida = archivos[0];
archivos.push({ nombre: `copia de ${repetida.nombre}`, xml: repetida.xml });

// ── Guardar ──────────────────────────────────────────────────────────────────────────────
if (existsSync(salida)) rmSync(salida, { recursive: true });
mkdirSync(salida, { recursive: true });
for (const a of archivos) writeFileSync(join(salida, a.nombre), a.xml);
writeFileSync(join(salida, 'indice.json'), `${JSON.stringify(archivos.map((a) => a.nombre))}\n`);
await vite.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`${archivos.length} facturas de ejemplo en public/ejemplos/`);
