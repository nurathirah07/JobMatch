/** A 0–1 part score as a whole percent, rounded half up like the backend's total. */
export function percent(value: number): number {
  return Math.floor(value * 100 + 0.5);
}

/** The weight of each part in the total, in percent (roadmap G5 when the job names no known skill). */
export function weights(hasSkills: boolean): { skills: number; similarity: number; sections: number } {
  return hasSkills ? { skills: 60, similarity: 30, sections: 10 } : { skills: 0, similarity: 75, sections: 25 };
}
