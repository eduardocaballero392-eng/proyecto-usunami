-- ============================================================================
-- Presas de gallina con stock (Caldo de gallina completo)
--  · presas: cuántas quedan de cada presa. El cajero las llena desde Caja.
--  · opciones_producto.presaId: la opción consume 1 presa por plato pedido.
--  · detalle_pedido_opciones.presaId: copia al vender, para devolverla si se anula.
-- Se puede ejecutar varias veces sin duplicar nada.
-- ============================================================================

CREATE TABLE IF NOT EXISTS presas (
  id_presas      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre         VARCHAR(50)  NOT NULL,
  stock          INT UNSIGNED NOT NULL DEFAULT 0,
  orden          SMALLINT     NOT NULL DEFAULT 0,
  actualizadoEn  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_presas_nombre (nombre)
) ENGINE=InnoDB;

INSERT IGNORE INTO presas (nombre, orden) VALUES ('Ala', 1), ('Entrepierna', 2), ('Pecho', 3), ('Pierna', 4);

-- Columnas presaId (compatible con MySQL y MariaDB: sólo se agregan si faltan)
SET @falta := (SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'opciones_producto' AND COLUMN_NAME = 'presaId');
SET @sql := IF(@falta, 'ALTER TABLE opciones_producto ADD COLUMN presaId INT UNSIGNED NULL, ADD CONSTRAINT fk_opciones_presa FOREIGN KEY (presaId) REFERENCES presas(id_presas) ON DELETE SET NULL', 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

SET @falta := (SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'detalle_pedido_opciones' AND COLUMN_NAME = 'presaId');
SET @sql := IF(@falta, 'ALTER TABLE detalle_pedido_opciones ADD COLUMN presaId INT UNSIGNED NULL, ADD CONSTRAINT fk_dpo_presa FOREIGN KEY (presaId) REFERENCES presas(id_presas) ON DELETE SET NULL', 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

-- (COLLATE explícito: presas puede tener otra intercalación que opciones_producto)
-- Caldo de gallina completo: una opción por presa (agrega la que falte, p. ej. Pierna)
INSERT INTO opciones_producto (productoId, nombre, precioExtra)
SELECT p.id_productos, pr.nombre, 0.00
  FROM productos p
  JOIN presas pr
 WHERE p.nombre = 'Caldo de gallina completo'
   AND NOT EXISTS (SELECT 1 FROM opciones_producto o WHERE o.productoId = p.id_productos AND o.nombre = pr.nombre COLLATE utf8mb4_unicode_ci);

-- Enlaza esas opciones con su presa
UPDATE opciones_producto o
  JOIN productos p ON p.id_productos = o.productoId
  JOIN presas pr   ON pr.nombre COLLATE utf8mb4_unicode_ci = o.nombre
   SET o.presaId = pr.id_presas, o.activa = 1
 WHERE p.nombre = 'Caldo de gallina completo';
