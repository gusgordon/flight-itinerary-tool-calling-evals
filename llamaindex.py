# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "ignav==0.1.0", "llama-index-core==0.14.26", "llama-index-tools-mcp==0.7.0",
#   "mcp==2.4.0", "pydantic==2.14.4",
# ]
# ///
"""Replay the tool cases offline. Run from a checkout with uv run llamaindex.py."""

import asyncio
import json
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qsl, urlsplit

from ignav.tools import flight_tools
from llama_index.core.tools import FunctionTool
from llama_index.tools.mcp import McpToolSpec
from mcp.types import CallToolResult, ListToolsResult

DOCS = Path(__file__).parent / "docs"
FLIGHTS = "search_flights"
PATHS = {
    "search_airports": "/api/airports",
    FLIGHTS: "/api/fares/search",
    "search_cheapest_dates": "/api/fares/cheapest-dates",
    "get_booking_links": "/api/fares/booking-links",
}


class Recorder:
    async def list_tools(self):
        data = json.loads((DOCS / "tools.json").read_text())
        return ListToolsResult.model_validate({"tools": data})

    async def call_tool(self, name, arguments):
        self.call = (name, arguments)
        return CallToolResult(content=[])


def helper_input(args):
    data = args.copy()
    if "query" in data:
        data["q"] = data.pop("query")
    if "departure_date_range" in data:
        data.update(data.pop("departure_date_range"))
    return data


def validated(tool, data):
    schema = tool.metadata.fn_schema
    model = schema.model_validate(data, strict=True, extra="forbid")
    return model.model_dump(mode="json", exclude_unset=True)


def replay_helper(tool, args):
    name = tool.metadata.name
    inputs = helper_input(args)
    missing = sorted(inputs.keys() - tool.metadata.fn_schema.model_fields.keys())
    if missing:
        # Never remove an unsupported field just to get the call through.
        return {"unsupported": missing}

    samples = [{"position": n} for n in range(1, 13)]
    reply = {
        "search_airports": [],
        "search_cheapest_dates": {"fares": []},
        FLIGHTS: {"itineraries": samples},
        "get_booking_links": {"booking_options": []},
    }[name]

    with patch("ignav.build_opener") as build:
        send = build.return_value.open
        send.return_value = BytesIO(json.dumps(reply).encode())
        result = tool.call(**validated(tool, inputs))
        send.assert_called_once()
        request = send.call_args.args[0]

    url = urlsplit(request.full_url)
    assert (
        url.scheme == "https" and url.netloc == "ignav.com" and url.path == PATHS[name]
    )
    if name == "search_airports":
        assert request.get_method() == "GET"
        query = dict(parse_qsl(url.query))
        assert query == {"q": args["query"], "limit": "10"}
        return {"sent": query}

    assert request.get_method() == "POST"
    body = json.loads(request.data)
    expected = dict(args)
    if name in {FLIGHTS, "search_cheapest_dates"}:
        expected = {"adults": 1, "market": "US", **args}
        expected.setdefault("return_date" if name == FLIGHTS else "stay_days", None)
    assert body == expected
    if name == FLIGHTS:
        shown = json.loads(result.raw_output)["itineraries"]
        assert shown == samples[:5]
        return {"sent": body, "shown": len(shown)}
    return {"sent": body}


async def run():
    recorder = Recorder()
    tools = await McpToolSpec(client=recorder).to_tool_list_async()
    mcp = {t.metadata.name: t for t in tools}
    helpers = {
        fn.__name__: FunctionTool.from_defaults(fn=fn) for fn in flight_tools("offline")
    }
    assert mcp.keys() == helpers.keys() == PATHS.keys()
    rows = []
    for line in (DOCS / "cases.jsonl").read_text().splitlines():
        case = json.loads(line)
        decision = case["expected"]
        name, args = decision["name"], decision["arguments"]
        if name in {"clarify", "respond"}:
            continue
        tool = mcp[name]
        recorder.call = None
        await tool.acall(**validated(tool, args))
        assert recorder.call == (name, args), case["id"]
        rows.append({"id": case["id"], **replay_helper(helpers[name], args)})
    return rows


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    results = asyncio.run(run())
    print(json.dumps(results, separators=(",", ":")))
