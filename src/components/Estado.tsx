import type { Factura } from '../core/cfdi';

export type Semaforo = 'bien' | 'aviso' | 'error';

export function semaforo(f: Factura): Semaforo {
  if (f.sello === 'invalido' || f.hallazgos.some((h) => h.nivel === 'error')) return 'error';
  if (f.hallazgos.length) return 'aviso';
  return 'bien';
}

const TEXTO: Record<Semaforo, string> = { bien: 'Sin problemas', aviso: 'Con avisos', error: 'Con errores' };
const ICONO: Record<Semaforo, string> = { bien: '✓', aviso: '!', error: '✕' };

export function Estado({ f, compacto = false }: { f: Factura; compacto?: boolean }) {
  const s = semaforo(f);
  return (
    <span className={`estado estado--${s}`} title={compacto ? TEXTO[s] : undefined}>
      <span className="estado__icono" aria-hidden="true">{ICONO[s]}</span>
      <span className={compacto ? 'oculto' : undefined}>{TEXTO[s]}</span>
    </span>
  );
}

const SELLO = { valido: 'Sello válido', invalido: 'El sello no coincide', 'sin-verificar': 'Sello sin verificar' } as const;
export function Sello({ f }: { f: Factura }) {
  return <span className={`sello sello--${f.sello}`}>{SELLO[f.sello]}</span>;
}
