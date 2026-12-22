import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { ERROR_CODES, type ErrorCode, type ErrorDetails } from "@/contract/errors";
import {
  SEEN_CART_VERSION,
  type ToolInput,
  type ToolName,
  type ToolOutput,
  toolContract,
} from "@/contract/tools";

export interface ToolRefusal {
  code: ErrorCode | "INTERNAL";
  message: string;
  details: ErrorDetails;
}

export type ToolResult<T extends ToolName> =
  { ok: true; output: ToolOutput<T> } | { ok: false; refusal: ToolRefusal };

export interface CallOptions {
  /** Ties the permissions in a cart edit to the cart the user was asked about. */
  cartVersion?: number;
}

/** The only way Genie touches commerce: the same eight tools every outside assistant gets. */
export interface Toolbox {
  call<T extends ToolName>(
    tool: T,
    input: ToolInput<T>,
    options?: CallOptions,
  ): Promise<ToolResult<T>>;
  close(): Promise<void>;
}

export async function connectToolbox(mcpUrl: string, bearerToken: string): Promise<Toolbox> {
  const client = new Client({ name: "twiggy-genie", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: { headers: { authorization: `Bearer ${bearerToken}` } },
    }),
  );
  return {
    async call(tool, input, { cartVersion } = {}) {
      const result = await client.callTool({
        name: tool,
        arguments: { ...input },
        ...(cartVersion !== undefined && { _meta: { [SEEN_CART_VERSION]: cartVersion } }),
      });
      if (result.isError) return { ok: false, refusal: readRefusal(result.content) };
      // The schema is ours, but the wire is not: parse, do not cast.
      const output = toolContract[tool].output.parse(result.structuredContent);
      return { ok: true, output: output as ToolOutput<typeof tool> };
    },
    close: () => client.close(),
  };
}

function readRefusal(content: unknown): ToolRefusal {
  const blocks = Array.isArray(content) ? content : [];
  for (const block of blocks) {
    if (block?.type !== "text") continue;
    const start = String(block.text).indexOf("{");
    if (start === -1) continue;
    try {
      const parsed = JSON.parse(String(block.text).slice(start));
      const error = parsed.error ?? parsed;
      if (ERROR_CODES.includes(error.code)) {
        return { code: error.code, message: error.message, details: error.details ?? {} };
      }
    } catch {
      // Not our JSON. Try the next block.
    }
  }
  return { code: "INTERNAL", message: "Twiggy could not do that just now.", details: {} };
}
