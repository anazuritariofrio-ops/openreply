-- CreateEnum
CREATE TYPE "QuestionConversationStatus" AS ENUM ('OPEN', 'COMPLETED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Automation" ADD COLUMN     "questions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "questionsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "questionsThanksMessage" TEXT;

-- CreateTable
CREATE TABLE "QuestionConversation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "instagramAccountId" TEXT NOT NULL,
    "commenterId" TEXT NOT NULL,
    "commenterName" TEXT,
    "step" INTEGER NOT NULL DEFAULT 0,
    "status" "QuestionConversationStatus" NOT NULL DEFAULT 'OPEN',
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionAnswer" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "questionIndex" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestionConversation_instagramAccountId_commenterId_status_idx" ON "QuestionConversation"("instagramAccountId", "commenterId", "status");

-- CreateIndex
CREATE INDEX "QuestionConversation_workspaceId_idx" ON "QuestionConversation"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionConversation_automationId_commenterId_key" ON "QuestionConversation"("automationId", "commenterId");

-- CreateIndex
CREATE INDEX "QuestionAnswer_messageId_idx" ON "QuestionAnswer"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionAnswer_conversationId_questionIndex_key" ON "QuestionAnswer"("conversationId", "questionIndex");

-- AddForeignKey
ALTER TABLE "QuestionConversation" ADD CONSTRAINT "QuestionConversation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionConversation" ADD CONSTRAINT "QuestionConversation_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionConversation" ADD CONSTRAINT "QuestionConversation_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "QuestionConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

