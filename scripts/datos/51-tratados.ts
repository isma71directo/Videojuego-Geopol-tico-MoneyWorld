/**
 * Los tratados de comercio que había en 2010 (Fase 57): entre qué países no se pagan aranceles, quién está en la Unión
 * Europea, quién no está en la Organización Mundial del Comercio y qué territorios dependen de otro país. De la base Gravity de CEPII (regla 7 de CLAUDE.md).
 *
 * Entradas: la base de CEPII (se descarga: 200 MB; o en CEPII_ZIP) y public/data/paises-2010.json
 * Salidas:  src/sim/config/tratados-2010.json
 * Uso:      node scripts/datos/51-tratados.ts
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
const { paises } = leerJson<{ paises: Record<string, { tipo: string; soberano?: string }> }>(
  'public/data/paises-2010.json',
);
const IDS = Object.keys(paises);

const temporal = mkdtempSync(join(tmpdir(), 'cepii-'));
const pares = new Set<string>();
const ue = new Set<string>();
const omc = new Set<string>();
try {
  let zip = process.env.CEPII_ZIP;
  if (!zip) {
    zip = join(temporal, 'gravity.zip');
    const r = await descargar(URL_CEPII, { intentos: 3 });
    writeFileSync(zip, new Uint8Array(await r.arrayBuffer()));
  }
  const lineas = createInterface({ input: spawn('unzip', ['-p', zip, CSV]).stdout });
  let campos: string[] = [];
  for await (const linea of lineas) {
    if (!campos.length) {
      campos = linea.replaceAll('"', '').split(',');
      continue;
    }
    if (!linea.startsWith('2010,')) continue;
    const v = linea.replaceAll('"', '').split(',');
    const dato = (campo: string): string => v[campos.indexOf(campo)] ?? '';
    const [de, a] = [dato('iso3_o'), dato('iso3_d')];
    if (!paises[de] || !paises[a]) continue;
    if (dato('eu_o') === '1') ue.add(de);
    if (dato('wto_o') === '1') omc.add(de);
    if (de !== a && dato('fta_wto') === '1') pares.add([de, a].sort().join(' '));
  }
} finally {
  rmSync(temporal, { recursive: true, force: true });
}
if (ue.size !== 27) throw new Error(`Salen ${ue.size} países en la Unión Europea.`);

// Lo que la Unión tiene con otro país vale para todos los suyos: se guarda una vez.
const con: Record<string, string[]> = {};
const miembros = [...ue].sort();
const deLaUnion = IDS.filter(
  (id) => !ue.has(id) && miembros.filter((m) => pares.has([m, id].sort().join(' '))).length > 13,
).sort();
con.UE = deLaUnion;
for (const par of [...pares].sort()) {
  const [a, b] = par.split(' ') as [string, string];
  if ((ue.has(a) && (ue.has(b) || deLaUnion.includes(b))) || (ue.has(b) && deLaUnion.includes(a)))
    continue;
  (con[a] ??= []).push(b);
}
escribirJsonCompacto(
  'src/sim/config/tratados-2010.json',
  {
    $comentario:
      'Generado por scripts/datos/51-tratados.ts: entre qué países no se pagaban aranceles en 2010 («con»: cada par, una vez; los de la Unión Europea, juntos), quién estaba en la Unión, quién no estaba en la Organización Mundial del Comercio y qué territorios dependen de otro país (no deciden su política comercial, y entre ellos no pagan).',
    ue: miembros.join(' '),
    fueraDeLaOmc: IDS.filter((id) => !omc.has(id))
      .sort()
      .join(' '),
    dependen: Object.fromEntries(
      IDS.filter((id) => paises[id]!.soberano)
        .sort()
        .map((id) => [id, paises[id]!.soberano]),
    ),
    con: Object.fromEntries(Object.entries(con).map(([id, lista]) => [id, lista.join(' ')])),
  },
  2,
);
console.log(
  `${pares.size} pares; con la Unión: ${deLaUnion.length}; fuera de la OMC: ${IDS.length - omc.size}`,
);
