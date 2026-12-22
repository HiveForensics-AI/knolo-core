---
name: windows-schtasks-single-action
description: schtasks /create registers one action only. Multiple actions or a working directory need Task Scheduler XML.
---

# windows-schtasks-single-action

`schtasks /create` has no `--workdir` and accepts exactly one action. Two
commands in one `/tr` need a batch file wrapper or Task Scheduler 2.0 XML,
which is the only format that carries multiple `<Actions>` entries and a
`<WorkingDirectory>`.

## Rule

For a working directory, wrap the worker in a batch file that changes
directory first:

```bat
@echo off
cd /d C:\jobs\nightly
node worker.js
```

```bat
schtasks /create /tn NightlyJob /tr "C:\jobs\nightly\run.cmd" /sc daily /st 02:00
```

For several actions in one task, register an XML instead:

```bat
schtasks /create /tn MultiStep /xml task.xml
```

The XML carries the actions and the working directory:

```xml
<Actions>
  <Action>
    <Command>C:\jobs\step1.cmd</Command>
    <WorkingDirectory>C:\jobs</WorkingDirectory>
  </Action>
  <Action>
    <Command>C:\jobs\step2.cmd</Command>
    <WorkingDirectory>C:\jobs</WorkingDirectory>
  </Action>
</Actions>
```

## Failure signature

The worker writes its output next to `C:\Windows\System32` instead of its
own folder, or the second command never runs. Confirm by opening the task
in `taskschd.msc`: the **Actions** tab shows one entry, and any relative
path in the worker resolves against System32.
