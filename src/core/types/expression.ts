/** The faces a companion can make. The model picks one per reply (src-tauri/src/ai/client.rs). */
export const EXPRESSIONS = ['neutral', 'happy', 'sad', 'surprised', 'thinking', 'embarrassed', 'annoyed'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

/** How each one is drawn, as tags for the image model. */
export const EXPRESSION_TAGS: Record<Expression, string> = {
  neutral: 'neutral expression, calm',
  happy: 'smile, happy, bright eyes',
  sad: 'sad, frown, downcast eyes, teary eyes',
  surprised: 'surprised, wide eyes, raised eyebrows',
  thinking: 'thinking, pensive, looking up, slight frown',
  embarrassed: 'embarrassed, blush, nervous smile, averted eyes',
  annoyed: 'annoyed, pout, furrowed brow',
};

export function isExpression(value: unknown): value is Expression {
  return typeof value === 'string' && (EXPRESSIONS as readonly string[]).includes(value);
}
