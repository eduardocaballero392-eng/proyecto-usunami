SET NAMES utf8mb4;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Agregar producto Cremolada a Bebidas (categoriaId=6, areaId=4)
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO parrillita.productos (nombre, descripcion, precio, recargoLlevar, categoriaId, areaId, activo)
VALUES ('Cremolada', 'Elige tu sabor', 0.00, 0.00, 6, 4, 1);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Agregar los sabores como opciones del producto Cremolada
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO parrillita.opciones_producto (productoId, nombre, precioExtra, activa)
SELECT id_productos, 'Fresa',            0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Maracuyá',         0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Lúcuma',           0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Tamarindo',        0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Fresa con leche',  0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Coco',             0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Guanábana',        0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Chocolate',        0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Sublime',          0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Menta',            0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Mango',            0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Piña',             0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Ciruela',          0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada' UNION ALL
SELECT id_productos, 'Limón',            0.00, 1 FROM parrillita.productos WHERE nombre = 'Cremolada';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Agregar Hielo a Adicionales (categoriaId=7, areaId=4)
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO parrillita.productos (nombre, descripcion, precio, recargoLlevar, categoriaId, areaId, activo)
SELECT 'Hielo', NULL, 0.00, 0.00, id_categorias, 4, 1
FROM parrillita.categorias WHERE nombre = 'Adicionales';
