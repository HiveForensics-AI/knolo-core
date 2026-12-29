---
name: powershell-encoding-defaults
description: Windows PowerShell 5.1 writes > and Out-File as UTF-16LE and Set-Content as ANSI, while PowerShell 7 writes UTF-8 without BOM; files and pipes produced by one edition break under the other and under non-PowerShell readers.
---

# powershell-encoding-defaults

The same command writes different bytes depending on the engine.
Measured on one Windows machine with both engines:

| Command                             | Windows PowerShell 5.1      | PowerShell 7  |
| ----------------------------------- | --------------------------- | ------------- |
| `'red' > file` / `Out-File`         | UTF-16LE with BOM (`FF FE`) | UTF-8, no BOM |
| `'red' \| Set-Content file`         | ANSI code page (`Default`)  | UTF-8, no BOM |
| `Out-File -Encoding UTF8`           | UTF-8 with BOM (`EF BB BF`) | UTF-8, no BOM |
| BOM-less `.ps1` with non-ASCII      | read as ANSI                | read as UTF-8 |
| `$OutputEncoding` (pipe to an .exe) | ASCII                       | UTF-8         |

5.1's `-Encoding` set is
`unknown,string,unicode,bigendianunicode,utf8,utf7,utf32,ascii,default,oem`,
and `utf8` always writes a BOM. 7 adds `utf8NoBOM` and `utf8BOM`, and
`utf8` means no BOM.

## Rule

When the bytes matter (logs read by another tool, config files, CSV,
JSON), do not depend on a default:

```powershell
# Identical bytes from both engines:
[IO.File]::WriteAllText($path, $text, [Text.UTF8Encoding]::new($false))
Get-Content -Encoding UTF8 $path # 5.1 needs this for BOM-less UTF-8
```

In 7, pass `-Encoding utf8BOM` when a consumer needs a BOM; in 5.1,
`-Encoding UTF8` already writes one.

Save a `.ps1` that contains non-ASCII literals (paths, messages) and
must run under 5.1 as UTF-8 **with BOM**; 7 honors the BOM too. 5.1 reads
a BOM-less UTF-8 script as ANSI, so every non-ASCII literal in it is
corrupted before the first statement runs.

5.1 pipes text to native programs (`| findstr`, `| ssh`, `| git`) as
ASCII and replaces non-ASCII characters with `?`. Set
`$OutputEncoding = [Text.UTF8Encoding]::new($false)` before the pipe, or
run that step under 7.

## Failure signature

A log written by `powershell.exe job.ps1 > run.log` under 5.1 starts
with `FF FE` and has a NUL after every character: `findstr` and `grep`
find nothing in it, Node's `JSON.parse` throws on it, and the file is
about twice the expected size. Confirm:

```bat
powershell -NoProfile -Command "[IO.File]::ReadAllBytes('run.log')[0..1] -join ' '"
```

`255 254` is the UTF-16LE BOM. Fix the writer with an explicit UTF-8
`[IO.File]::WriteAllText`, or run it under `pwsh`.

A CSV or JSON exported by 7 (UTF-8, no BOM) and read by 5.1's
`Import-Csv` or `Get-Content` without `-Encoding` has mojibake in every
non-ASCII cell, because 5.1 decoded it as the ANSI code page. Pass
`-Encoding UTF8` on the 5.1 side.

A BOM-less UTF-8 script that prints `中文` under `pwsh` prints `涓枃`
under 5.1 on a code page 936 system (other ANSI code pages garble it
differently). Save it with a BOM.
