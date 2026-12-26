/** Cómo se cuentan las huelgas del país del jugador (Fase 38). */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { AlcanceHuelga } from '../sim/huelgas';
import { porCiento } from './gobierno-piezas';

const h = 'juego.huelgas';

/** «Huelga general», «Huelga de transportes»… */
export const nombreDeHuelga = (alcance: AlcanceHuelga): string => t(`${h}.alcances.${alcance}`);

/** El titular de una huelga convocada, hecha o desconvocada; null si no es del jugador. */
export function titularDeHuelga({ tipo, huelga }: Acontecimiento, pais: string): string | null {
  if (!huelga) return null;
  const como = tipo === 'huelga' ? 'hecha' : tipo === 'huelgaConvocada' ? 'convocada' : 'no';
  return t(`${h}.titulares.${como}`, { huelga: nombreDeHuelga(huelga.alcance), pais });
}

/** Lo que ha pasado, con palabras. */
export function lineasDeHuelga({ tipo, huelga }: Acontecimiento): string[] {
  if (!huelga) return [];
  const motivo = t(`${h}.motivos.${huelga.motivo}`);
  if (tipo === 'huelgaConvocada') {
    return [
      motivo,
      t(`${h}.textos.convocada`, { fecha: huelga.dia ? formatearFechaLarga(huelga.dia) : '' }),
    ];
  }
  if (tipo === 'huelgaDesconvocada') {
    const como = huelga.como === 'prohibida' ? 'noPermitida' : (huelga.como ?? 'cede');
    return [t(`${h}.textos.${como}`)];
  }
  return [
    motivo,
    t(`${h}.textos.hecha`, { apoyo: porCiento(huelga.apoyo), para: porCiento(huelga.para) }),
    ...(huelga.anulados ? [t(`${h}.textos.anulados`)] : []),
    ...(huelga.prohibida ? [t(`${h}.textos.prohibida`)] : []),
  ];
}
