import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { Conexion, consultar, consultarUno, enTransaccion } from '../config/database';
import { MetodoPago, UsuarioSesion } from '../types';
import { aCentimos, aNumero, deCentimos, formatear } from '../utils/dinero';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import * as impresion from './impresion.service';
import * as plantillas from '../printing/plantillas';
import logger from '../utils/logger';

export interface PagoSolicitud {
  metodo: MetodoPago;
  monto: number; // monto aplicado al pedido
  montoRecibido?: number; // sólo EFECTIVO: lo que entregó el cliente
}

const SERIE_BOLETA = 'B001';

// --- Turnos -------------------------------------------------------------------

const turnoAbierto = async (conn: Conexion | null, usuarioId: number) => {
  const sql = 'SELECT * FROM turnos_caja WHERE usuarioId = ? AND cierre IS NULL LIMIT 1';
  if (conn) {
    const [f] = await conn.query<RowDataPacket[]>(sql + ' FOR UPDATE', [usuarioId]);
    return f[0] ?? null;
  }
  return consultarUno(sql, [usuarioId]);
};

/** Totales por método de un turno. */
const totalesTurno = async (turnoId: number) => {
  const f = await consultarUno<{ efectivo: string; yape: string; plin: string; pedidos: number }>(
    `SELECT COALESCE(SUM(CASE WHEN metodo = 'EFECTIVO' THEN monto END), 0) AS efectivo,
            COALESCE(SUM(CASE WHEN metodo = 'YAPE' THEN monto END), 0) AS yape,
            COALESCE(SUM(CASE WHEN metodo = 'PLIN' THEN monto END), 0) AS plin,
            COUNT(DISTINCT pedidoId) AS pedidos
       FROM pagos WHERE turnoCajaId = ?`,
    [turnoId]
  );
  return {
    efectivo: aNumero(f?.efectivo),
    yape: aNumero(f?.yape),
    plin: aNumero(f?.plin),
    pedidos: Number(f?.pedidos ?? 0),
  };
};

/** RF-020 */
export const abrirTurno = async (usuario: UsuarioSesion, montoInicial: number) => {
  try {
    const { insertId } = await enTransaccion(async (conn) => {
      if (await turnoAbierto(conn, usuario.id)) throw new ConflictError('Ya tienes un turno abierto');
      const [res] = await conn.query<ResultSetHeader>(
        'INSERT INTO turnos_caja (usuarioId, montoInicial) VALUES (?, ?)',
        [usuario.id, aNumero(montoInicial)]
      );
      return res;
    });
    return obtenerTurno(insertId);
  } catch (e) {
    // El índice único (usuarioId, abierto) también lo impide ante peticiones simultáneas
    if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ConflictError('Ya tienes un turno abierto');
    throw e;
  }
};

export const obtenerTurno = async (id: number) => {
  const t = await consultarUno<RowDataPacket>(
    `SELECT t.*, u.nombre AS cajero FROM turnos_caja t JOIN usuarios u ON u.id_usuarios = t.usuarioId
      WHERE t.id_turnos_caja = ?`,
    [id]
  );
  if (!t) throw new NotFoundError('Turno no encontrado');
  const totales = await totalesTurno(id);
  const montoInicial = aNumero(t.montoInicial);
  return {
    id_turnos_caja: t.id_turnos_caja,
    usuarioId: t.usuarioId,
    cajero: t.cajero,
    apertura: t.apertura,
    cierre: t.cierre,
    montoInicial,
    montoFinal: t.montoFinal !== null ? aNumero(t.montoFinal) : null,
    montoEsperado: t.montoEsperado !== null ? aNumero(t.montoEsperado) : deCentimos(aCentimos(montoInicial) + aCentimos(totales.efectivo)),
    diferencia: t.diferencia !== null ? aNumero(t.diferencia) : null,
    ...totales,
    totalVentas: deCentimos(aCentimos(totales.efectivo) + aCentimos(totales.yape) + aCentimos(totales.plin)),
  };
};

