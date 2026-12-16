import { ReactNode, useState } from 'react';
import api from '../../api/cliente';
import { AnalisisPeriodo, PagoTurno, TurnoDetalle, TurnoReporte } from '../../api/tipos';
import { Aviso, Modal, Spinner, Tarjeta, useDatos } from '../../components/ui';
import { BarrasRanking, GraficoPastel, Kpi, LineaTiempo, TarjetaGrafico, Variacion } from '../../components/charts/Graficos';
import { S, Scorto, fechaCorta, fechaHora, hora, hoyLima, num, sumarDias, variacion } from '../../utils/formato';

type Preset = 'hoy' | 'ayer' | 'semana' | 'semana_ant' | 'mes' | 'mes_ant' | 'dia' | 'rango';

/** Lunes de la semana de `f` */
const lunes = (f: string) => {
  const dia = new Date(`${f}T12:00:00Z`).getUTCDay();
  return sumarDias(f, -((dia + 6) % 7));
};

const calcularRango = (p: Preset, desde: string, hasta: string, dia: string): [string, string] => {
  const hoy = hoyLima();
  switch (p) {
    case 'dia':
      return [dia, dia];
    case 'hoy':
      return [hoy, hoy];
    case 'ayer':
      return [sumarDias(hoy, -1), sumarDias(hoy, -1)];
    case 'semana':
      return [lunes(hoy), hoy];
    case 'semana_ant':
      return [sumarDias(lunes(hoy), -7), sumarDias(lunes(hoy), -1)];
    case 'mes':
      return [`${hoy.slice(0, 7)}-01`, hoy];
    case 'mes_ant': {
      const fin = sumarDias(`${hoy.slice(0, 7)}-01`, -1);
      return [`${fin.slice(0, 7)}-01`, fin];
    }
    default:
      return [desde, hasta];
  }
};

const PRESETS: { valor: Preset; texto: string }[] = [
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'ayer', texto: 'Ayer' },
  { valor: 'semana', texto: 'Esta semana' },
  { valor: 'semana_ant', texto: 'Semana anterior' },
  { valor: 'mes', texto: 'Este mes' },
  { valor: 'mes_ant', texto: 'Mes anterior' },
  { valor: 'dia', texto: 'Personalizado (un día)' },
  { valor: 'rango', texto: 'Rango de fechas' },
];

type Metodo = 'EFECTIVO' | 'YAPE' | 'PLIN';

const TIPOS: Record<string, string> = { MESA: 'Mesa', LLEVAR: 'Llevar', DELIVERY: 'Delivery' };

/** Monto con signo: "Falta" en rojo, "Sobra" neutro, "Cuadra" en verde. */
const Diferencia = ({ valor }: { valor: number }) =>
  valor === 0 ? (
    <span className="text-green-700 dark:text-green-400">✓ Cuadra</span>
  ) : (
    <span className={valor < 0 ? 'text-red-700 dark:text-red-400' : 'text-tinta'}>
      {valor < 0 ? '▼ Falta ' : '▲ Sobra '}
      {S(Math.abs(valor))}
    </span>
  );

