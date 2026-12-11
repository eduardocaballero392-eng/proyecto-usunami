-- ─────────────────────────────────────────────────────────────────────────────
-- Separa "Maracuyá / Chicha" e "Inka Kola / Coca Cola" en productos distintos
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Renombrar los existentes a "Maracuyá ..."
UPDATE parrillita.productos SET nombre = 'Maracuyá 1L'       WHERE id_productos = 136;
UPDATE parrillita.productos SET nombre = 'Maracuyá 1/2L'     WHERE id_productos = 137;
UPDATE parrillita.productos SET nombre = 'Maracuyá vaso'     WHERE id_productos = 138;
UPDATE parrillita.productos SET nombre = 'Maracuyá botellita' WHERE id_productos = 139;

UPDATE parrillita.productos SET nombre = 'Inka Kola litro'          WHERE id_productos = 140;
UPDATE parrillita.productos SET nombre = 'Inka Kola personal'        WHERE id_productos = 142;
UPDATE parrillita.productos SET nombre = 'Inka Kola mediana vidrio'  WHERE id_productos = 143;

-- 2. Insertar los nuevos productos "Chicha ..." y "Coca Cola ..."
INSERT INTO parrillita.productos (nombre, descripcion, precio, recargoLlevar, categoriaId, areaId, activo) VALUES
  ('Chicha 1L',              'Refresco de la casa', 8.00, 0.00, 6, 4, 1),
  ('Chicha 1/2L',            'Refresco de la casa', 4.50, 0.00, 6, 4, 1),
  ('Chicha vaso',            'Refresco de la casa', 2.00, 0.00, 6, 4, 1),
  ('Chicha botellita',       'Refresco de la casa', 2.50, 0.00, 6, 4, 1),
  ('Coca Cola litro',         NULL,                  7.00, 0.00, 6, 4, 1),
  ('Coca Cola personal',      NULL,                  5.00, 0.00, 6, 4, 1),
  ('Coca Cola mediana vidrio',NULL,                  2.50, 0.00, 6, 4, 1);