export const turnoActual = async (usuario: UsuarioSesion) => {
  const t = await turnoAbierto(null, usuario.id);
  return t ? obtenerTurno(t.id_turnos_caja) : null;
};

/** RF-021: cierre con cuadre. Bloquea si quedan pedidos abiertos y nadie más tiene caja abierta. */
export const cerrarTurno = async (usuario: UsuarioSesion, montoFinal: number) => {
  const { turnoId, idImp } = await enTransaccion(async (conn) => {
    const turno = await turnoAbierto(conn, usuario.id);
    if (!turno) throw new ConflictError('No tienes un turno abierto');

    const [[abiertos], [otrasCajas]] = await Promise.all([
      conn.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM pedidos WHERE estado = 'ABIERTO'"),
      conn.query<RowDataPacket[]>(
        'SELECT COUNT(*) AS n FROM turnos_caja WHERE cierre IS NULL AND id_turnos_caja <> ?',
        [turno.id_turnos_caja]
      ),
    ]);
    if (Number(abiertos[0].n) > 0 && Number(otrasCajas[0].n) === 0) {
      throw new ConflictError(
        `Hay ${abiertos[0].n} pedido(s) sin cobrar. Cóbralos o anúlalos antes de cerrar la última caja.`
      );
    }

    const totales = await totalesTurno(turno.id_turnos_caja);
    const esperadoC = aCentimos(turno.montoInicial) + aCentimos(totales.efectivo);
    const finalC = aCentimos(montoFinal);
    await conn.query(
      'UPDATE turnos_caja SET cierre = NOW(), montoFinal = ?, montoEsperado = ?, diferencia = ? WHERE id_turnos_caja = ?',
      [deCentimos(finalC), deCentimos(esperadoC), deCentimos(finalC - esperadoC), turno.id_turnos_caja]
    );

    const [[t]] = await conn.query<RowDataPacket[]>(
      `SELECT t.*, u.nombre AS cajero FROM turnos_caja t JOIN usuarios u ON u.id_usuarios = t.usuarioId
        WHERE t.id_turnos_caja = ?`,
      [turno.id_turnos_caja]
    );
    const doc = plantillas.cierreCaja({
      id_turnos_caja: t.id_turnos_caja,
      cajero: t.cajero,
      apertura: t.apertura,
      cierre: t.cierre,
      montoInicial: aNumero(t.montoInicial),
      ...totales,
      montoEsperado: aNumero(t.montoEsperado),
      montoFinal: aNumero(t.montoFinal),
      diferencia: aNumero(t.diferencia),
    });
    const idImp = await impresion.encolar(conn, { pedidoId: null, areaId: await impresion.areaCaja(conn), tipo: 'CIERRE_CAJA', doc });
    return { turnoId: turno.id_turnos_caja as number, idImp };
  });
  impresion.procesarEnSegundoPlano([idImp]);
  return obtenerTurno(turnoId);
};

// --- Cobro ----------------------------------------------------------------------

/**
 * RF-022 / RF-023 / RF-024: cobro en una sola transacción.
 *   pedido FOR UPDATE → valida Σpagos = total → inserta pagos → numera boleta (serie FOR UPDATE)
 *   → marca PAGADO (libera mesas). No imprime: la boleta se imprime a pedido con imprimirBoleta().
 */