const EstadoLinea = ({ ok, titulo, detalle }: { ok: boolean | null; titulo: string; detalle: ReactNode }) => (
  <li className="flex items-start gap-3 px-4 py-2.5">
    <span
      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${ok === null ? 'bg-tinta-3' : ok ? 'bg-green-600' : 'bg-red-600'}`}
      aria-hidden
    >
      {ok === null ? '…' : ok ? '✓' : '!'}
    </span>
    <div className="min-w-0">
      <p className="font-semibold">{titulo}</p>
      <div className="text-tinta-2">{detalle}</div>
    </div>
  </li>
);

/** Detalle de un cierre de caja: de dónde sale el esperado y cada cobro del turno. */
const DetalleCierre = ({ turnoId, onCerrar }: { turnoId: number; onCerrar: () => void }) => {
  const { datos: t, error, cargando } = useDatos(() => api.get<TurnoDetalle>(`/reportes/turnos/${turnoId}`).then((r) => r.data), [turnoId]);
  const [metodo, setMetodo] = useState<Metodo>('EFECTIVO');
  const pagos = t?.pagos.filter((p) => p.metodo === metodo) ?? [];
  const cobrado = pagos.reduce((s, p) => s + p.monto, 0);
  const vueltos = pagos.reduce((s, p) => s + p.vuelto, 0);
  // Pedidos cuyo cobro (sumando todas sus formas de pago) no llega al total del pedido
  const incompletos = Object.values(
    (t?.pagos ?? []).reduce<Record<number, { p: PagoTurno; pagadoC: number }>>((acc, x) => {
      (acc[x.pedidoId] ??= { p: x, pagadoC: 0 }).pagadoC += Math.round(x.monto * 100);
      return acc;
    }, {})
  ).filter((x) => x.pagadoC < Math.round(x.p.totalPedido * 100));
  const totalMetodo = (m: Metodo) => (t?.pagos ?? []).filter((p) => p.metodo === m).reduce((s, p) => s + p.monto, 0);
  const resumen = (m: Metodo) => {
    const lista = t?.pagos.filter((p) => p.metodo === m) ?? [];
    return `${METODOS[m]} · ${lista.length} cobro(s) · ${S(lista.reduce((s, p) => s + p.monto, 0))}`;
  };

  return (
    <Modal abierto titulo={t ? `Cierre de caja · ${t.cajero}` : 'Cierre de caja'} onCerrar={onCerrar} ancho="max-w-3xl">
      {error && <Aviso>{error}</Aviso>}
      {!t ? (
        cargando && <Spinner texto="Cargando detalle…" />
      ) : (
        <div className="space-y-5">
          {t.diferencia !== null && t.diferencia < 0 && (
            <Aviso tipo="info">
              Faltan <b>{S(Math.abs(t.diferencia))}</b> en la caja. Revisa abajo los cobros en efectivo: un vuelto mal entregado, un pago
              registrado como efectivo que en realidad fue Yape/Plin, o una salida de dinero no registrada son las causas más comunes.
            </Aviso>
          )}
          {t.diferencia !== null && t.diferencia > 0 && (
            <Aviso tipo="info">
              Sobran <b>{S(t.diferencia)}</b> en la caja. Puede ser un vuelto no entregado o un pago Yape/Plin registrado como efectivo por error.
            </Aviso>
          )}

          {/* Cobros del turno, contados como lo haría una persona */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">¿Qué se cobró en este turno?</h3>
              <select value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)} className="h-9 rounded-lg border border-borde bg-superficie px-2 text-sm" aria-label="Forma de pago">
                {(['EFECTIVO', 'YAPE', 'PLIN'] as const).map((m) => (
                  <option key={m} value={m}>
                    {resumen(m)}
                  </option>
                ))}
              </select>
            </div>
            {!pagos.length ? (
              <p className="py-6 text-center text-sm text-tinta-3">En este turno no se cobró nada con {METODOS[metodo]}</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-tinta-2">
                  Se cobraron <b>{num(pagos.length)}</b> pedido(s) con {METODOS[metodo]} por un total de <b>{S(cobrado)}</b>
                  {metodo === 'EFECTIVO' && vueltos > 0 && (
                    <>
                      {' '}
                      y se entregaron <b>{S(vueltos)}</b> de vuelto
                    </>
                  )}
                  .
                </p>
                <ul className="max-h-80 divide-y divide-borde/60 overflow-auto rounded-xl border border-borde">
                  {pagos.map((p) => {
                    const donde = p.tipo === 'MESA' ? `Mesa ${p.mesas ?? ''}`.trim() : TIPOS[p.tipo] === 'Llevar' ? 'Para llevar' : TIPOS[p.tipo] ?? p.tipo;
                    const conVuelto = p.metodo === 'EFECTIVO' && p.montoRecibido !== null && p.montoRecibido > p.monto;
                    return (
                      <li key={p.id_pagos} className="flex items-start justify-between gap-3 px-4 py-2.5">
                        <div className="min-w-0">
                          <p className="font-medium">{donde}</p>
                          <p className="text-xs text-tinta-3">
                            Atendió {p.mozo} · Pedido #{p.pedidoId}
                            {p.comprobante ? ` · Boleta ${p.comprobante}` : ''}
                          </p>
                        </div>
                        <div className="num shrink-0 text-right">
                          <p className="font-semibold">{S(p.monto)}</p>
                          <p className="text-xs text-tinta-3">
                            {p.metodo !== 'EFECTIVO'
                              ? `Pagó por ${METODOS[p.metodo]}`
                              : conVuelto
                                ? `Pagó con ${S(p.montoRecibido!)} · vuelto ${S(p.vuelto)}`
                                : 'Pagó exacto'}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>

          {/* Resumen final: cada forma de pago y qué pudo pasar */}
          <div>
            <h3 className="mb-2 font-semibold">Resumen final</h3>
            <ul className="divide-y divide-borde/60 rounded-xl border border-borde text-sm">
              <EstadoLinea
                ok={t.diferencia === null ? null : t.diferencia === 0}
                titulo="Efectivo"
                detalle={
                  t.diferencia === null
                    ? 'La caja aún no se ha cerrado'
                    : t.diferencia === 0
                      ? `Todo listo: había ${S(t.montoFinal ?? 0)} y se contó lo mismo`
                      : t.diferencia < 0
                        ? `Faltan ${S(Math.abs(t.diferencia))}: debía haber ${S(t.montoEsperado ?? 0)} y se contaron ${S(t.montoFinal ?? 0)}`
                        : `Sobran ${S(t.diferencia)}: debía haber ${S(t.montoEsperado ?? 0)} y se contaron ${S(t.montoFinal ?? 0)}`
                }
              />
              {(['YAPE', 'PLIN'] as const).map((m) => (
                <EstadoLinea
                  key={m}
                  ok
                  titulo={METODOS[m]}
                  detalle={
                    totalMetodo(m) > 0
                      ? `Listo: se registraron ${S(totalMetodo(m))}. Confírmalo con lo que llegó al celular de ${METODOS[m]}`
                      : `Listo: no hubo cobros con ${METODOS[m]}`
                  }
                />
              ))}
              <EstadoLinea
                ok={incompletos.length === 0}
                titulo="Pedidos"
                detalle={
                  incompletos.length === 0 ? (
                    'Todo listo: cada pedido se cobró completo'
                  ) : (
                    <>
                      {incompletos.length} pedido(s) no se cobraron completos:
                      {incompletos.map(({ p, pagadoC }) => (
                        <span key={p.pedidoId} className="block">
                          · Pedido #{p.pedidoId} ({p.tipo === 'MESA' ? `Mesa ${p.mesas ?? ''}` : TIPOS[p.tipo] ?? p.tipo}): costaba {S(p.totalPedido)} y se cobró {S(pagadoC / 100)} —
                          faltó cobrar {S(p.totalPedido - pagadoC / 100)}
                        </span>
                      ))}
                    </>
                  )
                }
              />
            </ul>

            {t.diferencia !== null && t.diferencia !== 0 && (
              <div className="mt-3 rounded-xl bg-fondo px-4 py-3 text-sm">
                <p className="mb-1 font-semibold">¿Qué pudo pasar?</p>
                {t.diferencia < 0 ? (
                  incompletos.length ? (
                    <p>Hay pedidos mal registrados o que no se terminaron de cobrar (ver arriba). Revisa esos pedidos primero.</p>
                  ) : (
                    <p>
                      Todos los pedidos se registraron y cobraron bien, así que la diferencia no viene de un pedido. El dinero salió de la caja:
                      un vuelto mal dado, un pago que en realidad fue por Yape o Plin pero se marcó como efectivo, un retiro que no se anotó, o
                      pérdida o robo. Conversa con {t.cajero}.
                    </p>
                  )
                ) : (
                  <p>Hay más dinero del que debería: puede ser un vuelto que no se entregó o un pago por Yape o Plin que se marcó como efectivo.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};

const METODOS: Record<string, string> = { EFECTIVO: 'Efectivo', YAPE: 'Yape', PLIN: 'Plin' };

/** RF-027 … RF-033 */
const Reportes = () => {
  const [preset, setPreset] = useState<Preset>('mes');
  const [desdeP, setDesdeP] = useState(sumarDias(hoyLima(), -6));
  const [hastaP, setHastaP] = useState(hoyLima());
  const [diaP, setDiaP] = useState(hoyLima());
  const [limite, setLimite] = useState(10);
  const [turnoVer, setTurnoVer] = useState<number | null>(null);
  const [desde, hasta] = calcularRango(preset, desdeP, hastaP, diaP);

  const { datos: a, error, cargando } = useDatos(
    () => api.get<AnalisisPeriodo>('/reportes/periodo', { params: { desde, hasta, limite } }).then((r) => r.data),
    [desde, hasta, limite]
  );
  const turnos = useDatos(() => api.get<TurnoReporte[]>('/reportes/turnos', { params: { desde, hasta } }).then((r) => r.data), [desde, hasta]);

  const unDia = desde === hasta;
  const totalMetodos = a?.ventas.porMetodo.reduce((s, m) => s + m.total, 0) ?? 0;
  const conHoras = a?.horas.filter((h) => h.pedidos > 0).map((h) => h.hora) ?? [];
  const horas = a?.horas.filter((h) => h.hora >= Math.min(11, ...conHoras) && h.hora <= Math.max(23, ...conHoras)) ?? [];
  const pico = horas.reduce<number | null>((max, h, i) => (h.total > (max !== null ? horas[max].total : 0) ? i : max), null);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Reportes</h1>
        <p className="text-sm text-tinta-3">
          {unDia ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`} · sólo pedidos cobrados, sin anulados
        </p>
      </header>

      {/* Filtros: una sola fila encima de todos los gráficos */}
      <div className="sticky top-[104px] z-10 -mx-4 flex flex-wrap items-end gap-2 border-b border-borde bg-fondo/95 px-4 py-3 backdrop-blur lg:top-0 lg:mx-0 lg:rounded-2xl lg:border lg:bg-superficie/95">
        <label className="text-xs text-tinta-3">
          Período
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as Preset)}
            className="block h-9 min-w-[200px] rounded-lg border border-borde bg-superficie px-2 text-sm font-medium text-tinta"
          >
            {PRESETS.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.texto}
              </option>
            ))}
          </select>
        </label>
        {preset === 'dia' && (
          <label className="text-xs text-tinta-3">
            Día
            <input type="date" value={diaP} max={hoyLima()} onChange={(e) => e.target.value && setDiaP(e.target.value)} className="block h-9 rounded-lg border border-borde bg-superficie px-2 text-sm text-tinta" />
          </label>
        )}
        {preset === 'rango' && (
          <div className="flex items-end gap-2">
            <label className="text-xs text-tinta-3">
              Desde
              <input type="date" value={desdeP} max={hastaP} onChange={(e) => e.target.value && setDesdeP(e.target.value)} className="block h-9 rounded-lg border border-borde bg-superficie px-2 text-sm text-tinta" />
            </label>
            <label className="text-xs text-tinta-3">
              Hasta
              <input type="date" value={hastaP} min={desdeP} max={hoyLima()} onChange={(e) => e.target.value && setHastaP(e.target.value)} className="block h-9 rounded-lg border border-borde bg-superficie px-2 text-sm text-tinta" />
            </label>
          </div>
        )}
        {cargando && a && <span className="text-xs text-tinta-3">Actualizando…</span>}
      </div>

      {error && <Aviso>{error}</Aviso>}
      {!a ? (
        cargando && <Spinner texto="Calculando reportes…" />
      ) : (
        <>
          {/* RF-027: resumen */}
          <Tarjeta>
            <div className="grid gap-6 sm:grid-cols-3">
              <Kpi heroe etiqueta="Total vendido" valor={S(a.ventas.ventas)} pie={<Variacion pct={variacion(a.ventas.ventas, a.ventas.anterior.ventas)} contexto="vs. período anterior" />} />
              <Kpi etiqueta="Pedidos" valor={num(a.ventas.pedidos)} pie={<Variacion pct={variacion(a.ventas.pedidos, a.ventas.anterior.pedidos)} contexto="vs. período anterior" />} />
              <Kpi etiqueta="Pedidos anulados" valor={num(a.ventas.anulados.pedidos)} pie={<p className="text-xs text-tinta-3">{S(a.ventas.anulados.monto)} no facturados</p>} />
            </div>
          </Tarjeta>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              {unDia ? (
                <TarjetaGrafico
                  titulo="Ventas por hora"
                  subtitulo="Hora en que se tomó el pedido"
                  filas={a.ventas.pedidos ? horas : []}
                  columnas={[
                    { titulo: 'Hora', valor: (h) => `${hora(h.hora)}–${hora(h.hora + 1)}` },
                    { titulo: 'Pedidos', valor: (h) => num(h.pedidos), derecha: true },
                    { titulo: 'Total', valor: (h) => S(h.total), derecha: true },
                  ]}
                >
                  <LineaTiempo
                    puntos={horas.map((h) => ({ etiqueta: hora(h.hora), detalle: `${hora(h.hora)} – ${hora(h.hora + 1)}`, valor: h.total, extra: `${h.pedidos} pedido(s)` }))}
                    formatoY={Scorto}
                    formatoValor={S}
                    marcar={pico}
                  />
                </TarjetaGrafico>
              ) : (
                <TarjetaGrafico
                  titulo="Ventas por día"
                  filas={a.ventas.pedidos ? a.ventas.porDia : []}
                  columnas={[
                    { titulo: 'Fecha', valor: (d) => fechaCorta(d.fecha) },
                    { titulo: 'Pedidos', valor: (d) => num(d.pedidos), derecha: true },
                    { titulo: 'Total', valor: (d) => S(d.total), derecha: true },
                  ]}
                >
                  <LineaTiempo
                    puntos={a.ventas.porDia.map((d) => ({ etiqueta: fechaCorta(d.fecha).replace(/^\w+\.? /, ''), detalle: fechaCorta(d.fecha), valor: d.total, extra: `${d.pedidos} pedido(s)` }))}
                    formatoY={Scorto}
                    formatoValor={S}
                  />
                </TarjetaGrafico>
              )}
            </div>

            {/* RF-027: desglose por método de pago */}
            <TarjetaGrafico
              titulo="Métodos de pago"
              subtitulo={`${num(a.ventas.porMetodo.reduce((s, m) => s + m.pagos, 0))} pagos registrados`}
              filas={totalMetodos ? a.ventas.porMetodo : []}
              columnas={[
                { titulo: 'Método', valor: (m) => METODOS[m.metodo] },
                { titulo: 'Pagos', valor: (m) => num(m.pagos), derecha: true },
                { titulo: 'Total', valor: (m) => S(m.total), derecha: true },
                { titulo: '%', valor: (m) => `${((m.total / totalMetodos) * 100).toFixed(1)}%`, derecha: true },
              ]}
            >
              <BarrasRanking
                max={totalMetodos}
                filas={[...a.ventas.porMetodo]
                  .sort((x, y) => y.total - x.total)
                  .map((m) => ({
                    clave: m.metodo,
                    etiqueta: METODOS[m.metodo],
                    valor: m.total,
                    texto: `${((m.total / totalMetodos) * 100).toFixed(0)}%`,
                    tooltip: `${S(m.total)} · ${num(m.pagos)} pagos`,
                  }))}
              />
              <p className="mt-3 text-xs text-tinta-3">Porcentaje sobre el total cobrado</p>
            </TarjetaGrafico>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* RF-028 */}
            <TarjetaGrafico
              titulo="Productos más vendidos"
              subtitulo="Por unidades vendidas"
              filas={a.productos}
              acciones={
                <select value={limite} onChange={(e) => setLimite(Number(e.target.value))} className="h-9 rounded-lg border border-borde bg-superficie px-2 text-xs" aria-label="Cantidad de productos">
                  {[10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      Top {n}
                    </option>
                  ))}
                </select>
              }
              columnas={[
                { titulo: 'Producto', valor: (p) => p.nombre },
                { titulo: 'Categoría', valor: (p) => p.categoria },
                { titulo: 'Unid.', valor: (p) => num(p.cantidad), derecha: true },
                { titulo: 'Total', valor: (p) => S(p.total), derecha: true },
              ]}
            >
              <BarrasRanking
                filas={a.productos.map((p) => ({
                  clave: p.id_productos,
                  etiqueta: p.nombre,
                  valor: p.cantidad,
                  texto: `${num(p.cantidad)} u.`,
                  tooltip: `${p.categoria} · ${S(p.total)} facturado`,
                }))}
              />
            </TarjetaGrafico>

            <div className="space-y-5">
              {/* RF-030 */}
              <TarjetaGrafico
                titulo="Ventas por categoría"
                filas={a.categorias}
                columnas={[
                  { titulo: 'Categoría', valor: (c) => c.nombre },
                  { titulo: 'Unid.', valor: (c) => num(c.cantidad), derecha: true },
                  { titulo: 'Total', valor: (c) => S(c.total), derecha: true },
                  { titulo: '%', valor: (c) => `${c.porcentaje}%`, derecha: true },
                ]}
              >
                <GraficoPastel
                  centro={{ valor: Scorto(a.categorias.reduce((s, c) => s + c.total, 0)), etiqueta: 'Total' }}
                  porciones={a.categorias.map((c) => ({
                    clave: c.id_categorias,
                    etiqueta: c.nombre,
                    valor: c.total,
                    texto: `${c.porcentaje}%`,
                    tooltip: `${S(c.total)} · ${num(c.cantidad)} unidades`,
                  }))}
                />
              </TarjetaGrafico>

              {/* RF-031 */}
              <TarjetaGrafico
                titulo="Carga por área de producción"
                subtitulo="Ítems preparados"
                filas={a.areas}
                columnas={[
                  { titulo: 'Área', valor: (x) => x.nombre },
                  { titulo: 'Ítems', valor: (x) => num(x.items), derecha: true },
                  { titulo: 'Total', valor: (x) => S(x.total), derecha: true },
                ]}
              >
                <BarrasRanking
                  filas={a.areas.map((x) => ({
                    clave: x.id_areas,
                    etiqueta: x.nombre.charAt(0) + x.nombre.slice(1).toLowerCase(),
                    valor: x.items,
                    texto: `${num(x.items)} ítems`,
                    tooltip: `${S(x.total)} facturado`,
                  }))}
                />
              </TarjetaGrafico>
            </div>
          </div>

          <div>
            {/* RF-029 */}
            <TarjetaGrafico
              titulo="Desempeño por mozo"
              filas={a.mozos}
              columnas={[
                { titulo: 'Mozo', valor: (m) => m.nombre },
                { titulo: 'Pedidos', valor: (m) => num(m.pedidos), derecha: true },
                { titulo: 'Total', valor: (m) => S(m.total), derecha: true },
                { titulo: 'Ticket prom.', valor: (m) => S(m.ticketPromedio), derecha: true },
              ]}
            >
              <BarrasRanking
                filas={a.mozos.map((m) => ({
                  clave: m.id_usuarios,
                  etiqueta: m.nombre,
                  sub: `${num(m.pedidos)} pedidos · ticket ${S(m.ticketPromedio)}`,
                  valor: m.total,
                  texto: Scorto(m.total),
                  tooltip: S(m.total),
                }))}
              />
            </TarjetaGrafico>

          </div>

          {/* RF-033 */}
          <Tarjeta>
            <h3 className="mb-1 font-semibold">Cierres de caja</h3>
            <p className="mb-4 text-sm text-tinta-3">Diferencia = efectivo contado − efectivo esperado · toca un cierre para ver su detalle</p>
            {turnos.error && <Aviso>{turnos.error}</Aviso>}
            {!turnos.datos?.length ? (
              <p className="py-6 text-center text-sm text-tinta-3">Sin turnos en este período</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-left text-tinta-3">
                    <tr className="border-b border-borde">
                      <th className="py-2 pr-3 font-medium">Cajero</th>
                      <th className="py-2 pr-3 font-medium">Apertura</th>
                      <th className="py-2 pr-3 font-medium">Cierre</th>
                      <th className="py-2 pr-3 text-right font-medium">Inicial</th>
                      <th className="py-2 pr-3 text-right font-medium">Efectivo</th>
                      <th className="py-2 pr-3 text-right font-medium">Yape</th>
                      <th className="py-2 pr-3 text-right font-medium">Plin</th>
                      <th className="py-2 pr-3 text-right font-medium">Esperado</th>
                      <th className="py-2 pr-3 text-right font-medium">Contado</th>
                      <th className="py-2 text-right font-medium">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {turnos.datos.map((t) => (
                      <tr
                        key={t.id_turnos_caja}
                        onClick={() => setTurnoVer(t.id_turnos_caja)}
                        className={`cursor-pointer border-b border-borde/60 hover:bg-fondo ${t.diferencia ? 'bg-red-500/5' : ''}`}
                      >
                        <td className="py-2 pr-3">{t.cajero}</td>
                        <td className="py-2 pr-3">{fechaHora(t.apertura)}</td>
                        <td className="py-2 pr-3">{t.cierre ? fechaHora(t.cierre) : <span className="font-medium text-amber-700 dark:text-amber-400">Abierta</span>}</td>
                        <td className="py-2 pr-3 text-right">{S(t.montoInicial)}</td>
                        <td className="py-2 pr-3 text-right">{S(t.efectivo)}</td>
                        <td className="py-2 pr-3 text-right">{S(t.yape)}</td>
                        <td className="py-2 pr-3 text-right">{S(t.plin)}</td>
                        <td className="py-2 pr-3 text-right">{t.montoEsperado !== null ? S(t.montoEsperado) : '—'}</td>
                        <td className="py-2 pr-3 text-right">{t.montoFinal !== null ? S(t.montoFinal) : '—'}</td>
                        <td className="py-2 text-right font-semibold">
                          {t.diferencia === null ? (
                            '—'
                          ) : t.diferencia === 0 ? (
                            <Diferencia valor={0} />
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setTurnoVer(t.id_turnos_caja);
                              }}
                              className="rounded-md px-1.5 py-0.5 underline decoration-dotted underline-offset-4 hover:bg-fondo"
                              title="Ver detalle del descuadre"
                            >
                              <Diferencia valor={t.diferencia} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>
          {turnoVer !== null && <DetalleCierre turnoId={turnoVer} onCerrar={() => setTurnoVer(null)} />}
        </>
      )}
    </div>
  );
};

export default Reportes;
