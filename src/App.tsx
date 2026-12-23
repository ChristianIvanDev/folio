import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Factura } from './core/cfdi';
import { leerArchivos, type Entrada } from './core/archivos';
import { revisarLote, type Fallida } from './core/lote';
import { resumir, rfcProbable } from './core/resumen';
import { libro } from './core/libro';
import { xlsx, csv } from './core/exportar';
import { descargar, plural } from './formato';
import { Cargar } from './components/Cargar';
import { Resumen } from './components/Resumen';
import { Lista } from './components/Lista';
import { Detalle } from './components/Detalle';
import { Revision } from './components/Revision';
import { Aviso, abrirDescargo } from './components/Aviso';

type Vista = 'resumen' | 'facturas' | 'revision';

export function App() {
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [fallidas, setFallidas] = useState<Fallida[]>([]);
  const [ignorados, setIgnorados] = useState<string[]>([]);
  const [rfc, setRfc] = useState('');
  const [avance, setAvance] = useState<{ hechas: number; total: number } | null>(null);
  const [vista, setVista] = useState<Vista>('resumen');
  const [abierta, setAbierta] = useState<Factura | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [sinEjemplos, setSinEjemplos] = useState(false);

  const procesar = useCallback(async (entradas: Entrada[], extra: string[] = []) => {
    if (entradas.length === 0 && extra.length === 0) return;
    setAvance({ hechas: 0, total: entradas.length });
    const r = await revisarLote(entradas, new DOMParser(), (hechas, total) => setAvance({ hechas, total }));
    setFacturas((prev) => {
      const todas = [...prev, ...r.facturas].sort((a, b) => (a.timbre?.fecha || a.fecha).localeCompare(b.timbre?.fecha || b.fecha));
      setRfc((actual) => actual || rfcProbable(todas));
      return todas;
    });
    setFallidas((prev) => [...prev, ...r.fallidas]);
    setIgnorados((prev) => [...prev, ...extra]);
    setAvance(null);
  }, []);

  const cargarArchivos = useCallback(async (lista: File[]) => {
    const { entradas, ignorados: ign } = await leerArchivos(lista);
    await procesar(entradas, ign);
  }, [procesar]);

  const cargarEjemplos = useCallback(async () => {
    const base = import.meta.env.BASE_URL;
    const pedir = async (n: string) => {
      const r = await fetch(`${base}ejemplos/${encodeURIComponent(n)}`);
      if (!r.ok) throw new Error(`${n}: ${r.status}`);
      return r;
    };
    let entradas: Entrada[];
    setSinEjemplos(false);
    try {
      const nombres: string[] = await (await pedir('indice.json')).json();
      entradas = await Promise.all(nombres.map(async (n) => ({ nombre: n, texto: await (await pedir(n)).text() })));
    } catch {
      setSinEjemplos(true);
      return;
    }
    await procesar(entradas);
  }, [procesar]);

  // Soltar archivos en cualquier parte de la página
  useEffect(() => {
    const sobre = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setArrastrando(true);
    };
    const fuera = (e: DragEvent) => { if (!e.relatedTarget) setArrastrando(false); };
    const soltar = (e: DragEvent) => {
      e.preventDefault();
      setArrastrando(false);
      if (e.dataTransfer?.files.length) void cargarArchivos([...e.dataTransfer.files]);
    };
    window.addEventListener('dragover', sobre);
    window.addEventListener('dragleave', fuera);
    window.addEventListener('drop', soltar);
    return () => {
      window.removeEventListener('dragover', sobre);
      window.removeEventListener('dragleave', fuera);
      window.removeEventListener('drop', soltar);
    };
  }, [cargarArchivos]);

  const resumen = useMemo(() => resumir(facturas, rfc), [facturas, rfc]);
  const rfcs = useMemo(() => {
    const m = new Map<string, { nombre: string; n: number }>();
    for (const f of facturas) {
      for (const p of [f.emisor, f.receptor]) {
        const x = m.get(p.rfc) ?? { nombre: p.nombre, n: 0 };
        x.n += 1;
        m.set(p.rfc, x);
      }
    }
    return [...m].sort((a, b) => b[1].n - a[1].n).slice(0, 30);
  }, [facturas]);

  const problemas = facturas.filter((f) => f.hallazgos.length > 0).length + fallidas.length + ignorados.length;

  const exportarExcel = () => descargar(`folio-${rfc || 'facturas'}.xlsx`, xlsx(libro(facturas, resumen)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const exportarCsv = () => descargar(`folio-${rfc || 'facturas'}.csv`, csv(libro(facturas, resumen)[1]), 'text/csv;charset=utf-8');
  const reiniciar = () => {
    setFacturas([]); setFallidas([]); setIgnorados([]); setRfc(''); setVista('resumen'); setAbierta(null);
  };

  const vacio = facturas.length === 0 && fallidas.length === 0;

  return (
    <div className="app">
      <header className="cabecera">
        <a className="marca" href="./" onClick={(e) => { e.preventDefault(); reiniciar(); }}>
          <img className="marca__logo" src="favicon.svg" alt="" width="34" height="34" />
          <span>Folio</span>
        </a>
        {!vacio && (
          <div className="cabecera__acciones">
            <label className="boton">
              Agregar facturas
              <input type="file" multiple accept=".xml,.zip" hidden onChange={(e) => { if (e.target.files) void cargarArchivos([...e.target.files]); e.target.value = ''; }} />
            </label>
            <button type="button" className="boton" onClick={exportarCsv}>CSV</button>
            <button type="button" className="boton boton--principal" onClick={exportarExcel}>Exportar a Excel</button>
            <button type="button" className="boton boton--quieto" onClick={reiniciar}>Empezar de nuevo</button>
          </div>
        )}
      </header>

      {avance && (
        <div className="avance" role="status">
          Revisando {plural(avance.total, 'factura', 'facturas')}… {avance.hechas} de {avance.total}
          <progress max={avance.total} value={avance.hechas} />
        </div>
      )}

      {vacio && !avance ? (
        <Cargar alElegir={cargarArchivos} alEjemplos={cargarEjemplos} sinEjemplos={sinEjemplos} />
      ) : !vacio ? (
        <main className="contenido">
          <div className="contexto">
            <label className="rfc">
              <span>Facturas de</span>
              <select value={rfc} onChange={(e) => setRfc(e.target.value)}>
                {rfcs.map(([r, x]) => <option key={r} value={r}>{r} · {x.nombre}</option>)}
              </select>
            </label>
            <p className="contexto__nota">Folio eligió el RFC que más aparece; cámbialo si tus facturas son de otro.</p>
          </div>
          <nav className="pestanas" aria-label="Secciones">
            {([['resumen', 'Resumen'], ['facturas', `Facturas (${facturas.length})`], ['revision', `Revisión (${problemas})`]] as const).map(([id, t]) => (
              <button key={id} type="button" className="pestana" aria-current={vista === id ? 'page' : undefined} onClick={() => setVista(id)}>{t}</button>
            ))}
          </nav>
          {vista === 'resumen' && <Resumen r={resumen} facturas={facturas} alAbrir={setAbierta} alVerRevision={() => setVista('revision')} />}
          {vista === 'facturas' && <Lista facturas={facturas} rfc={rfc} alAbrir={setAbierta} />}
          {vista === 'revision' && <Revision facturas={facturas} fallidas={fallidas} ignorados={ignorados} duplicadas={resumen.duplicadas} alAbrir={setAbierta} />}
        </main>
      ) : null}

      {abierta && <Detalle f={abierta} rfc={rfc} alCerrar={() => setAbierta(null)} />}
      <Aviso
        clave="folio:descargo:v1"
        nombre="Folio"
        fuenteOficial="el SAT (el verificador de CFDI y tu buzón tributario), tu contador o el emisor de la factura"
        especificos={[
          <><strong>Un sello válido no significa que la factura esté vigente.</strong> Folio no consulta al SAT: no sabe si una factura fue cancelada ni comprueba el sello del SAT del timbre.</>,
          <><strong>El resumen no es tu declaración.</strong> Los totales dependen de las facturas que cargues y de cómo las clasifica Folio; puede faltar o sobrar información.</>,
        ]}
      />
      {arrastrando && <div className="soltar" aria-hidden="true"><p>Suelta aquí tus XML o ZIP</p></div>}

      <footer className="pie">
        <p>Folio revisa tus facturas en este navegador: no se suben a ningún servidor y siguen aquí solo mientras la página esté abierta.</p>
        <p>No consulta al SAT, así que no sabe si una factura fue cancelada. Los resultados pueden tener errores: <button type="button" className="enlace-descargo" onClick={abrirDescargo}>descargo de responsabilidad</button>. <a href="https://github.com/ChristianIvanDev/folio" rel="noopener" target="_blank">Código en GitHub</a></p>
      </footer>
    </div>
  );
}