export const cobrar = async (pedidoId: number, pagos: PagoSolicitud[], usuario: UsuarioSesion) => {
  if (!pagos?.length) throw new ValidationError('Registra al menos un pago');

  const resultado = await enTransaccion(async (conn) => {
    const turno = await turnoAbierto(conn, usuario.id);
    if (!turno) throw new ConflictError('Abre tu turno de caja antes de cobrar');

    const [[pedido]] = await conn.query<RowDataPacket[]>('SELECT * FROM pedidos WHERE id_pedidos = ? FOR UPDATE', [pedidoId]);
    if (!pedido) throw new NotFoundError('Pedido no encontrado');
    if (pedido.estado !== 'ABIERTO') throw new ConflictError(`El pedido ya está ${String(pedido.estado).toLowerCase()}`);

    const totalC = aCentimos(pedido.total);
    if (totalC <= 0) throw new ValidationError('El pedido no tiene importe. Anúlalo en lugar de cobrarlo.');

    const pagosCalc = pagos.map((p) => {
      const montoC = aCentimos(p.monto);
      if (montoC <= 0) throw new ValidationError('Cada pago debe ser mayor a 0');
      let recibidoC: number | null = null;
      let vueltoC = 0;
      if (p.metodo === 'EFECTIVO') {
        recibidoC = aCentimos(p.montoRecibido ?? p.monto);
        if (recibidoC < montoC) throw new ValidationError('El efectivo recibido es menor al monto a pagar');
        vueltoC = recibidoC - montoC;
      }
      return { metodo: p.metodo, montoC, recibidoC, vueltoC };
    });

    const sumaC = pagosCalc.reduce((s, p) => s + p.montoC, 0);
    if (sumaC !== totalC) {
      throw new ValidationError(`Los pagos suman S/ ${formatear(deCentimos(sumaC))} pero el total es S/ ${formatear(deCentimos(totalC))}`);
    }

    for (const p of pagosCalc) {
      await conn.query(
        'INSERT INTO pagos (pedidoId, turnoCajaId, metodo, monto, montoRecibido, vuelto) VALUES (?, ?, ?, ?, ?, ?)',
        [pedidoId, turno.id_turnos_caja, p.metodo, deCentimos(p.montoC), p.recibidoC !== null ? deCentimos(p.recibidoC) : null, deCentimos(p.vueltoC)]
      );
    }

    // Numeración correlativa sin saltos (el bloqueo FOR UPDATE serializa cobros simultáneos)
    const [[serie]] = await conn.query<RowDataPacket[]>(
      'SELECT serie, siguienteNumero FROM series WHERE serie = ? AND activa = 1 FOR UPDATE',
      [SERIE_BOLETA]
    );
    if (!serie) throw new ValidationError(`La serie ${SERIE_BOLETA} no existe o está inactiva`);
    const numero = Number(serie.siguienteNumero);
    await conn.query('INSERT INTO comprobantes (pedidoId, serie, numero, total) VALUES (?, ?, ?, ?)', [
      pedidoId,
      SERIE_BOLETA,
      numero,
      deCentimos(totalC),
    ]);
    await conn.query('UPDATE series SET siguienteNumero = siguienteNumero + 1 WHERE serie = ?', [SERIE_BOLETA]);

    await conn.query("UPDATE pedidos SET estado = 'PAGADO', pagadoEn = NOW() WHERE id_pedidos = ?", [pedidoId]);

    return {
      comprobante: `${SERIE_BOLETA}-${String(numero).padStart(8, '0')}`,
      total: deCentimos(totalC),
      vuelto: deCentimos(pagosCalc.reduce((s, p) => s + p.vueltoC, 0)),
    };
  });

  // La boleta ya no se imprime al cobrar: el cajero la imprime cuando la pida el cliente (imprimirBoleta)
  return {
    mensaje: 'Cobro realizado correctamente',
    comprobante: resultado.comprobante,
    total: resultado.total,
    vuelto: resultado.vuelto,
  };
};

