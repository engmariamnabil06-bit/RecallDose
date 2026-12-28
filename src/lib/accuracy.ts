/**
 * When a percentage is worth showing.
 *
 * One wrong answer is not "0% accuracy", it is one wrong answer. Printing a
 * percentage off a single attempt reads as a verdict on the student and it is
 * also meaningless, so below three answers the count is shown instead. This is
 * the same rule as the empty home screen: show what is real, or show nothing.
 */
export const MIN_ANSWERS_FOR_PERCENT = 3;

export function hasEnoughForPercent(answers: number): boolean {
  return answers >= MIN_ANSWERS_FOR_PERCENT;
}
