import { and, count, desc, eq, gt } from "drizzle-orm";
import type { ChatRequest, GenieMessage } from "@/contract/chat";
import type { Db } from "../db/client";
import { conversations, messages, type OpenQuestion } from "../db/schema";

/** Enough to follow a conversation. Older messages stay on screen but leave the model's view. */
const REMEMBERED_MESSAGES = 16;
const DAY_MS = 24 * 60 * 60 * 1000;

export class ConversationError extends Error {
  constructor(readonly code: "CONVERSATION_NOT_FOUND" | "DUPLICATE_MESSAGE") {
    super(
      code === "DUPLICATE_MESSAGE"
        ? "Genie already has that message."
        : "That conversation does not exist.",
    );
    this.name = "ConversationError";
  }
}

export interface OpenTurn {
  userId: string;
  conversationId: string;
  text: string;
  /** The question this message may answer, or null. Already closed in the database. */
  question: OpenQuestion | null;
  /** Oldest first, ending with this message. */
  history: { role: "user" | "assistant"; text: string; parts: GenieMessage["parts"] }[];
}

/**
 * Records the message and takes the open question in one step. The row lock means two messages sent
 * at once cannot both answer the same question, and `reply_to` means a yes only answers a question
 * the user had on screen, not one that arrived while they were typing.
 */
export async function openTurn(db: Db, userId: string, request: ChatRequest): Promise<OpenTurn> {
  const conversationId = request.conversation_id;
  const text = request.message.text;
  return db.transaction(async (tx) => {
    await tx.insert(conversations).values({ id: conversationId, userId }).onConflictDoNothing();
    const [conversation] = await tx
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .for("update");
    if (!conversation) throw new ConversationError("CONVERSATION_NOT_FOUND");

    const inserted = await tx
      .insert(messages)
      .values({
        id: request.message.id,
        conversationId,
        role: "user",
        parts: [{ type: "text", text }],
        modelText: text,
      })
      .onConflictDoNothing()
      .returning({ seq: messages.seq });
    if (inserted.length === 0) throw new ConversationError("DUPLICATE_MESSAGE");

    await tx
      .update(conversations)
      .set({ openQuestion: null, updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));
    const recent = await tx
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.seq))
      .limit(REMEMBERED_MESSAGES);

    const open = conversation.openQuestion;
    return {
      userId,
      conversationId,
      text,
      question: open && open.askedIn === request.reply_to ? open : null,
      history: recent
        .reverse()
        .map((row) => ({ role: row.role, text: row.modelText, parts: row.parts })),
    };
  });
}

/** Stores the reply and the question it asks together, so neither can exist without the other. */
export async function closeTurn(
  db: Db,
  turn: OpenTurn,
  reply: {
    id: string;
    parts: GenieMessage["parts"];
    modelText: string;
    question: OpenQuestion | null;
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(messages).values({
      id: reply.id,
      conversationId: turn.conversationId,
      role: "assistant",
      parts: reply.parts,
      modelText: reply.modelText,
    });
    await tx
      .update(conversations)
      .set({ openQuestion: reply.question, updatedAt: new Date() })
      .where(eq(conversations.id, turn.conversationId));
  });
}

export async function latestConversation(
  db: Db,
  userId: string,
): Promise<{ id: string; messages: GenieMessage[] } | null> {
  const [conversation] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(1);
  if (!conversation) return null;
  const rows = await db
    .select({ id: messages.id, role: messages.role, parts: messages.parts })
    .from(messages)
    .where(eq(messages.conversationId, conversation.id))
    .orderBy(desc(messages.seq))
    .limit(60);
  return { id: conversation.id, messages: rows.reverse() };
}

/** Counts today's messages. This caps the model bill, so it runs only before a model call. */
export async function withinDailyLimits(
  db: Db,
  userId: string,
  limits: { user: number; total: number },
  now: Date,
): Promise<boolean> {
  const today = and(
    eq(messages.role, "user"),
    gt(messages.createdAt, new Date(now.getTime() - DAY_MS)),
  );
  const [mine] = await db
    .select({ n: count() })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(and(today, eq(conversations.userId, userId)));
  if ((mine?.n ?? 0) > limits.user) return false;
  const [all] = await db.select({ n: count() }).from(messages).where(today);
  return (all?.n ?? 0) <= limits.total;
}
