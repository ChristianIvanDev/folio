import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { revisarLote } from '../lote';
import { resumir, rfcProbable } from '../resumen';
import { libro } from '../libro';
import { xlsx, csv } from '../exportar';
import { unzipSync, strFromU8 } from 'fflate';

const carpeta = join(__dirname, '..', '..', '..', 'public', 'ejemplos');
const nombres: string[] = JSON.parse(readFileSync(join(carpeta, 'indice.json'), 'utf8'));
const entradas = nombres.map((n) => ({ nombre: n, texto: readFileSync(join(carpeta, n), 'utf8') }));

describe('las facturas de ejemplo', async () => {
  const { facturas, fallidas } = await revisarLote(entradas, new DOMParser() as unknown as { parseFromString(s: string, t: string): Document });
  const errores = (n: string) => facturas.find((f) => f.archivo === n)!.hallazgos.filter((h) => h.nivel === 'error').map((h) => h.mensaje);

  test('todas se leen y solo las dos con errores a propósito tienen errores', () => {
    expect(fallidas).toEqual([]);
    expect(facturas).toHaveLength(nombres.length);
    const conError = facturas.filter((f) => f.hallazgos.some((h) => h.nivel === 'error')).map((f) => f.archivo).sort();
    expect(conError).toEqual(['2026-12-error-iva.xml', '2026-12-proveedor-IIA-modificada.xml']);
  });

  test('los sellos se verifican, menos el de la factura modificada', () => {
    expect(facturas.filter((f) => f.sello !== 'valido').map((f) => f.archivo)).toEqual(['2026-12-proveedor-IIA-modificada.xml']);
    expect(errores('2026-12-error-iva.xml').join(' ')).toMatch(/IVA de .* no corresponde/);
  });

  test('avisa de qué certificados son de prueba o no son del SAT', () => {
    const avisos = (n: string) => facturas.find((f) => f.archivo === n)!.hallazgos.map((h) => h.mensaje).join(' ');
    expect(avisos('2026-07-A101.xml')).toMatch(/certificado de pruebas del SAT/);
    expect(avisos('2026-07-proveedor-IIA.xml')).toMatch(/no lo emitió el SAT/);
  });

  test('el resumen reconoce el RFC, el archivo repetido y el curso a crédito sin pagar', () => {
    const rfc = rfcProbable(facturas);
    expect(rfc).toBe('EKU9003173C9');
    const r = resumir(facturas, rfc);
    expect(r.duplicadas).toHaveLength(1);
    expect(r.meses.map((m) => m.mes)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(r.pendientes).toHaveLength(1);
    expect(r.pendientes[0].saldo).toBe(44080);
    expect(r.meses.find((m) => m.mes === '2026-09')!.cobrado).toBe(34800);
    // La nota de crédito de octubre resta de los ingresos del mes
    const oct = r.meses.find((m) => m.mes === '2026-10')!;
    expect(oct.ingresos.facturas).toBe(3);
    expect(r.contrapartes.some((c) => c.rfc === 'KAHO641101B39' && c.lado === 'proveedor')).toBe(true);
  });

  test('el Excel trae sus cinco hojas y el CSV lleva BOM', () => {
    const r = resumir(facturas, 'EKU9003173C9');
    const hojas = libro(facturas, r);
    const zip = unzipSync(xlsx(hojas));
    expect(Object.keys(zip)).toContain('xl/worksheets/sheet5.xml');
    expect(strFromU8(zip['xl/workbook.xml'])).toContain('name="Resumen por mes"');
    expect(strFromU8(zip['xl/worksheets/sheet2.xml'])).toContain('EKU9003173C9');
    expect(csv(hojas[1]).startsWith('\uFEFF')).toBe(true);
  });
});
