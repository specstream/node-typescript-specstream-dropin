// One zero-dependency client for the search APIs SpecStream answers in their own shapes.
// Each method sends the request the original API takes, to the SpecStream address that replaces it,
// and returns that API's own JSON, so code written for it keeps working. `search()` turns any of them
// into the same list of { title, url, snippet, published }.
// Node 22.18+ runs this file as is (22.6 to 22.17 with --experimental-strip-types). No build, no install.

export const API = "https://api.specstream.ai";

export type Provider = "specstream" | "tavily" | "exa" | "serper" | "serpapi" | "firecrawl" | "google" | "bing";

export const PROVIDERS: readonly Provider[] = ["specstream", "tavily", "exa", "serper", "serpapi", "firecrawl", "google", "bing"];

export interface Result {
  title: string;
  url: string;
  snippet: string;
  published: string | null;
}

export interface Page {
  url: string;
  status: string;
  title: string | null;
  markdown: string;
}

export interface Options {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type Json = Record<string, any>;

export class SpecStreamError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, message: string, body: unknown) {
    super(`HTTP ${status}: ${message}`);
    this.name = "SpecStreamError";
    this.status = status;
    this.body = body;
  }
}

// Every API words its errors its own way; this reads the message out of each shape.
export function errorMessage(body: unknown): string {
  if (typeof body === "string") return body.slice(0, 300);
  const b = (body ?? {}) as Json;
  const candidates = [
    b.detail?.error, b.detail, b.error?.message, b.error, b.message, b.errors?.[0]?.message, b.readableMessage,
  ];
  const found = candidates.find((c) => typeof c === "string" && c.length > 0);
  return found ?? "request failed";
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const date = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class SpecStream {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  private fetcher: typeof fetch;

  constructor(options: Options = {}) {
    this.apiKey = options.apiKey ?? process.env.SPECSTREAM_API_KEY ?? "";
    this.baseUrl = (options.baseUrl ?? API).replace(/\/+$/, "");
    this.fetcher = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  private async call(method: "GET" | "POST", path: string, init: { query?: Json; body?: unknown; headers?: Json; accept?: string } = {}): Promise<any> {
    if (!this.apiKey) throw new SpecStreamError(401, "Set SPECSTREAM_API_KEY. Create a key under Agents & API at https://specstream.ai/workspace", null);
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    const headers: Json = { "User-Agent": "node-typescript-specstream-dropin/1.0", Accept: init.accept ?? "application/json", ...init.headers };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    const send = this.fetcher;
    const reply = await send(url, {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const raw = await reply.text();
    let body: unknown = raw;
    try { body = raw ? JSON.parse(raw) : null; } catch { /* a text reply stays text */ }
    if (!reply.ok) throw new SpecStreamError(reply.status, errorMessage(body), body);
    return body;
  }

  private bearer(): Json { return { Authorization: `Bearer ${this.apiKey}` }; }

  // SpecStream's own Search API on the fast tier: $1 per 1,000 searches.
  webSearch(q: string, num = 10): Promise<Json> {
    return this.call("GET", "/v1/web-search", { query: { q, num, speed: "fast" }, headers: this.bearer() });
  }

  // SpecStream's Extract API: the main text of 1 to 20 pages as Markdown, $0.80 per 1,000 pages.
  async extract(urls: string[]): Promise<Page[]> {
    const reply = await this.call("POST", "/v1/extract", { body: { urls: urls.slice(0, 20), format: "markdown" }, headers: this.bearer() });
    return (reply?.data?.results ?? []).map((p: Json) => ({ url: text(p.url), status: text(p.status), title: p.title ?? null, markdown: text(p.text) }));
  }

  // Tavily: POST /search in place of https://api.tavily.com
  tavilySearch(query: string, maxResults = 10): Promise<Json> {
    return this.call("POST", "/tavily/search", { body: { query, max_results: maxResults }, headers: this.bearer() });
  }

  // Exa: POST /search and /contents in place of https://api.exa.ai
  exaSearch(query: string, numResults = 10): Promise<Json> {
    return this.call("POST", "/exa/search", { body: { query, numResults }, headers: { "x-api-key": this.apiKey } });
  }

  exaContents(urls: string[]): Promise<Json> {
    return this.call("POST", "/exa/contents", { body: { urls, text: true }, headers: { "x-api-key": this.apiKey } });
  }

  // Serper: POST /search in place of https://google.serper.dev
  serperSearch(q: string, num = 10, page = 1): Promise<Json> {
    return this.call("POST", "/serper/search", { body: { q, num, page }, headers: { "X-API-KEY": this.apiKey } });
  }

  // SerpApi: GET /search.json?engine=google in place of https://serpapi.com
  serpapiSearch(q: string, num = 10, start = 0): Promise<Json> {
    return this.call("GET", "/serpapi/search.json", { query: { engine: "google", q, num, start, api_key: this.apiKey } });
  }

  // Firecrawl v2: POST /v2/search and /v2/scrape in place of https://api.firecrawl.dev
  firecrawlSearch(query: string, limit = 10): Promise<Json> {
    return this.call("POST", "/firecrawl/v2/search", { body: { query, limit }, headers: this.bearer() });
  }

  firecrawlScrape(url: string): Promise<Json> {
    return this.call("POST", "/firecrawl/v2/scrape", { body: { url }, headers: this.bearer() });
  }

  // Google Custom Search JSON API: GET /customsearch/v1 in place of https://www.googleapis.com
  googleSearch(q: string, num = 10, start = 1): Promise<Json> {
    return this.call("GET", "/customsearch/v1", { query: { q, num, start }, headers: { "X-Goog-Api-Key": this.apiKey } });
  }

  // Bing Web Search API v7: GET /v7.0/search in place of https://api.bing.microsoft.com
  bingSearch(q: string, count = 10, offset = 0): Promise<Json> {
    return this.call("GET", "/v7.0/search", { query: { q, count, offset }, headers: { "Ocp-Apim-Subscription-Key": this.apiKey } });
  }

  // Any route, one shape: the same query through the provider you name, as { title, url, snippet, published }.
  async search(q: string, via: Provider = "specstream", num = 10): Promise<Result[]> {
    switch (via) {
      case "specstream": return normalize(via, await this.webSearch(q, num));
      case "tavily": return normalize(via, await this.tavilySearch(q, num));
      case "exa": return normalize(via, await this.exaSearch(q, num));
      case "serper": return normalize(via, await this.serperSearch(q, num));
      case "serpapi": return normalize(via, await this.serpapiSearch(q, num));
      case "firecrawl": return normalize(via, await this.firecrawlSearch(q, num));
      case "google": return normalize(via, await this.googleSearch(q, num));
      case "bing": return normalize(via, await this.bingSearch(q, num));
      default: throw new Error(`unknown provider ${String(via)}`);
    }
  }
}

// Read each API's own reply into the same shape. Missing and null fields become "" or null.
export function normalize(via: Provider, reply: Json): Result[] {
  const r = reply ?? {};
  const pick = (items: unknown, title: string, url: string, snippet: string, published: string): Result[] =>
    (Array.isArray(items) ? items : [])
      .filter((i) => i && typeof i === "object")
      .map((i: Json) => ({ title: text(i[title]), url: text(i[url]), snippet: text(i[snippet]), published: date(i[published]) }))
      .filter((i) => i.url);
  switch (via) {
    case "specstream": return pick(r.data?.sources, "title", "url", "snippet", "published");
    case "tavily": return pick(r.results, "title", "url", "content", "published_date");
    case "exa": return pick(r.results, "title", "url", "text", "publishedDate");
    case "serper": return pick(r.organic, "title", "link", "snippet", "date");
    case "serpapi": return pick(r.organic_results, "title", "link", "snippet", "date");
    case "firecrawl": return pick(r.data?.web ?? r.data, "title", "url", "description", "date");
    case "google": return pick(r.items, "title", "link", "snippet", "published");
    case "bing": return pick(r.webPages?.value, "name", "url", "snippet", "datePublished");
    default: return [];
  }
}
