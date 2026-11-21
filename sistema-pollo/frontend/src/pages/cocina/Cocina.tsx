import { useState } from 'react';
import { ClipboardList, LogOut, RefreshCw, UtensilsCrossed } from 'lucide-react';
import api from '../../api/cliente';
import { Pedido, Rol } from '../../api/tipos';
import { useAuth } from '../../context/AuthContext';
import { Aviso, Spinner, useDatos } from '../../components/ui';
import { S, fechaHora, horaDe, minutosDesde, tituloPedido } from '../../utils/formato';

const AREA_POR_ROL: Partial<Record<Rol, string>> = {
  PARRILLA: 'PARRILLA',
  BROASTER: 'BROASTER',
  COCINERO: 'CARTA',
};

interface ItemDia {
  id_detalle_pedidos: number;
  pedidoId: number;
  productoNombre: string;
  areaNombre: string;
  cantidad: number;
  precioUnitario: number;
  recargoUnitario: number;
  ronda: number;
  nota: string | null;
  anulado: boolean;
  motivoAnulacion: string | null;
  opciones: string | null;
}

interface PedidoDia {
  id_pedidos: number;
  mozoNombre: string;
  tipo: string;
  estado: string;
  total: number;
  observacion: string | null;
  creadoEn: string;
  mesas: number[];
  items: ItemDia[];
}

const estadoColor = (estado: string) =>
  estado === 'ABIERTO'
    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
    : estado === 'PAGADO'
    ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
    : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';

