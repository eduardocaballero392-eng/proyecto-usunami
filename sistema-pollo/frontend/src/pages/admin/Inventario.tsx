import { FormEvent, useState } from 'react';
import { Package, Pencil, Plus, RefreshCw } from 'lucide-react';
import api, { mensajeError } from '../../api/cliente';
import { Aviso, Boton, Campo, Modal, Selector, Spinner, Tarjeta, useDatos } from '../../components/ui';

interface ItemInventario {
  id_inventario: number;
  productoId: number;
  nombre: string;
  stockInicial: number;
  stockActual: number;
  vendidoHoy: number;
  stockDisponible: number;
  unidad: string;
  actualizadoEn: string;
}

interface ProductoBebida {
  id_productos: number;
  nombre: string;
}

// ── Barra de stock visual ──────────────────────────────────────────────────
const BarraStock = ({ disponible, inicial }: { disponible: number; inicial: number }) => {
  const pct = inicial > 0 ? Math.min(100, Math.round((disponible / inicial) * 100)) : 0;
  const color =
    pct > 50 ? 'bg-green-500' :
    pct > 20 ? 'bg-amber-500' :
               'bg-red-500';
  return (
    <div className="mt-1 h-1.5 w-full rounded-full bg-fondo">
      <div className={`h-1.5 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
};

// ── Página principal ───────────────────────────────────────────────────────
const Inventario = () => {
  const { datos, error, cargando, recargar } = useDatos(
    () => api.get<ItemInventario[]>('/inventario').then((r) => r.data),
    [],
    30_000
  );
  const [editando, setEditando] = useState<ItemInventario | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [aviso, setAviso] = useState('');

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Inventario de bebidas</h1>
          <p className="text-sm text-tinta-3">Stock en tiempo real · se descuenta con cada venta del día</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => recargar()}
            className="flex h-10 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm text-tinta-2 hover:bg-fondo"
          >
            <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} /> Actualizar
          </button>
          <Boton onClick={() => setAgregando(true)}>
            <Plus className="h-4 w-4" /> Agregar producto
          </Boton>
        </div>
      </header>

      {(error || aviso) && <Aviso onCerrar={() => setAviso('')}>{error || aviso}</Aviso>}

      {cargando && !datos ? (
        <Spinner />
      ) : !datos?.length ? (
        <Tarjeta>
          <div className="py-10 text-center">
            <Package className="mx-auto mb-3 h-10 w-10 text-tinta-3" />
            <p className="text-tinta-3">No hay productos en el inventario.</p>
            <p className="mt-1 text-sm text-tinta-3">Agrega bebidas con el botón de arriba.</p>
          </div>
        </Tarjeta>
      ) : (
        <Tarjeta className="!p-0">
          {/* Cabecera de tabla */}
          <div className="hidden grid-cols-[1fr_80px_80px_80px_80px_44px] gap-3 border-b border-borde px-4 py-2 text-xs font-semibold uppercase tracking-wide text-tinta-3 sm:grid">
            <span>Producto</span>
            <span className="text-center">Inicial</span>
            <span className="text-center">Vendido hoy</span>
            <span className="text-center">Stock actual</span>
            <span className="text-center">Disponible</span>
            <span />
          </div>

          <ul className="divide-y divide-borde">
            {datos.map((item) => {
              const agotado = item.stockDisponible === 0 && item.stockActual > 0;
              const sinStock = item.stockActual === 0;
              return (
                <li key={item.id_inventario} className="px-4 py-3">
                  {/* Vista móvil */}
                  <div className="flex items-start justify-between gap-3 sm:hidden">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{item.nombre}</p>
                      <div className="mt-1 flex flex-wrap gap-3 text-sm text-tinta-3">
                        <span>Inicial: <b className="text-tinta">{item.stockInicial}</b></span>
                        <span>Vendido: <b className="text-amber-600 dark:text-amber-400">{item.vendidoHoy}</b></span>
                        <span>Disponible:
                          <b className={`ml-1 ${agotado ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                            {item.stockDisponible}
                          </b>
                        </span>
                      </div>
                      <BarraStock disponible={item.stockDisponible} inicial={item.stockInicial} />
                      {agotado && <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">¡AGOTADO!</p>}
                      {sinStock && <p className="mt-1 text-xs text-tinta-3">Sin stock registrado</p>}
                    </div>
                    <button onClick={() => setEditando(item)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-borde hover:bg-fondo">
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Vista escritorio */}
                  <div className="hidden grid-cols-[1fr_80px_80px_80px_80px_44px] items-center gap-3 sm:grid">
                    <div>
                      <p className="font-medium">{item.nombre}</p>
                      <BarraStock disponible={item.stockDisponible} inicial={item.stockInicial} />
                      {agotado && <p className="text-xs font-semibold text-red-600 dark:text-red-400">¡AGOTADO!</p>}
                    </div>
                    <p className="text-center">{item.stockInicial}</p>
                    <p className="text-center font-medium text-amber-600 dark:text-amber-400">{item.vendidoHoy}</p>
                    <p className="text-center">{item.stockActual}</p>
                    <p className={`text-center font-bold ${
                      agotado     ? 'text-red-600 dark:text-red-400' :
                      item.stockDisponible <= item.stockInicial * 0.2 ? 'text-amber-600 dark:text-amber-400' :
                      'text-green-600 dark:text-green-400'
                    }`}>
                      {item.stockDisponible}
                    </p>
                    <button onClick={() => setEditando(item)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-borde hover:bg-fondo" aria-label={`Editar ${item.nombre}`}>
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Resumen total */}
          <div className="flex flex-wrap items-center gap-4 border-t border-borde px-4 py-3 text-sm text-tinta-3">
            <span>{datos.length} productos</span>
            <span>Vendido hoy: <b className="text-amber-600 dark:text-amber-400">{datos.reduce((s, i) => s + i.vendidoHoy, 0)}</b> unidades</span>
            <span>Disponible: <b>{datos.reduce((s, i) => s + i.stockDisponible, 0)}</b> unidades</span>
          </div>
        </Tarjeta>
      )}

      {editando && (
        <ModalEditarStock
          item={editando}
          onCerrar={() => setEditando(null)}
          onGuardado={() => { setEditando(null); recargar(true); }}
        />
      )}

      {agregando && (
        <ModalAgregarProducto
          onCerrar={() => setAgregando(false)}
          onGuardado={() => { setAgregando(false); recargar(true); }}
        />
      )}
    </div>
  );
};

// ── Modal editar stock ─────────────────────────────────────────────────────
const ModalEditarStock = ({ item, onCerrar, onGuardado }: {
  item: ItemInventario; onCerrar: () => void; onGuardado: () => void;
}) => {
  const [stockInicial, setStockInicial] = useState(String(item.stockInicial));
  const [stockActual,  setStockActual]  = useState(String(item.stockActual));
  const [unidad,       setUnidad]       = useState(item.unidad);
  const [error,  setError]    = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      await api.patch(`/inventario/${item.id_inventario}`, {
        stockInicial: Number(stockInicial),
        stockActual:  Number(stockActual),
        unidad: unidad.trim() || 'unidad',
      });
      onGuardado();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal abierto titulo={`Stock — ${item.nombre}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="space-y-4">
        {error && <Aviso>{error}</Aviso>}
        <p className="text-sm text-tinta-3">
          Vendido hoy: <b className="text-amber-600 dark:text-amber-400">{item.vendidoHoy} {item.unidad}(s)</b> —
          el stock disponible se calcula automáticamente restando las ventas del día.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Campo
            etiqueta="Stock inicial del día"
            type="number" min="0" step="1"
            value={stockInicial}
            onChange={(e) => setStockInicial(e.target.value)}
            ayuda="Cantidad con la que empezaste el día"
            required
          />
          <Campo
            etiqueta="Stock actual en bodega"
            type="number" min="0" step="1"
            value={stockActual}
            onChange={(e) => setStockActual(e.target.value)}
            ayuda="Para ajustes manuales (reposición, etc.)"
            required
          />
        </div>
        <Campo
          etiqueta="Unidad"
          value={unidad}
          onChange={(e) => setUnidad(e.target.value)}
          ayuda='Ej: botella, lata, caja'
        />
        <div className="rounded-xl bg-fondo p-3 text-sm">
          <p className="text-tinta-3">
            Disponible estimado:{' '}
            <b className="text-lg text-tinta">
              {Math.max(0, Number(stockActual || 0) - item.vendidoHoy)}
            </b>
            {' '}{unidad}(s)
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Boton type="button" variante="secundario" onClick={onCerrar}>Cancelar</Boton>
          <Boton type="submit" cargando={guardando}>Guardar</Boton>
        </div>
      </form>
    </Modal>
  );
};

// ── Modal agregar producto ─────────────────────────────────────────────────
const ModalAgregarProducto = ({ onCerrar, onGuardado }: { onCerrar: () => void; onGuardado: () => void }) => {
  const { datos: bebidas } = useDatos(() => api.get<ProductoBebida[]>('/inventario/bebidas').then((r) => r.data));
  const [productoId, setProductoId] = useState('');
  const [stockInicial, setStockInicial] = useState('');
  const [unidad, setUnidad] = useState('unidad');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!productoId) { setError('Elige un producto'); return; }
    setGuardando(true);
    setError('');
    try {
      await api.post('/inventario', {
        productoId: Number(productoId),
        stockInicial: Number(stockInicial || 0),
        unidad: unidad.trim() || 'unidad',
      });
      onGuardado();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal abierto titulo="Agregar al inventario" onCerrar={onCerrar}>
      <form onSubmit={guardar} className="space-y-4">
        {error && <Aviso>{error}</Aviso>}
        <Selector etiqueta="Producto" value={productoId} onChange={(e) => setProductoId(e.target.value)} required>
          <option value="">— Elige una bebida —</option>
          {(bebidas ?? []).map((b) => (
            <option key={b.id_productos} value={b.id_productos}>{b.nombre}</option>
          ))}
        </Selector>
        <div className="grid grid-cols-2 gap-3">
          <Campo
            etiqueta="Stock inicial"
            type="number" min="0" step="1"
            value={stockInicial}
            onChange={(e) => setStockInicial(e.target.value)}
            placeholder="0"
          />
          <Campo
            etiqueta="Unidad"
            value={unidad}
            onChange={(e) => setUnidad(e.target.value)}
            placeholder="botella, lata…"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Boton type="button" variante="secundario" onClick={onCerrar}>Cancelar</Boton>
          <Boton type="submit" cargando={guardando}>Agregar</Boton>
        </div>
      </form>
    </Modal>
  );
};

export default Inventario;
