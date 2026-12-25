@echo off
setlocal
set "PLAYER_FILE=%~dp0dist\FrameRestore.html"
powershell.exe -NoProfile -Command "$p=(Get-Item -LiteralPath $env:PLAYER_FILE).FullName; $u=([Uri]$p).AbsoluteUri; $paths=@((Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),(Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),(Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')); $browser=$paths | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1; if($browser){Start-Process -FilePath $browser -ArgumentList ('--app='+$u)}else{Start-Process -FilePath $p}"
