-- ============================================================================
-- MIGRACIÓN: Crear tabla de inventario de bebidas
-- Ejecutar en la base de datos parrillita ya existente.
-- ============================================================================
USE parrillita;

CREATE TABLE IF NOT EXISTS inventario (
  id_inventario   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  productoId      INT UNSIGNED NOT NULL,
  stockInicial    INT UNSIGNED NOT NULL DEFAULT 0,
  stockActual     INT UNSIGNED NOT NULL DEFAULT 0,
  unidad          VARCHAR(20)  NOT NULL DEFAULT 'unidad',
  creadoEn        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizadoEn   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_inventario_producto (productoId),
  CONSTRAINT fk_inventario_producto FOREIGN KEY (productoId) REFERENCES productos(id_productos) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Insertar stock inicial para las bebidas existentes (ajusta cantidades según tu stock real)
INSERT INTO inventario (productoId, stockInicial, stockActual, unidad)
SELECT p.id_productos, 0, 0, 'unidad'
FROM productos p
JOIN categorias c ON c.id_categorias = p.categoriaId
WHERE c.nombre = 'Bebidas'
ON DUPLICATE KEY UPDATE productoId = productoId;
