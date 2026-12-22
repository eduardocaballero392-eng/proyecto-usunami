import { Router } from 'express';
import { body } from 'express-validator';
import { autenticar, permitir } from '../middlewares/auth';
import { ruta, validar } from '../middlewares/comunes';
import * as presas from '../services/presas.service';

const router = Router();
router.use(autenticar);

// GET /api/presas — cuántas quedan de cada presa (mozo, caja, admin)
router.get('/', ruta(async (_req, res) => {
  res.json(await presas.listarPresas());
}));

// PATCH /api/presas — el cajero suma presas ({agregar}) o corrige el conteo ({stock})
router.patch('/',
  permitir('CAJERO'),
  body('cambios').isArray({ min: 1, max: 20 }),
  body('cambios.*.id_presas').isInt({ min: 1 }).toInt(),
  body('cambios.*.agregar').optional().isInt({ min: 0, max: 999 }).toInt(),
  body('cambios.*.stock').optional().isInt({ min: 0, max: 999 }).toInt(),
  validar,
  ruta(async (req, res) => {
    res.json(await presas.actualizarStock(req.body.cambios, req.usuario!.id));
  })
);

export default router;
