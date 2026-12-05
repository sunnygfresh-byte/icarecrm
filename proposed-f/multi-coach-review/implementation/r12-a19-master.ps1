# A19 Windows local entry point. No automatic provider writes or deploy.
param([Parameter(Mandatory=$true)][string]$Repo,
      [Parameter(Mandatory=$true)][string]$WorkRoot,
      [ValidateSet('prepare','status','verify-all','owner-dossier')][string]$Action='prepare',
      [switch]$AuthorizeSyntheticWrites,[string]$Receipts)
$ErrorActionPreference='Stop'
function Run($Exe,[string[]]$Arguments) {
 & $Exe @Arguments
 if ($LASTEXITCODE -ne 0) { throw "$Exe exited $LASTEXITCODE. Preserve private evidence; do not blindly retry." }
}
$Source='f8de6bb28a7316511f5a9e8931bced81df55a7e9'
$Branch='v4-r12-a19-live-release-master'
$Root=[System.IO.Path]::GetFullPath($WorkRoot)
$Tested=Join-Path $Root 'tested'
$Operator=Join-Path $Root 'operator'
$Prior=Join-Path $Root 'multi-coach-pages.zip'
$Evidence=Join-Path $Root 'private-evidence'
$ExpectedZip='2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707'
foreach($tool in @('git','gh','node','npm.cmd','python')){if(-not (Get-Command $tool -ErrorAction SilentlyContinue)){throw "Required local tool missing: $tool"}}
if($env:FIRESTORE_EMULATOR_HOST -or $env:FIREBASE_AUTH_EMULATOR_HOST){throw 'Live operation cannot use emulator variables.'}
Run gh @('auth','status','--hostname','github.com')
if($Action -eq 'prepare'){
 if(Test-Path $Evidence){throw 'Private evidence already exists. Preserve it; use status or a new explicitly selected work directory.'}
 if(-not (Test-Path $Root)){New-Item -ItemType Directory -Path $Root | Out-Null}
 Run git @('-C',$Repo,'fetch','origin',"refs/heads/$Branch", 'refs/heads/v4-r12-proposal-f-visual-repair-a2')
 if(-not (Test-Path $Tested)){Run git @('-C',$Repo,'-c','core.autocrlf=false','worktree','add','--detach',$Tested,$Source)}
 if(-not (Test-Path $Operator)){
  Run git @('-C',$Repo,'fetch','origin',"refs/heads/$Branch")
  $Rev=(& git -C $Repo rev-parse FETCH_HEAD).Trim()
  if($LASTEXITCODE -ne 0 -or $Rev -notmatch '^[a-f0-9]{40}$'){throw 'Operator branch fetch failed'}
  Run git @('-C',$Repo,'-c','core.autocrlf=false','worktree','add','--detach',$Operator,$Rev)
 }
 if(-not (Test-Path $Prior)){Run gh @('release','download','icare-beta-v4-multi-native-review','--repo','sunnygfresh-byte/icarecrm','--pattern','multi-coach-pages.zip','--dir',$Root)}
 if((Get-FileHash $Prior -Algorithm SHA256).Hash.ToLowerInvariant() -ne $ExpectedZip){throw 'Pinned archive checksum mismatch; no replacement or override.'}
 if(-not (Test-Path (Join-Path $Tested 'proposed-f/node_modules/firebase-admin/package.json'))){
  Push-Location (Join-Path $Tested 'proposed-f')
  try{Run npm.cmd @('install','--no-audit','--no-fund')}finally{Pop-Location}
 }
}
if(-not (Test-Path $Tested) -or -not (Test-Path $Operator)){throw 'Prepare the isolated worktrees first.'}
$Actual=(& git -C $Tested rev-parse HEAD).Trim()
if($LASTEXITCODE -ne 0 -or $Actual -ne $Source){throw 'Exact accepted A15 source required.'}
$Script=Join-Path $Operator 'proposed-f/multi-coach-review/implementation/r12-a19-master.py'
if(-not (Test-Path $Script)){throw 'A19 operator missing from worktree.'}
$env:ICARE_PYTHON='python'
$ArgsList=@($Script,$Action,'--tested',$Tested,'--out',$Evidence)
if($Action -eq 'prepare'){$ArgsList+=@('--prior-zip',$Prior)}
if($Action -eq 'verify-all'){
 if(-not $AuthorizeSyntheticWrites){throw 'Separate synthetic write authorization is mandatory.'}
 Run python @('-m','pip','install','playwright','pillow')
 Run python @('-m','playwright','install','chromium','webkit')
 $ArgsList+='--authorize-synthetic-writes'
}
if($Action -eq 'owner-dossier'){
 if(-not $Receipts){throw 'Independent review receipts required'}
 $ArgsList+=@('--receipts',$Receipts)
}
Run python $ArgsList
