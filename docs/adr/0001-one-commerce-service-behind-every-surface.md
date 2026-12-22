# 1. One commerce service behind every surface

Status: accepted, 22 Dec 2026

## Decision

All rules live in `src/server/commerce`. The MCP tools, the REST API and the web UI are thin adapters over it. Genie does not call the service directly. It connects to `/mcp` with a bearer token, exactly as Claude or Cursor would.

`src/contract` holds the tool schemas and error codes. Every surface returns those shapes.

## Why

A rule that exists twice will eventually disagree with itself. If the menu page says a dish is safe and `add_to_cart` refuses it, nobody can trust either. Routing Genie through `/mcp` also means our own product exercises the path the judges test.

## Cost

Genie pays an extra HTTP hop per tool call. We accept that for one code path. Revisit if tool latency dominates a chat turn.
