import { Router } from 'express';
import { body, param } from 'express-validator';
import { env } from '../config/env';
import { autenticar, autenticarEstacion, firmarTokenEstacion, permitir } from '../middlewares/auth';
import { ruta, validar } from '../middlewares/comunes';
import * as estacion from '../services/estacion.service';

/** Estación de impresión (PRINTER_MODE=navegador). Ver services/estacion.service.ts */
const router = Router();

/** Estado para avisar en Caja si la estación está desconectada. */
router.get(
  '/estado',
  autenticar,
  ruta(async (_req, res) => {
    res.json({ modo: env.impresion.modo, estaciones: estacion.estacionesConectadas() });
  })
);

/** Un cajero o admin con sesión iniciada convierte esta PC en estación de impresión. */
router.post(
  '/estacion/activar',
  autenticar,
  permitir('CAJERO'),
  ruta(async (req, res) => {
    res.json({ token: firmarTokenEstacion(req.usuario!), modo: env.impresion.modo });
  })
);

// --- Rutas que usa la propia estación (token de estación) --------------------

router.get(
  '/eventos',
  autenticarEstacion,
  ruta(async (_req, res) => {
    estacion.suscribir(res);
  })
);

router.get(
  '/areas',
  autenticarEstacion,
  ruta(async (_req, res) => {
    res.json({ modo: env.impresion.modo, areas: await estacion.areas() });
  })
);

router.get(
  '/pendientes',
  autenticarEstacion,
  ruta(async (req, res) => {
    // ?areas=1,2 o ?areas=PARRILLA,CAJA: sólo las áreas que esta estación puede imprimir
    const q = req.query.areas;
    const areas = typeof q === 'string' ? q.split(',').map((a) => a.trim()).filter(Boolean).slice(0, 50) : undefined;
    // En otros modos el servidor imprime solo: la estación no debe duplicar tickets
    res.json(env.impresion.modo === 'navegador' ? await estacion.pendientes(areas) : []);
  })
);

router.post(
  '/:id/resultado',
  autenticarEstacion,
  param('id').isInt({ min: 1 }).toInt(),
  body('ok').isBoolean().withMessage('Indica si se imprimió').toBoolean(),
  body('error').optional({ nullable: true }).isString().isLength({ max: 250 }),
  validar,
  ruta(async (req, res) => {
    await estacion.registrarResultado(Number(req.params.id), req.body.ok, req.body.error);
    res.json({ ok: true });
  })
);

export default router;
