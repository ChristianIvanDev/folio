/**
 * Convierte las hojas XSLT oficiales del SAT (cadena original del CFDI 4.0 y sus complementos,
 * copiadas en scripts/xslt/) en las reglas que usa src/core/cadena.ts.
 *
 * Las XSLT usan un subconjunto pequeño del lenguaje: plantillas por elemento, «Requerido» y
 * «Opcional» para los atributos, apply-templates, for-each e if. Este script lo traduce a JSON;
 * si encuentra algo fuera de ese subconjunto, se detiene en lugar de adivinar.
 *
 * Uso: npm run reglas
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

const aqui = dirname(fileURLToPath(import.meta.url));
const carpeta = join(aqui, 'xslt');
const XSL = 'http://www.w3.org/1999/XSL/Transform';

/** Lee el archivo respetando la codificación que declara (algunas hojas vienen en ISO-8859-1). */
function leer(ruta) {
  const bytes = readFileSync(ruta);
  const cabecera = bytes.subarray(0, 200).toString('latin1');
  const cod = /encoding="([^"]+)"/i.exec(cabecera)?.[1]?.toLowerCase() ?? 'utf-8';
  return new TextDecoder(cod).decode(bytes).replace(/^﻿/, '');
}

const elementos = (n) => [...n.childNodes].filter((c) => c.nodeType === 1);

function fallo(archivo, msg) {
  throw new Error(`${archivo}: ${msg}`);
}

/** Traduce una ruta XPath sencilla («./a:B/c:D», «.//a:B», «./@X», «./*», «/a:B») a pasos. */
function ruta(sel, ns, archivo) {
  let s = sel.trim();
  const r = { absoluta: false, pasos: [] };
  if (s === '.') return r;
  if (s.startsWith('.')) s = s.slice(1);
  else if (s.startsWith('/') && !s.startsWith('//')) { r.absoluta = true; }
  else s = `/${s}`;
  // Ahora s es una lista de «/paso» o «//paso».
  const tokens = s.match(/\/\/?[^/]+/g);
  if (!tokens || tokens.join('') !== s) fallo(archivo, `ruta no soportada: ${sel}`);
  for (const tok of tokens) {
    if (tok.startsWith('//')) r.pasos.push({ t: 'desc' });
    const p = tok.replace(/^\/\/?/, '');
    if (p === '*') { r.pasos.push({ t: 'todos' }); continue; }
    if (p.startsWith('@')) { r.pasos.push({ t: 'attr', nombre: p.slice(1) }); continue; }
    const m = /^([A-Za-z0-9_]+):([A-Za-z0-9_ñÑ]+)$/.exec(p);
    if (!m) fallo(archivo, `ruta no soportada: ${sel}`);
    const uri = ns[m[1]];
    if (!uri) fallo(archivo, `prefijo sin declarar: ${m[1]}`);
    r.pasos.push({ t: 'hijo', uri, local: m[2] });
  }
  return r;
}

function traducir(nodo, ns, archivo) {
  const pasos = [];
  for (const c of nodo.childNodes) {
    if (c.nodeType === 3 || c.nodeType === 4) {
      // En XSLT, un texto que no es solo espacios se copia tal cual.
      if (c.data.trim()) pasos.push({ t: 'texto', v: c.data });
      continue;
    }
    if (c.nodeType !== 1) continue;
    if (c.namespaceURI !== XSL) fallo(archivo, `elemento literal no soportado: ${c.nodeName}`);
    switch (c.localName) {
      case 'call-template': {
        const nombre = c.getAttribute('name');
        if (nombre !== 'Requerido' && nombre !== 'Opcional') fallo(archivo, `plantilla con nombre no soportada: ${nombre}`);
        const [param] = elementos(c);
        const r = ruta(param.getAttribute('select'), ns, archivo);
        // Si la ruta no termina en atributo, el valor es el texto del primer nodo (string() de XPath).
        pasos.push({ t: nombre === 'Requerido' ? 'req' : 'opc', ruta: r });
        break;
      }
      case 'apply-templates':
        pasos.push({ t: 'aplicar', ruta: ruta(c.getAttribute('select'), ns, archivo) });
        break;
      case 'for-each':
        pasos.push({ t: 'cada', ruta: ruta(c.getAttribute('select'), ns, archivo), cuerpo: traducir(c, ns, archivo) });
        break;
      case 'if': {
        const test = c.getAttribute('test').trim();
        const igual = /^(.+)='([^']*)'$/.exec(test);
        pasos.push(igual
          ? { t: 'si', ruta: ruta(igual[1], ns, archivo), igual: igual[2], cuerpo: traducir(c, ns, archivo) }
          : { t: 'si', ruta: ruta(test, ns, archivo), cuerpo: traducir(c, ns, archivo) });
        break;
      }
      case 'param':
        break;
      default:
        fallo(archivo, `instrucción no soportada: xsl:${c.localName}`);
    }
  }
  return pasos;
}

const plantillas = {};
const complementos = [];
const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.xslt') && !f.includes('utilerias')).sort();
for (const archivo of archivos) {
  const doc = new DOMParser().parseFromString(leer(join(carpeta, archivo)), 'text/xml');
  const raiz = doc.documentElement;
  const ns = {};
  for (const a of [...raiz.attributes]) if (a.name.startsWith('xmlns:')) ns[a.name.slice(6)] = a.value;
  for (const t of elementos(raiz)) {
    if (t.localName !== 'template') continue;
    const match = t.getAttribute('match');
    if (!match) continue; // Requerido, Opcional y ManejaEspacios se implementan en cadena.ts
    if (match === '/') continue; // la raíz («|» … «||») también
    const m = /^([A-Za-z0-9_]+):([A-Za-z0-9_ñÑ]+)$/.exec(match);
    if (!m) fallo(archivo, `match no soportado: ${match}`);
    const clave = `${ns[m[1]]}|${m[2]}`;
    if (plantillas[clave]) fallo(archivo, `plantilla repetida: ${match}`);
    plantillas[clave] = traducir(t, ns, archivo);
  }
  if (archivo !== 'cadena40.xslt') complementos.push(archivo.replace(/\.xslt$/, ''));
}

const salida = join(aqui, '..', 'src', 'core', 'reglas.json');
writeFileSync(salida, `${JSON.stringify({ origen: 'XSLT oficiales del SAT, cadena original CFDI 4.0', complementos, plantillas })}\n`);
console.log(`${Object.keys(plantillas).length} plantillas de ${archivos.length} hojas → src/core/reglas.json`);
