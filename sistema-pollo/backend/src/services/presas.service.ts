import { RowDataPacket } from 'mysql2';
import { Conexion, consultar, enTransaccion } from '../config/database';
import { ConflictError, NotFoundError } from '../utils/errors';
import logger from '../utils/logger';

export interface Presa { id_presas: number; nombre: string; stock: number }

/** Presas de gallina con lo que queda de cada una. */
export const listarPresas = async (): Promise<Presa[]> =>
  (await consultar<Presa>('SELECT id_presas, nombre, stock FROM presas ORDER BY orden, nombre'))
    .map((p) => ({ ...p, stock: Number(p.stock) }));

/**
 * Descuenta presas dentro de la transacción del pedido.
 * Si alguna no alcanza, lanza un error y el pedido completo no se guarda.
 */
export const descontar = async (conn: Conexion, consumo: Map<number, number>) => {
  // Orden fijo de ids: dos pedidos simultáneos bloquean las filas en el mismo orden
  for (const [presaId, cantidad] of [...consumo].sort((a, b) => a[0] - b[0])) {
    const [f] = await conn.query<RowDataPacket[]>('SELECT nombre, stock FROM presas WHERE id_presas = ? FOR UPDATE', [presaId]);
    if (!f[0]) continue; // presa borrada: no bloquea la venta
    const stock = Number(f[0].stock);
    if (stock < cantidad) {
      throw new ConflictError(
        stock === 0
          ? `Ya no hay ${f[0].nombre}: avisa al cajero para que llene las presas`
          : `Sólo queda${stock === 1 ? '' : 'n'} ${stock} de ${f[0].nombre} y el pedido necesita ${cantidad}`
      );
    }
    await conn.query('UPDATE presas SET stock = stock - ? WHERE id_presas = ?', [cantidad, presaId]);
  }
};

/** Devuelve al stock las presas de los ítems indicados (al anular un plato o el pedido). */
export const devolverDeItems = async (conn: Conexion, itemIds: number[]) => {
  if (!itemIds.length) return;
  const [filas] = await conn.query<RowDataPacket[]>(
    `SELECT o.presaId, SUM(d.cantidad) AS cantidad
       FROM detalle_pedido_opciones o
       JOIN detalle_pedidos d ON d.id_detalle_pedidos = o.detallePedidoId
      WHERE o.presaId IS NOT NULL AND d.id_detalle_pedidos IN (${itemIds.map(() => '?').join(',')})
      GROUP BY o.presaId ORDER BY o.presaId`,
    itemIds
  );
  for (const f of filas) {
    await conn.query('UPDATE presas SET stock = stock + ? WHERE id_presas = ?', [Number(f.cantidad), f.presaId]);
  }
};

/** El cajero suma presas (llegaron más) o corrige el conteo exacto. */
export const actualizarStock = async (cambios: { id_presas: number; agregar?: number; stock?: number }[], usuarioId: number) => {
  await enTransaccion(async (conn) => {
    for (const c of cambios) {
      const [f] = await conn.query<RowDataPacket[]>('SELECT nombre, stock FROM presas WHERE id_presas = ? FOR UPDATE', [c.id_presas]);
      if (!f[0]) throw new NotFoundError('Presa no encontrada');
      const nuevo = c.stock !== undefined ? c.stock : Number(f[0].stock) + (c.agregar ?? 0);
      await conn.query('UPDATE presas SET stock = ? WHERE id_presas = ?', [nuevo, c.id_presas]);
      logger.info(`Presas: ${f[0].nombre} ${f[0].stock} → ${nuevo} (usuario ${usuarioId})`);
    }
  });
  return listarPresas();
};
