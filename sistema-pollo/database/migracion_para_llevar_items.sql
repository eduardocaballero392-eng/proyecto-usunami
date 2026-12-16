-- ============================================================================
-- MIGRACIÓN: marcar por plato si es "para llevar" (aunque el pedido sea de mesa)
-- La comanda separa los platos PARA MESA y PARA LLEVAR.
-- Ejecutar una sola vez en la base de datos parrillita ya existente.
-- ============================================================================
USE parrillita;

ALTER TABLE detalle_pedidos
  ADD COLUMN paraLlevar TINYINT(1) NOT NULL DEFAULT 0 AFTER recargoUnitario;

-- Datos anteriores: con recargo o en pedidos para llevar/delivery → para llevar
UPDATE detalle_pedidos d
  JOIN pedidos p ON p.id_pedidos = d.pedidoId
   SET d.paraLlevar = 1
 WHERE d.recargoUnitario > 0 OR p.tipo IN ('LLEVAR', 'DELIVERY');
