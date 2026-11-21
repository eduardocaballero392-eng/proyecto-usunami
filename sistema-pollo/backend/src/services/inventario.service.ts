import { consultar, consultarUno, ejecutar } from '../config/database';
import { aNumero } from '../utils/dinero';
import { NotFoundError } from '../utils/errors';
import { hoyLima, sumarDias } from '../utils/fechas';

/** Devuelve el inventario completo con ventas del día calculadas en tiempo real. */
export const listarInventario = async () => {
  const hoy  = hoyLima();
  const ini  = `${hoy} 00:00:00`;
  const fin  = `${sumarDias(hoy, 1)} 00:00:00`;

  const filas = await consultar<{
    id_inventario: number;
    productoId: number;
    nombre: string;
    stockInicial: number;
    stockActual: number;
    unidad: string;
    actualizadoEn: string;
    vendidoHoy: string;
  }>(
    `SELECT
       inv.id_inventario,
       inv.productoId,
       p.nombre,
       inv.stockInicial,
       inv.stockActual,
       inv.unidad,
       inv.actualizadoEn,
       COALESCE(
         (SELECT SUM(d.cantidad)
            FROM detalle_pedidos d
            JOIN pedidos pe ON pe.id_pedidos = d.pedidoId
           WHERE d.productoId = inv.productoId
             AND d.anulado = 0
             AND pe.estado IN ('ABIERTO','PAGADO')
             AND pe.creadoEn >= ? AND pe.creadoEn < ?
         ), 0
       ) AS vendidoHoy
     FROM inventario inv
     JOIN productos p ON p.id_productos = inv.productoId
     ORDER BY p.nombre`,
    [ini, fin]
  );

  return filas.map((f) => ({
    id_inventario: f.id_inventario,
    productoId: f.productoId,
    nombre: f.nombre,
    stockInicial: Number(f.stockInicial),
    stockActual: Number(f.stockActual),
    vendidoHoy: Number(f.vendidoHoy),
    stockDisponible: Math.max(0, Number(f.stockActual) - Number(f.vendidoHoy)),
    unidad: f.unidad,
    actualizadoEn: f.actualizadoEn,
  }));
};

/** Actualiza el stock inicial y actual de un producto (el admin lo ajusta manualmente). */
export const actualizarStock = async (id: number, stockInicial: number, stockActual: number, unidad?: string) => {
  const existe = await consultarUno('SELECT id_inventario FROM inventario WHERE id_inventario = ?', [id]);
  if (!existe) throw new NotFoundError('Producto no encontrado en inventario');

  await ejecutar(
    'UPDATE inventario SET stockInicial = ?, stockActual = ?, unidad = COALESCE(?, unidad) WHERE id_inventario = ?',
    [stockInicial, stockActual, unidad ?? null, id]
  );
  return { ok: true };
};

/** Agrega un producto al inventario si no existe todavía. */
export const agregarAlInventario = async (productoId: number, stockInicial: number, unidad = 'unidad') => {
  await ejecutar(
    `INSERT INTO inventario (productoId, stockInicial, stockActual, unidad)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       stockInicial = VALUES(stockInicial),
       stockActual  = VALUES(stockActual),
       unidad       = VALUES(unidad)`,
    [productoId, stockInicial, stockInicial, unidad]
  );
  return { ok: true };
};

/** Lista los productos de tipo Bebidas disponibles para agregar al inventario. */
export const productosBebidas = async () =>
  consultar<{ id_productos: number; nombre: string }>(
    `SELECT p.id_productos, p.nombre
       FROM productos p
       JOIN categorias c ON c.id_categorias = p.categoriaId
      WHERE c.nombre = 'Bebidas' AND p.activo = 1
      ORDER BY p.nombre`
  );
