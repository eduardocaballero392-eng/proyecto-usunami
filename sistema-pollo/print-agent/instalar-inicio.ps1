# Deja el Print Agent listo para el personal:
#   - arranca solo al iniciar sesión en Windows (ventana minimizada)
#   - ícono "Encender impresoras" en el Escritorio (si se hace doble clic y ya estaba encendido, no pasa nada)
# Uso: powershell -ExecutionPolicy Bypass -File instalar-inicio.ps1
# Para quitarlo: borra "Print Agent La Parrillita" de shell:startup (Win + R) y el ícono del Escritorio.
$carpeta = $PSScriptRoot
$bat = Join-Path $carpeta 'iniciar-agente.bat'
$wsh = New-Object -ComObject WScript.Shell

function Crear-Acceso($ruta, $ventana) {
  $lnk = $wsh.CreateShortcut($ruta)
  $lnk.TargetPath = $bat
  $lnk.WorkingDirectory = $carpeta
  $lnk.WindowStyle = $ventana
  $lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,16" # ícono de impresora
  $lnk.Description = 'Imprime los tickets de La Parrillita en las impresoras Bluetooth'
  $lnk.Save()
  Write-Output "Acceso directo: $ruta"
}

$inicio = Join-Path ([Environment]::GetFolderPath('Startup')) 'Print Agent La Parrillita.lnk'
Crear-Acceso $inicio 7 # minimizada al arrancar Windows
Crear-Acceso (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Encender impresoras.lnk') 1

# Arrancarlo ahora mismo (si ya estaba encendido, la ventana nueva lo detecta y se cierra sola)
Start-Process -FilePath $inicio
Write-Output 'Print Agent iniciado (ventana minimizada en la barra de tareas)'
