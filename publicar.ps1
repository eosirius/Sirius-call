# Confere tudo e prepara o commit. Para no primeiro erro. NÃO faz push: o push é com você, no fim.
# Rode na pasta do projeto:  powershell -ExecutionPolicy Bypass -File .\publicar.ps1
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

function Passo($nome, $comando) {
  Write-Host ""
  Write-Host "=== $nome ===" -ForegroundColor Cyan
  Invoke-Expression $comando
  if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "PAROU em '$nome' (erro acima). Copie a saída e mande para o Claude." -ForegroundColor Red
    exit 1
  }
}

Passo "1/5 Tipos (servidor e site)" "npm run typecheck"
Passo "2/5 Build" "npm run build"
Passo "3/5 Testes do servidor" "npm run test:server"
Passo "4/5 Segredos nos arquivos" "npm run check:secrets"
Passo "5/5 Movimento reduzido" "npm run check:motion"

Write-Host ""
Write-Host "=== Tudo passou. Arquivos que entram no commit: ===" -ForegroundColor Green
git status --short
Write-Host ""
Write-Host "Confira acima: não pode aparecer .env, server/data nem arquivo de chave." -ForegroundColor Yellow
$resp = Read-Host "Fazer o commit agora? (s/n)"
if ($resp -eq "s") {
  git add -A
  git reset -q -- publicar.ps1
  git commit -m "Comandos de barra, webhooks, acessibilidade, observabilidade, pacotes de som, testes e CI"
  Write-Host ""
  Write-Host "Commit feito. Para publicar, rode:  git push origin main" -ForegroundColor Green
} else {
  Write-Host "Sem commit. Quando quiser: git add -A ; git commit -m `"...`" ; git push origin main"
}
