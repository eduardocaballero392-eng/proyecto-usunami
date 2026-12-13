/**
 * Imprime un ticket de prueba para comprobar la conexión sin pasar por el servidor.
 *   npm run prueba            → prueba todas las áreas de config.json
 *   npm run prueba -- PARRILLA → sólo esa área
 */
import { Impresora, leerConfig, ticketPrueba } from './lib.mjs';

const config = leerConfig();
const pedidas = process.argv.slice(2).map((a) => a.toUpperCase());
const areas = Object.entries(config.impresoras).filter(([a]) => !pedidas.length || pedidas.includes(a));
if (!areas.length) {
  console.error('No hay áreas que probar: revisa "impresoras" en config.json');
  process.exit(1);
}

for (const [area, ruta] of areas) {
  const imp = new Impresora(ruta, config.baudRate);
  try {
    await imp.escribir(ticketPrueba(area));
    console.log(`✓ ${area} (${ruta})`);
  } catch (e) {
    console.error(`✗ ${area} (${ruta}): ${e.message}`);
    process.exitCode = 1;
  } finally {
    await imp.cerrar();
  }
}
