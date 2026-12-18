/**
 * Lee el certificado (CSD) que viene dentro de la factura y verifica el sello con WebCrypto.
 * El certificado es un X.509 en DER; aquí basta un lector mínimo de ASN.1 para sacar el número
 * de serie, la vigencia, el RFC y la llave pública.
 */

interface Nodo {
  tag: number;
  inicio: number; // donde empieza el contenido
  fin: number; // donde termina el contenido
  cabecera: number; // donde empieza el nodo (tag)
}

function leerNodo(b: Uint8Array, pos: number): Nodo {
  const cabecera = pos;
  const tag = b[pos++];
  let largo = b[pos++];
  if (largo & 0x80) {
    const n = largo & 0x7f;
    if (n === 0 || n > 4) throw new Error('Largo ASN.1 no soportado');
    largo = 0;
    for (let i = 0; i < n; i++) largo = largo * 256 + b[pos++];
  }
  if (pos + largo > b.length) throw new Error('Certificado incompleto');
  return { tag, inicio: pos, fin: pos + largo, cabecera };
}

function hijosDe(b: Uint8Array, n: Nodo): Nodo[] {
  const out: Nodo[] = [];
  let p = n.inicio;
  while (p < n.fin) {
    const h = leerNodo(b, p);
    out.push(h);
    p = h.fin;
  }
  return out;
}

const texto = (b: Uint8Array, n: Nodo) => new TextDecoder(n.tag === 0x1e ? 'utf-16be' : 'utf-8').decode(b.subarray(n.inicio, n.fin));

function oid(b: Uint8Array, n: Nodo): string {
  const v = b.subarray(n.inicio, n.fin);
  const partes = [Math.floor(v[0] / 40), v[0] % 40];
  let x = 0;
  for (let i = 1; i < v.length; i++) {
    x = x * 128 + (v[i] & 0x7f);
    if (!(v[i] & 0x80)) {
      partes.push(x);
      x = 0;
    }
  }
  return partes.join('.');
}

function fecha(b: Uint8Array, n: Nodo): Date {
  const s = texto(b, n);
  // UTCTime (AAMMDDhhmmssZ) o GeneralizedTime (AAAAMMDDhhmmssZ)
  const m = n.tag === 0x17 ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s) : /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s);
  if (!m) throw new Error(`Fecha de certificado no válida: ${s}`);
  let anio = Number(m[1]);
  if (n.tag === 0x17) anio += anio < 50 ? 2000 : 1900;
  return new Date(Date.UTC(anio, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
}

/** Atributos del nombre (Subject o Issuer) por OID. */
function nombre(b: Uint8Array, n: Nodo): Record<string, string> {
  const out: Record<string, string> = {};
  for (const set of hijosDe(b, n)) {
    for (const seq of hijosDe(b, set)) {
      const [o, v] = hijosDe(b, seq);
      out[oid(b, o)] = texto(b, v);
    }
  }
  return out;
}

export interface Certificado {
  /** Número de serie como lo escribe el SAT: los bytes del serial leídos como texto (20 dígitos). */
  numero: string;
  desde: Date;
  hasta: Date;
  rfc: string;
  titular: string;
  emisor: string;
  /** Quién lo emitió, según el SAT: real, de pruebas («AC UAT») u otro. */
  origen: 'sat' | 'sat-pruebas' | 'otro';
  /** Llave pública (SubjectPublicKeyInfo en DER) para WebCrypto. */
  spki: Uint8Array<ArrayBuffer>;
}

export function base64(s: string): Uint8Array<ArrayBuffer> {
  const limpio = s.replace(/\s+/g, '');
  const bin = atob(limpio);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const OID_RFC = '2.5.4.45'; // x500UniqueIdentifier: «RFC / CURP» en los CSD del SAT
const OID_NOMBRE = '2.5.4.3';
const OID_ORG = '2.5.4.10';

export function leerCertificado(der: Uint8Array<ArrayBuffer>): Certificado {
  const cert = leerNodo(der, 0);
  const [tbs] = hijosDe(der, cert);
  let campos = hijosDe(der, tbs);
  if (campos[0].tag === 0xa0) campos = campos.slice(1); // versión explícita
  const [serial, , issuer, validez, subject, spki] = campos;
  const [desde, hasta] = hijosDe(der, validez);
  const sujeto = nombre(der, subject);
  const emisorCert = nombre(der, issuer);
  // El SAT pone en el serial los dígitos ASCII del número de certificado.
  const bytes = der.subarray(serial.inicio, serial.fin);
  const numero = String.fromCharCode(...bytes.filter((x) => x !== 0));
  const rfc = (sujeto[OID_RFC] ?? '').split('/')[0].trim();
  return {
    numero,
    desde: fecha(der, desde),
    hasta: fecha(der, hasta),
    rfc,
    titular: sujeto[OID_NOMBRE] ?? sujeto[OID_ORG] ?? '',
    emisor: emisorCert[OID_ORG] ?? emisorCert[OID_NOMBRE] ?? '',
    origen: !/SERVICIO DE ADMINISTRACION TRIBUTARIA/i.test(emisorCert[OID_ORG] ?? '') ? 'otro' : /UAT|PRUEBA/i.test(emisorCert[OID_NOMBRE] ?? '') ? 'sat-pruebas' : 'sat',
    spki: der.slice(spki.cabecera, spki.fin),
  };
}

/** Verifica un sello RSA PKCS#1 v1.5 con SHA-256 sobre la cadena original en UTF-8. */
export async function verificarSello(spki: Uint8Array<ArrayBuffer>, cadena: string, sello: string): Promise<boolean> {
  const llave = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', llave, base64(sello), new TextEncoder().encode(cadena));
}
