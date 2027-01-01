---
name: zero-executor-controller-and-ephemeral-agents
description: Keep the Jenkins controller strictly for scheduling while running all builds on disposable agents.
---
# Zero-Executor Controller & Ephemeral Build Agents

## Operational Guidance
- Set built-in controller executors to 0 so untrusted build scripts can never read JENKINS_HOME secrets, master.key, or hudson.util.Secret.
- Run pipelines on ephemeral Kubernetes pods or short-lived cloud VMs destroyed immediately after job completion to eliminate workspace contamination.
