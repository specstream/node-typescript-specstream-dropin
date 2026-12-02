// node --test "test/*.test.ts"
// Offline: a local fake answers each route in its API's own shape, null and empty fields included.
import { strict as assert } from "node:assert";
import { createServer, type IncomingMessage } from "node:http";
import { after, before, test } from "node:test";
import { PROVIDERS, SpecStream, SpecStreamError, errorMessage, normalize } from "../src/specstream-dropin.ts";

type Seen = { method: string; path: string; query: Record<string, string>; headers: IncomingMessage["headers"]; body: any };
const seen: Seen[] = [];

const replies: Partial<Record<string, (body: any) => unknown>> = {
  "/v1/web-search": () => ({ data: { request_id: "r", query: "q", answer: null, sources: [
    { url: "https://a.example/1", title: "A", snippet: "first", site: null, published: "2026-11-30" },
    { url: "https://a.example/2", title: "B", snippet: "", site: null, published: null }], took_ms: 700, price_usd: 0.001 } }),
  "/v1/extract": (b) => ({ data: { request_id: "r", took_ms: 600, price_usd: 0.0008, results: b.urls.map((u: string, i: number) =>
    ({ url: u, status: i ? "empty" : "ok", title: i ? null : "Page", text: i ? "" : "# Page", published: null })) } }),
  "/tavily/search": () => ({ query: "q", results: [{ title: "T", url: "https://t.example", content: "tav", score: 0.9, published_date: null }], response_time: 0.8 }),
  "/exa/search": () => ({ requestId: "x", results: [{ id: "https://e.example", url: "https://e.example", title: null, publishedDate: "2026-11-01", text: "exa" }] }),
  "/exa/contents": () => ({ results: [{ url: "https://e.example", title: "E", text: "full" }], statuses: [{ id: "https://e.example", status: "success" }] }),
  "/serper/search": () => ({ organic: [{ title: "S", link: "https://s.example", snippet: "ser", position: 1 }, { title: "no link", snippet: "x" }] }),
  "/serpapi/search.json": () => ({ organic_results: [{ position: 1, title: "P", link: "https://p.example", snippet: null }] }),
  "/firecrawl/v2/search": () => ({ success: true, data: { web: [{ url: "https://f.example", title: "F", description: "fc" }] } }),
  "/firecrawl/v2/scrape": () => ({ success: true, data: { markdown: "# F", metadata: { title: "F", sourceURL: "https://f.example" } } }),
  "/customsearch/v1": () => ({ kind: "customsearch#search", items: [{ title: "G", link: "https://g.example", snippet: "goo", displayLink: "g.example" }] }),
  "/v7.0/search": () => ({ _type: "SearchResponse", webPages: { value: [{ name: "Bi", url: "https://b.example", snippet: "bing", datePublished: null }] } }),
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : null;
  seen.push({ method: req.method ?? "", path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
  const keyed = JSON.stringify(req.headers).includes("test_key_placeholder") || url.searchParams.get("api_key") === "test_key_placeholder";
  if (url.searchParams.get("q") === "busy" || body?.query === "busy") {
    res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "1" });
    return res.end(JSON.stringify({ detail: { error: "Search is busy." } }));
  }
  if (!keyed) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ _type: "ErrorResponse", errors: [{ code: "InvalidAuthorization", message: "Missing API key." }] }));
  }
  const reply = replies[url.pathname];
  res.writeHead(reply ? 200 : 404, { "Content-Type": "application/json" });
  res.end(JSON.stringify(reply ? reply(body) : { error: { message: "no route" } }));
});