/** Imprime la boleta de un pedido ya cobrado, sólo cuando el cajero lo pide. Sirve también para reimprimir. */
export const imprimirBoleta = async (pedidoId: number) => {
  const idImp = await enTransaccion(async (conn) => {
    const [[pedido]] = await conn.query<RowDataPacket[]>('SELECT estado FROM pedidos WHERE id_pedidos = ?', [pedidoId]);
    if (!pedido) throw new NotFoundError('Pedido no encontrado');
    const [[comp]] = await conn.query<RowDataPacket[]>('SELECT serie, numero, total FROM comprobantes WHERE pedidoId = ?', [pedidoId]);
    if (pedido.estado !== 'PAGADO' || !comp) throw new ConflictError('El pedido todavía no está cobrado: cóbralo primero');

    const cab = await impresion.cabeceraPedido(conn, pedidoId);
    const [items] = await conn.query<RowDataPacket[]>(
      `SELECT d.cantidad, pr.nombre AS descripcion, d.precioUnitario, d.recargoUnitario
         FROM detalle_pedidos d JOIN productos pr ON pr.id_productos = d.productoId
        WHERE d.pedidoId = ? AND d.anulado = 0 ORDER BY d.id_detalle_pedidos`,
      [pedidoId]
    );
    const [pagos] = await conn.query<RowDataPacket[]>(
      'SELECT metodo, monto, montoRecibido, vuelto FROM pagos WHERE pedidoId = ? ORDER BY id_pagos',
      [pedidoId]
    );
    const doc = plantillas.boleta(
      comp.serie,
      Number(comp.numero),
      cab,
      items.map((i) => ({
        cantidad: i.cantidad,
        descripcion: i.descripcion,
        precioUnitario: aNumero(i.precioUnitario),
        recargoUnitario: aNumero(i.recargoUnitario),
      })),
      aNumero(comp.total),
      pagos.map((p) => ({
        metodo: p.metodo,
        monto: aNumero(p.monto),
        montoRecibido: p.montoRecibido !== null ? aNumero(p.montoRecibido) : null,
        vuelto: aNumero(p.vuelto),
      }))
    );
    return impresion.encolar(conn, { pedidoId, areaId: await impresion.areaCaja(conn), tipo: 'BOLETA', doc });
  });
  impresion.procesarEnSegundoPlano([idImp]);
  return { mensaje: 'Imprimiendo boleta' };
};

/** Pedidos cobrados hoy (para reimpresión de boletas desde Caja). */
export const pedidosDelDia = async () => {
  const hoy = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-');
  const inicio = `${hoy} 00:00:00`;
  const fin    = `${hoy} 23:59:59`;

  const filas = await consultar<{
    id_pedidos: number; tipo: string; estado: string; total: string;
    mozoNombre: string; mesas: string | null; comprobante: string | null;
    observacion: string | null; pagadoEn: string; metodos: string | null;
  }>(
    `SELECT p.id_pedidos, p.tipo, p.estado, p.total,
            u.nombre AS mozoNombre,
            GROUP_CONCAT(DISTINCT m.numero ORDER BY m.numero SEPARATOR ', ') AS mesas,
            CONCAT(c.serie, '-', LPAD(c.numero, 8, '0')) AS comprobante,
            p.observacion, p.pagadoEn,
            GROUP_CONCAT(DISTINCT pg.metodo ORDER BY pg.metodo SEPARATOR ', ') AS metodos
       FROM pedidos p
       JOIN usuarios u ON u.id_usuarios = p.usuarioId
       LEFT JOIN pedido_mesas pm ON pm.pedidoId = p.id_pedidos
       LEFT JOIN mesas m ON m.id_mesas = pm.mesaId
       LEFT JOIN comprobantes c ON c.pedidoId = p.id_pedidos
       LEFT JOIN pagos pg ON pg.pedidoId = p.id_pedidos
      WHERE p.estado = 'PAGADO' AND p.pagadoEn >= ? AND p.pagadoEn <= ?
      GROUP BY p.id_pedidos
      ORDER BY p.pagadoEn DESC`,
    [inicio, fin]
  );

  return filas.map((f) => ({
    id_pedidos: f.id_pedidos,
    tipo: f.tipo,
    estado: f.estado,
    total: aNumero(f.total),
    mozoNombre: f.mozoNombre,
    mesas: f.mesas ?? null,
    comprobante: f.comprobante ?? null,
    observacion: f.observacion ?? null,
    pagadoEn: f.pagadoEn,
    metodos: f.metodos ?? null,
  }));
};

