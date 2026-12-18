import { Response } from 'express';
import { consultar, ejecutar } from '../config/database';
import { env } from '../config/env';
import { aEscPos, Documento } from '../printing/documento';
import { NotFoundError } from '../utils/errors';
import logger from '../utils/logger';

/**
 * ESTACIÓN DE IMPRESIÓN (PRINTER_MODE=navegador)
 *
 * El servidor está en la nube y las impresoras Bluetooth en el local. Una página del sistema
 * (/impresion) queda abierta en Chrome en una PC del local, emparejada con las impresoras:
 *   1. La página abre una conexión permanente (Server-Sent Events) con el servidor.
 *   2. Cuando se encola un ticket, el servidor avisa al instante por esa conexión.
 *   3. La página pide los pendientes (ya convertidos a ESC/POS), los imprime por Web Serial
 *      en el puerto COM del área y reporta el resultado.
 * La cola sigue siendo la tabla `impresiones`: si la PC se apaga o pierde internet, nada se pierde.
 */

const clientes = new Set<Response>();

/** Tickets entregados a una estación y aún sin resultado: no se vuelven a entregar por un rato. */
const entregadas = new Map<number, number>();
const RESERVA_MS = 60_000;

/** Tickets más antiguos que esto no se imprimen solos (evita imprimir una cola vieja al conectar). */
const ANTIGUEDAD_MAX_HORAS = 12;

export const suscribir = (res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    // no-transform: que compression() no la retenga · X-Accel-Buffering: que Nginx tampoco
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write('event: listo\ndata: {}\n\n');
  clientes.add(res);
  logger.info('Estación de impresión conectada', { estaciones: clientes.size });

  // Comentario periódico: mantiene viva la conexión a través de proxies y routers
  const latido = setInterval(() => res.write(': ping\n\n'), 25_000);
  res.on('close', () => {
    clearInterval(latido);
    clientes.delete(res);
    logger.info('Estación de impresión desconectada', { estaciones: clientes.size });
  });
};

/** Avisa a las estaciones conectadas que hay tickets por imprimir. */
export const avisar = () => {
  for (const c of clientes) c.write('event: pendiente\ndata: {}\n\n');
};

export const estacionesConectadas = () => clientes.size;

interface FilaPendiente {
  id_impresiones: number;
  pedidoId: number | null;
  areaId: number;
  area: string;
  tipo: string;
  ronda: number | null;
  intentos: number;
  contenido: string;
}

/**
 * Tickets listos para imprimir, con los bytes ESC/POS en base64.
 *
 * `areas`: las áreas que ESTA estación sabe imprimir (ids o nombres). Sólo se le entregan esas,
 * para que un equipo sin impresoras (p. ej. un celular que abrió /impresion) no "robe" tickets,
 * los rechace y gaste sus reintentos. Lista vacía → nada. Sin indicar → todas (agentes antiguos).
 */
export const pendientes = async (areas?: string[]) => {
  if (areas && !areas.length) return [];
  const ahora = Date.now();
  for (const [id, desde] of entregadas) if (ahora - desde > RESERVA_MS) entregadas.delete(id);

  const ids = (areas ?? []).filter((a) => /^\d+$/.test(a)).map(Number);
  const nombres = (areas ?? []).filter((a) => !/^\d+$/.test(a)).map((a) => a.toUpperCase());
  const filtroArea = areas
    ? `AND (a.id_areas IN (${ids.length ? ids.map(() => '?').join(',') : 'NULL'})
            OR UPPER(a.nombre) IN (${nombres.length ? nombres.map(() => '?').join(',') : 'NULL'}))`
    : '';

  const filas = await consultar<FilaPendiente>(
    `SELECT i.id_impresiones, i.pedidoId, i.areaId, a.nombre AS area, i.tipo, i.ronda, i.intentos, i.contenido
       FROM impresiones i JOIN areas a ON a.id_areas = i.areaId
      WHERE i.creadoEn >= NOW() - INTERVAL ? HOUR
        AND (i.estado = 'PENDIENTE'
             OR (i.estado = 'ERROR' AND i.intentos < ? AND i.actualizadoEn <= NOW() - INTERVAL ? SECOND))
        ${filtroArea}
      ORDER BY i.id_impresiones
      LIMIT 30`,
    [ANTIGUEDAD_MAX_HORAS, env.impresion.maxIntentos, env.impresion.esperaReintentoSeg, ...ids, ...nombres]
  );

  return filas
    .filter((f) => !entregadas.has(f.id_impresiones))
    .map((f) => {
      entregadas.set(f.id_impresiones, ahora);
      const { contenido, ...resto } = f;
      // Sin corte de papel: las impresoras Bluetooth portátiles de 58 mm no tienen cortador
      return { ...resto, datos: aEscPos(JSON.parse(contenido) as Documento, env.impresion.anchoCaracteres, false).toString('base64') };
    });
};

/** La estación informa si el ticket salió o no. */
export const registrarResultado = async (id: number, ok: boolean, error?: string) => {
  entregadas.delete(id);
  const res = ok
    ? await ejecutar(
        `UPDATE impresiones i
            SET i.estado = 'IMPRESA', i.intentos = i.intentos + 1, i.error = NULL,
                i.impresoraId = (SELECT p.id_impresoras FROM impresoras p
                                  WHERE p.areaId = i.areaId AND p.activa = 1 ORDER BY p.id_impresoras LIMIT 1)
          WHERE i.id_impresiones = ?`,
        [id]
      )
    : await ejecutar(
        "UPDATE impresiones SET estado = 'ERROR', intentos = intentos + 1, error = ? WHERE id_impresiones = ?",
        [(error || 'Error en la estación de impresión').slice(0, 250), id]
      );
  if (!res.affectedRows) throw new NotFoundError('Impresión no encontrada');
  if (!ok) logger.warn('Fallo de impresión en la estación', { id, error });
};

/** Áreas activas, para que la estación asigne un puerto COM a cada una. */
export const areas = () =>
  consultar<{ id_areas: number; nombre: string }>('SELECT id_areas, nombre FROM areas WHERE activo = 1 ORDER BY id_areas');
