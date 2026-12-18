import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios, { AxiosError } from 'axios';
import { AlertTriangle, Bluetooth, CheckCircle2, Plus, Power, Printer, Wifi, WifiOff } from 'lucide-react';
import { mensajeError } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';
import { Aviso, Boton, Campo, Selector, Spinner, Tarjeta } from '../../components/ui';

/*
 * ESTACIÓN DE IMPRESIÓN
 * Esta página queda abierta en Chrome en la PC/laptop del local que está emparejada por Bluetooth
 * con las impresoras. El servidor (en la nube) le avisa al instante de cada ticket nuevo por una
 * conexión permanente; la página lo imprime por Web Serial en el puerto COM del área y reporta el
 * resultado. Si se corta internet o se apaga la PC, los tickets esperan en la cola del servidor.
 */

// --- Web Serial (Chrome / Edge). TypeScript aún no trae estos tipos. ---------
interface InfoPuerto { usbVendorId?: number; usbProductId?: number; bluetoothServiceClassId?: number | string }
interface PuertoSerie {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly writable: WritableStream<Uint8Array> | null;
  getInfo(): InfoPuerto;
}
interface WebSerial {
  getPorts(): Promise<PuertoSerie[]>;
  requestPort(o?: { allowedBluetoothServiceClassIds?: string[] }): Promise<PuertoSerie>;
  addEventListener(t: 'connect' | 'disconnect', f: () => void): void;
  removeEventListener(t: 'connect' | 'disconnect', f: () => void): void;
}
const serial = (navigator as unknown as { serial?: WebSerial }).serial;
/** Perfil Bluetooth "puerto serie" (SPP): permite elegir impresoras Bluetooth en Chrome. */
const BT_SPP = '00001101-0000-1000-8000-00805f9b34fb';

// --- Configuración guardada en esta PC ----------------------------------------
const CLAVE_TOKEN = 'parrillita.estacion.token';
const CLAVE_CONFIG = 'parrillita.estacion.config';
interface Config { asignacion: Record<number, number>; baudRate: number } // areaId → índice de puerto

const leerConfig = (): Config => {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_CONFIG) || '{}');
    return { asignacion: c.asignacion ?? {}, baudRate: Number(c.baudRate) || 9600 };
  } catch {
    return { asignacion: {}, baudRate: 9600 };
  }
};

interface Area { id_areas: number; nombre: string }
interface Trabajo { id_impresiones: number; pedidoId: number | null; areaId: number; area: string; tipo: string; ronda: number | null; intentos: number; datos: string }
interface Registro { id: number; hora: Date; area: string; texto: string; ok: boolean; error?: string }

const TIEMPO_MAX_MS = 15_000;
const conTiempo = <T,>(p: Promise<T>, ms: number, mensaje: string) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(mensaje)), ms))]);

const base64ABytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Ticket corto para saber qué puerto es cuál. */
const ticketPrueba = (titulo: string) => {
  const txt = (s: string) => Array.from(s.normalize('NFD').replace(/[^\x20-\x7E]/g, '') + '\n', (c) => c.charCodeAt(0));
  return new Uint8Array([
    0x1b, 0x40, 0x1b, 0x61, 1, 0x1d, 0x21, 0x11, ...txt(titulo), 0x1d, 0x21, 0,
    ...txt('Estacion de impresion'), ...txt(new Date().toLocaleString('es-PE')),
    0x1b, 0x64, 3, // sin corte: impresoras portátiles de 58 mm
  ]);
};

const textoTrabajo = (t: Trabajo) =>
  `${t.tipo === 'COMANDA' ? 'Comanda' : t.tipo === 'BOLETA' ? 'Boleta' : t.tipo === 'PRECUENTA' ? 'Precuenta' : t.tipo === 'ANULACION' ? 'Anulación' : t.tipo === 'CIERRE_CAJA' ? 'Cierre de caja' : 'Prueba'}` +
  (t.pedidoId ? ` · pedido #${t.pedidoId}` : '') +
  (t.ronda && t.ronda > 1 ? ` · ronda ${t.ronda}` : '');

