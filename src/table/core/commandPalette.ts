/** One action the command palette can run, also used by the toolbar. */
export interface Command {
  id: string;
  label: string;
  /** Extra words the search should match (`price`, `spreadsheet`, `history`). */
  keywords?: string;
  /** A short note shown at the right of the row (`Ctrl+Z`, `read-only`). */
  hint?: string;
  /** False keeps the command visible but it cannot run. Defaults to true. */
  enabled?: boolean;
  run: () => void;
}

const norm = (text: string) => text.toLowerCase().trim();

/**
 * Filters commands by every word in the query, matching the label and the
 * keywords. A label that starts with the query ranks first, then a word start,
 * then a loose match; ties keep the registry order. Disabled commands stay in
 * the list so the user can see that the action exists.
 */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands;

  const scored: { command: Command; score: number; order: number }[] = [];
  commands.forEach((command, order) => {
    const label = norm(command.label);
    const haystack = `${label} ${norm(command.keywords ?? '')}`;
    if (!words.every((word) => haystack.includes(word))) return;
    const joined = words.join(' ');
    let score = 1;
    if (label.startsWith(joined)) score = 4;
    else if (label.split(/[\s—-]+/).some((part) => part.startsWith(words[0]))) {
      score = 3;
    } else if (label.includes(joined)) score = 2;
    scored.push({ command, score, order });
  });

  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((entry) => entry.command);
}
