# One TypeScript client for seven search APIs, on SpecStream

A zero dependency Node 22+ TypeScript client that sends Tavily, Exa, Serper, SerpApi, Firecrawl, Google Custom Search and Bing Web Search v7 requests to [SpecStream](https://specstream.ai/migrate?src=gh-node-dropin), the live web data engine, which answers each in that API's own JSON. Keep the code you wrote for the old API, or call `search()` and get the same `{ title, url, snippet, published }` from any of them.

SpecStream answers 70 drop-in APIs on 78 routes. Every drop-in search runs the fast tier: $1 per 1,000 searches at a 937 ms median, first on WideSearch and 99 on SimpleQA Verified ([benchmarks](https://specstream.ai/benchmarks)).

| You call | Method | Route on `https://api.specstream.ai` | Key goes in |
|---|---|---|---|
| Tavily | `tavilySearch(query, maxResults)` | `POST /tavily/search` | Bearer token |
| Exa | `exaSearch(query, numResults)`, `exaContents(urls)` | `POST /exa/search`, `POST /exa/contents` | `x-api-key` |
| Serper | `serperSearch(q, num, page)` | `POST /serper/search` | `X-API-KEY` |
| SerpApi | `serpapiSearch(q, num, start)` | `GET /serpapi/search.json?engine=google` | `api_key` |
| Firecrawl v2 | `firecrawlSearch(query, limit)`, `firecrawlScrape(url)` | `POST /firecrawl/v2/search`, `POST /firecrawl/v2/scrape` | Bearer token |
| Google Custom Search | `googleSearch(q, num, start)` | `GET /customsearch/v1` | `X-Goog-Api-Key` |
| Bing Web Search v7 | `bingSearch(q, count, offset)` | `GET /v7.0/search` | `Ocp-Apim-Subscription-Key` |
| SpecStream | `webSearch(q, num)`, `extract(urls)` | `GET /v1/web-search?speed=fast`, `POST /v1/extract` | Bearer token |

Google closes its Custom Search JSON API to existing customers on January 1, 2027, and Microsoft retired the Bing Search APIs in August 2025: their routes here run on SpecStream with no other change.

## Run

Get a key under Agents & API at [specstream.ai/workspace](https://specstream.ai/workspace). New accounts get $2 of free credit, which is 2,000 fast searches, with no card.

```bash
git clone https://github.com/specstream/node-typescript-specstream-dropin
cd node-typescript-specstream-dropin

node examples/live-check.ts        # live and free: all 8 routes answer that they need a key
export SPECSTREAM_API_KEY=your_key
node examples/search.ts "who makes the fastest vector database" --via tavily
node examples/search.ts "who makes the fastest vector database" --via bing
```

Node 22.18 and later run `.ts` files as they are. On Node 22.6 to 22.17, add `--experimental-strip-types`.

```
ok  specstream HTTP 401: SpecStream didn't accept this API key or token. Create a key under Agents & API,
ok  tavily     HTTP 401: Missing API key. Send your SpecStream API key in an Authorization: Bearer header
ok  exa        HTTP 401: Missing API key. Send your SpecStream API key in an x-api-key header. Get a key
ok  serper     HTTP 401: Missing API key. Send your SpecStream API key in an X-API-KEY header. Get a key
...
```

## In your code

Copy `src/specstream-dropin.ts` into your project; it has no dependencies.

```ts
import { SpecStream } from "./specstream-dropin.ts";

const client = new SpecStream();                      // reads SPECSTREAM_API_KEY

const tavily = await client.tavilySearch("EU AI Act guidance for SaaS", 5);
console.log(tavily.results[0].url);                   // Tavily's own shape

const results = await client.search("EU AI Act guidance for SaaS", "google");
console.log(results[0]);                              // { title, url, snippet, published }

const [page] = await client.extract(["https://specstream.ai/pricing"]);
console.log(page.markdown);                           // $0.80 per 1,000 pages
```

Errors throw `SpecStreamError` with the HTTP `status` and the message read from that API's own error shape.

## With the official SDKs instead

```ts
// Exa (exa-js): new Exa(key, "https://api.specstream.ai/compat/exa")
// Firecrawl (@mendable/firecrawl-js): new Firecrawl({ apiKey: key, apiUrl: "https://api.specstream.ai" })
// Bing: any client whose endpoint is https://api.specstream.ai
```

With a made up key, exa-js 2.29.0 and @mendable/firecrawl-js 4.57.0 set this way both reach SpecStream and get its 401, so a real key is the only change left.

## Test

```bash
npm test                 # node --test, offline, against a local fake of every route with null and empty fields
```

The tests also pass on Node 22.6.0 with `--experimental-strip-types`, and `tsc --noEmit` passes in strict mode with `erasableSyntaxOnly`.

## Links

* Every drop-in API: [specstream.ai/migrate](https://specstream.ai/migrate)
* Guides: [Tavily](https://specstream.ai/migrate/tavily), [Exa](https://specstream.ai/migrate/exa), [Serper](https://specstream.ai/migrate/serper), [SerpApi](https://specstream.ai/migrate/serpapi), [Firecrawl](https://specstream.ai/migrate/firecrawl), [Google Custom Search](https://specstream.ai/migrate/google-custom-search), [Bing v7](https://specstream.ai/migrate/bing-web-search-v7)
* Try a conversion in the browser: [specstream.ai/tools/drop-in-api-converter](https://specstream.ai/tools/drop-in-api-converter)
* Prices: [specstream.ai/pricing](https://specstream.ai/pricing), and the [Monthly Pro Pass](https://specstream.ai/v1/billing/credit-plans/checkout?plan=starter) at $49 a month: 5,000 ready list rows a month and $49 of API credit

## Related data and plans

* Side by side: [SerpApi alternative](https://specstream.ai/alternatives/serpapi), [Exa alternative](https://specstream.ai/alternatives/exa), [Tavily alternative](https://specstream.ai/alternatives/tavily), [Firecrawl alternative](https://specstream.ai/alternatives/firecrawl)
* Open samples with DOIs: [SpecStream tools](https://zenodo.org/records/23904369) and [Open Web Authority 100K](https://zenodo.org/records/24798026)
* API reference, quickstarts and the MCP server: [specstream.ai/docs](https://specstream.ai/docs)
* Every request ready to run in Postman: [SpecStream API collection](https://www.postman.com/specstream-9463290/specstream/collection/b1o0cmn/specstream-api)
* Ready datasets searched in plain words: [dataset finder](https://specstream.ai/tools/dataset-finder)
* Current offers: [specstream.ai/deals](https://specstream.ai/deals)
* Monthly plans: Starter $49, Growth $199 and Scale $499, each fee paid back as API credit; Enterprise from $2,500 a month. Every new account starts with $2 of credit, no card: [specstream.ai/pricing](https://specstream.ai/pricing)

## License

MIT
