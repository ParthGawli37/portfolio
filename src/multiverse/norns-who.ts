/** The three Norns, apart from their figures, so that a page can speak of them before the 3D scene is loaded. */
export type Who = "urd" | "verdandi" | "skuld";
export const NORNS: Who[] = ["urd", "verdandi", "skuld"];
export type Awake = Record<Who, boolean>;
/** What each of them does, as the README of repo-caretaker has it. */
export const JOBS: Record<Who, { name: string; job: string; colour: string }> = {
  urd: { name: "Urd", job: "Looks through every project and finds the problems. She never changes code.", colour: "#46dfe6" },
  verdandi: { name: "Verdandi", job: "Writes a small fix for what Urd found, and a test to go with it.", colour: "#ffa14a" },
  skuld: { name: "Skuld", job: "Tests each fix and throws out the ones that fail. She opens the pull request, and merges only what is small and proven.", colour: "#c98bff" },
};