let base = "";
before(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", () => done()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
after(() => server.close());

const client = () => new SpecStream({ apiKey: "test_key_placeholder", baseUrl: base });

test("every provider route returns the same normalized shape", async () => {
  for (const via of PROVIDERS) {
    const results = await client().search("best crm", via, 5);
    assert.ok(results.length >= 1, via);
    for (const r of results) {
      assert.equal(typeof r.title, "string");
      assert.match(r.url, /^https:\/\//);
      assert.equal(typeof r.snippet, "string");
      assert.ok(r.published === null || typeof r.published === "string");
    }
  }
});

test("each route gets its own request and its key where that API takes it", async () => {
  seen.length = 0;
  const c = client();
  await c.tavilySearch("q", 3);
  await c.exaSearch("q", 4);
  await c.serperSearch("q", 5, 2);
  await c.serpapiSearch("q", 6, 10);
  await c.firecrawlSearch("q", 7);
  await c.googleSearch("q", 8, 11);
  await c.bingSearch("q", 9, 20);
  await c.webSearch("q", 3);
  const [tav, exa, ser, sapi, fc, goo, bing, own] = seen;
  assert.deepEqual([tav.method, tav.path, tav.body, tav.headers.authorization], ["POST", "/tavily/search", { query: "q", max_results: 3 }, "Bearer test_key_placeholder"]);
  assert.deepEqual([exa.body, exa.headers["x-api-key"]], [{ query: "q", numResults: 4 }, "test_key_placeholder"]);
  assert.deepEqual([ser.body, ser.headers["x-api-key"]], [{ q: "q", num: 5, page: 2 }, "test_key_placeholder"]);
  assert.deepEqual(sapi.query, { engine: "google", q: "q", num: "6", start: "10", api_key: "test_key_placeholder" });
  assert.deepEqual([fc.path, fc.body], ["/firecrawl/v2/search", { query: "q", limit: 7 }]);
  assert.deepEqual([goo.query, goo.headers["x-goog-api-key"]], [{ q: "q", num: "8", start: "11" }, "test_key_placeholder"]);
  assert.deepEqual([bing.query, bing.headers["ocp-apim-subscription-key"]], [{ q: "q", count: "9", offset: "20" }, "test_key_placeholder"]);
  assert.deepEqual(own.query, { q: "q", num: "3", speed: "fast" });
});

test("extract, Exa contents and Firecrawl scrape read pages", async () => {
  const pages = await client().extract(["https://a.example", "https://b.example"]);
  assert.deepEqual(pages.map((p) => [p.status, p.title, p.markdown]), [["ok", "Page", "# Page"], ["empty", null, ""]]);
  assert.equal((await client().exaContents(["https://e.example"])).results[0].text, "full");
  assert.equal((await client().firecrawlScrape("https://f.example")).data.markdown, "# F");
});

test("errors carry the status and the message of each API's own error shape", async () => {
  await assert.rejects(new SpecStream({ apiKey: "wrong", baseUrl: base }).bingSearch("q"), (e: unknown) =>
    e instanceof SpecStreamError && e.status === 401 && e.message === "HTTP 401: Missing API key.");
  await assert.rejects(client().tavilySearch("busy"), (e: unknown) => e instanceof SpecStreamError && e.status === 429 && /busy/.test(e.message));
  assert.equal(errorMessage({ error: { code: 401, message: "google style" } }), "google style");
  assert.equal(errorMessage({ success: false, error: "firecrawl style" }), "firecrawl style");
  assert.equal(errorMessage({ message: "serper style", statusCode: 401 }), "serper style");
  assert.equal(errorMessage(null), "request failed");
});

test("no key: no request leaves the machine", async () => {
  seen.length = 0;
  const saved = process.env.SPECSTREAM_API_KEY;
  delete process.env.SPECSTREAM_API_KEY;
  await assert.rejects(new SpecStream({ baseUrl: base }).webSearch("q"), /SPECSTREAM_API_KEY/);
  if (saved !== undefined) process.env.SPECSTREAM_API_KEY = saved;
  assert.equal(seen.length, 0);
});

test("normalize keeps nothing without a url and survives empty replies", () => {
  assert.deepEqual(normalize("serper", { organic: [{ title: "x" }, null, 3] }), []);
  assert.deepEqual(normalize("bing", {}), []);
  assert.deepEqual(normalize("specstream", { data: { sources: null } }), []);
});