/** RF-033: detalle de un turno (cuadre + cada pago registrado) para revisar un descuadre. */
export const detalleTurno = async (id: number) => {
  const turno = await obtenerTurno(id);
  const filas = await consultar<{
    id_pagos: number; pedidoId: number; metodo: MetodoPago; monto: string; montoRecibido: string | null;
    vuelto: string; creadoEn: string; tipo: string; total: string; mozo: string; mesas: string | null; comprobante: string | null;
  }>(
    `SELECT pg.id_pagos, pg.pedidoId, pg.metodo, pg.monto, pg.montoRecibido, pg.vuelto, pg.creadoEn,
            p.tipo, p.total, u.nombre AS mozo,
            (SELECT GROUP_CONCAT(m.numero ORDER BY m.numero SEPARATOR ', ')
               FROM pedido_mesas pm JOIN mesas m ON m.id_mesas = pm.mesaId WHERE pm.pedidoId = p.id_pedidos) AS mesas,
            (SELECT CONCAT(c.serie, '-', LPAD(c.numero, 8, '0')) FROM comprobantes c WHERE c.pedidoId = p.id_pedidos LIMIT 1) AS comprobante
       FROM pagos pg
       JOIN pedidos p ON p.id_pedidos = pg.pedidoId
       JOIN usuarios u ON u.id_usuarios = p.usuarioId
      WHERE pg.turnoCajaId = ?
      ORDER BY pg.creadoEn, pg.id_pagos`,
    [id]
  );
  return {
    ...turno,
    pagos: filas.map((f) => ({
      id_pagos: f.id_pagos,
      pedidoId: f.pedidoId,
      metodo: f.metodo,
      monto: aNumero(f.monto),
      montoRecibido: f.montoRecibido !== null ? aNumero(f.montoRecibido) : null,
      vuelto: aNumero(f.vuelto),
      creadoEn: f.creadoEn,
      tipo: f.tipo,
      totalPedido: aNumero(f.total),
      mozo: f.mozo,
      mesas: f.mesas ?? null,
      comprobante: f.comprobante ?? null,
    })),
  };
};

/** RF-033: historial de turnos (filtros por cajero y fechas). */
export const listarTurnos = async (filtros: { usuarioId?: number; inicio: string; fin: string }) => {
  const params: unknown[] = [filtros.inicio, filtros.fin];
  const porCajero = filtros.usuarioId ? 'AND t.usuarioId = ?' : '';
  if (filtros.usuarioId) params.push(filtros.usuarioId);
  const filas = await consultar(
    `SELECT t.id_turnos_caja, u.nombre AS cajero, t.apertura, t.cierre, t.montoInicial, t.montoEsperado,
            t.montoFinal, t.diferencia,
            COALESCE(SUM(CASE WHEN pg.metodo = 'EFECTIVO' THEN pg.monto END), 0) AS efectivo,
            COALESCE(SUM(CASE WHEN pg.metodo = 'YAPE' THEN pg.monto END), 0) AS yape,
            COALESCE(SUM(CASE WHEN pg.metodo = 'PLIN' THEN pg.monto END), 0) AS plin,
            COUNT(DISTINCT pg.pedidoId) AS pedidos
       FROM turnos_caja t
       JOIN usuarios u ON u.id_usuarios = t.usuarioId
       LEFT JOIN pagos pg ON pg.turnoCajaId = t.id_turnos_caja
      WHERE t.apertura >= ? AND t.apertura < ? ${porCajero}
      GROUP BY t.id_turnos_caja
      ORDER BY t.apertura DESC`,
    params
  );
  return filas.map((f) => ({
    ...f,
    montoInicial: aNumero(f.montoInicial),
    montoEsperado: f.montoEsperado !== null ? aNumero(f.montoEsperado) : null,
    montoFinal: f.montoFinal !== null ? aNumero(f.montoFinal) : null,
    diferencia: f.diferencia !== null ? aNumero(f.diferencia) : null,
    efectivo: aNumero(f.efectivo),
    yape: aNumero(f.yape),
    plin: aNumero(f.plin),
    pedidos: Number(f.pedidos),
  }));
};

