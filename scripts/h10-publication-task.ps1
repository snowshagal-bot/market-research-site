[CmdletBinding(DefaultParameterSetName = 'Run')]
param(
    [Parameter(Mandatory)] [string] $PublicationWorktree,
    [Parameter(Mandatory)] [string] $StateDirectory,
    [Parameter(Mandatory)] [string] $NodeExecutable,
    [Parameter(Mandatory, ParameterSetName = 'Register')] [switch] $RegisterDisabled
)

$ErrorActionPreference = 'Stop'
$taskName = 'Snowshagal-H10-Publication'
$runner = Join-Path $PSScriptRoot 'prepare-h10-publication.mjs'
$worktreePath = (Resolve-Path -LiteralPath $PublicationWorktree).Path
$nodePath = (Resolve-Path -LiteralPath $NodeExecutable).Path
$statePath = [IO.Path]::GetFullPath($StateDirectory)

if ($RegisterDisabled) {
    if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
        throw "Task $taskName already exists. Export and inspect it before replacing its configuration."
    }
    $shell = (Get-Command powershell.exe -CommandType Application | Select-Object -First 1).Source
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $escape = { param($value) [Security.SecurityElement]::Escape($value) }
    $runArgs = '-NoProfile -NonInteractive -File "' + $PSCommandPath + '" -PublicationWorktree "' +
        $worktreePath + '" -StateDirectory "' + $statePath + '" -NodeExecutable "' + $nodePath + '"'
    $start = (Get-Date).Date.ToString('yyyy-MM-ddTHH:mm:ss',[Globalization.CultureInfo]::InvariantCulture)
    $xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Stage official H.10 editions and prepare a Draft pull request. Production requires manual approval.</Description></RegistrationInfo>
  <Triggers><TimeTrigger><Repetition><Interval>PT15M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>$start</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>$identity</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable><AllowStartOnDemand>true</AllowStartOnDemand><Enabled>false</Enabled>
    <ExecutionTimeLimit>PT20M</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author"><Exec><Command>$(& $escape $shell)</Command><Arguments>$(& $escape $runArgs)</Arguments><WorkingDirectory>$(& $escape $PSScriptRoot)</WorkingDirectory></Exec></Actions>
</Task>
"@
    New-Item -ItemType Directory -Path $statePath -Force | Out-Null
    Register-ScheduledTask -TaskName $taskName -Xml $xml | Out-Null
    $registered = Get-ScheduledTask -TaskName $taskName
    if ($registered.State -ne 'Disabled' -or $registered.Settings.Enabled) {
        Disable-ScheduledTask -TaskName $taskName | Out-Null
        throw "Task registration did not retain the disabled setting."
    }
    Export-ScheduledTask -TaskName $taskName | Set-Content -LiteralPath (Join-Path $statePath 'registered-task.xml') -Encoding Unicode
    $registered | Select-Object TaskName, State
    return
}

New-Item -ItemType Directory -Path $statePath -Force | Out-Null
$log = Join-Path $statePath 'runner.log'
# The runner prints structured state or an error to stdout/stderr. Save both
# without exposing a credential in the task arguments.
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$output = & $nodePath $runner --worktree $worktreePath --state-dir $statePath --prepare-draft 2>&1
$code = $LASTEXITCODE
$ErrorActionPreference = $previous
foreach ($line in $output) {
    "{0} {1}" -f [DateTime]::UtcNow.ToString('o'), $line | Add-Content -LiteralPath $log -Encoding UTF8
}
exit $code
