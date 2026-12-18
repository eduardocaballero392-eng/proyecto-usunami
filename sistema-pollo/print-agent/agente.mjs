/**
 * PRINT AGENT — La Parrillita
 *
 * Corre en la laptop emparejada por Bluetooth con las impresoras:
 *   1. Mantiene una conexión permanente (Server-Sent Events) con el servidor en Azure.
 *   2. Cuando el servidor encola un ticket, avisa al instante; además se revisa cada 20 s.
 *   3. Pide los tickets pendientes (ya convertidos a ESC/POS por el servidor).
 *   4. Envía cada ticket al puerto COM de la impresora de su área.
 *   5. Informa al servidor si salió bien o el error.
 * La cola vive en el servidor (tabla impresiones): si la laptop se apaga, nada se pierde.
 */
import net from 'node:net';
import { ErrorHttp, Impresora, leerConfig, leerToken, log, pedir } from './lib.mjs';

// Una sola copia por laptop: si ya hay otra abierta (alguien hizo doble clic otra vez), ésta se cierra.
// El puerto local sólo sirve de candado; el sistema lo libera solo si el agente se cierra.
const YA_ENCENDIDO = 3;
await new Promise((ok) => {
  const candado = net.createServer();
  candado.once('error', () => {
    log('INFO', 'El Print Agent ya está encendido en otra ventana: no hace falta abrirlo otra vez');
    process.exit(YA_ENCENDIDO);
  });
  candado.listen(47321, '127.0.0.1', ok);
});

const config = leerConfig();
const token = leerToken();
if (!token) {
  log('ERROR', 'Esta laptop no está activada. Ejecuta primero: npm run activar');
  process.exit(1);
}

const impresoras = new Map(); // área → Impresora
const impresoraDe = (area) => {
  const ruta = config.impresoras[area.toUpperCase()];
  if (!ruta) return null;
  if (!impresoras.has(ruta)) impresoras.set(ruta, new Impresora(ruta, config.baudRate));
  return impresoras.get(ruta);
};

const salirPorToken = () => {
  log('ERROR', 'El servidor rechazó la autorización de esta laptop. Vuelve a ejecutar: npm run activar');
  process.exit(1);
};

// --- Reportar resultado (con reintentos si se corta internet) -------------------
const reportar = async (id, ok, error) => {
  for (let i = 0; i < 5; i++) {
    try {
      await pedir(config.servidor, `/impresion/${id}/resultado`, { token, metodo: 'POST', cuerpo: { ok, error } });
      return;
    } catch (e) {
      if (e instanceof ErrorHttp && e.status === 404) return;
      if (e instanceof ErrorHttp && e.status === 401) salirPorToken();
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  log('ERROR', `No se pudo informar el resultado del ticket #${id} al servidor`);
};

const describir = (t) =>
  `#${t.id_impresiones} ${t.tipo}${t.pedidoId ? ` pedido ${t.pedidoId}` : ''}${t.ronda > 1 ? ` ronda ${t.ronda}` : ''} → ${t.area}`;

const imprimir = async (t) => {
  let ok = false;
  let error;
  try {
    const imp = impresoraDe(t.area);
    if (!imp) throw new Error(`El área ${t.area} no tiene puerto COM en config.json del Print Agent`);
    await imp.escribir(Buffer.from(t.datos, 'base64'));
    ok = true;
    log('INFO', `Impreso ${describir(t)} (${imp.ruta})`);
  } catch (e) {
    error = (e?.message || 'Error al imprimir').slice(0, 250);
    log('ERROR', `Falló ${describir(t)}: ${error}`);
  }
  await reportar(t.id_impresiones, ok, error);
};

// --- Ciclo: pide pendientes e imprime (en paralelo entre áreas, en orden dentro de cada una)
let corriendo = false;
let otraVez = false;
const ciclo = async () => {
  if (corriendo) {
    otraVez = true;
    return;
  }
  corriendo = true;
  try {
    do {
      otraVez = false;
      // Sólo las áreas que tienen puerto COM en config.json: el resto no se toca
      const misAreas = Object.keys(config.impresoras).filter((a) => config.impresoras[a]);
      if (!misAreas.length) break;
      const trabajos = await pedir(config.servidor, `/impresion/pendientes?areas=${encodeURIComponent(misAreas.join(','))}`, { token });
      const grupos = new Map();
      for (const t of trabajos) grupos.set(t.area, [...(grupos.get(t.area) ?? []), t]);
      await Promise.all([...grupos.values()].map(async (g) => { for (const t of g) await imprimir(t); }));
      if (trabajos.length >= 30) otraVez = true;
    } while (otraVez);
  } catch (e) {
    if (e instanceof ErrorHttp && e.status === 401) salirPorToken();
    log('ERROR', `No se pudieron pedir los pendientes: ${e.message}`);
  } finally {
    corriendo = false;
  }
};

// --- Conexión permanente con el servidor (SSE) ----------------------------------
const escuchar = async () => {
  let espera = 3000;
  for (;;) {
    try {
      const res = await fetch(`${config.servidor}/api/impresion/eventos?token=${encodeURIComponent(token)}`, {
        headers: { Accept: 'text/event-stream' },
      });
      if (res.status === 401 || res.status === 403) salirPorToken();
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      log('INFO', 'Conectado al servidor: esperando tickets');
      espera = 3000;
      const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        buffer += value;
        let fin;
        while ((fin = buffer.indexOf('\n\n')) >= 0) {
          const bloque = buffer.slice(0, fin);
          buffer = buffer.slice(fin + 2);
          const evento = bloque.split('\n').find((l) => l.startsWith('event:'))?.slice(6).trim();
          if (evento === 'listo' || evento === 'pendiente') ciclo();
        }
      }
      log('WARN', 'El servidor cerró la conexión; reconectando…');
    } catch (e) {
      log('WARN', `Sin conexión con el servidor (${e.message}); reintento en ${espera / 1000} s`);
    }
    await new Promise((r) => setTimeout(r, espera));
    espera = Math.min(espera * 2, 60_000);
  }
};

// --- Arranque -----------------------------------------------------------------------
log('INFO', `Print Agent iniciado · servidor ${config.servidor}`);
log('INFO', `Impresoras: ${Object.entries(config.impresoras).map(([a, p]) => `${a}=${p}`).join(', ') || '(ninguna)'}`);

try {
  const { modo, areas } = await pedir(config.servidor, '/impresion/areas', { token });
  if (modo !== 'navegador') log('WARN', `El servidor está en PRINTER_MODE=${modo}: no entregará tickets hasta que sea "navegador"`);
  const sinPuerto = areas.map((a) => a.nombre).filter((n) => !config.impresoras[n.toUpperCase()]);
  if (sinPuerto.length) log('WARN', `Áreas sin puerto COM en config.json: ${sinPuerto.join(', ')}`);
} catch (e) {
  if (e instanceof ErrorHttp && e.status === 401) salirPorToken();
  log('WARN', `No se pudo consultar las áreas: ${e.message}`);
}

setInterval(ciclo, 20_000); // respaldo por si se pierde un aviso, y para reintentar tickets con error
escuchar();

const salir = async () => {
  log('INFO', 'Print Agent detenido');
  await Promise.all([...impresoras.values()].map((i) => i.cerrar().catch(() => undefined)));
  process.exit(0);
};
process.on('SIGINT', salir);
process.on('SIGTERM', salir);
