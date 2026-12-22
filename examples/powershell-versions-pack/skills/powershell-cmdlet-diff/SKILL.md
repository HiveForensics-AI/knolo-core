---
name: powershell-cmdlet-diff
description: $IsWindows exists only in PowerShell 7 and is empty in 5.1, so 5.1 takes the non-Windows branch; ConvertFrom-Json output and the default $ErrorView also differ between the editions.
---

# powershell-cmdlet-diff

Automatic variables and cmdlets that scripts rely on in PowerShell 7 do
not exist or behave differently in Windows PowerShell 5.1. Each point
below was observed on the same Windows machine with both engines.

**`$IsWindows`, `$IsLinux`, `$IsMacOS` exist only in 6+.** In 5.1 the
variable is undefined, so `if ($IsWindows)` is false and 5.1 runs the
non-Windows branch on Windows. With `Set-StrictMode -Version Latest` the
reference throws `The variable '$IsWindows' cannot be retrieved because
it has not been set.` Test the OS in a way both engines support:

```powershell
$isWindows = ($PSVersionTable.PSEdition -eq 'Desktop') -or $IsWindows
# or without touching edition-specific variables:
$isWindows = $env:OS -eq 'Windows_NT'
```

**`ConvertFrom-Json` array output.** 5.1 emits a JSON array as one
object: `'[1,2]' | ConvertFrom-Json | Measure-Object` counts 1. 7
enumerates it (counts 2); `-NoEnumerate` restores the single object.
`foreach` over a 5.1 result therefore iterates once over the whole
array unless the code indexes it or pipes it.

**`ConvertFrom-Json` keys and dates.** Keys that differ only by case
(`{"a":1,"A":2}`) fail in both editions with different messages; 7
suggests `-AsHashtable`, which 5.1 does not have (its only parameter is
`InputObject` plus the common parameters). ISO-8601 date strings stay
strings in 5.1 and become `[DateTime]` in 7 (`-DateKind String`, 7.5+,
keeps the string), so string comparisons and formats differ
downstream. A 2.4 MB JSON array parsed under 5.1 here; test the real
size before blaming the "2 MB limit" that older 5.1 builds had.

**`$ErrorView`.** 5.1 defaults to `NormalView`, the red block with
`CategoryInfo` and `FullyQualifiedErrorId` lines that log parsers expect.
7 defaults to `ConciseView`, a short message with a source pointer, and
those lines are gone. For logs that must look the same from both
engines, set the view before the code that can fail:

```powershell
$ErrorView = 'NormalView'
```

## Failure signature

A script tested in `pwsh` on Windows takes its Linux or macOS path in
5.1: it builds `/tmp/...` paths, calls `chmod`, or skips a Windows-only
branch, with no error until the path does not exist. Search the script
for `$IsWindows`, `$IsLinux`, and `$IsMacOS`, and replace the test with
`$env:OS` or the edition check above.

`ConvertFrom-Json : Cannot convert the JSON string because a dictionary
that was converted from the string contains the duplicated keys 'a' and
'A'.` is the 5.1 wording; 7 says `Cannot convert the JSON string because
it contains keys with different casing. Please use the -AsHashTable
switch instead.` Rename the keys in the producer, or parse in 7 with
`-AsHashtable`.

A log scraper built on 5.1 output stops matching after the launcher
moved to `pwsh`: `CategoryInfo` and `FullyQualifiedErrorId` lines are
missing because 7 renders errors in `ConciseView`. Set
`$ErrorView = 'NormalView'` or `CategoryView` in the 7 launcher.
