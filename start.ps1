# Start ClipDraft at http://localhost:8765 (needs Python + internet for fonts and the AI cutout model)
Set-Location $PSScriptRoot
Start-Process "http://localhost:8765"
python -m http.server 8765
