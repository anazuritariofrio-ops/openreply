// MEJORA (MEJORAS.md): per-campaign questions.
import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  questionConversation: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
  },
  questionAnswer: { findFirst: vi.fn(), upsert: vi.fn() },
}));
vi.mock("@/lib/db/client", () => ({ prisma: db }));

import {
  activeQuestions,
  appendQuestion,
  isConversationOpen,
  recordAnswer,
  shouldStartQuestions,
  CONVERSATION_WINDOW_MS,
} from "../lib/questions/conversation";

const campaign = {
  id: "a1",
  workspaceId: "w1",
  instagramAccountId: "acc1",
  questionsEnabled: true,
  questions: ["Nombre?", "  ", "Ciudad?"],
};
const now = new Date("2026-12-08T12:00:00Z");

function openConversation(step: number, questions = ["Nombre?", "Ciudad?"]) {
  return {
    id: "c1",
    automationId: "a1",
    step,
    automation: { questionsEnabled: true, questions, questionsThanksMessage: "Gracias!" },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  db.questionAnswer.findFirst.mockResolvedValue(null);
  db.questionConversation.updateMany.mockResolvedValue({ count: 1 });
});

describe("helpers", () => {
  it("drops blank questions and respects the switch", () => {
    expect(activeQuestions(campaign)).toEqual(["Nombre?", "Ciudad?"]);
    expect(activeQuestions({ ...campaign, questionsEnabled: false })).toEqual([]);
  });
  it("puts the question under the message", () => {
    expect(appendQuestion("Aquí tu enlace", "Nombre?")).toBe("Aquí tu enlace\n\nNombre?");
  });
  it("closes a conversation after its 24 hours", () => {
    expect(isConversationOpen({ status: "OPEN", expiresAt: new Date(now.getTime() + 1) }, now)).toBe(true);
    expect(isConversationOpen({ status: "OPEN", expiresAt: now }, now)).toBe(false);
    expect(isConversationOpen({ status: "COMPLETED", expiresAt: new Date(now.getTime() + 1) }, now)).toBe(false);
  });
});

describe("shouldStartQuestions", () => {
  it("starts for someone new", async () => {
    db.questionConversation.findUnique.mockResolvedValue(null);
    expect(await shouldStartQuestions(campaign, "u1", now)).toBe(true);
  });
  it("never asks again after everything was answered", async () => {
    db.questionConversation.findUnique.mockResolvedValue({ status: "COMPLETED", expiresAt: now });
    expect(await shouldStartQuestions(campaign, "u1", now)).toBe(false);
  });
  it("does not repeat a question still waiting for an answer", async () => {
    db.questionConversation.findUnique.mockResolvedValue({
      status: "OPEN",
      expiresAt: new Date(now.getTime() + 1000),
    });
    expect(await shouldStartQuestions(campaign, "u1", now)).toBe(false);
  });
  it("starts again when the last one closed half-way", async () => {
    db.questionConversation.findUnique.mockResolvedValue({ status: "EXPIRED", expiresAt: now });
    expect(await shouldStartQuestions(campaign, "u1", now)).toBe(true);
  });
});

describe("recordAnswer", () => {
  const input = { instagramId: "ig1", senderId: "u1", messageId: "m1", text: "Maria", now };

  it("ignores messages when no conversation is open", async () => {
    db.questionConversation.findFirst.mockResolvedValue(null);
    expect(await recordAnswer(input)).toEqual({ kind: "none" });
    expect(db.questionAnswer.upsert).not.toHaveBeenCalled();
  });

  it("closes expired conversations before looking for an open one", async () => {
    db.questionConversation.findFirst.mockResolvedValue(null);
    await recordAnswer(input);
    expect(db.questionConversation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: "OPEN", expiresAt: { lte: now } }),
        data: { status: "EXPIRED" },
      })
    );
    expect(db.questionConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ expiresAt: { gt: now } }),
      })
    );
  });

  it("saves the answer and returns the next question, with 24 more hours", async () => {
    db.questionConversation.findFirst.mockResolvedValue(openConversation(0));
    expect(await recordAnswer(input)).toEqual({ kind: "next", question: "Ciudad?", automationId: "a1" });
    expect(db.questionConversation.updateMany).toHaveBeenLastCalledWith({
      where: { id: "c1", step: 0, status: "OPEN" },
      data: {
        step: 1,
        status: "OPEN",
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + CONVERSATION_WINDOW_MS),
      },
    });
    expect(db.questionAnswer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ questionIndex: 0, question: "Nombre?", answer: "Maria" }),
      })
    );
  });

  it("completes after the last answer and returns the thank-you", async () => {
    db.questionConversation.findFirst.mockResolvedValue(openConversation(1));
    expect(await recordAnswer(input)).toEqual({
      kind: "completed",
      thanksMessage: "Gracias!",
      automationId: "a1",
    });
  });

  it("does not record the same message twice", async () => {
    db.questionAnswer.findFirst.mockResolvedValue({ id: "x" });
    expect(await recordAnswer(input)).toEqual({ kind: "duplicate" });
    expect(db.questionConversation.findFirst).not.toHaveBeenCalled();
  });
});
