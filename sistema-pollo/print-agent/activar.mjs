/**
 * Activa esta laptop como estación de impresión (una sola vez).
 * Inicia sesión con un usuario CAJERO o ADMIN y guarda el token de estación (válido 180 días)
 * en el archivo .token. La contraseña no se guarda.
 */
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { guardarToken, leerConfig, pedir } from './lib.mjs';

const config = leerConfig();
const rl = createInterface({ input: stdin, output: stdout });

const preguntarOculto = (texto) =>
  new Promise((ok) => {
    stdout.write(texto);
    const escribir = rl._writeToOutput;
    rl._writeToOutput = () => undefined; // no mostrar la contraseña
    rl.once('line', (l) => {
      rl._writeToOutput = escribir;
      stdout.write('\n');
      ok(l);
    });
  });

try {
  console.log(`Activar esta laptop como estación de impresión en ${config.servidor}`);
  console.log('Usa un usuario de Caja o Administrador.\n');
  const usuario = (await rl.question('Usuario: ')).trim();
  const password = await preguntarOculto('Contraseña: ');

  const sesion = await pedir(config.servidor, '/auth/login', { metodo: 'POST', cuerpo: { usuario, password } });
  const { token, modo } = await pedir(config.servidor, '/impresion/estacion/activar', { token: sesion.token, metodo: 'POST', cuerpo: {} });
  guardarToken(token);

  // Comprobar que el token de estación funciona
  await pedir(config.servidor, '/impresion/areas', { token });
  console.log(`\n✓ Laptop activada con la cuenta de ${sesion.usuario.nombre}.`);
  if (modo !== 'navegador') console.log(`⚠ El servidor está en PRINTER_MODE=${modo}; debe ser "navegador" para entregar tickets.`);
  console.log('Ahora ejecuta: npm start');
} catch (e) {
  console.error(`\n✗ No se pudo activar: ${e.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
}