/** Vista de cocina: comandas activas + historial del día. */
const Cocina = () => {
  const { usuario, salir } = useAuth();
  const area = usuario ? AREA_POR_ROL[usuario.rol] : undefined;
  const [pestaña, setPestaña] = useState<'activas' | 'historial'>('activas');

  const activas = useDatos(
    () => api.get<Pedido[]>('/pedidos/activos').then((r) => r.data),
    [],
    15_000
  );

  const historial = useDatos(
    () => api.get<PedidoDia[]>('/pedidos/dia', { params: area ? { area } : {} }).then((r) => r.data),
    [],
    30_000
  );

  const refrescar = () => {
    activas.recargar(true);
    historial.recargar(true);
  };

  // Filtrar comandas activas por área
  const comandas = (activas.datos ?? [])
    .map((p) => ({ ...p, items: p.items.filter((i) => !i.anulado && (!area || i.areaNombre === area)) }))
    .filter((p) => p.items.length);

  // Historial ya viene filtrado por área desde el backend
  const pedidosDia = historial.datos ?? [];

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-borde bg-superficie/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-2">
          <p className="font-bold">
            {area ?? 'Todas las áreas'}
            {usuario?.nombre && <span className="ml-2 font-normal text-tinta-3">· {usuario.nombre}</span>}
          </p>
          <div className="flex">
            <button onClick={refrescar} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-fondo" aria-label="Actualizar">
              <RefreshCw className="h-5 w-5" />
            </button>
            <button onClick={salir} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-fondo" aria-label="Salir">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex border-t border-borde">
          <button
            onClick={() => setPestaña('activas')}
            className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-medium transition ${
              pestaña === 'activas'
                ? 'border-b-2 border-amber-500 text-amber-700 dark:text-amber-400'
                : 'text-tinta-3 hover:text-tinta'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Comandas activas
            {comandas.length > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-xs text-white">{comandas.length}</span>
            )}
          </button>
          <button
            onClick={() => setPestaña('historial')}
            className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-medium transition ${
              pestaña === 'historial'
                ? 'border-b-2 border-amber-500 text-amber-700 dark:text-amber-400'
                : 'text-tinta-3 hover:text-tinta'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Pedidos del día
            {pedidosDia.length > 0 && (
              <span className="rounded-full bg-fondo px-1.5 py-0.5 text-xs text-tinta-3">{pedidosDia.length}</span>
            )}
          </button>
        </div>
      </header>

      <main className="p-4">

        {/* ── PESTAÑA: COMANDAS ACTIVAS ── */}
        {pestaña === 'activas' && (
          <>
            {activas.error && <Aviso>{activas.error}</Aviso>}
            {activas.cargando && !activas.datos ? (
              <Spinner />
            ) : !comandas.length ? (
              <p className="py-16 text-center text-tinta-3">Sin comandas pendientes</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {comandas.map((p) => {
                  const min = minutosDesde(p.creadoEn);
                  return (
                    <article key={p.id_pedidos} className="rounded-2xl border border-borde bg-superficie p-4">
                      <header className="mb-2 flex items-baseline justify-between">
                        <h2 className="text-xl font-bold">{tituloPedido(p)}</h2>
                        <span className={`text-sm ${min > 30 ? 'font-semibold text-red-700 dark:text-red-400' : 'text-tinta-3'}`}>
                          {min} min
                        </span>
                      </header>
                      <p className="mb-2 text-sm text-tinta-3">{p.mozoNombre}</p>
                      <ul className="space-y-1.5">
                        {p.items.map((i) => (
                          <li key={i.id_detalle_pedidos}>
                            <p className="text-lg">
                              <b>{i.cantidad}×</b> {i.productoNombre}
                              {i.ronda > 1 && (
                                <span className="ml-1 text-xs font-semibold text-amber-700 dark:text-amber-400">AGREGADO</span>
                              )}
                            </p>
                            {i.opciones && <p className="pl-6 text-sm text-tinta-2">+ {i.opciones}</p>}
                            {i.nota && <p className="pl-6 text-sm font-medium">Nota: {i.nota}</p>}
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── PESTAÑA: PEDIDOS DEL DÍA ── */}
        {pestaña === 'historial' && (
          <>
            {historial.error && <Aviso>{historial.error}</Aviso>}
            {historial.cargando && !historial.datos ? (
              <Spinner />
            ) : !pedidosDia.length ? (
              <p className="py-16 text-center text-tinta-3">Aún no hay pedidos hoy</p>
            ) : (
              <div className="space-y-2">
                {pedidosDia.map((p, idx) => {
                  const titulo =
                    p.tipo === 'MESA'
                      ? `Mesa ${p.mesas.join(', ')}`
                      : p.tipo === 'LLEVAR'
                      ? 'Para llevar'
                      : 'Delivery';

                  const itemsArea = area
                    ? p.items.filter((i) => !i.anulado && i.areaNombre === area)
                    : p.items.filter((i) => !i.anulado);

                  return (
                    <div key={p.id_pedidos} className="rounded-2xl border border-borde bg-superficie">
                      {/* Cabecera */}
                      <div className="flex flex-wrap items-center gap-3 p-3">
                        {/* Número de orden del día */}
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fondo text-sm font-bold text-tinta-3">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{titulo}</span>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${estadoColor(p.estado)}`}>
                              {p.estado === 'ABIERTO' ? 'En curso' : p.estado === 'PAGADO' ? 'Cobrado' : 'Anulado'}
                            </span>
                            <span className="text-xs text-tinta-3">#{p.id_pedidos}</span>
                          </div>
                          <p className="mt-0.5 text-sm text-tinta-3">
                            {p.mozoNombre} · {fechaHora(p.creadoEn)}
                            {p.observacion && ` · ${p.observacion}`}
                          </p>
                        </div>
                        <span className="num shrink-0 font-semibold">{S(p.total)}</span>
                      </div>

                      {/* Ítems del área */}
                      {itemsArea.length > 0 && (
                        <div className="border-t border-borde px-3 pb-3 pt-2">
                          <ul className="space-y-1">
                            {itemsArea.map((i) => (
                              <li key={i.id_detalle_pedidos} className="flex items-start gap-2 text-sm">
                                <span className="num shrink-0 rounded bg-amber-100 px-1.5 font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                  ×{i.cantidad}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span className="font-medium">{i.productoNombre}</span>
                                  {i.ronda > 1 && (
                                    <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">r{i.ronda}</span>
                                  )}
                                  {i.opciones && <p className="text-xs text-tinta-3">+ {i.opciones}</p>}
                                  {i.nota && <p className="text-xs font-medium text-tinta-2">Nota: {i.nota}</p>}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default Cocina;
