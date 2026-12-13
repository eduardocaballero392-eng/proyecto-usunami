# Hace que el Print Agent arranque solo al iniciar sesión en Windows (ventana minimizada).
# Uso: powershell -ExecutionPolicy Bypass -File instalar-inicio.ps1
# Para quitarlo: borra "Print Agent La Parrillita" de la carpeta shell:startup (Win + R).
$carpeta = $PSScriptRoot
$bat = Join-Path $carpeta 'iniciar-agente.bat'
$inicio = [Environment]::GetFolderPath('Startup')
$acceso = Join-Path $inicio 'Print Agent La Parrillita.lnk'

$wsh = New-Object -ComObject WScript.Shell
$lnk = $wsh.CreateShortcut($acceso)
$lnk.TargetPath = $bat
$lnk.WorkingDirectory = $carpeta
$lnk.WindowStyle = 7 # minimizada
$lnk.Description = 'Imprime los tickets de La Parrillita en las impresoras Bluetooth'
$lnk.Save()
Write-Output "Acceso directo creado: $acceso"

# Arrancarlo ahora mismo, sin esperar a reiniciar
Start-Process -FilePath $acceso
Write-Output 'Print Agent iniciado (ventana minimizada en la barra de tareas)'
