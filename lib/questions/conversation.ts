// MEJORA (MEJORAS.md): per-campaign questions asked one by one in DMs.
//
// Instagram rules this follows:
// - The first question only ever goes inside a message the campaign sends
//   anyway (the first DM, or the link after the person tapped or wrote).
// - Each next question is sent only as the reply to an answer, so the person
//   has just written and the 24-hour window is open.
// - 24 hours after the person's last answer or tap the conversation closes:
//   anything they write later is treated as a normal message, never an answer.

import { prisma } from "@/lib/db/client";
import { MAX_QUESTIONS } from "./limits";

export { MAX_QUESTIONS, MAX_QUESTION_LENGTH } from "./limits";

export const CONVERSATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface QuestionCampaign {
  id: string;
  workspaceId: string;
  instagramAccountId: string;
  questionsEnabled: boolean;
  questions: string[];
}

/** The campaign's questions without blanks, as they will be sent. */
export function activeQuestions(campaign: {
  questionsEnabled: boolean;
  questions: string[];
}): string[] {
  if (!campaign.questionsEnabled) return [];
  return campaign.questions
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, MAX_QUESTIONS);
}

/** Text of the first question appended under a message body. */
export function appendQuestion(body: string, question: string): string {
  return body.trim() ? `${body}\n\n${question}` : question;
}

/** Open = still waiting for an answer and inside the 24-hour window. */
export function isConversationOpen(
  conversation: { status: string; expiresAt: Date },
  now: Date = new Date()
): boolean {
  return conversation.status === "OPEN" && conversation.expiresAt > now;
}

/**
 * Whether a new trigger (comment, tap, DM) should start the questions for
 * this person. Not when they already answered everything, and not when a
 * conversation is still open (the question was already asked). A
 * conversation that closed half-way starts again from the first question.
 */
export async function shouldStartQuestions(
  campaign: QuestionCampaign,
  commenterId: string,
  now: Date = new Date()
): Promise<boolean> {
  if (activeQuestions(campaign).length === 0) return false;
  const existing = await prisma.questionConversation.findUnique({
    where: {
      automationId_commenterId: { automationId: campaign.id, commenterId },
    },
    select: { status: true, expiresAt: true },
  });
  if (!existing) return true;
  if (existing.status === "COMPLETED") return false;
  return !isConversationOpen(existing, now);
}

/** Record that the first question has just been delivered. */
export async function openConversation(
  campaign: QuestionCampaign,
  commenterId: string,
  commenterName: string | null,
  now: Date = new Date()
): Promise<void> {
  const expiresAt = new Date(now.getTime() + CONVERSATION_WINDOW_MS);
  await prisma.questionConversation.upsert({
    where: {
      automationId_commenterId: { automationId: campaign.id, commenterId },
    },
    create: {
      workspaceId: campaign.workspaceId,
      automationId: campaign.id,
      instagramAccountId: campaign.instagramAccountId,
      commenterId,
      commenterName,
      step: 0,
      status: "OPEN",
      lastActivityAt: now,
      expiresAt,
    },
    update: {
      commenterName: commenterName ?? undefined,
      step: 0,
      status: "OPEN",
      lastActivityAt: now,
      expiresAt,
    },
  });
}

export type AnswerOutcome =
  | { kind: "none" }
  | { kind: "duplicate" }
  | {
      kind: "next";
      question: string;
      automationId: string;
    }
  | {
      kind: "completed";
      thanksMessage: string | null;
      automationId: string;
    };

/**
 * Take an inbound DM as the answer to an open conversation, if there is one.
 * Returns what to send back. Conversations past their 24 hours are closed
 * here and the message is left for the normal keyword handling.
 */
export async function recordAnswer({
  instagramId,
  accountConnectionId,
  senderId,
  messageId,
  text,
  now = new Date(),
}: {
  instagramId: string;
  accountConnectionId?: string;
  senderId: string;
  messageId: string;
  text: string;
  now?: Date;
}): Promise<AnswerOutcome> {
  const accountWhere = accountConnectionId
    ? { instagramAccountId: accountConnectionId }
    : { instagramAccount: { instagramId } };

  // A retried job must not record the same message twice or skip a question.
  const seen = await prisma.questionAnswer.findFirst({
    where: { messageId, conversation: { commenterId: senderId } },
    select: { id: true },
  });
  if (seen) return { kind: "duplicate" };

  // Close everything that ran out of time, so a late message is never an answer.
  await prisma.questionConversation.updateMany({
    where: {
      ...accountWhere,
      commenterId: senderId,
      status: "OPEN",
      expiresAt: { lte: now },
    },
    data: { status: "EXPIRED" },
  });

  // Two quick messages race for the same step: the conditional update lets
  // only one take it, the other reads the conversation again.
  for (let attempt = 0; attempt < 3; attempt++) {
    const conversation = await prisma.questionConversation.findFirst({
      where: {
        ...accountWhere,
        commenterId: senderId,
        status: "OPEN",
        expiresAt: { gt: now },
        automation: { isActive: true },
      },
      orderBy: { lastActivityAt: "desc" },
      include: {
        automation: {
          select: {
            questionsEnabled: true,
            questions: true,
            questionsThanksMessage: true,
          },
        },
      },
    });
    if (!conversation) return { kind: "none" };

    const questions = activeQuestions({
      questionsEnabled: true,
      questions: conversation.automation.questions,
    });
    const step = conversation.step;
    // The campaign's questions were removed or shortened meanwhile.
    if (!conversation.automation.questionsEnabled || step >= questions.length) {
      await prisma.questionConversation.update({
        where: { id: conversation.id },
        data: { status: "COMPLETED" },
      });
      return { kind: "none" };
    }

    const nextStep = step + 1;
    const done = nextStep >= questions.length;
    const claimed = await prisma.questionConversation.updateMany({
      where: { id: conversation.id, step, status: "OPEN" },
      data: {
        step: nextStep,
        status: done ? "COMPLETED" : "OPEN",
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + CONVERSATION_WINDOW_MS),
      },
    });
    if (claimed.count === 0) continue;

    await prisma.questionAnswer.upsert({
      where: {
        conversationId_questionIndex: {
          conversationId: conversation.id,
          questionIndex: step,
        },
      },
      create: {
        conversationId: conversation.id,
        questionIndex: step,
        question: questions[step],
        answer: text,
        messageId,
      },
      update: { question: questions[step], answer: text, messageId },
    });

    return done
      ? {
          kind: "completed",
          thanksMessage: conversation.automation.questionsThanksMessage?.trim() || null,
          automationId: conversation.automationId,
        }
      : {
          kind: "next",
          question: questions[nextStep],
          automationId: conversation.automationId,
        };
  }
  return { kind: "duplicate" };
}
