import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import { testAiConnection } from "../lib/ai-connection";

test("AI connection sends a public destination through SOCKS5 and blocks private targets", async (t) => {
  const original = process.env.AI_SOCKS_PROXY_URL;
  t.after(() => {
    if (original === undefined) delete process.env.AI_SOCKS_PROXY_URL;
    else process.env.AI_SOCKS_PROXY_URL = original;
  });

  let connections = 0;
  let connectRequest: Buffer | undefined;
  const proxy = createServer((socket) => {
    connections++;
    socket.once("data", () => {
      socket.write(Buffer.from([5, 0]));
      socket.once("data", (chunk) => {
        connectRequest = chunk;
        socket.end(Buffer.from([5, 2, 0, 1, 0, 0, 0, 0, 0, 0]));
      });
    });
  });
  proxy.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => {
    proxy.close((error) => error ? reject(error) : resolve());
  }));
  await once(proxy, "listening");
  const address = proxy.address();
  assert(address && typeof address === "object");
  process.env.AI_SOCKS_PROXY_URL = `socks5://127.0.0.1:${address.port}`;

  for (const host of ["127.0.0.1", "localhost"]) {
    await assert.rejects(testAiConnection(`https://${host}/chat/completions`, "model", ""), /شبکهٔ عمومی/);
  }
  assert.equal(connections, 0);

  await assert.rejects(testAiConnection("https://1.1.1.1/chat/completions", "model", ""), /proxy rejected connection/);
  assert.equal(connections, 1);
  assert.deepEqual(connectRequest, Buffer.from([5, 1, 0, 1, 1, 1, 1, 1, 1, 187]));
});
