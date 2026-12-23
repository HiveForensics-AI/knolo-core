// Optional offline host. Exercise the SDK handshake and the actual UI resource.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

export async function testView(html, result) {
  const sdk = await build({
    stdin: {
      contents:
        "export { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';",
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'sdk',
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 700 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) => route.abort());
    await page.setContent(
      '<style>body { margin: 0 }</style><iframe sandbox="allow-scripts" style="width:100%;height:690px;border:none"></iframe>'
    );
    await page.addScriptTag({ content: sdk.outputFiles[0].text });
    await page.evaluate(
      async ({ html, result }) => {
        const frame = document.querySelector('iframe');
        const bridge = new sdk.AppBridge(
          null,
          { name: 'test', version: '1.0.0' },
          { updateModelContext: { text: {} } }
        );
        globalThis.updates = [];
        bridge.onupdatemodelcontext = async (data) => {
          globalThis.updates.push(data);
          return {};
        };
        bridge.oninitialized = async () => {
          await bridge.sendToolInput({ arguments: {} });
          await bridge.sendToolResult(result);
        };
        await bridge.connect(
          new sdk.PostMessageTransport(frame.contentWindow, frame.contentWindow)
        );
        frame.srcdoc = html;
      },
      { html, result }
    );

    const frame = page.frameLocator('iframe');
    const view = frame.locator('#quote');
    const review = result._meta['io.knolo/review'];
    await view.waitFor();
    assert.equal(await view.textContent(), review.spans[0].text);
    await frame.getByRole('button', { name: 'Next excerpt' }).click();
    assert.equal(await view.textContent(), review.spans[1].text);
    assert.equal(await page.evaluate(() => globalThis.updates.length), 0);
    await frame.locator('summary').click();
    assert.equal(
      await frame.locator('#object').textContent(),
      review.spans[1].objectId
    );
    assert.ok(
      await view.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await frame
      .getByRole('button', { name: 'Use excerpt in next prompt' })
      .click();
    await frame.getByText('Model context set to excerpt 2.').waitFor();
    const updates = await page.evaluate(() => globalThis.updates);
    assert.equal(updates.length, 1);
    assert.deepEqual(
      JSON.parse(updates[0].content[0].text.split('\n')[1]).excerpt,
      review.spans[1]
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
