import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { cadenaOriginal, CFDI4 } from '../cadena';
import { leerCertificado, verificarSello, base64 } from '../certificado';

const carpeta = join(__dirname, '..', '..', '..', 'pruebas', 'muestras');
const leer = (f: string) => new DOMParser().parseFromString(readFileSync(join(carpeta, f), 'utf8'), 'text/xml') as unknown as Document;

describe('sello digital de facturas reales de prueba del SAT', () => {
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.xml'))) {
    test(f, async () => {
      const doc = leer(f);
      const c = doc.documentElement;
      expect(c.namespaceURI).toBe(CFDI4);
      const { cadena, desconocidos } = cadenaOriginal(doc);
      const cert = leerCertificado(base64(c.getAttribute('Certificado')!));
      expect(cert.numero).toBe(c.getAttribute('NoCertificado'));
      expect(cert.rfc).toBe((c.getElementsByTagNameNS(CFDI4, 'Emisor')[0] as Element).getAttribute('Rfc'));
      expect(desconocidos.filter((d) => !d.endsWith('TimbreFiscalDigital'))).toEqual([]);
      expect(await verificarSello(cert.spki, cadena, c.getAttribute('Sello')!)).toBe(true);
      // Un carácter distinto rompe el sello.
      expect(await verificarSello(cert.spki, cadena.replace('|4.0|', '|4.1|'), c.getAttribute('Sello')!)).toBe(false);
    });
  }
});
