const { readFile } = require('node:fs/promises');

async function connect() {
  const file = process.env.KNOLO_MCP_CONFIG;
  if (!file) throw new Error('Set KNOLO_MCP_CONFIG before starting Node-RED.');
  const config = JSON.parse(await readFile(file, 'utf8'));
  const { KnoloOpenClawService } = await import('@knolo/tools');
  const service = await KnoloOpenClawService.create(config);
  return { service, caller: { agentId: config.agentId } };
}

module.exports = function (RED) {
  function KnoloSearch(config) {
    RED.nodes.createNode(this, config);
    let ready;
    this.on('input', async (msg, send, done) => {
      try {
        const { service, caller } = await (ready ??= connect());
        const result = await service.search(
          { query: msg.payload, imageIds: [config.imageId] },
          caller
        );
        // One selected image produces one receipt, including on a miss.
        const matched =
          result.receipts[0].match === 'all' && result.hits.length > 0;
        msg.knolo = matched ? result : { hits: [], receipts: result.receipts };
        send(matched ? [msg, null] : [null, msg]);
        done();
      } catch (error) {
        // A Catch node must not see evidence left by an earlier lookup.
        delete msg.knolo;
        done(error);
      }
    });
  }
  RED.nodes.registerType('knolo-search', KnoloSearch);
};
