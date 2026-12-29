# Flight itinerary tool-calling evals

This is a set of [100 synthetic flight requests](docs/cases.jsonl) for testing travel assistants. The requests come in pairs so you can change one detail of a trip and see how it affects the API call.

[Browse the cases and score a run](https://gusgordon.github.io/flight-itinerary-tool-calling-evals/) · [Instructions](docs/protocol.txt) · [Tool schemas](docs/tools.json)

For example, say you’re flying from Madrid to Barcelona and want to come back the same day. The [fare calendar](https://ignav.com/docs/cheapest-dates) takes `stay_days: 0`. Drop that zero and you get one-way fares.

## Run an evaluation

The scorer runs offline with Node.js 20 or later. There’s nothing else to install.

1. Run `node eval.mjs prompts > prompts.jsonl` to export just the IDs and prompts. Keep each ID outside the model context.
2. Start a fresh context for each traveler. Supply [the protocol](docs/protocol.txt) and [the tool definitions](docs/tools.json), then ask for one JSON decision. Disable execution. The dates and itinerary IDs are test fixtures.
3. Attach the ID to each result and write one JSON object per line. Put only `id`, `name` and `arguments` in each record.

```jsonl
{"id":"02a","name":"search_airports","arguments":{"query":"HND"}}
{"id":"02b","name":"search_flights","arguments":{"origin":"HND","destination":"CTS","departure_date":"2027-02-17"}}
```

4. Run `node eval.mjs score predictions.jsonl` or pipe JSONL into `node eval.mjs score -`. The two lines above give 2 full matches and 1 complete pair. The remaining 98 cases are missing.

The scorer checks the **action name**, the **complete decision** and whether **both cases in each pair** pass. It reports the first differing field for each miss. A missing prediction fails its case. Unknown and duplicate IDs are errors. Explicit schema defaults, airline list order, shorthand routes and equivalent per-leg stop limits are normalized. See [the tests](eval.test.mjs) for examples of accepted variants.

## Reproduce a failure

Run `node eval.mjs audit` to test five ways of handling argument values. Removing falsy fields at every depth leaves all 100 action names intact but only 86 complete matches. [Inspect the affected requests](https://gusgordon.github.io/flight-itinerary-tool-calling-evals/argument-audit/) to see how a same-day return can become a one-way search.

## Test flight search in LlamaIndex

[Trace a flight request](https://gusgordon.github.io/flight-itinerary-tool-calling-evals/llamaindex/) through LlamaIndex. The MCP adapter preserves all explicit arguments for the 82 tool calls. The four smaller Python helpers accept 29 after mapping airport queries and calendar ranges. For example, a [nonstop search](https://ignav.com/docs/filtering) needs `max_stops=0`, which the helper signature lacks.

Run `uv run llamaindex.py` with Python 3.11 or newer. After installing the pinned packages it replays the requests offline. Compare the outgoing arguments with [the saved results](docs/llamaindex/results.json). For live requests, see [Connecting a flight assistant](https://ignav.com/docs/agents).

## What the pairs cover

| Topic | Pairs | Examples |
| --- | --- | --- |
| Routing | 01–10 | Airport codes, missing details, specific dates versus flexible ones |
| Calendars | 11–20 | Same-day returns, inclusive date ranges, trip length and party budgets |
| Filters | 21–30 | Stops, infant seating, shared bags, arrival hours and seller preferences |
| Itineraries | 31–40 | [Open-jaw and multi-city searches](https://ignav.com/docs/search), surface transfers and local time |
| Handoff | 41–50 | [Booking link groups](https://ignav.com/docs/booking-links), missing prices and [stale itinerary IDs](https://ignav.com/docs/errors) |

The 82 tool calls use the [Ignav MCP contract](https://ignav.com/docs/mcp) captured on December 20, 2026. The remaining 18 decisions use the local labels `clarify` and `respond` to identify a question or an explanation. They never call a tool. The reference clock is January 4, 2027.

Run `node eval.mjs rest` to see equivalent offline REST examples for the [OpenAPI contract](https://ignav.com/openapi.json). Local decisions have a null request. An airport query maps to `q`. Apply the MCP result cap in the REST client, outside the request body.

For award travel, use the separate [144-prompt evaluation](https://github.com/gusgordon/ignav-skill/tree/main/examples/flight-itinerary-tool-calling-evals). It covers all seven MCP tools, including award searches, calendars and redemption links, and comes with a Python scorer.

## Tests

Run `node --test eval.test.mjs` for the reference checks. To preview the case browser, serve the `docs` directory over HTTP, for example with `uv run --no-project python -m http.server 8173 --bind 127.0.0.1 --directory docs`. The browser and CLI use the same scorer.

Code and cases are released under the [MIT license](LICENSE).
