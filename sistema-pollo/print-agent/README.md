# Print Agent — La Parrillita

Programa que corre en la laptop del local, emparejada por Bluetooth con las impresoras térmicas.
Reemplaza a la página `/impresion` abierta en Chrome: no necesita navegador ni que nadie elija puertos.

```
Azure (servidor)                         Laptop (Print Agent)                 Impresoras BT
 pedido → tabla impresiones ──aviso SSE──▶ GET /impresion/pendientes
                                           ESC/POS por área ──── COMx ────▶  PARRILLA / BROASTER / CAJA
          ◀── POST /impresion/:id/resultado (ok | error)
```

- El servidor convierte cada ticket a ESC/POS; el agente sólo envía los bytes al puerto COM del área.
- Si la laptop se apaga o pierde internet, los tickets esperan en el servidor y salen al reconectar
  (sólo los de las últimas 12 horas). Los que fallan se reintentan hasta 3 veces.
- El servidor debe tener `PRINTER_MODE=navegador` en `backend/.env`.

## Instalación (una sola vez)

Requiere Node.js 18 o superior.

1. Empareja las impresoras en **Configuración de Windows → Bluetooth**. Cada una aparece como un puerto COM.
2. En esta carpeta:
   ```powershell
   npm install
   copy config.ejemplo.json config.json
   npm run puertos
   ```
3. Edita `config.json` y pon el puerto COM de cada área (`PARRILLA`, `BROASTER`, `CAJA`…).
   Un mismo puerto puede servir a varias áreas.
4. Comprueba cada impresora: `npm run prueba` (o `npm run prueba -- PARRILLA`).
5. Activa la laptop con un usuario de Caja o Administrador: `npm run activar`.
   Guarda un token de estación en `.token` (dura 180 días); la contraseña no se guarda.

## Uso

```powershell
npm start
```

o doble clic en `iniciar-agente.bat` (se reinicia solo si se cierra por un error).

Para que arranque solo con Windows (ventana minimizada), ejecuta una vez:

```powershell
powershell -ExecutionPolicy Bypass -File instalar-inicio.ps1
```

Crea el acceso directo "Print Agent La Parrillita" en `shell:startup`, el ícono **"Encender impresoras"** en el Escritorio para el personal, y lo inicia en ese momento. Abrirlo dos veces no hace daño: la segunda ventana detecta que ya está encendido y se cierra sola.
Para quitarlo, borra ese acceso directo (`Win + R` → `shell:startup`).

Los registros quedan en `logs/agente-AAAA-MM-DD.log`.

## Problemas comunes

| Mensaje | Qué hacer |
|---|---|
| `Esta laptop no está activada` / `rechazó la autorización` | `npm run activar` de nuevo (token vencido o usuario desactivado). |
| `No se pudo conectar con COMx` | Enciende la impresora y acércala; revisa el puerto con `npm run puertos`. |
| `El área X no tiene puerto COM` | Agrega el área en `impresoras` de `config.json`. |
| `PRINTER_MODE=...` | En el servidor, pon `PRINTER_MODE=navegador` en `backend/.env` y reinicia la app. |

Usa una sola estación: no dejes abierta a la vez la página `/impresion` activada, porque se repartirían los tickets entre las dos.
