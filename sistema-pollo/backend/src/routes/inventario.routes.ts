import { Router } from 'express';
import { body, param } from 'express-validator';
import { autenticar, permitir } from '../middlewares/auth';
import { ruta, validar } from '../middlewares/comunes';
import * as inv from '../services/inventario.service';

const router = Router();
router.use(autenticar, permitir('ADMIN'));

// GET /api/inventario — lista completa con ventas del día
router.get('/', ruta(async (_req, res) => {
  res.json(await inv.listarInventario());
}));

// GET /api/inventario/bebidas — productos disponibles para agregar
router.get('/bebidas', ruta(async (_req, res) => {
  res.json(await inv.productosBebidas());
}));

// POST /api/inventario — agrega producto al inventario
router.post('/',
  body('productoId').isInt({ min: 1 }).toInt(),
  body('stockInicial').isInt({ min: 0 }).toInt(),
  body('unidad').optional().isString().trim().isLength({ max: 20 }),
  validar,
  ruta(async (req, res) => {
    res.status(201).json(await inv.agregarAlInventario(req.body.productoId, req.body.stockInicial, req.body.unidad));
  })
);

// PATCH /api/inventario/:id — actualiza stock
router.patch('/:id',
  param('id').isInt({ min: 1 }).toInt(),
  body('stockInicial').isInt({ min: 0 }).toInt(),
  body('stockActual').isInt({ min: 0 }).toInt(),
  body('unidad').optional().isString().trim().isLength({ max: 20 }),
  validar,
  ruta(async (req, res) => {
    res.json(await inv.actualizarStock(Number(req.params.id), req.body.stockInicial, req.body.stockActual, req.body.unidad));
  })
);

export default router;
