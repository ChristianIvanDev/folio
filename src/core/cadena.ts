/**
 * Cadena original del CFDI 4.0, calculada con las reglas que salen de las XSLT oficiales del SAT
 * (ver scripts/reglas.mjs). Es la cadena que el emisor firmó: si cambia un solo carácter, el sello
 * ya no coincide.
 */
import reglas from './reglas.json';

type Paso =
  | { t: 'desc' }
  | { t: 'todos' }
  | { t: 'attr'; nombre: string }
  | { t: 'hijo'; uri: string; local: string };
interface Ruta { absoluta: boolean; pasos: Paso[] }
type Regla =
  | { t: 'texto'; v: string }
  | { t: 'req' | 'opc'; ruta: Ruta }
  | { t: 'aplicar'; ruta: Ruta }
  | { t: 'cada'; ruta: Ruta; cuerpo: Regla[] }
  | { t: 'si'; ruta: Ruta; igual?: string; cuerpo: Regla[] };

const PLANTILLAS = reglas.plantillas as unknown as Record<string, Regla[]>;
export const CFDI4 = 'http://www.sat.gob.mx/cfd/4';

const ELEMENTO = 1;
const TEXTO = 3;
const CDATA = 4;

function hijos(n: Node): Node[] {
  return Array.from(n.childNodes);
}

/** Descendientes en orden de documento (sin el nodo mismo), como «//» en XPath. */
function descendientes(n: Node): Node[] {
  const out: Node[] = [];
  const ir = (x: Node) => {
    for (const c of hijos(x)) {
      out.push(c);
      ir(c);
    }
  };
  ir(n);
  return out;
}

type Valor = Node | Attr;

/** Evalúa una ruta sencilla desde un nodo: devuelve los nodos o atributos en orden de documento. */
function evaluar(ctx: Node, ruta: Ruta): Valor[] {
  let actual: Valor[] = [ruta.absoluta ? (ctx.ownerDocument ?? ctx) : ctx];
  let profundo = false;
  for (const paso of ruta.pasos) {
    if (paso.t === 'desc') {
      profundo = true;
      continue;
    }
    const sig: Valor[] = [];
    for (const n of actual as Node[]) {
      if (paso.t === 'attr') {
        const el = n as Element;
        const a = el.attributes?.getNamedItem(paso.nombre);
        if (a) sig.push(a);
        continue;
      }
      const candidatos = profundo ? descendientes(n) : hijos(n);
      for (const c of candidatos) {
        if (c.nodeType !== ELEMENTO) continue;
        const e = c as Element;
        if (paso.t === 'todos' || (e.namespaceURI === paso.uri && e.localName === paso.local)) sig.push(c);
      }
    }
    actual = sig;
    profundo = false;
  }
  return actual;
}

/** normalize-space() de XPath: junta los espacios y recorta las orillas. */
export const normalizar = (s: string) => s.replace(/[ \t\r\n]+/g, ' ').trim();

function textoDe(v: Valor): string {
  if ((v as Attr).value !== undefined && (v as Node).nodeType === 2) return (v as Attr).value;
  return (v as Node).textContent ?? '';
}

export interface Resultado {
  cadena: string;
  /** Elementos sin regla del SAT (por ejemplo, un complemento que Folio no conoce). */
  desconocidos: string[];
}

export function cadenaOriginal(doc: Document): Resultado {
  const desconocidos = new Set<string>();
  let out = '';

  const aplicar = (n: Node) => {
    if (n.nodeType === TEXTO || n.nodeType === CDATA) {
      // Regla integrada de XSLT: un texto sin plantilla se copia tal cual.
      out += (n as CharacterData).data;
      return;
    }
    if (n.nodeType !== ELEMENTO) return;
    const e = n as Element;
    const plantilla = PLANTILLAS[`${e.namespaceURI}|${e.localName}`];
    if (!plantilla) {
      // Regla integrada de XSLT: sin plantilla, se procesan sus hijos.
      desconocidos.add(`${e.prefix ? `${e.prefix}:` : ''}${e.localName}`);
      for (const c of hijos(e)) aplicar(c);
      return;
    }
    correr(plantilla, e);
  };

  const correr = (pasos: Regla[], ctx: Node) => {
    for (const p of pasos) {
      switch (p.t) {
        case 'texto':
          out += p.v;
          break;
        case 'req': {
          const [v] = evaluar(ctx, p.ruta);
          out += `|${v ? normalizar(textoDe(v)) : ''}`;
          break;
        }
        case 'opc': {
          const [v] = evaluar(ctx, p.ruta);
          if (v) out += `|${normalizar(textoDe(v))}`;
          break;
        }
        case 'aplicar':
          if (p.ruta.pasos.length === 0 && !p.ruta.absoluta) aplicar(ctx);
          else for (const n of evaluar(ctx, p.ruta)) aplicar(n as Node);
          break;
        case 'cada':
          for (const n of evaluar(ctx, p.ruta)) correr(p.cuerpo, n as Node);
          break;
        case 'si': {
          const vals = evaluar(ctx, p.ruta);
          const ok = p.igual === undefined ? vals.length > 0 : vals.some((v) => textoDe(v) === p.igual);
          if (ok) correr(p.cuerpo, ctx);
          break;
        }
      }
    }
  };

  const raiz = doc.documentElement;
  out += '|';
  if (raiz && raiz.namespaceURI === CFDI4 && raiz.localName === 'Comprobante') aplicar(raiz);
  out += '||';
  return { cadena: out, desconocidos: [...desconocidos] };
}
