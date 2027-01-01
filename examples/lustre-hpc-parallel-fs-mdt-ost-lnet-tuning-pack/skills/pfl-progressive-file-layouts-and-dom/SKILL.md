---
name: pfl-progressive-file-layouts-and-dom
description: Optimize mixed small-file and multi-terabyte HPC workloads automatically with Lustre PFL.
---
# Progressive File Layouts (PFL) & Data-on-MDT (DoM)

## Operational Guidance
- Configure default directory PFL templates with lfs setstripe -E 1M -L mdt -E 64M -c 1 -E 1G -c 4 -E -1 -c -1 so small files stay on MDT while huge datasets stripe across OSTs.
- Monitor MDT inode consumption closely when enabling DoM so small-file bursts never starve metadata free space.