/**
 * Anular un cobro hecho por error: borra los pagos y la boleta y devuelve el pedido a "por cobrar",
 * así el turno y el cierre de caja cuadran. Sólo mientras el turno del cobro siga abierto
 * (si ya se cerró, el arqueo ya se hizo con ese dinero).
 */
export const anularCobro = async (pedidoId: number, motivoRecibido: string | undefined, usuario: UsuarioSesion) => {
  const motivo = motivoRecibido?.trim() || 'sin motivo';
  const res = await enTransaccion(async (conn) => {
    const [[pedido]] = await conn.query<RowDataPacket[]>('SELECT * FROM pedidos WHERE id_pedidos = ? FOR UPDATE', [pedidoId]);
    if (!pedido) throw new NotFoundError('Pedido no encontrado');
    if (pedido.estado !== 'PAGADO') throw new ConflictError('Este pedido no está cobrado');

    const [turnos] = await conn.query<RowDataPacket[]>(
      `SELECT DISTINCT t.id_turnos_caja, t.cierre FROM pagos p JOIN turnos_caja t ON t.id_turnos_caja = p.turnoCajaId
        WHERE p.pedidoId = ? FOR UPDATE`,
      [pedidoId]
    );
    if (turnos.some((t) => t.cierre !== null)) {
      throw new ConflictError('El turno de caja de este cobro ya se cerró: no se puede anular');
    }

    // El pedido vuelve a ocupar sus mesas: no debe haber otro pedido abierto en ellas
    const [ocupadas] = await conn.query<RowDataPacket[]>(
      `SELECT DISTINCT m.numero FROM pedido_mesas pm
         JOIN pedido_mesas otra ON otra.mesaId = pm.mesaId AND otra.pedidoId <> pm.pedidoId
         JOIN pedidos o ON o.id_pedidos = otra.pedidoId AND o.estado = 'ABIERTO'
         JOIN mesas m ON m.id_mesas = pm.mesaId
        WHERE pm.pedidoId = ?`,
      [pedidoId]
    );
    if (ocupadas.length) {
      throw new ConflictError(`La mesa ${ocupadas.map((o) => o.numero).join(', ')} ya tiene otro pedido abierto: cóbralo o anúlalo primero`);
    }

    const [[comp]] = await conn.query<RowDataPacket[]>('SELECT serie, numero FROM comprobantes WHERE pedidoId = ?', [pedidoId]);
    const [[suma]] = await conn.query<RowDataPacket[]>('SELECT COALESCE(SUM(monto), 0) AS total FROM pagos WHERE pedidoId = ?', [pedidoId]);
    await conn.query('DELETE FROM pagos WHERE pedidoId = ?', [pedidoId]);
    await conn.query('DELETE FROM comprobantes WHERE pedidoId = ?', [pedidoId]);
    await conn.query("UPDATE pedidos SET estado = 'ABIERTO', pagadoEn = NULL WHERE id_pedidos = ?", [pedidoId]);
    return { comprobante: comp ? `${comp.serie}-${String(comp.numero).padStart(8, '0')}` : null, monto: aNumero(suma.total) };
  });
  logger.warn(
    `Cobro anulado: pedido #${pedidoId}, ${res.comprobante ?? 'sin boleta'}, S/ ${formatear(res.monto)}, por ${usuario.nombre} (id ${usuario.id}). Motivo: ${motivo}`
  );
  return { mensaje: `Cobro anulado${res.comprobante ? ` (${res.comprobante})` : ''}: el pedido volvió a "por cobrar"` };
};
