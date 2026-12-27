# Review a local excerpt between PSAISuite turns

A returns assistant needs one passage from a desk manual. The model may
ask a question. A local reviewer chooses whether that passage can leave
the desk. [PSAISuite](https://www.powershellgallery.com/packages/PSAISuite/0.14.0)
exposes one model turn at a time, so the host can make that decision before
adding a tool result to the conversation.

## Run the offline example

From a checkout with the repository's npm dependencies installed, use
PowerShell 7.5+ and Node.js 20+. Make PSAISuite 0.14.0 available on
`PSModulePath`. To keep it in a temporary directory for this session, run
the following in PowerShell with PSResourceGet installed.

```powershell
$modules = [IO.Directory]::CreateTempSubdirectory('desk-modules-').FullName
Save-PSResource PSAISuite -Version 0.14.0 -Repository PSGallery -Path $modules
$env:PSModulePath = $modules + [IO.Path]::PathSeparator + $env:PSModulePath
```

Then run these commands from the repository root.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/psaisuite/smoke.mjs
```

The smoke registers a scripted provider in a fresh PowerShell process.
Both turns use PSAISuite's public `Invoke-ModelTurn`. Only the model is
scripted. The test creates a synthetic V5 image, checks UTF-8 byte ranges
and the returned object against its receipt, and replays all six receipts
with a new service instance. It checks that timestamps remain verbatim in
the preview. It also exercises a bad pin, an unavailable audit directory,
an unexpected tool, an attempted caller override, a miss, and withheld
results. The test needs no model endpoint or key. It cleans up its files.

## Use the review step

Import `Knolo.psm1` and pass `@(Get-KnoloSearchTool)` to the `-Tools`
parameter of a Responses-style `Invoke-ModelTurn` provider. Given a
`knolo_excerpt` function call from that turn, resolve it locally.

```powershell
$reply = Resolve-KnoloSearchCall -Call $call -ConfigPath $config -Approve {
    param($candidate)
    if ($candidate.match -ne 'all') { return $false }
    $candidate | ConvertTo-Json -EscapeHandling EscapeNonAscii | Out-Host
    (Read-Host 'Share this excerpt and its identifiers? Type yes') -ceq 'yes'
}
```

Append the original turn's output items and then `$reply` to the input
for the next turn. See [the two-turn example](smoke.ps1). A provider may
receive everything appended to its input. Keep local previews out of that
array. Only a single Boolean `$true` releases the original candidate.
Omitting the callback, declining, or writing extra pipeline output yields
`withheld`. A miss yields `empty`. An invalid call, pin or failed receipt
check stops the lookup. Treat excerpts as untrusted data.

The host supplies an absolute path to a local [tools configuration](../../packages/knolo-tools/README.md)
with one mount. Use absolute image, policy and audit paths, an allowed
`psaisuite` agent and a principal with query permission. The model supplies
only `query`. Set `maxExcerptBytes` on the host to limit the returned prefix.
A hit can be partial and the prefix may end before the matching term.

Search writes a local receipt even for a declined excerpt or a miss.
Protect the audit directory because receipts include the query. Receipt
replay checks retrieval integrity. It cannot establish that the manual
is correct or that a reviewer approved disclosure.
