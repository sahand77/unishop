import { lookup } from "node:dns";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import { SocksProxyAgent } from "socks-proxy-agent";
import { z } from "zod";

const reserved = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) reserved.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) reserved.addSubnet(address, prefix, "ipv6");
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !reserved.check(address, "ipv4");
  return family === 6 && globalIpv6.check(address, "ipv6") && !reserved.check(address, "ipv6");
}

const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().trim().min(1) }) })).min(1),
});

export class AiConnectionError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

function aiProxyAgent(timeout: number) {
  const value = process.env.AI_SOCKS_PROXY_URL?.trim();
  if (!value) return false;

  const url = URL.parse(value);
  const invalidProxy = "مقدار AI_SOCKS_PROXY_URL باید یک نشانی معتبر با پروتکل socks5 باشد.";
  // Resolve and validate the destination locally before passing its IP to the proxy.
  if (!url || url.protocol !== "socks5:" || !url.hostname || url.port === "0" ||
      (url.pathname && url.pathname !== "/") || url.search || url.hash) {
    throw new AiConnectionError(invalidProxy);
  }
  try {
    return new SocksProxyAgent(url, { timeout });
  } catch {
    throw new AiConnectionError(invalidProxy);
  }
}

type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "user"; content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> };

export async function aiChatCompletion(endpoint: string, model: string, apiKey: string, messages: ChatMessage[], timeout = 30000) {
  const url = new URL(endpoint);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const invalidAddress = "آدرس سرویس هوش مصنوعی باید از طریق شبکهٔ عمومی قابل دسترسی باشد.";
  if (isIP(hostname) && !isPublicAddress(hostname)) throw new AiConnectionError(invalidAddress);

  const agent = aiProxyAgent(timeout);
  const signal = AbortSignal.timeout(timeout);
  const payload = JSON.stringify({ model, messages });
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = request(url, {
      agent,
      ...(agent && { checkServerIdentity: (_host, cert) => checkServerIdentity(hostname, cert) }),
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload),
        ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
      },
      // Use the validated addresses for the connection itself, including when Node requests both families.
      lookup(host, options, callback) {
        lookup(host, { ...options, all: true }, (error, addresses) => {
          if (error) return callback(error, "", 0);
          const allowed = addresses.filter(({ address }) => isPublicAddress(address));
          if (!allowed.length) return callback(new AiConnectionError(invalidAddress), "", 0);
          if (options.all) return callback(null, allowed);
          callback(null, allowed[0].address, allowed[0].family);
        });
      },
    }, resolve);
    req.on("error", reject);
    req.end(payload);
  });

  const status = response.statusCode ?? 0;
  if (status < 200 || status >= 300) {
    response.destroy();
    if (status === 401 || status === 403) throw new AiConnectionError("سرویس دسترسی را رد کرد. کلید API و دسترسی آن به مدل را بررسی کنید.");
    if (status === 429) throw new AiConnectionError("سرویس محدودیت تعداد ریکوئست یا اعتبار حساب را گزارش کرد.");
    throw new AiConnectionError(`سرویس پاسخ HTTP ${status} داد. آدرس endpoint و شناسهٔ مدل را بررسی کنید.`, status);
  }

  const chunks: Buffer[] = [];
  let length = 0;
  const invalidResponse = "پاسخ سرویس متن معتبری در قالب Chat Completions نداشت.";
  for await (const chunk of response) {
    length += chunk.length;
    if (length > 65536) throw new AiConnectionError(invalidResponse);
    chunks.push(chunk);
  }
  let data: unknown;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new AiConnectionError(invalidResponse); }
  const parsed = completion.safeParse(data);
  if (!parsed.success) throw new AiConnectionError(invalidResponse);
  return parsed.data.choices[0].message.content;
}

export async function testAiConnection(endpoint: string, model: string, apiKey: string) {
  await aiChatCompletion(endpoint, model, apiKey, [{ role: "user", content: "Reply with just the word OK." }], 15000);
}
