---
name: jruby-sizing-puppetdb-and-noop-canaries
description: Prevent Puppet Server memory exhaustion and catch catalog regressions on canary nodes first.
---
# JRuby Pool Sizing, PuppetDB Pruning & Noop Canaries

## Operational Guidance
- Set max-active-instances in puppetserver.conf alongside matching JVM -Xms/-Xmx heap limits (roughly 512MB-1GB per JRuby instance) and tune PuppetDB node-ttl/report-ttl.
- Roll out risky module refactors to a canary environment or run puppet agent --test --noop on a sample cohort before promoting to production.
