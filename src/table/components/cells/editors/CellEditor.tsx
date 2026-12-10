import type { ColumnConfig } from '../../../types';
import type { EditMove } from '../../../core/editNavigation';
import { NumberEditor } from './NumberEditor';
import { TextEditor } from './TextEditor';

/** Picks the inline editor for a column's data type. */
export function CellEditor({
  config,
  value,
  onCommit,
  onCancel,
}: {
  config: ColumnConfig;
  value: unknown;
  /** `move` is set when Tab (`next`) or Enter (`down`) asked to move on. */
  onCommit: (value: unknown, move?: EditMove) => void;
  onCancel: () => void;
}) {
  const required = config.required === true;
  return config.dataType === 'text' ? (
    <TextEditor
      value={typeof value === 'string' ? value : String(value ?? '')}
      onCommit={onCommit}
      onCancel={onCancel}
      required={required}
    />
  ) : (
    <NumberEditor
      value={value as string | number | undefined}
      onCommit={onCommit}
      onCancel={onCancel}
      config={{ format: config.format }}
      required={required}
    />
  );
}
