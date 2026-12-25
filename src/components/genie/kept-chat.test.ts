import { describe, expect, it } from "vitest";
import type { GenieMessage } from "@/contract/chat";
import { type Chat, chatToShow, worthKeeping } from "./kept-chat";

const say = (id: string, role: GenieMessage["role"]): GenieMessage => ({
  id,
  role,
  parts: [{ type: "text", text: id }],
});
const chat = (id: string, loadedAt: number, ...messages: GenieMessage[]): Chat => ({
  id,
  loadedAt,
  messages,
});
const question = say("question", "user");
const answer = say("answer", "assistant");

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
    expect(worthKeeping([question, answer], false)).toEqual([question, answer]);
  });

  it("leaves out a reply that is still being written", () => {
    expect(worthKeeping([question, answer], true)).toEqual([question]);
    expect(worthKeeping([question], true)).toEqual([question]);
  });
});
