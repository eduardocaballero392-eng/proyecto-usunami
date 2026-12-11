SET NAMES utf8mb4;

-- 1. Agregar columna orden (default 0 = sin orden especial)
ALTER TABLE parrillita.productos ADD COLUMN IF NOT EXISTS orden INT NOT NULL DEFAULT 0;

-- 2. Orden de bebidas (categoriaId=6)
--    Primero Chicha (tamaños de mayor a menor), luego Maracuyá (tamaños de mayor a menor),
--    luego el resto en su posición original
UPDATE parrillita.productos SET orden =  1 WHERE id_productos = 157; -- Chicha 1L
UPDATE parrillita.productos SET orden =  2 WHERE id_productos = 158; -- Chicha 1/2L
UPDATE parrillita.productos SET orden =  3 WHERE id_productos = 159; -- Chicha vaso
UPDATE parrillita.productos SET orden =  4 WHERE id_productos = 160; -- Chicha botellita
UPDATE parrillita.productos SET orden =  5 WHERE id_productos = 136; -- Maracuyá 1L
UPDATE parrillita.productos SET orden =  6 WHERE id_productos = 137; -- Maracuyá 1/2L
UPDATE parrillita.productos SET orden =  7 WHERE id_productos = 138; -- Maracuyá vaso
UPDATE parrillita.productos SET orden =  8 WHERE id_productos = 139; -- Maracuyá botellita
UPDATE parrillita.productos SET orden =  9 WHERE id_productos = 140; -- Inka Kola litro
UPDATE parrillita.productos SET orden = 10 WHERE id_productos = 142; -- Inka Kola personal
UPDATE parrillita.productos SET orden = 11 WHERE id_productos = 143; -- Inka Kola mediana vidrio
UPDATE parrillita.productos SET orden = 12 WHERE id_productos = 161; -- Coca Cola litro
UPDATE parrillita.productos SET orden = 13 WHERE id_productos = 162; -- Coca Cola personal
UPDATE parrillita.productos SET orden = 14 WHERE id_productos = 163; -- Coca Cola mediana vidrio
UPDATE parrillita.productos SET orden = 15 WHERE id_productos = 141; -- Gordita
UPDATE parrillita.productos SET orden = 16 WHERE id_productos = 144; -- Agua Cielo personal
UPDATE parrillita.productos SET orden = 17 WHERE id_productos = 145; -- Infusiones
UPDATE parrillita.productos SET orden = 18 WHERE id_productos = 146; -- Café pasado
UPDATE parrillita.productos SET orden = 19 WHERE id_productos = 147; -- Cerveza Pilsen
UPDATE parrillita.productos SET orden = 20 WHERE id_productos = 148; -- Cerveza Cusqueña
