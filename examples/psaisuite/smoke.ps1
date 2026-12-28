#requires -Version 7.5
param([Parameter(Mandatory)] [string] $Fixture)

$ErrorActionPreference = 'Stop'
Import-Module PSAISuite -RequiredVersion 0.14.0
Import-Module (Join-Path $PSScriptRoot 'Knolo.psm1')

# A scripted model only. The provider registry, both turns, dispatch and search are real.
Register-ModelTurnProvider -Name fixture -Handler {
    param($Request)
    if ($Request.Messages.Count -eq 1) {
        $tool = $Request.Tools[0]
        if ($tool.name -cne 'knolo_excerpt' -or $tool.parameters.properties.Count -ne 1 -or
            $tool.parameters.additionalProperties -ne $false) { throw 'Unexpected tool' }
        return @{ Output = @(@{
            type = 'function_call'
            name = $tool.name
            call_id = 'call_board'
            arguments = '{"query":"café chute"}'
        }) }
    }
    $reply = $Request.Messages[-1]
    if ($reply.type -cne 'function_call_output' -or $reply.call_id -cne 'call_board' -or
        $reply.output -match 'audit|principal|policyPath|unrelated') { throw 'Unexpected reply' }
    @{ Output = @($reply.output) }
}

$config = Join-Path $Fixture 'config.json'
$messages = @(@{ role = 'user'; content = 'Where do late returns go?' })
$turn = @{ Model = 'fixture:desk'; Tools = @(Get-KnoloSearchTool) }
$first = Invoke-ModelTurn @turn -Messages $messages
$call = $first.Output[0]
$approved = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve {
    param($preview)
    if ($preview.match -cne 'all' -or $preview.excerpt -cne 'Café ☕ — use the blue return chute.') { return $false }
    $preview.excerpt = 'This edit must not reach the next turn.'
    return $true
}
$second = Invoke-ModelTurn @turn -Messages ($messages + $first.Output + @($approved))
if (($second.Output[0] | ConvertFrom-Json).status -cne 'found') { throw 'Review failed' }

$withheld = Resolve-KnoloSearchCall -Call $call -ConfigPath $config
if ($withheld.output -cne '{"status":"withheld"}') { throw 'Missing review disclosed evidence' }
$ambiguous = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve { 'ok'; $true }
if ($ambiguous.output -cne '{"status":"withheld"}') { throw 'Ambiguous decision disclosed evidence' }

$call.arguments = '{"query":"return zephyr"}'
$partial = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve {
    param($preview)
    if ($preview.match -cne 'partial') { throw 'Partial match not labeled' }
    return $false
}
if ($partial.output -cne '{"status":"withheld"}') { throw 'Denied evidence escaped' }

$call.arguments = '{"query":"zephyr"}'
$empty = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve { throw 'No hit to review' }
if ($empty.output -cne '{"status":"empty"}') { throw 'No-hit handling failed' }

$call.arguments = '{"query":"\"2026-12-27T02:03:04.123+00:00\""}'
$date = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve {
    param($preview)
    if ($preview.excerpt -isnot [string] -or $preview.excerpt -cne '2026-12-27T02:03:04.123+00:00') {
        throw 'A timestamp changed during review'
    }
    return $false
}
if ($date.output -cne '{"status":"withheld"}') { throw 'Review should have declined the date' }

function Test-Refusal($InputCall, $File) {
    try {
        $null = Resolve-KnoloSearchCall -Call $InputCall -ConfigPath $File -Approve { throw 'Unexpected review' }
    } catch {
        if ($_.Exception.Message -notin 'Knolo lookup failed.', 'Expected one knolo_excerpt function call.') { throw }
        return
    }
    throw 'Invalid lookup succeeded'
}
$call.arguments = '{"query":"return","agentId":"override"}'
Test-Refusal $call $config
$call.arguments = '{"query":"return"}'
Test-Refusal $call (Join-Path $Fixture 'wrong-pin.json')
Test-Refusal $call (Join-Path $Fixture 'no-audit.json')
$call.name = 'another_tool'
Test-Refusal $call $config
$second.Output[0]
