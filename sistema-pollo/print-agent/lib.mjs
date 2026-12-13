import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SerialPort } from 'serialport';

const DIR = dirname(fileURLToPath(import.meta.url));
export const RUTA_CONFIG = join(DIR, 'config.json');
export const RUTA_TOKEN = join(DIR, '.token');
const DIR_LOGS = join(DIR, 'logs');

// --- Registro en consola y en logs/agente-AAAA-MM-DD.log ----------------------
export const log = (nivel, mensaje, extra) => {
  const ahora = new Date();
  const linea = `${ahora.toLocaleString('es-PE')} [${nivel}] ${mensaje}${extra ? ' ' + JSON.stringify(extra) : ''}`;
  (nivel === 'ERROR' ? console.error : console.log)(linea);
  try {
    if (!existsSync(DIR_LOGS)) mkdirSync(DIR_LOGS);
    appendFileSync(join(DIR_LOGS, `agente-${ahora.toISOString().slice(0, 10)}.log`), linea + '\n');
  } catch {
    /* sin log en disco no se detiene la impresión */
  }
};

// --- Configuración ------------------------------------------------------------
/**
 * config.json:
 *   servidor   URL del sistema en Azure
 *   baudRate   velocidad del puerto serie (9600 en las impresoras de 58 mm)
 *   impresoras área → puerto COM, ej. { "PARRILLA": "COM8", "BROASTER": "COM7" }
 */
export const leerConfig = () => {
  if (!existsSync(RUTA_CONFIG)) {
    throw new Error('Falta config.json: copia config.ejemplo.json como config.json y pon los puertos COM de cada área');
  }
  const c = JSON.parse(readFileSync(RUTA_CONFIG, 'utf8'));
  if (!c.servidor) throw new Error('config.json: falta "servidor"');
  return {
    servidor: String(c.servidor).replace(/\/+$/, ''),
    baudRate: Number(c.baudRate) || 9600,
    impresoras: Object.fromEntries(Object.entries(c.impresoras ?? {}).map(([a, p]) => [a.toUpperCase(), String(p)])),
  };
};

export const leerToken = () => (existsSync(RUTA_TOKEN) ? readFileSync(RUTA_TOKEN, 'utf8').trim() : null);
export const guardarToken = (t) => writeFileSync(RUTA_TOKEN, t, { mode: 0o600 });

// --- HTTP hacia el servidor ---------------------------------------------------
export class ErrorHttp extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

export const pedir = async (servidor, ruta, { token, metodo = 'GET', cuerpo, timeoutMs = 15_000 } = {}) => {
  const res = await fetch(`${servidor}/api${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const texto = await res.text();
  let datos;
  try {
    datos = texto ? JSON.parse(texto) : null;
  } catch {
    datos = texto;
  }
  if (!res.ok) throw new ErrorHttp(res.status, datos?.error || `HTTP ${res.status}`);
  return datos;
};

// --- Impresoras (puertos serie Bluetooth) ---------------------------------------
const TIEMPO_MAX_MS = 15_000;

const conTiempo = (p, ms, mensaje) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(mensaje)), ms))]);

/** Una impresora: mantiene el puerto abierto y escribe un ticket a la vez. */
export class Impresora {
  constructor(ruta, baudRate) {
    this.ruta = ruta;
    this.baudRate = baudRate;
    this.puerto = null;
    this.cola = Promise.resolve();
  }

  async abrir() {
    if (this.puerto?.isOpen) return;
    const puerto = new SerialPort({ path: this.ruta, baudRate: this.baudRate, autoOpen: false });
    this.puerto = puerto;
    puerto.on('error', () => undefined); // los errores se manejan en escribir()
    // Sólo olvidar este puerto: el 'close' de un intento anterior no debe borrar la conexión nueva
    puerto.on('close', () => {
      if (this.puerto === puerto) this.puerto = null;
    });
    await conTiempo(
      new Promise((ok, mal) => puerto.open((e) => (e ? mal(e) : ok()))),
      TIEMPO_MAX_MS,
      `No se pudo conectar con ${this.ruta}: ¿la impresora está encendida y cerca?`
    );
  }

  async cerrar() {
    const p = this.puerto;
    this.puerto = null;
    if (p?.isOpen) await new Promise((ok) => p.close(() => ok()));
  }

  async escribirUnaVez(datos) {
    await this.abrir();
    const p = this.puerto;
    if (!p?.isOpen) throw new Error(`Se perdió la conexión con ${this.ruta}`);
    await conTiempo(
      new Promise((ok, mal) => p.write(datos, (e) => (e ? mal(e) : p.drain((e2) => (e2 ? mal(e2) : ok()))))),
      TIEMPO_MAX_MS,
      `La impresora en ${this.ruta} no respondió`
    );
  }

  /** Encola el ticket; si la conexión Bluetooth se durmió, la reabre y reintenta una vez. */
  escribir(datos) {
    const enviar = async () => {
      try {
        await this.escribirUnaVez(datos);
      } catch {
        await this.cerrar().catch(() => undefined);
        await this.escribirUnaVez(datos);
      }
    };
    const actual = this.cola.catch(() => undefined).then(enviar);
    this.cola = actual;
    return actual;
  }
}

/** Ticket corto para identificar qué puerto es cuál. */
export const ticketPrueba = (titulo) => {
  const txt = (s) => [...Buffer.from(s.normalize('NFD').replace(/[^\x20-\x7E]/g, '') + '\n', 'ascii')];
  return Buffer.from([
    0x1b, 0x40, 0x1b, 0x61, 1, 0x1d, 0x21, 0x11, ...txt(titulo), 0x1d, 0x21, 0,
    ...txt('Print Agent'), ...txt(new Date().toLocaleString('es-PE')),
    0x1b, 0x64, 3, // sin corte: impresoras portátiles de 58 mm
  ]);
};
