// Exercise guard, not a general sandbox. Applied to the demo and its children.
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');
const { syncBuiltinESMExports } = require('node:module');

function disabled() {
  throw new Error(
    'Network access is disabled in the evidence handoff example.'
  );
}
http.request = http.get = https.request = https.get = disabled;
net.Socket.prototype.connect = tls.connect = disabled;
globalThis.fetch = disabled;
syncBuiltinESMExports();
