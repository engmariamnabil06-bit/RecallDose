import {
  Activity, Bone, Brain, Dumbbell, FlaskConical, HeartPulse, Leaf, Microscope,
  PawPrint, Pill, Smile, Stethoscope, Syringe, TestTube, BookOpen, type LucideIcon,
} from "lucide-react";

/**
 * One icon per subject, so a list of subjects reads at a glance instead of
 * every card carrying the same book. Matching is on the subject name the
 * curriculum actually uses, so a new subject falls back to the book rather
 * than to a wrong picture.
 */
const ICONS: Array<[RegExp, LucideIcon]> = [
  [/oral anatomy/i, Smile],
  [/oral physiology/i, Smile],
  [/veterinary/i, PawPrint],
  [/pharmacolog|pharmaceutics/i, Pill],
  [/physiolog|pathophysiolog/i, Activity],
  [/anatomy|histology/i, Bone],
  [/physiotherapy|musculoskeletal|exercise therapy/i, Dumbbell],
  [/nursing|medical-surgical/i, HeartPulse],
  [/clinical chemistry|hematology|biochem/i, TestTube],
  [/microbio|immunolog|parasit/i, Microscope],
  [/pathology/i, Stethoscope],
  [/pharma/i, FlaskConical],
  [/surgery|medicine/i, Syringe],
  [/botany|biology|science/i, Leaf],
  [/neuro|psych/i, Brain],
];

export function subjectIcon(name: string): LucideIcon {
  const found = ICONS.find(([pattern]) => pattern.test(name || ""));
  return found ? found[1] : BookOpen;
}

export type AccuracyTone = "weak" | "mid" | "strong" | "none";

/** Colour band for an accuracy figure. No attempts is not a weak score. */
export function accuracyTone(accuracy: number | null | undefined, attempts = 1): AccuracyTone {
  if (accuracy === null || accuracy === undefined || attempts <= 0) return "none";
  if (accuracy >= 75) return "strong";
  if (accuracy >= 50) return "mid";
  return "weak";
}
