/**
 * Transparent, deterministic mapping from the Offensor Score (0..1000) to a
 * letter grade. This is Offensor's own reference banding — NOT an external
 * rating or certification. The bands are fixed and documented so a grade is
 * always reproducible from the score.
 */
export type Grade = "A" | "B" | "C" | "D" | "F";

export interface GradeBand {
  grade: Grade;
  min: number;
  label: string;
}

/** Bands in descending order; a score falls in the first band it meets. */
export const GRADE_BANDS: readonly GradeBand[] = [
  { grade: "A", min: 850, label: "Strong posture" },
  { grade: "B", min: 700, label: "Good posture" },
  { grade: "C", min: 500, label: "Fair posture" },
  { grade: "D", min: 300, label: "Weak posture" },
  { grade: "F", min: 0, label: "Critical exposure" },
];

export function gradeForScore(score: number): Grade {
  const s = Math.max(0, Math.min(1000, Math.round(score)));
  for (const band of GRADE_BANDS) {
    if (s >= band.min) return band.grade;
  }
  return "F";
}

export function gradeLabel(grade: Grade): string {
  return GRADE_BANDS.find((b) => b.grade === grade)?.label ?? "Unknown";
}
