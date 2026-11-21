/**
 * BLE Server — reemplazado por comunicación directa vía puerto COM.
 * La impresora FD-58L se usa a través de \\.\COM7 (Bluetooth emparejado en Windows).
 * Este archivo existe solo para no romper imports existentes.
 */

export const bleServer = {
  start: async () => { /* no-op: se usa COM directamente */ },
  stop:  async () => { /* no-op */ },
};
