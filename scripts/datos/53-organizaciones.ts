/**
 * Los países independientes y todos los del mundo, para saber quién estaba en las organizaciones de las que son casi todos: la ONU,
 * el FMI y la OMC (tarea f61-t1). Los miembros de las demás están en src/sim/config/organizaciones.json.
 *
 * Entrada: public/data/paises-2010.json
 * Salida:  src/sim/config/organizaciones-paises.json
 * Uso:     node scripts/datos/53-organizaciones.ts
 */
import { writeFileSync } from 'node:fs';
import { leerJson } from './lib/comun.ts';

const { paises } = leerJson<{ paises: Record<string, { tipo: string }> }>(
  'public/data/paises-2010.json',
);
const ids = Object.keys(paises).sort();
writeFileSync(
  'src/sim/config/organizaciones-paises.json',
  `${JSON.stringify(
    {
      $comentario:
        'Los países independientes («paises») y todos los del mundo («todos»), de public/data/paises-2010.json: lo escribe scripts/datos/53-organizaciones.ts.',
      paises: ids.filter((id) => paises[id]!.tipo === 'pais').join(' '),
      todos: ids.join(' '),
    },
    null,
    2,
  )}\n`,
);
