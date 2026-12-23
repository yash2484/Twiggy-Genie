import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { after } from "next/server";
import { chatRequestSchema, type GenieMessage } from "@/contract/chat";
import { genieModels } from "@/server/agent/models";
import type { GenieChunk } from "@/server/agent/reply-writer";
import { latestConversation, openTurn } from "@/server/agent/store";
import { connectToolbox } from "@/server/agent/toolbox";
import { takeTurn } from "@/server/agent/turn";
import { weatherIn } from "@/server/agent/weather";
import { env } from "@/server/env";
import { logUnexpected } from "@/server/errors";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";
import { requireProfile } from "@/server/identity/profiles";
import { issueToken, revokeToken } from "@/server/identity/tokens";

export const maxDuration = 90;

export function GET(request: Request) {
  return asUser(request, async ({ db, userId }) => ({
    conversation: await latestConversation(db, userId),
  }));
}

/** Everything that can be refused is refused before the stream starts, with a normal status. */
export function POST(request: Request) {
  return asUser(request, async ({ db, userId, now }) => {
    const body = chatRequestSchema.parse(await readJson(request));
    await requireProfile(db, userId);

    // vercel.json has Vercel signal when the browser leaves, and then it may end this function too.
    // The turn stops the model by itself, but what it began still has to be finished and stored.
    const { promise: finished, resolve: finish } = Promise.withResolvers<void>();
    after(finished);
    const turn = await openTurn(db, userId, body).catch((error) => {
      finish();
      throw error;
    });

    const reply = async (write: (chunk: GenieChunk) => void) => {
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
            now,
            weatherIn,
            signal: request.signal,
          },
          write,
        );
      } finally {
        // The reply is complete, so nothing here may turn it into an error. The token lapses anyway.
        const report = (error: unknown) => logUnexpected("tidying up after Genie", error);
        await toolbox.close().catch(report);
        await revokeToken(db, { userId, tokenId: pass.id }).catch(report);
      }
    };

    const stream = createUIMessageStream<GenieMessage>({
      execute: ({ writer }) => reply((chunk) => writer.write(chunk)).finally(finish),
      onError: (error) => {
        logUnexpected("a Genie turn", error);
        return "Something broke on my side. Your ticket is safe. Please try that again.";
      },
    });
    return createUIMessageStreamResponse({ stream });
  });
}
