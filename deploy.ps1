# 학교 부수기 시뮬레이터를 swkgames.com/school-smash/ 에 올리는 스크립트
# 사용법 (이 폴더에서):
#   powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Key "C:\경로\새서버키.pem"
# 서버의 /var/www/swkgames/school-smash 폴더를 통째로 새 파일로 바꾼다.

param(
  [Parameter(Mandatory = $true)][string]$Key,
  [string]$Srv = "ubuntu@1.201.114.166",
  [string]$Dir = "/var/www/swkgames/school-smash"
)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Here
if (-not (Test-Path $Key)) { Write-Host "키 파일이 없어: $Key" -ForegroundColor Red; exit 1 }

$tmp = "school-smash-upload.tar"
Write-Host "[1/3] 파일 묶는 중 ..." -ForegroundColor Cyan
tar -cf $tmp index.html css js
if ($LASTEXITCODE -ne 0) { Write-Host "묶기 실패" -ForegroundColor Red; exit 1 }

Write-Host "[2/3] 서버로 보내는 중 ..." -ForegroundColor Cyan
scp -i $Key $tmp "${Srv}:/tmp/$tmp"
if ($LASTEXITCODE -ne 0) { Write-Host "업로드 실패" -ForegroundColor Red; Remove-Item $tmp; exit 1 }
Remove-Item $tmp

Write-Host "[3/3] 서버에 풀어 놓는 중 ..." -ForegroundColor Cyan
ssh -i $Key $Srv "sudo mkdir -p $Dir.new && sudo tar -xf /tmp/$tmp -C $Dir.new && sudo rm -rf $Dir.old && (sudo mv $Dir $Dir.old 2>/dev/null; true) && sudo mv $Dir.new $Dir && sudo chmod -R a+rX $Dir && rm /tmp/$tmp && echo OK"
if ($LASTEXITCODE -ne 0) { Write-Host "서버 작업 실패" -ForegroundColor Red; exit 1 }

Write-Host "끝! https://swkgames.com/school-smash/ (Ctrl+F5)" -ForegroundColor Green
