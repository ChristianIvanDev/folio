/**
 * Exporta a Excel (.xlsx) y CSV sin bibliotecas pesadas: un .xlsx es un ZIP con unas cuantas
 * hojas XML, y fflate ya está para leer los ZIP del SAT.
 */
import { zipSync, strToU8 } from 'fflate';

export type Celda = string | number | null;
export interface Hoja {
  nombre: string;
  columnas: string[];
  filas: Celda[][];
  /** Índices de columnas con importes, para darles formato de moneda. */
  dinero?: number[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Excel rechaza los caracteres de control en el XML.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function columna(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function hojaXml(h: Hoja): string {
  const filas = [h.columnas, ...h.filas].map((fila, r) => {
    const celdas = fila.map((v, c) => {
      const ref = `${columna(c)}${r + 1}`;
      if (v == null || v === '') return '';
      if (typeof v === 'number' && Number.isFinite(v)) {
        const estilo = r > 0 && h.dinero?.includes(c) ? ' s="2"' : '';
        return `<c r="${ref}"${estilo}><v>${v}</v></c>`;
      }
      const estilo = r === 0 ? ' s="1"' : '';
      return `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
    });
    return `<row r="${r + 1}">${celdas.join('')}</row>`;
  });
  const anchos = h.columnas.map((t, i) => {
    const largo = Math.min(60, Math.max(t.length, ...h.filas.slice(0, 200).map((f) => String(f[i] ?? '').length)) + 2);
    return `<col min="${i + 1}" max="${i + 1}" width="${largo}" customWidth="1"/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos.join('')}</cols><sheetData>${filas.join('')}</sheetData><autoFilter ref="A1:${columna(Math.max(0, h.columnas.length - 1))}${h.filas.length + 1}"/></worksheet>`;
}

export function xlsx(hojas: Hoja[]): Uint8Array {
  const nombres = hojas.map((h) => h.nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
  };
  hojas.forEach((h, i) => { archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(hojaXml(h)); });
  return zipSync(archivos, { level: 6 });
}

/** CSV con BOM para que Excel en español reconozca los acentos. */
export function csv(h: Hoja): string {
  const campo = (v: Celda) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\uFEFF${[h.columnas, ...h.filas].map((f) => f.map(campo).join(',')).join('\r\n')}\r\n`;
}
