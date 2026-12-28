// Test guard for local Node subprocesses, not a general sandbox.
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');
const { syncBuiltinESMExports } = require('node:module');
function disabled() {
  throw new Error('Network access is disabled in the native .NET smoke.');
}
http.request = http.get = https.request = https.get = disabled;
net.Socket.prototype.connect = tls.connect = disabled;
globalThis.fetch = disabled;
syncBuiltinESMExports();
