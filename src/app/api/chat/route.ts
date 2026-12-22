import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { chatRequestSchema, type GenieMessage } from "@/contract/chat";
import { genieModels } from "@/server/agent/models";
import { latestConversation, openTurn } from "@/server/agent/store";
import { connectToolbox } from "@/server/agent/toolbox";
import { takeTurn } from "@/server/agent/turn";
import { getDb } from "@/server/db/client";
import { env } from "@/server/env";
import { errorResponse, readJson } from "@/server/http/responses";
import { requireBrowserSession } from "@/server/http/session";
import { requireProfile } from "@/server/identity/profiles";
import { issueToken, revokeToken } from "@/server/identity/tokens";

export const maxDuration = 90;

export async function GET(request: Request): Promise<Response> {
  try {
    const userId = await requireBrowserSession(request);
    return Response.json({ conversation: await latestConversation(getDb(), userId) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Everything that can be refused is refused here, before the stream starts. */
export async function POST(request: Request): Promise<Response> {
  try {
    const db = getDb();
    const userId = await requireBrowserSession(request);
    const body = chatRequestSchema.parse(await readJson(request));
    await requireProfile(db, userId);
    const turn = await openTurn(db, userId, body);

    const stream = createUIMessageStream<GenieMessage>({
      execute: async ({ writer }) => {
        const { APP_URL, GENIE_DAILY_USER_LIMIT, GENIE_DAILY_TOTAL_LIMIT } = env();
        // Genie is an ordinary MCP client: same endpoint, same rules, a token that dies with the turn.
        const pass = await issueToken(db, { userId, purpose: "genie" });
        const toolbox = await connectToolbox(`${APP_URL}/mcp`, pass.token);
        try {
          await takeTurn(
            turn,
            {
              db,
              toolbox,
              models: genieModels(),
              limits: { user: GENIE_DAILY_USER_LIMIT, total: GENIE_DAILY_TOTAL_LIMIT },
              now: () => new Date(),
              signal: request.signal,
            },
            (chunk) => writer.write(chunk),
          );
        } finally {
          await toolbox.close();
          await revokeToken(db, { userId, tokenId: pass.id });
        }
      },
      onError: (error) => {
        console.error("Genie stream failed", error);
        return "Something broke on my side. Your ticket is safe. Please try that again.";
      },
    });
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    return errorResponse(error);
  }
}
