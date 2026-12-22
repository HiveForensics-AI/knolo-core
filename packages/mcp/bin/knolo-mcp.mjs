#!/usr/bin/env node

import { reportKnoloMcpFailure, startKnoloMcpCli } from '../dist/cli.js';

startKnoloMcpCli().catch((error) => {
  try {
    reportKnoloMcpFailure(error);
  } finally {
    if (!process.exitCode) process.exitCode = 1;
  }
});
