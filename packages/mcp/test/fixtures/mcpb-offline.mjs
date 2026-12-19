import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

function rejectNetwork() {
  throw new Error('MCPB smoke: network access is disabled');
}

globalThis.fetch = rejectNetwork;
net.Socket.prototype.connect = rejectNetwork;
http.get = http.request = rejectNetwork;
https.get = https.request = rejectNetwork;
syncBuiltinESMExports();
