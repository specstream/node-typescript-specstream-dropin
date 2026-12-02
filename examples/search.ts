// node examples/search.ts "who makes the fastest vector database" --via tavily
// One query through any drop-in route, printed as title, url and snippet. Needs SPECSTREAM_API_KEY.
import { PROVIDERS, SpecStream, type Provider } from "../src/specstream-dropin.ts";

const args = process.argv.slice(2);
const at = args.indexOf("--via");
const via = (at >= 0 ? args.splice(at, 2)[1] : "specstream") as Provider;
const q = args.join(" ");
if (!q || !PROVIDERS.includes(via)) {
  console.error(`usage: node examples/search.ts "<question>" --via ${PROVIDERS.join("|")}`);
  process.exit(2);
}
const client = new SpecStream();
const started = performance.now();
const results = await client.search(q, via);
console.log(`${results.length} results through the ${via} route in ${Math.round(performance.now() - started)} ms\n`);
for (const r of results) console.log(`${r.title}\n  ${r.url}\n  ${r.snippet.slice(0, 160)}\n`);
