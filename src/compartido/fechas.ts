/** Formatos de fecha en español, sin depender de la zona horaria del servidor. */

/** Convierte «2026-11-11» en «11/11/2026». Devuelve el texto tal cual si no es una fecha. */
export function formatearFecha(fecha: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!partes) return fecha;
  return `${partes[3]}/${partes[2]}/${partes[1]}`;
}

const FECHA_LARGA = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Convierte «2010-01-01» en «1 de enero de 2010». Devuelve el texto tal cual si no es una fecha. */
/** «mar 2014»: para plazos de años. */
export function formatearMes(fecha: string): string {
  return new Date(`${fecha.slice(0, 7)}-15T12:00:00Z`)
    .toLocaleDateString('es-ES', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .replace('.', '');
}

export function formatearFechaLarga(fecha: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
  const momento = new Date(`${fecha}T00:00:00Z`);
  return Number.isNaN(momento.getTime()) ? fecha : FECHA_LARGA.format(momento);
}

/** Los días que van de una fecha a otra («AAAA-MM-DD»). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 864e5);
}

/** Convierte una fecha ISO con hora en «11/11/2026, 16:30» (hora local del dispositivo). */
export function formatearFechaHora(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(fecha);
}

/** Hora local en formato «16:30». */
export function formatearHora(fecha: Date): string {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' }).format(fecha);
}
