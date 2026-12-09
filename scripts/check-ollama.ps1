# Checks the optional local language model for AI-03 against a running Ollama on this computer.
#   ollama pull qwen2.5:3b
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-ollama.ps1
# Runs the AI service's own client (services/ai/app/llm.py) with the same prompt, schema and
# 4-second timeout, on a few problems. Free and local: nothing leaves this computer.
param([string]$Url = 'http://127.0.0.1:11434', [string]$Model = 'qwen2.5:3b')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path (Split-Path $PSScriptRoot -Parent) 'services/ai')
try { $tags = Invoke-RestMethod "$Url/api/tags" -TimeoutSec 5 } catch { throw "Ollama is not answering at $Url. Start the Ollama app first." }
$names = @($tags.models | ForEach-Object { $_.name })
if ($names -notcontains $Model -and $names -notcontains "$($Model):latest") { throw "Model $Model is not installed. Run: ollama pull $Model (installed: $($names -join ', '))" }
$python = if (Test-Path .venv/Scripts/python.exe) { '.venv/Scripts/python.exe' } else { 'python' }
$env:OLLAMA_URL = $Url; $env:OLLAMA_MODEL = $Model
@'
import time
from app import llm
from app.problem import SKILLS_BY_TRADE
cases = [('my water motor hums but the tank does not fill', 'plumber'),
         ('geyser ka pani garam nahi ho raha', None),
         ('घराच्या भिंतीला ओल आली आहे', 'mason'),
         ('scooty start nahi ho rahi', 'mechanic')]
ok = 0
for text, expected in cases:
    start = time.perf_counter()
    answer = llm.suggest(text, SKILLS_BY_TRADE)
    ms = round((time.perf_counter() - start) * 1000)
    got = answer.trade if answer else 'no answer (timeout, error or invalid output)'
    ok += answer is not None
    print(f'{ms:>6} ms  {got!s:<45} {text}' + (f'   (expected {expected})' if expected else ''))
print(f'Ollama OK: {ok}/{len(cases)} valid answers.' if ok else 'Ollama FAILED: no valid answers.')
raise SystemExit(0 if ok else 1)
'@ | & $python -
exit $LASTEXITCODE
