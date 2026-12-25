import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { ChatRequest, GenieMessage } from "@/contract/chat";
import type { Db } from "../db/client";
import { conversations, messages, type OpenQuestion } from "../db/schema";
import { HttpError } from "../errors";

/** Enough to follow a conversation. Older messages stay on screen but leave the model's view. */
const REMEMBERED_MESSAGES = 16;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface OpenTurn {
  userId: string;
  conversationId: string;
  messageId: string;
  text: string;
  /** The question this message may answer, or null. Already closed in the database. */
  question: OpenQuestion | null;
  /** Oldest first, ending with this message. */
  history: {
    role: "user" | "assistant";
    text: string;
    parts: GenieMessage["parts"];
    at: Date;
  }[];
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
    if (!conversation) {
      throw new HttpError(404, "CONVERSATION_NOT_FOUND", "That conversation does not exist.");
    }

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
    if (inserted.length === 0) {
      throw new HttpError(409, "DUPLICATE_MESSAGE", "Genie already has that message.");
    }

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
      messageId: request.message.id,
      text,
      question: open && open.askedIn === request.reply_to ? open : null,
      history: recent.reverse().map(({ role, modelText, parts, createdAt }) => ({
        role,
        text: modelText,
        parts,
        at: createdAt,
      })),
    };
  });
}

/**
 * Stores the reply and the question it asks together, so neither can exist without the other. Safe to
 * repeat when the first answer got lost.
 */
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
    const inserted = await tx
      .insert(messages)
      .values({
        id: reply.id,
        conversationId: turn.conversationId,
        role: "assistant",
        parts: reply.parts,
        modelText: reply.modelText,
      })
      .onConflictDoNothing()
      .returning({ seq: messages.seq });
    if (inserted.length === 0) return;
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
    .select({
      id: messages.id,
      role: messages.role,
      parts: messages.parts,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.conversationId, conversation.id))
    .orderBy(desc(messages.seq))
    .limit(60);
  return {
    id: conversation.id,
    messages: rows.reverse().map(({ createdAt, ...message }) => ({
      ...message,
      metadata: { at: createdAt.toISOString() },
    })),
  };
}

/** Any number does. It only has to be the same for everyone who takes this lock. */
const MODEL_TURN_LOCK = 4_242_001;

const thisMessage = (turn: OpenTurn) =>
  and(eq(messages.conversationId, turn.conversationId), eq(messages.id, turn.messageId));

/**
 * Caps the model bill. Counts only messages sent to a model, so neither a plain yes nor a message
 * that was already refused uses up anyone's share. Returns false when the day's limit is reached.
 */
export async function reserveModelTurn(
  db: Db,
  turn: OpenTurn,
  limits: { user: number; total: number },
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // One at a time, so a burst of messages cannot all see the last free place.
    await tx.execute(sql`select pg_advisory_xact_lock(${MODEL_TURN_LOCK})`);
    const [used] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        mine: sql<number>`(count(*) filter (where ${conversations.userId} = ${turn.userId}))::int`,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(and(messages.askedModel, gt(messages.createdAt, new Date(now.getTime() - DAY_MS))));
    if (!used || used.mine >= limits.user || used.total >= limits.total) return false;
    await tx.update(messages).set({ askedModel: true }).where(thisMessage(turn));
    return true;
  });
}

/** Gives the place back when the model never ran. */
export async function releaseModelTurn(db: Db, turn: OpenTurn): Promise<void> {
  await db.update(messages).set({ askedModel: false }).where(thisMessage(turn));
}
