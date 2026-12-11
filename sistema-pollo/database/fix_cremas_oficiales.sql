SET NAMES utf8mb4;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Borrar TODOS los duplicados (IDs altos = los duplicados de la segunda migración)
-- ─────────────────────────────────────────────────────────────────────────────
DELETE FROM parrillita.opciones_producto
WHERE id_opciones_producto IN (
  29,30,31,32,33,34,35,  -- duplicados de productoId=35
  36,37,38,39,40,41,42,  -- duplicados de productoId=36
  43,44,45,46,47,48,49,  -- duplicados de productoId=37
  50,51,52,53,54,55,56   -- duplicados de productoId=38
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Renombrar cremas a los nombres oficiales (en todos los productos)
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE parrillita.opciones_producto SET nombre = 'Ají pollería' WHERE nombre = 'Crema de ají';
UPDATE parrillita.opciones_producto SET nombre = 'Golf'         WHERE nombre = 'Crema golf';
UPDATE parrillita.opciones_producto SET nombre = 'Ocopa'        WHERE nombre = 'Crema huancaína';
UPDATE parrillita.opciones_producto SET nombre = 'Tártara'      WHERE nombre = 'Crema tartar';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Agregar "Aceituna" a los 11 productos broaster (35–45)
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO parrillita.opciones_producto (productoId, nombre, precioExtra, activa) VALUES
  (35, 'Aceituna', 0.00, 1),
  (36, 'Aceituna', 0.00, 1),
  (37, 'Aceituna', 0.00, 1),
  (38, 'Aceituna', 0.00, 1),
  (39, 'Aceituna', 0.00, 1),
  (40, 'Aceituna', 0.00, 1),
  (41, 'Aceituna', 0.00, 1),
  (42, 'Aceituna', 0.00, 1),
  (43, 'Aceituna', 0.00, 1),
  (44, 'Aceituna', 0.00, 1),
  (45, 'Aceituna', 0.00, 1);
