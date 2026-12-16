import { v } from 'convex/values';

export const jlptLevelValidator = v.union(
  v.literal('N1'),
  v.literal('N2'),
  v.literal('N3'),
  v.literal('N4'),
  v.literal('N5'),
);
export const paperLanguageValidator = v.union(v.literal('ja'), v.literal('en'));
export const paperLevelValidator = v.union(
  jlptLevelValidator,
  v.literal('1'),
  v.literal('1.5'),
  v.literal('2'),
  v.literal('2.5'),
  v.literal('3'),
  v.literal('3.5'),
  v.literal('4'),
  v.literal('4.5'),
  v.literal('5'),
  v.literal('5.5'),
  v.literal('6'),
);
export const jlptSkillValidator = v.union(
  v.literal('vocabulary'),
  v.literal('grammar'),
  v.literal('reading'),
  v.literal('listening'),
);
export const jlptQuestionValidator = v.object({
  id: v.string(),
  skill: jlptSkillValidator,
  kind: v.string(),
  prompt: v.string(),
  passage: v.optional(v.string()),
  choices: v.array(v.string()),
  correctChoice: v.number(),
  explanation: v.string(),
  audioUrl: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
});
export const jlptPaperFields = {
  language: v.optional(paperLanguageValidator),
  title: v.string(),
  level: paperLevelValidator,
  timingMode: v.optional(v.union(v.literal('untimed'), v.literal('jlpt'))),
  description: v.optional(v.string()),
  source: v.optional(v.string()),
  questions: v.array(jlptQuestionValidator),
};
export const jlptPaperValidator = v.object(jlptPaperFields);
export const jlptPatchValidator = v.object({
  language: v.optional(paperLanguageValidator),
  title: v.optional(v.string()),
  level: v.optional(paperLevelValidator),
  timingMode: v.optional(v.union(v.literal('untimed'), v.literal('jlpt'))),
  description: v.optional(v.union(v.string(), v.null())),
  source: v.optional(v.union(v.string(), v.null())),
  questions: v.optional(v.array(jlptQuestionValidator)),
});
export const jlptSnapshotValidator = v.object({
  ...jlptPaperFields,
  contentVersion: v.number(),
});
export const jlptAnswerFields = {
  questionId: v.string(),
  choice: v.union(v.number(), v.null()),
  flagged: v.boolean(),
};
export const jlptAnswerValidator = v.object(jlptAnswerFields);
export const jlptAttemptFields = {
  snapshot: jlptSnapshotValidator,
  status: v.union(v.literal('active'), v.literal('completed')),
  blockIndex: v.number(),
  startedAt: v.number(),
  blockStartedAt: v.number(),
  blockDeadlineAt: v.optional(v.number()),
  lastActionAt: v.number(),
  completedAt: v.optional(v.number()),
  revision: v.number(),
  answers: v.array(jlptAnswerValidator),
};