const Impresion = () => {
  const { usuario } = useAuth();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(CLAVE_TOKEN));
  const [modo, setModo] = useState<string | null>(null);
  const [activando, setActivando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'exito' | 'info'; texto: string } | null>(null);

  const [puertos, setPuertos] = useState<PuertoSerie[]>([]);
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [config, setConfig] = useState<Config>(leerConfig);
  const [conectado, setConectado] = useState(false);
  const [historial, setHistorial] = useState<Registro[]>([]);
  const [estadoArea, setEstadoArea] = useState<Record<number, { ok: boolean; error?: string }>>({});

  // Refs para usar el estado más reciente dentro de la conexión permanente
  const puertosRef = useRef(puertos);
  const configRef = useRef(config);
  puertosRef.current = puertos;
  configRef.current = config;
  const colas = useRef(new Map<PuertoSerie, Promise<void>>());
  const corriendo = useRef(false);
  const otraVez = useRef(false);

  const cliente = useCallback(
    () => axios.create({ baseURL: '/api', timeout: 15_000, headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const desactivar = useCallback((motivo?: string) => {
    localStorage.removeItem(CLAVE_TOKEN);
    setToken(null);
    if (motivo) setAviso({ tipo: 'error', texto: motivo });
  }, []);

  const guardarConfig = (c: Config) => {
    setConfig(c);
    localStorage.setItem(CLAVE_CONFIG, JSON.stringify(c));
  };

  const cargarPuertos = useCallback(async () => {
    if (serial) setPuertos(await serial.getPorts());
  }, []);

  // --- Escritura en el puerto (una a la vez por impresora) -------------------
  const escribir = useCallback((puerto: PuertoSerie, datos: Uint8Array) => {
    const intentar = async () => {
      if (!puerto.writable) {
        await conTiempo(puerto.open({ baudRate: configRef.current.baudRate }), TIEMPO_MAX_MS, 'No se pudo conectar con la impresora: ¿está encendida y cerca?');
      }
      const w = puerto.writable!.getWriter();
      try {
        await conTiempo(w.write(datos), TIEMPO_MAX_MS, 'La impresora no respondió');
      } catch (e) {
        await w.abort().catch(() => undefined);
        throw e;
      } finally {
        w.releaseLock();
      }
    };
    const enviar = async () => {
      try {
        await intentar();
      } catch {
        // La conexión Bluetooth pudo dormirse: se cierra y se reintenta una vez
        await puerto.close().catch(() => undefined);
        await intentar();
      }
    };
    const anterior = colas.current.get(puerto) ?? Promise.resolve();
    const actual = anterior.catch(() => undefined).then(enviar);
    colas.current.set(puerto, actual);
    return actual;
  }, []);

  const puertoDeArea = (areaId: number) => {
    const i = configRef.current.asignacion[areaId];
    return i === undefined ? undefined : puertosRef.current[i];
  };

  const reportar = useCallback(
    async (id: number, ok: boolean, error?: string) => {
      for (let i = 0; i < 3; i++) {
        try {
          await cliente().post(`/impresion/${id}/resultado`, { ok, error });
          return;
        } catch (e) {
          if ((e as AxiosError).response?.status === 404) return;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    },
    [cliente]
  );

  const imprimir = useCallback(
    async (t: Trabajo) => {
      const puerto = puertoDeArea(t.areaId);
      let ok = false;
      let error: string | undefined;
      try {
        if (!puerto) throw new Error(`El área ${t.area} no tiene impresora asignada en la estación`);
        await escribir(puerto, base64ABytes(t.datos));
        ok = true;
      } catch (e) {
        error = (e as Error).message || 'Error al imprimir';
      }
      await reportar(t.id_impresiones, ok, error);
      setEstadoArea((s) => ({ ...s, [t.areaId]: { ok, error } }));
      setHistorial((h) => [{ id: t.id_impresiones, hora: new Date(), area: t.area, texto: textoTrabajo(t), ok, error }, ...h].slice(0, 20));
    },
    [escribir, reportar]
  );

  /** Pide los pendientes al servidor y los imprime (en paralelo entre áreas, en orden dentro de cada una). */
  const ciclo = useCallback(async () => {
    if (corriendo.current) {
      otraVez.current = true;
      return;
    }
    corriendo.current = true;
    try {
      do {
        otraVez.current = false;
        // Sólo pedir tickets de las áreas con impresora en este equipo. Si no tiene ninguna
        // (p. ej. un celular que abrió esta página), no toma nada y la PC los imprime.
        const misAreas = Object.entries(configRef.current.asignacion)
          .filter(([, i]) => puertosRef.current[i] !== undefined)
          .map(([areaId]) => areaId);
        if (!misAreas.length) break;
        const { data } = await cliente().get<Trabajo[]>('/impresion/pendientes', { params: { areas: misAreas.join(',') } });
        const grupos = new Map<number, Trabajo[]>();
        for (const t of data) grupos.set(t.areaId, [...(grupos.get(t.areaId) ?? []), t]);
        await Promise.all([...grupos.values()].map(async (g) => { for (const t of g) await imprimir(t); }));
        if (data.length >= 30) otraVez.current = true;
      } while (otraVez.current);
    } catch (e) {
      if ((e as AxiosError).response?.status === 401) desactivar('La estación perdió su autorización. Actívala de nuevo.');
    } finally {
      corriendo.current = false;
    }
  }, [cliente, imprimir, desactivar]);

  // --- Arranque: puertos, áreas y conexión permanente ------------------------
  useEffect(() => {
    if (!token || !serial) return;
    cargarPuertos();
    serial.addEventListener('connect', cargarPuertos);
    serial.addEventListener('disconnect', cargarPuertos);

    cliente().get<{ modo: string; areas: Area[] }>('/impresion/areas').then((r) => { setModo(r.data.modo); setAreas(r.data.areas); }).catch((e) => {
      const status = (e as AxiosError).response?.status;
      if (status === 401) {
        // El token recién generado ya fue rechazado: casi siempre es porque el servidor
        // no tiene PRINTER_MODE=navegador o el JWT_SECRET en Azure difiere del local.
        desactivar('El servidor rechazó la autorización. Verifica que PRINTER_MODE=navegador esté configurado en el servidor.');
      } else {
        setAviso({ tipo: 'error', texto: mensajeError(e) });
      }
    });

    const fuente = new EventSource(`/api/impresion/eventos?token=${encodeURIComponent(token)}`);
    fuente.addEventListener('listo', () => { setConectado(true); ciclo(); });
    fuente.addEventListener('pendiente', () => ciclo());
    fuente.onerror = () => setConectado(false); // EventSource se reconecta solo

    // Respaldo por si se pierde algún aviso, y para los reintentos de tickets con error
    const respaldo = setInterval(ciclo, 20_000);

    return () => {
      fuente.close();
      clearInterval(respaldo);
      serial.removeEventListener('connect', cargarPuertos);
      serial.removeEventListener('disconnect', cargarPuertos);
    };
  }, [token, cliente, ciclo, cargarPuertos, desactivar]);

  // Mantener la pantalla (y la PC) despierta y avisar antes de cerrar la pestaña
  useEffect(() => {
    if (!token) return;
    type Bloqueo = { release(): Promise<void> };
    let bloqueo: Bloqueo | null = null;
    const pedir = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Bloqueo> } }).wakeLock;
        if (wl && document.visibilityState === 'visible') bloqueo = await wl.request('screen');
      } catch { /* no disponible */ }
    };
    const alCerrar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    window.addEventListener('beforeunload', alCerrar);
    return () => {
      bloqueo?.release().catch(() => undefined);
      document.removeEventListener('visibilitychange', pedir);
      window.removeEventListener('beforeunload', alCerrar);
    };
  }, [token]);

  // --- Acciones --------------------------------------------------------------
  const activar = async () => {
    setActivando(true);
    try {
      // Usar axios directo (sin el interceptor global) para que un 401
      // en otra ruta no borre el token de sesión antes de que lleguemos aquí.
      const tokenSesion = localStorage.getItem('parrillita.token');
      const { data } = await axios.post<{ token: string; modo: string }>(
        '/api/impresion/estacion/activar',
        {},
        { headers: tokenSesion ? { Authorization: `Bearer ${tokenSesion}` } : {} }
      );
      localStorage.setItem(CLAVE_TOKEN, data.token);
      setModo(data.modo);
      setToken(data.token);
      setAviso({ tipo: 'exito', texto: 'Esta PC quedó activada como estación de impresión.' });
    } catch (e) {
      const status = (e as AxiosError).response?.status;
      if (status === 401) {
        setAviso({ tipo: 'error', texto: 'Tu sesión expiró. Inicia sesión de nuevo y vuelve a esta página.' });
      } else {
        setAviso({ tipo: 'error', texto: mensajeError(e) });
      }
    } finally {
      setActivando(false);
    }
  };

  const agregarPuerto = async () => {
    try {
      await serial!.requestPort({ allowedBluetoothServiceClassIds: [BT_SPP] });
      await cargarPuertos();
    } catch {
      /* el usuario cerró la ventana sin elegir */
    }
  };

  const probarPuerto = async (i: number) => {
    try {
      await escribir(puertos[i], ticketPrueba(`PUERTO ${i + 1}`));
      setAviso({ tipo: 'exito', texto: `Se imprimió "PUERTO ${i + 1}". Fíjate en qué impresora salió.` });
    } catch (e) {
      setAviso({ tipo: 'error', texto: `Puerto ${i + 1}: ${(e as Error).message}` });
    }
  };

  const probarArea = async (a: Area) => {
    const p = puertoDeArea(a.id_areas);
    if (!p) return setAviso({ tipo: 'error', texto: `Primero asigna una impresora a ${a.nombre}` });
    try {
      await escribir(p, ticketPrueba(a.nombre));
      setEstadoArea((s) => ({ ...s, [a.id_areas]: { ok: true } }));
      setAviso({ tipo: 'exito', texto: `Prueba enviada a ${a.nombre}` });
    } catch (e) {
      setEstadoArea((s) => ({ ...s, [a.id_areas]: { ok: false, error: (e as Error).message } }));
      setAviso({ tipo: 'error', texto: `${a.nombre}: ${(e as Error).message}` });
    }
  };

  // --- Pantallas -------------------------------------------------------------
  const marco = (contenido: ReactNode) => (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-borde bg-superficie/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-2">
          <p className="flex items-center gap-2 font-bold"><Printer className="h-5 w-5 text-amber-500" /> Estación de impresión</p>
          {token && (
            <span className={`flex items-center gap-1 text-sm font-medium ${conectado ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
              {conectado ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
              {conectado ? 'Conectada al servidor' : 'Sin conexión — reconectando…'}
            </span>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        {aviso && <Aviso tipo={aviso.tipo} onCerrar={() => setAviso(null)}>{aviso.texto}</Aviso>}
        {contenido}
      </main>
    </div>
  );

  if (!serial) {
    return marco(
      <Aviso>
        Este navegador no puede usar impresoras. Abre esta página en <b>Google Chrome</b> o <b>Microsoft Edge</b> en la PC del local
        {!window.isSecureContext && <> y entra por <b>https://</b></>}.
      </Aviso>
    );
  }

  if (!token) {
    const puedeActivar = usuario && (usuario.rol === 'ADMIN' || usuario.rol === 'CAJERO');
    return marco(
      <Tarjeta className="space-y-3">
        <p className="text-lg font-semibold">Activar esta PC como estación de impresión</p>
        <p className="text-sm text-tinta-2">
          Hazlo una sola vez en la PC o laptop que está emparejada por Bluetooth con las impresoras. Después la página queda abierta y
          los pedidos se imprimen solos en el área que corresponde.
        </p>
        {puedeActivar ? (
          <Boton onClick={activar} cargando={activando}><Power className="h-4 w-4" /> Activar con la cuenta de {usuario.nombre}</Boton>
        ) : (
          <Aviso tipo="info">
            Primero <Link to="/login" className="font-semibold underline">inicia sesión</Link> como cajero o administrador y vuelve a esta página
            (<code>/impresion</code>).
          </Aviso>
        )}
      </Tarjeta>
    );
  }

  return marco(
    <>
      {modo && modo !== 'navegador' && (
        <Aviso>El servidor no está en modo estación (PRINTER_MODE={modo}). Esta página no imprimirá nada hasta que se configure PRINTER_MODE=navegador.</Aviso>
      )}

      {/* Paso 1: impresoras de esta PC */}
      <Tarjeta className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">1. Impresoras de esta PC</p>
          <Boton variante="secundario" onClick={agregarPuerto}><Plus className="h-4 w-4" /> Agregar impresora</Boton>
        </div>
        <p className="text-sm text-tinta-3">
          Empareja antes cada impresora en Windows (Configuración → Bluetooth). Luego pulsa “Agregar impresora” y elige su puerto COM. Usa “Probar” para saber cuál es cuál.
        </p>
        {!puertos.length ? (
          <p className="py-3 text-center text-sm text-tinta-3">Aún no agregaste impresoras</p>
        ) : (
          <ul className="divide-y divide-borde">
            {puertos.map((p, i) => {
              const info = p.getInfo();
              return (
                <li key={i} className="flex items-center gap-3 py-2">
                  <Bluetooth className="h-4 w-4 text-tinta-3" />
                  <span className="flex-1 font-medium">
                    Puerto {i + 1}
                    {info.usbVendorId !== undefined && <span className="ml-2 text-xs text-tinta-3">USB</span>}
                    {info.bluetoothServiceClassId !== undefined && <span className="ml-2 text-xs text-tinta-3">Bluetooth</span>}
                  </span>
                  <Boton variante="secundario" className="text-sm" onClick={() => probarPuerto(i)}>Probar</Boton>
                </li>
              );
            })}
          </ul>
        )}
        <Campo
          etiqueta="Velocidad (baudios)"
          type="number"
          className="max-w-[200px]"
          value={config.baudRate}
          onChange={(e) => guardarConfig({ ...config, baudRate: Number(e.target.value) || 9600 })}
          ayuda="Casi siempre 9600. Cámbialo sólo si no imprime."
        />
      </Tarjeta>

      {/* Paso 2: qué impresora usa cada área */}
      <Tarjeta className="space-y-3">
        <p className="font-semibold">2. Impresora de cada área</p>
        {!areas ? <Spinner /> : (
          <ul className="space-y-3">
            {areas.map((a) => {
              const est = estadoArea[a.id_areas];
              const asignado = config.asignacion[a.id_areas];
              return (
                <li key={a.id_areas} className="flex flex-wrap items-end gap-3">
                  <Selector
                    etiqueta={a.nombre}
                    className="min-w-[200px] flex-1"
                    value={asignado ?? ''}
                    onChange={(e) => {
                      const asignacion = { ...config.asignacion };
                      if (e.target.value === '') delete asignacion[a.id_areas];
                      else asignacion[a.id_areas] = Number(e.target.value);
                      guardarConfig({ ...config, asignacion });
                    }}
                  >
                    <option value="">— Sin impresora —</option>
                    {puertos.map((_, i) => <option key={i} value={i}>Puerto {i + 1}</option>)}
                  </Selector>
                  <Boton variante="secundario" className="text-sm" disabled={asignado === undefined} onClick={() => probarArea(a)}>Probar</Boton>
                  <span className="flex min-h-[44px] w-40 items-center gap-1 text-sm">
                    {asignado === undefined ? <span className="text-tinta-3">No imprime</span>
                      : !est ? <span className="text-tinta-3">Lista</span>
                      : est.ok ? <span className="flex items-center gap-1 text-green-700 dark:text-green-400"><CheckCircle2 className="h-4 w-4" /> Funcionando</span>
                      : <span className="flex items-center gap-1 text-red-700 dark:text-red-400" title={est.error}><AlertTriangle className="h-4 w-4" /> Con error</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Tarjeta>

      {/* Últimos tickets */}
      <Tarjeta className="space-y-2">
        <p className="font-semibold">Últimos tickets</p>
        {!historial.length ? (
          <p className="py-3 text-center text-sm text-tinta-3">Esperando pedidos… Deja esta pestaña abierta: los tickets se imprimen solos.</p>
        ) : (
          <ul className="divide-y divide-borde text-sm">
            {historial.map((h, i) => (
              <li key={`${h.id}-${i}`} className="flex items-start gap-2 py-2">
                {h.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
                <span className="flex-1">
                  <b>{h.area}</b> · {h.texto}
                  {h.error && <span className="block text-xs text-red-700 dark:text-red-400">{h.error} — se reintentará solo</span>}
                </span>
                <span className="num text-tinta-3">{h.hora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <div className="text-right">
        <Boton variante="fantasma" className="text-sm" onClick={() => confirm('¿Desactivar esta PC como estación de impresión?') && desactivar()}>
          Desactivar esta estación
        </Boton>
      </div>
    </>
  );
};

export default Impresion;
