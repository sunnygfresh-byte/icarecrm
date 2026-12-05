# Local Windows launcher. Read-only preflight, no provider writes.
param([Parameter(Mandatory=$true)][string]$Repo,[Parameter(Mandatory=$true)][string]$WorkRoot)
$ErrorActionPreference = 'Stop'
function Run($Exe,[string[]]$Arguments) {
 & $Exe @Arguments
 if ($LASTEXITCODE -ne 0) { throw "$Exe failed ($LASTEXITCODE). No automatic deployment." }
}
$Source='f8de6bb28a7316511f5a9e8931bced81df55a7e9'
$Branch='v4-r12-a18-live-acceptance'
$Root=[System.IO.Path]::GetFullPath($WorkRoot)
if(Test-Path $Root){throw 'Use a new private work directory; existing evidence will not be overwritten.'}
Run git @('-C',$Repo,'fetch','origin',$Branch,'v4-r12-proposal-f-visual-repair-a2')
Run gh @('auth','status','--hostname','github.com')
New-Item -Type Directory -Path $Root | Out-Null
$Tested=Join-Path $Root 'tested'
$Operator=Join-Path $Root 'operator'
Run git @('-C',$Repo,'worktree','add','--detach',$Tested,$Source)
Run git @('-C',$Repo,'worktree','add','--detach',$Operator,"origin/$Branch")
Push-Location (Join-Path $Tested 'proposed-f')
try { Run npm.cmd @('install','--no-audit','--no-fund') } finally { Pop-Location }
Run gh @('release','download','icare-beta-v4-multi-native-review','--repo','sunnygfresh-byte/icarecrm','--pattern','multi-coach-pages.zip','--dir',$Root)
$Script=Join-Path $Operator 'proposed-f/multi-coach-review/implementation/r12-a18-operator.py'
$env:ICARE_PYTHON='python'
Run python @($Script,'prepare','--tested',$Tested,'--prior-zip',(Join-Path $Root 'multi-coach-pages.zip'),'--out',(Join-Path $Root 'private-evidence'))
