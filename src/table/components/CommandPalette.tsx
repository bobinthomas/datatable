import { useEffect, useMemo, useRef, useState } from 'react';
import { filterCommands, type Command } from '../core/commandPalette';

export interface CommandPaletteProps {
  commands: Command[];
  onClose: () => void;
}

/**
 * A searchable list of every toolbar action. Type to filter, use Up/Down to
 * move and Enter to run. It closes after a command runs, so the table is
 * visible again. Disabled commands stay listed and show their hint.
 */
export function CommandPalette({ commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  );
  const active = results[Math.min(activeIndex, results.length - 1)];

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const node = listRef.current?.children[activeIndex] as
      | HTMLElement
      | undefined;
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const run = (command: Command | undefined) => {
    if (!command || command.enabled === false) return;
    onClose();
    command.run();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 p-3 pt-[12vh]"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <button
        type="button"
        aria-label="Close command palette"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
        tabIndex={-1}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative flex w-full max-w-[520px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
          <span aria-hidden="true" className="text-[12px] text-slate-400">
            ⌘
          </span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((index) =>
                  results.length === 0 ? 0 : (index + 1) % results.length,
                );
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((index) =>
                  results.length === 0
                    ? 0
                    : (index - 1 + results.length) % results.length,
                );
              } else if (event.key === 'Enter') {
                event.preventDefault();
                run(active);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder="Type a command…"
            aria-label="Search commands"
            className="h-8 w-full bg-transparent text-[12.5px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] text-slate-500">
            Ctrl K
          </span>
        </div>

        {results.length === 0 ? (
          <p className="px-3 py-4 text-[11.5px] text-slate-500">
            No command matches “{query}”.
          </p>
        ) : (
          <ul
            ref={listRef}
            aria-label="Commands"
            className="max-h-[52vh] overflow-y-auto p-1"
          >
            {results.map((command, index) => {
              const disabled = command.enabled === false;
              return (
                <li key={command.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-current={index === activeIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(command)}
                    className={`flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left transition ${
                      index === activeIndex
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <span className="min-w-0 truncate text-[12px]">
                      {command.label}
                    </span>
                    {command.hint ? (
                      <span
                        className={`shrink-0 text-[9.5px] ${
                          index === activeIndex
                            ? 'text-white/70'
                            : 'text-slate-400'
                        }`}
                      >
                        {command.hint}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className="border-t border-slate-100 px-3 py-1.5 text-[9.5px] text-slate-500">
          Enter runs the highlighted command · Esc closes.
        </p>
      </div>
    </div>
  );
}
