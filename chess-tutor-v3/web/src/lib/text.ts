const CITATION = /\s*\[(?:[EF]\d+(?:\s*,\s*)?)+\]/g;

/**
 * Port of v2's ``gui.text.clean_ai``: strip markdown emphasis and fact-ID
 * citations ("[F4]") from a chat answer. The citations still drive the square
 * highlights (server-side); they just aren't shown as text.
 */
export function cleanAi(text: string): string {
  return text
    .replace(CITATION, "")
    .replaceAll("**", "")
    .replaceAll("__", "")
    .split("\n")
    .map((line) => {
      const stripped = line.trimStart();
      const bullet = stripped.startsWith("* ") || stripped.startsWith("- ");
      return (bullet ? `· ${stripped.slice(2)}` : line).replaceAll("*", "");
    })
    .join("\n");
}

export const ERROR_STATUSES = [
  "Engine error.",
  "Lichess problem.",
  "Board out of sync with Lichess.",
];

export const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
