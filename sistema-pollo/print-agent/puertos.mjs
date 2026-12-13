/** Lista los puertos COM de esta laptop (las impresoras Bluetooth emparejadas aparecen como COMx). */
import { SerialPort } from 'serialport';

const puertos = await SerialPort.list();
if (!puertos.length) console.log('No se encontraron puertos COM. Empareja las impresoras por Bluetooth en Windows.');
for (const p of puertos) console.log(`${p.path.padEnd(7)} ${p.friendlyName ?? p.manufacturer ?? ''}`);
