[CmdletBinding(DefaultParameterSetName = 'Register')]
param(
    [Parameter(Mandatory)] [string] $PublicationWorktree,
    [Parameter(Mandatory)] [string] $StateDirectory,
    [Parameter(Mandatory)] [string] $NodeExecutable,
    [Parameter(Mandatory, ParameterSetName = 'Register')] [switch] $RegisterDisabled,
    [Parameter(Mandatory, ParameterSetName = 'Update')] [switch] $UpdateDisabled
)

$ErrorActionPreference = 'Stop'
$taskName = 'Snowshagal-H10-Publication'
$runner = Join-Path $PSScriptRoot 'prepare-h10-publication.mjs'
$worktreePath = (Resolve-Path -LiteralPath $PublicationWorktree).Path
$nodePath = (Resolve-Path -LiteralPath $NodeExecutable).Path
$statePath = [IO.Path]::GetFullPath($StateDirectory)

$runArgs = '"' + $runner + '" --worktree "' + $worktreePath + '" --state-dir "' + $statePath + '" --prepare-draft'
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $statePath -Force | Out-Null

if ($UpdateDisabled) {
    if (!$existing -or $existing.State -ne 'Disabled' -or $existing.Settings.Enabled -or
        $existing.Actions.Count -ne 1 -or $existing.Actions[0].WorkingDirectory -ne $PSScriptRoot) {
        throw 'Expected the existing disabled H.10 task for this runner.'
    }
    $backup = 'task-before-action-update-' + [DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff') + '.xml'
    Export-ScheduledTask -TaskName $taskName | Set-Content -LiteralPath (Join-Path $statePath $backup) -Encoding Unicode
    $action = New-ScheduledTaskAction -Execute $nodePath -Argument $runArgs -WorkingDirectory $PSScriptRoot
    Set-ScheduledTask -TaskName $taskName -Action $action | Out-Null
} else {
    if ($existing) {
        throw "Task $taskName already exists. Export and inspect it before replacing its configuration."
    }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $escape = { param($value) [Security.SecurityElement]::Escape($value) }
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
  <Actions Context="Author"><Exec><Command>$(& $escape $nodePath)</Command><Arguments>$(& $escape $runArgs)</Arguments><WorkingDirectory>$(& $escape $PSScriptRoot)</WorkingDirectory></Exec></Actions>
</Task>
"@
    Register-ScheduledTask -TaskName $taskName -Xml $xml | Out-Null
}

$registered = Get-ScheduledTask -TaskName $taskName
if ($registered.State -ne 'Disabled' -or $registered.Settings.Enabled) {
    Disable-ScheduledTask -TaskName $taskName | Out-Null
    throw "Task registration did not retain the disabled setting."
}
Export-ScheduledTask -TaskName $taskName | Set-Content -LiteralPath (Join-Path $statePath 'registered-task.xml') -Encoding Unicode
$registered | Select-Object TaskName, State
