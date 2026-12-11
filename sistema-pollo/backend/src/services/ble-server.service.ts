/**
 * BLE Server — reemplazado por comunicación directa vía puerto COM.
 * La impresora FD-58L se usa a través de \\.\COM7 (Bluetooth emparejado en Windows).
 * Este archivo existe solo para no romper imports existentes (printer.service.ts):
 * cualquier intento de imprimir por BLE falla con un mensaje claro.
 */

const NO_DISPONIBLE = 'El servidor BLE ya no se usa: configura PRINTER_MODE=bluetooth (puerto COM) o PRINTER_MODE=navegador';

export const bleServer = {
  start: async () => { /* no-op: se usa COM directamente */ },
  stop:  async () => { /* no-op */ },
  registerPrinter: (_nombre: string) => { /* no-op */ },
  ensureConnection: async (_nombre: string): Promise<void> => { throw new Error(NO_DISPONIBLE); },
  isConnected: (_nombre: string) => false,
  write: async (_nombre: string, _datos: Buffer): Promise<void> => { throw new Error(NO_DISPONIBLE); },
  getStatus: (): Record<string, unknown> => ({}),
};
