// node examples/live-check.ts
// Live and free: every route this client calls answers, in its own API's error shape, that it needs a key.
import { PROVIDERS, SpecStream, SpecStreamError, type Provider } from "../src/specstream-dropin.ts";

const client = new SpecStream({ apiKey: "" });
// The client refuses to send a call without a key, so reach past it with an empty Bearer on purpose.
(client as any).apiKey = " ";
let failed = 0;
for (const via of PROVIDERS as Provider[]) {
  try {
    await client.search("live check", via);
    console.log(`BAD ${via}: answered without a key`);
    failed++;
  } catch (error) {
    const ok = error instanceof SpecStreamError && (error.status === 401 || error.status === 402);
    console.log(`${ok ? "ok " : "BAD"} ${via.padEnd(10)} ${error instanceof SpecStreamError ? error.message.slice(0, 90) : String(error)}`);
    if (!ok) failed++;
  }
}
process.exit(failed ? 1 : 0);
