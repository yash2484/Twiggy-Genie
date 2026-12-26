import { describe, expect, it } from "vitest";
import type { GenieMessage } from "@/contract/chat";
import { type Chat, chatToShow, missesReply, replyOnScreen, worthKeeping } from "./kept-chat";

const say = (id: string, role: GenieMessage["role"], unfinished?: boolean): GenieMessage => ({
  id,
  role,
  parts: [{ type: "text", text: id }],
  metadata: { unfinished },
});
const chat = (id: string, loadedAt: number, ...messages: GenieMessage[]): Chat => ({
  id,
  loadedAt,
  messages,
});
const question = say("question", "user");
const answer = say("answer", "assistant", false);
/** Still being written, stopped, or lost on the way. */
const half = say("half", "assistant", true);

describe("the chat a page opens with", () => {
  it("is the server's when nothing was kept", () => {
    const loaded = chat("A", 1, question, answer);
    expect(chatToShow(loaded, null)).toBe(loaded);
  });

  it("is the kept one when Back shows the page it was held on", () => {
    const kept = chat("A", 1, question, answer);
    expect(chatToShow(chat("A", 1), kept)).toBe(kept);
  });

  it("is the kept one when that was started with New chat", () => {
    const kept = chat("B", 1, question, answer);
    expect(chatToShow(chat("A", 1, question), kept)).toBe(kept);
  });

  it("is the server's when the page was made since, perhaps after a chat in another tab", () => {
    const loaded = chat("C", 2, question);
    expect(chatToShow(loaded, chat("A", 1, question, answer))).toBe(loaded);
  });
});

describe("what is kept of a chat", () => {
  it("is all of it once Genie has answered", () => {
    expect(worthKeeping([question, answer])).toEqual([question, answer]);
  });

  it("leaves out half a reply, which may end on a question nobody has read", () => {
    expect(worthKeeping([question, half])).toEqual([question]);
    expect(worthKeeping([question])).toEqual([question]);
  });
});

describe("the reply a message answers", () => {
  const next = say("yes", "user");

  it("is the last one, live or loaded from the server", () => {
    expect(replyOnScreen([question, answer, next])).toBe("answer");
    expect(replyOnScreen([question, say("stored", "assistant"), next])).toBe("stored");
  });

  it("is none when only half of it arrived, so a yes answers nothing", () => {
    expect(replyOnScreen([question, half, next])).toBeNull();
    expect(replyOnScreen([question, answer, question, half, next])).toBeNull();
  });

  it("is none in a new chat", () => {
    expect(replyOnScreen([next])).toBeNull();
  });
});

describe("the warning that a reply never came", () => {
  it("is for a chat that ends on the user's own message", () => {
    expect(missesReply(chat("A", 1, question))).toBe(true);
    expect(missesReply(chat("A", 1, question, answer))).toBe(false);
    expect(missesReply(chat("A", 1))).toBe(false);
  });

  it("is not for a reply the user stopped", () => {
    expect(missesReply({ ...chat("A", 1, question), stopped: true })).toBe(false);
  });
});
