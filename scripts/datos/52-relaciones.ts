/**
 * Cómo se llevaban los países en 2010 (tarea f58-t1): lo que votaban en las Naciones Unidas (de la base Gravity de CEPII, que
 * toma el desacuerdo entre cada par de países de Bailey, Strezhnev y Voeten), las alianzas, las amistades y los conflictos
 * (tabla manual; regla 7 de CLAUDE.md).
 *
 * Entradas: la base de CEPII (se descarga: 200 MB; o en CEPII_ZIP), scripts/datos/manual/relaciones.json y
 *           public/data/paises-2010.json
 * Salidas:  src/sim/config/relaciones-2010.json
 * Uso:      node scripts/datos/52-relaciones.ts
 * Requiere: la orden «unzip» del sistema.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { descargar, escribirJsonCompacto, leerJson } from './lib/comun.ts';

const URL_CEPII = 'https://www.cepii.fr/DATA_DOWNLOAD/gravity/data/Gravity_csv_V202211.zip';
const CSV = 'Gravity_V202211.csv';
type PorMotivo = Record<string, Record<string, string>>;
const manual = leerJson<{
  libertades: Record<string, string>;
  grupos: Record<string, [number, string]>;
  amistades: PorMotivo;
  conflictos: PorMotivo;
}>('scripts/datos/manual/relaciones.json');
const { paises } = leerJson<{
  paises: Record<string, { jugable: boolean; soberano?: string; region: string }>;
}>('public/data/paises-2010.json');
const IDS = Object.keys(paises).filter((id) => paises[id]!.jugable);

// ── Lo que se votaba en las Naciones Unidas: con quien menos coincidía cada país (Estados Unidos) se mide a los demás. ──
const votos: Record<string, number> = {};
const temporal = mkdtempSync(join(tmpdir(), 'cepii-'));
try {
  let zip = process.env.CEPII_ZIP;
  if (!zip) {
    zip = join(temporal, 'gravity.zip');
    const r = await descargar(URL_CEPII, { intentos: 3 });
    writeFileSync(zip, new Uint8Array(await r.arrayBuffer()));
  }
  let campos: string[] = [];
  for await (const linea of createInterface({ input: spawn('unzip', ['-p', zip, CSV]).stdout })) {
    const v = linea.replaceAll('"', '').split(',');
    if (!campos.length) {
      campos = v;
      continue;
    }
    if (v[0] !== '2010') continue;
    const dato = (campo: string): string => v[campos.indexOf(campo)] ?? '';
    const [de, a, n] = [dato('iso3_o'), dato('iso3_d'), Number(dato('diplo_disagreement') || NaN)];
    if (de === 'USA' && IDS.includes(a) && Number.isFinite(n)) votos[a] = Math.round(n * 100) / 100;
  }
} finally {
  rmSync(temporal, { recursive: true, force: true });
}
votos.USA = 0;
// Quien no vota: como el país del que depende o, si no, como la mitad de su región.
const deLaRegion = (region: string): number => {
  const suyos = IDS.filter((id) => paises[id]!.region === region && id in votos)
    .map((id) => votos[id]!)
    .sort((a, b) => a - b);
  return suyos[Math.floor(suyos.length / 2)]!;
};
for (const id of IDS)
  votos[id] ??= votos[paises[id]!.soberano ?? ''] ?? deLaRegion(paises[id]!.region);

// ── Las tablas ──
const lista = (texto: string): string[] => texto.split(' ').filter(Boolean);
function comprobar(id: string, donde: string): void {
  if (!paises[id]) throw new Error(`No existe el país ${id} (${donde}).`);
}
const libertades: Record<string, number> = {};
for (const [nota, ids] of Object.entries(manual.libertades)) {
  for (const id of lista(ids)) {
    comprobar(id, 'libertades');
    if (id in libertades) throw new Error(`${id} tiene dos notas de libertades.`);
    libertades[id] = Number(nota);
  }
}
for (const id of IDS)
  if (!(id in libertades)) throw new Error(`Falta la nota de libertades de ${id}.`);

/** «A B»: [[motivo, puntos]…]. */
const pares: Record<string, [string, number][]> = {};
for (const [signo, tabla] of [
  [1, manual.amistades],
  [-1, manual.conflictos],
] as const) {
  for (const [motivo, porPais] of Object.entries(tabla)) {
    for (const [de, texto] of Object.entries(porPais)) {
      const partes = lista(texto);
      for (let i = 0; i < partes.length; i += 2) {
        const [a, puntos] = [partes[i]!, Number(partes[i + 1])];
        if (a === 'VAT') continue;
        comprobar(de, motivo);
        comprobar(a, motivo);
        if (!(puntos * signo > 0)) throw new Error(`Puntos mal puestos: ${de} ${a} ${puntos}.`);
        (pares[[de, a].sort().join(' ')] ??= []).push([motivo, puntos]);
      }
    }
  }
}
for (const [grupo, [, ids]] of Object.entries(manual.grupos))
  for (const id of lista(ids)) comprobar(id, grupo);

escribirJsonCompacto(
  'src/sim/config/relaciones-2010.json',
  {
    $comentario:
      'Generado por scripts/datos/52-relaciones.ts: cómo se llevaban los países en 2010. «votos»: en qué se distinguían de Estados Unidos al votar en las Naciones Unidas (cuanto más cerca dos países, más coincidían). «libertades»: de 0 a 100. «grupos»: los puntos que une cada alianza y quién estaba. «pares»: amistades y conflictos entre dos países, con el motivo.',
    votos: Object.fromEntries(IDS.map((id) => [id, votos[id]!])),
    libertades: Object.fromEntries(IDS.map((id) => [id, libertades[id]!])),
    grupos: manual.grupos,
    pares: Object.fromEntries(Object.entries(pares).sort(([a], [b]) => a.localeCompare(b))),
  },
  2,
);
