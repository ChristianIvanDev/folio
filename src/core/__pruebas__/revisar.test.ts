import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { revisar } from '../cfdi';

const carpeta = join(__dirname, '..', '..', '..', 'pruebas', 'muestras');
const texto = (f: string) => readFileSync(join(carpeta, f), 'utf8');
const doc = (s: string) => new DOMParser().parseFromString(s, 'text/xml') as unknown as Document;

describe('revisión de una factura', () => {
  test('una factura correcta no tiene errores y su sello es válido', async () => {
    const f = await revisar(doc(texto('cfdi40-valid.xml')), 'a.xml');
    expect(f.hallazgos.filter((h) => h.nivel === 'error')).toEqual([]);
    expect(f.sello).toBe('valido');
    expect(f.tipo).toBe('I');
    expect(f.uuid).toMatch(/^[0-9A-F-]{36}$/);
    expect(f.certificado?.rfc).toBe(f.emisor.rfc);
  });

  test('el complemento de pagos 2.0 se lee con sus documentos', async () => {
    const f = await revisar(doc(texto('created-cfdi40-pago20-valid.xml')), 'p.xml');
    expect(f.tipo).toBe('P');
    expect(f.pagos.length).toBeGreaterThan(0);
    expect(f.pagos[0].documentos.length).toBe(2);
    expect(f.sello).toBe('valido');
  });

  test('cambiar el total rompe el sello y la cuenta del total', async () => {
    const t = texto('cfdi40-valid.xml').replace(/ Total="([\d.]+)"/, (_m, v) => ` Total="${(Number(v) + 100).toFixed(2)}"`);
    const f = await revisar(doc(t), 'b.xml');
    expect(f.sello).toBe('invalido');
    const msgs = f.hallazgos.map((h) => h.mensaje).join('\n');
    expect(msgs).toMatch(/sello digital no corresponde/);
    expect(msgs).toMatch(/El total .* no cuadra/);
  });

  test('un catálogo inválido y un RFC mal escrito se reportan', async () => {
    const t = texto('cfdi40-valid.xml').replace(/UsoCFDI="[^"]*"/, 'UsoCFDI="Z99"').replace(/(<cfdi:Receptor[^>]*Rfc=")[^"]*"/, '$1ABC"');
    const f = await revisar(doc(t), 'c.xml');
    const msgs = f.hallazgos.map((h) => h.mensaje).join('\n');
    expect(msgs).toMatch(/uso del CFDI «Z99» no está en el catálogo/);
    expect(msgs).toMatch(/RFC «ABC» no tiene un formato válido/);
  });

  test('un CFDI 3.3 se identifica como tal', async () => {
    const f = await revisar(doc('<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/3" Version="3.3"/>'), 'v.xml');
    expect(f.hallazgos[0].mensaje).toMatch(/CFDI 3.3/);
  });
});
