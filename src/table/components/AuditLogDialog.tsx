import { Fragment, useEffect, useMemo, useState } from 'react';
import { spokenValue } from '../a11y/messages';
import { downloadCsv } from '../export/download';
import { SheetGrip } from './SheetGrip';
import {
  AUDIT_CAP,
  AUDIT_SOURCE_LABEL,
  AUDIT_SOURCES,
  buildAuditCsv,
  clearAuditLog,
  clearAuditOverflow,
  describeAuditProvenance,
  getAuditActor,
  setAuditActor,
  useAuditLog,
  useAuditOverflow,
  verifyAuditChain,
  type AuditChainBreak,
  type AuditEntry,
  type AuditSource,
} from '../state/auditLog';
import {
  NOTE_MAX,
  clearAuditNotes,
  noteForBatch,
  noteForEntry,
  setTableNote,
  useTableNotes,
} from '../state/notes';
import { useIdentity } from '../sync/identity';
import { flushSync, useSyncStatus } from '../sync/outbox';
import {
  batchKey,
  groupRevertBatches,
  isRevertibleBatch,
  type RevertPlan,
  type RevertResult,
} from '../core/revert';
import { buildBaselineDigest } from '../core/baselineDigest';
import {
  clearBaseline,
  setBaseline,
  useBaseline,
} from '../state/baseline';
import type { ColumnConfig } from '../types';

const FIELD =
  'h-7 rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300';

const TOOL =
  'rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

/** Inline note form, shared by the batch header and the single entries. */
function NoteEditor({
  text,
  existing,
  onChange,
  onSave,
  onCancel,
  onRemove,
}: {
  text: string;
  /** A note is already stored, so Remove is offered. */
  existing: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <input
        autoFocus
        value={text}
        maxLength={NOTE_MAX}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onSave();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        placeholder="Why? e.g. vendor raised cost"
        aria-label="Decision note"
        className={`${FIELD} min-w-0 flex-1`}
      />
      <button
        type="button"
        onClick={onSave}
        className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-white transition hover:bg-slate-700"
      >
        Save note
      </button>
      {existing ? (
        <button
          type="button"
          onClick={onRemove}
          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-rose-300 hover:text-rose-700"
        >
          Remove
        </button>
      ) : null}
      <button
        type="button"
        onClick={onCancel}
        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:text-slate-900"
      >
        Cancel
      </button>
      <span className="text-[9.5px] text-slate-400">
        {text.length}/{NOTE_MAX}
      </span>
    </div>
  );
}

/** One stored note as a line under a batch or a change. */
function NoteLine({ text, actor }: { text: string; actor: string }) {
  return (
    <span className="mt-0.5 block text-[10px] text-sky-900">
      <span className="font-semibold uppercase tracking-[0.05em] text-sky-700">
        Note
      </span>{' '}
      {text}
      <span className="text-slate-400"> — {actor}</span>
    </span>
  );
}

function when(at: number): string {
  if (at === 0) return 'Before tracking';
  return new Date(at).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Filterless display value for a cell, using its column's own formatting. */
function showValue(
  value: unknown,
  config: ColumnConfig | undefined,
): string {
  if (value === undefined) return '—';
  if (config) return spokenValue(config, value);
  if (value === null || value === '') return 'blank';
  return String(value);
}

/** A signed net in the column's own formatting; the magnitude is shown. */
function netText(config: ColumnConfig | undefined, net: number): string {
  const rounded = Math.abs(net) < 5e-7 ? 0 : net;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${showValue(Math.abs(rounded), config)}`;
}

/** Short local timestamp for the baseline line. */
function clockText(at: number): string {
  return new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** One table row: either a batch header or a single recorded change. */
type LogRow =
  | {
      kind: 'batch';
      key: string;
      label: string;
      at: number;
      entries: AuditEntry[];
      /** How many of the batch's entries pass the current filters. */
      shown: number;
    }
  | { kind: 'entry'; entry: AuditEntry };

/** Plain wording for the entry that broke the chain. */
function chainReason(reason: AuditChainBreak): string {
  switch (reason) {
    case 'seq':
      return 'an entry is missing or out of order';
    case 'link':
      return 'an entry no longer links to the one before it';
    case 'hash':
      return 'an entry’s contents were changed after it was recorded';
    case 'head':
      return 'the newest entry was removed';
    case 'missing':
      return 'the stored entries are missing';
    default:
      return 'the chain could not be verified';
  }
}

function revertMessage(result: RevertResult): string {
  if (result.applied === 0) {
    const skipped = result.missing + result.readOnly;
    return `Nothing to revert: ${result.unchanged} ${
      result.unchanged === 1 ? 'cell already shows' : 'cells already show'
    } the recorded value${skipped ? `; ${skipped} skipped` : ''}.`;
  }
  const parts = [
    `Reverted ${result.applied} ${result.applied === 1 ? 'cell' : 'cells'}.`,
  ];
  if (result.conflicts > 0) {
    parts.push(
      `${result.conflicts} had changed since and ${result.conflicts === 1 ? 'was' : 'were'} overwritten.`,
    );
  }
  if (result.unchanged > 0) {
    parts.push(`${result.unchanged} already matched.`);
  }
  if (result.missing > 0) parts.push(`${result.missing} no longer present.`);
  if (result.readOnly > 0) parts.push(`${result.readOnly} no longer editable.`);
  return parts.join(' ');
}

/**
 * The durable change log: every recorded cell change for one table, newest
 * first, filterable by free text, source and row, with CSV export — and, since
 * the undo stack is capped and forgets structural steps on reload, the place
 * where a recorded batch or a single change can be reverted.
 */
export function AuditLogDialog({
  tableId,
  tableName,
  configs,
  rowFilter,
  planRevert,
  onRevert,
  onClose,
}: {
  tableId: string;
  tableName: string;
  configs: ColumnConfig[];
  /** Restrict to one row's history, e.g. from a row's selection. */
  rowFilter?: { rowId: string; label: string } | null;
  /** Computes what a revert would change, for the confirmation summary. */
  planRevert: (entries: AuditEntry[]) => RevertPlan;
  /** Writes the reversal as one logged, undoable batch. */
  onRevert: (entries: AuditEntry[], label: string) => RevertResult;
  onClose: () => void;
}) {
  const entries = useAuditLog(tableId);
  const overflow = useAuditOverflow(tableId);
  const notes = useTableNotes(tableId);
  /** The note being written: a whole batch or one single change. */
  const [noteEdit, setNoteEdit] = useState<{
    kind: 'batch' | 'entry';
    key: string;
    text: string;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<AuditSource | 'all'>('all');
  const [actor, setActor] = useState(() => getAuditActor());
  const [confirming, setConfirming] = useState<{
    label: string;
    entries: AuditEntry[];
    plan: RevertPlan;
  } | null>(null);
  const [revertStatus, setRevertStatus] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const identity = useIdentity();
  const sync = useSyncStatus(tableId);
  // Recomputed whenever the log changes, so a just-recorded edit verifies.
  const chain = useMemo(
    () => verifyAuditChain(tableId),
    [tableId, entries],
  );
  const syncDetail = sync.transport
    ? [
        `${sync.pending} queued`,
        sync.lastSyncedAt
          ? `last sent ${new Date(sync.lastSyncedAt).toLocaleTimeString(
              undefined,
              { hour: '2-digit', minute: '2-digit' },
            )}`
          : null,
        sync.lastError ? `error: ${sync.lastError}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'local only — no server';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const configById = useMemo(
    () => new Map(configs.map((config) => [config.id, config] as const)),
    [configs],
  );

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries
      .filter((entry) => (rowFilter ? entry.rowId === rowFilter.rowId : true))
      .filter((entry) => (source === 'all' ? true : entry.source === source))
      .filter((entry) => {
        if (needle === '') return true;
        return [
          entry.rowLabel,
          entry.columnLabel,
          entry.actor,
          entry.batch ?? '',
          AUDIT_SOURCE_LABEL[entry.source],
          showValue(entry.previous, configById.get(entry.columnId)),
          showValue(entry.next, configById.get(entry.columnId)),
          noteForEntry(notes, entry)?.text ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .slice()
      .reverse();
  }, [entries, rowFilter, source, query, configById, notes]);

  const batches = useMemo(() => groupRevertBatches(entries), [entries]);

  // The digest reads the same log the list shows, so a just-recorded edit is
  // already in it. Its net sums each change's own delta, never two totals.
  const baseline = useBaseline(tableId);
  const digest = useMemo(
    () => (baseline ? buildBaselineDigest(entries, baseline) : null),
    [entries, baseline],
  );
  const topNets = (digest?.byColumn ?? [])
    .slice(0, 3)
    .map(
      (column) =>
        `${column.columnLabel} ${netText(
          configById.get(column.columnId),
          column.net,
        )}`,
    );
  const moreColumns = Math.max(0, (digest?.byColumn.length ?? 0) - topNets.length);

  /** Batch headers, then their entries; a batch is one block in shown order. */
  const logRows = useMemo<LogRow[]>(() => {
    const shownCounts = new Map<string, number>();
    for (const entry of shown) {
      if (!isRevertibleBatch(entry)) continue;
      const key = batchKey(entry);
      shownCounts.set(key, (shownCounts.get(key) ?? 0) + 1);
    }

    const rows: LogRow[] = [];
    let lastBatch: string | null = null;
    for (const entry of shown) {
      if (isRevertibleBatch(entry)) {
        const key = batchKey(entry);
        if (key !== lastBatch) {
          rows.push({
            kind: 'batch',
            key,
            label: entry.batch ?? '',
            at: entry.at,
            entries: batches.get(key) ?? [entry],
            shown: shownCounts.get(key) ?? 1,
          });
        }
        lastBatch = key;
      } else {
        lastBatch = null;
      }
      rows.push({ kind: 'entry', entry });
    }
    return rows;
  }, [shown, batches]);

  const noteTextOf = (entry: AuditEntry) => noteForEntry(notes, entry)?.text ?? '';

  const exportLog = () => {
    downloadCsv(
      `${tableName || 'table'}-change-log.csv`,
      buildAuditCsv(shown, noteTextOf),
    );
  };

  /** The entries the 1,000-entry cap pushed out, as their own file. */
  const exportDropped = () => {
    downloadCsv(
      `${tableName || 'table'}-change-log-dropped.csv`,
      buildAuditCsv(overflow, noteTextOf),
    );
  };

  const openNote = (kind: 'batch' | 'entry', key: string, text: string) =>
    setNoteEdit({ kind, key, text });

  const saveNote = () => {
    if (!noteEdit) return;
    setTableNote(tableId, noteEdit.kind, noteEdit.key, noteEdit.text);
    setNoteEdit(null);
  };

  const removeNote = () => {
    if (!noteEdit) return;
    setTableNote(tableId, noteEdit.kind, noteEdit.key, '');
    setNoteEdit(null);
  };

  const askRevert = (label: string, targets: AuditEntry[]) => {
    setRevertStatus(null);
    setConfirming({ label, entries: targets, plan: planRevert(targets) });
  };

  const doRevert = () => {
    if (!confirming) return;
    const result = onRevert(confirming.entries, confirming.label);
    setConfirming(null);
    setRevertStatus(revertMessage(result));
  };

  const send = async () => {
    setSyncNote(null);
    const result = await flushSync(tableId);
    setSyncNote(
      result.error
        ? `Not sent: ${result.error}`
        : `Sent ${result.sent} ${result.sent === 1 ? 'entry' : 'entries'}${
            result.pending > 0 ? `, ${result.pending} still queued.` : '.'
          }`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/25 sm:items-start sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-log-title"
        className="flex max-h-[92dvh] w-full max-w-[860px] flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-h-[86vh] sm:rounded-lg sm:pb-0"
      >
        <SheetGrip />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
          <div className="min-w-0">
            <h2
              id="audit-log-title"
              className="text-[13px] font-semibold text-slate-900"
            >
              Change log
            </h2>
            <p className="text-[10.5px] text-slate-500">
              {tableName || 'This table'} · {entries.length} of {AUDIT_CAP}{' '}
              {entries.length === 1 ? 'change' : 'changes'} kept
              {entries.length >= AUDIT_CAP ? ' · at the limit' : ''}
              {rowFilter ? ` · filtered to ${rowFilter.label}` : ''}
            </p>
            <p
              className={`text-[10px] ${
                chain.ok ? 'text-slate-400' : 'text-rose-700'
              }`}
            >
              {chain.ok ? 'Append-only · chain verified' : 'Append-only · chain broken'}
              {' · '}
              {chain.entries} {chain.entries === 1 ? 'entry' : 'entries'} sealed
              {chain.dropped > 0 ? ` · ${chain.dropped} dropped` : ''}
              {' · '}
              {sync.transport ? `${sync.transport} · ${syncDetail}` : syncDetail}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {sync.transport && sync.pending > 0 ? (
              <button
                type="button"
                className={TOOL}
                onClick={() => {
                  void send();
                }}
              >
                Send {sync.pending}
              </button>
            ) : null}
            <button
              type="button"
              className={TOOL}
              onClick={exportLog}
              disabled={shown.length === 0}
            >
              Export CSV
            </button>
            <button
              type="button"
              className={TOOL}
              onClick={() => {
                if (
                  !window.confirm(
                    'Clear this table’s change log? Its price history and the notes written on it will be removed from this browser.',
                  )
                ) {
                  return;
                }
                clearAuditLog(tableId);
                clearAuditNotes(tableId);
                setConfirming(null);
                setRevertStatus(null);
              }}
              disabled={entries.length === 0}
            >
              Clear log
            </button>
            <button
              type="button"
              autoFocus
              aria-label="Close change log"
              onClick={onClose}
              className="flex h-6 w-6 items-center justify-center rounded text-[14px] text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              ×
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search row, column, value, who…"
            aria-label="Search change log"
            className={`${FIELD} w-full sm:w-56`}
          />
          <select
            value={source}
            onChange={(event) =>
              setSource(event.target.value as AuditSource | 'all')
            }
            aria-label="Filter by change source"
            className={FIELD}
          >
            <option value="all">All sources</option>
            {AUDIT_SOURCES.map((option) => (
              <option key={option} value={option}>
                {AUDIT_SOURCE_LABEL[option]}
              </option>
            ))}
          </select>
          {identity.verified ? (
            <span
              className="ml-auto text-[10.5px] text-slate-500"
              title="The identity comes from your session, not from this browser"
            >
              Signed in as{' '}
              <span className="font-medium text-slate-700">{identity.label}</span>
              {' · verified'}
            </span>
          ) : (
            <label className="ml-auto flex items-center gap-1 text-[10.5px] text-slate-500">
              Your name
              <input
                value={actor}
                onChange={(event) => {
                  setActor(event.target.value);
                  setAuditActor(event.target.value);
                }}
                aria-label="Name recorded on new changes"
                title="Recorded on new changes in this browser; it is a label, not a verified account"
                className={`${FIELD} w-32`}
              />
            </label>
          )}
        </div>

        {!chain.ok ? (
          <p
            role="alert"
            className="border-b border-rose-200 bg-rose-50 px-3 py-1.5 text-[10.5px] text-rose-900"
          >
            This log no longer matches its hash chain:{' '}
            {chainReason(chain.reason)} (entry {chain.brokenAt ?? 'unknown'}).
            Treat the history as unverified and export it before clearing the
            log.
          </p>
        ) : null}

        {overflow.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-900">
                          <span className="min-w-0 flex-1">
                <span className="font-semibold">
                  {overflow.length} older{' '}
                  {overflow.length === 1 ? 'change was' : 'changes were'} dropped
                </span>{' '}
                when this log reached {AUDIT_CAP}.{' '}
                {overflow.length === 1 ? 'It is' : 'They are'} parked here,
                outside the filters, until you download or discard{' '}
                {overflow.length === 1 ? 'it' : 'them'}.
              </span>
            <button type="button" className={TOOL} onClick={exportDropped}>
              Download dropped
            </button>
            <button
              type="button"
              className={TOOL}
              onClick={() => {
                if (
                  !window.confirm(
                    `Discard the ${overflow.length} dropped changes? They can no longer be downloaded.`,
                  )
                ) {
                  return;
                }
                clearAuditOverflow(tableId);
              }}
            >
              Discard
            </button>
          </div>
        ) : entries.length >= AUDIT_CAP ? (
          <p className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-900">
            The {AUDIT_CAP}-change limit is reached: the next recorded change
            moves the oldest one to this archive, where it can still be
            downloaded.
          </p>
        ) : null}

        {baseline ? (
          <div className="border-b border-slate-200 bg-white px-3 py-2 text-[10.5px] text-slate-600">
            <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-medium text-slate-700">
                  Since {clockText(baseline.at)} · set by {baseline.by}
                </p>
                {digest && digest.changes > 0 ? (
                  <p>
                    <span className="font-medium text-slate-800">
                      {digest.cells} {digest.cells === 1 ? 'cell' : 'cells'}
                    </span>{' '}
                    on {digest.rows} {digest.rows === 1 ? 'row' : 'rows'} in{' '}
                    {digest.columns}{' '}
                    {digest.columns === 1 ? 'column' : 'columns'}
                    {topNets.length > 0 ? ` · ${topNets.join(' · ')}` : ''}
                    {moreColumns > 0 ? ` · +${moreColumns} more` : ''}
                    {digest.unsummed > 0
                      ? ` · ${digest.unsummed} not summed (not numbers)`
                      : ''}
                    {digest.reversals > 0
                      ? ` · includes ${digest.reversals} undo/redo`
                      : ''}
                  </p>
                ) : (
                  <p className="text-slate-500">
                    No changes since this baseline.
                  </p>
                )}
                {entries.length > 0 &&
                (entries[0].seq ?? 1) > 1 &&
                entries[0].at > baseline.at ? (
                  <p className="text-amber-700">
                    The kept log starts after this baseline; older changes are
                    in the dropped archive.
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className={TOOL}
                  onClick={() => setBaseline(tableId)}
                >
                  Set again
                </button>
                <button
                  type="button"
                  className={TOOL}
                  onClick={() => clearBaseline(tableId)}
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-[10.5px] text-slate-600">
            <span className="min-w-0 flex-1">
              No baseline. Set one to summarise the changes that come after it.
            </span>
            <button
              type="button"
              className={TOOL}
              onClick={() => setBaseline(tableId)}
            >
              Set baseline
            </button>
          </div>
        )}

        {revertStatus ? (
          <p
            role="status"
            className="border-b border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-900"
          >
            {revertStatus}
          </p>
        ) : null}

        {syncNote ? (
          <p
            role="status"
            className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700"
          >
            {syncNote}
          </p>
        ) : null}

        {confirming ? (
          <div className="border-b border-amber-200 bg-amber-50 px-3 py-2">
            <p className="text-[11.5px] font-medium text-amber-900">
              Revert {confirming.plan.edits.length}{' '}
              {confirming.plan.edits.length === 1 ? 'cell' : 'cells'} from “
              {confirming.label}”?
            </p>
            <ul className="mt-0.5 space-y-0.5 text-[10.5px] text-amber-800">
              {confirming.plan.conflicts.length > 0 ? (
                <li>
                  {confirming.plan.conflicts.length}{' '}
                  {confirming.plan.conflicts.length === 1
                    ? 'cell was'
                    : 'cells were'}{' '}
                  changed again since (e.g.{' '}
                  {confirming.plan.conflicts[0].rowLabel} ·{' '}
                  {confirming.plan.conflicts[0].columnLabel}); reverting
                  overwrites those newer values.
                </li>
              ) : null}
              {confirming.plan.missing > 0 ? (
                <li>
                  {confirming.plan.missing}{' '}
                  {confirming.plan.missing === 1 ? 'change points' : 'changes point'}{' '}
                  at rows or columns that no longer exist and will be skipped.
                </li>
              ) : null}
              {confirming.plan.readOnly > 0 ? (
                <li>
                  {confirming.plan.readOnly}{' '}
                  {confirming.plan.readOnly === 1 ? 'cell is' : 'cells are'} no
                  longer editable and will be skipped.
                </li>
              ) : null}
              {confirming.plan.unchanged > 0 ? (
                <li>
                  {confirming.plan.unchanged} already{' '}
                  {confirming.plan.unchanged === 1 ? 'shows' : 'show'} the
                  recorded value.
                </li>
              ) : null}
              <li>The reversal is written to this log as a new change.</li>
            </ul>
            <div className="mt-1.5 flex gap-1.5">
              <button
                type="button"
                onClick={doRevert}
                disabled={confirming.plan.edits.length === 0}
                className="rounded-md border border-amber-700 bg-amber-700 px-2 py-1 text-[11px] font-medium text-white transition enabled:hover:bg-amber-800 disabled:opacity-45"
              >
                Revert {confirming.plan.edits.length}{' '}
                {confirming.plan.edits.length === 1 ? 'cell' : 'cells'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto">
          {shown.length === 0 ? (
            <p className="px-3 py-8 text-center text-[11.5px] text-slate-500">
              {entries.length === 0
                ? 'No changes recorded yet. Edits, bulk adjustments, pastes, imports and refreshes appear here.'
                : 'No changes match these filters.'}
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-white shadow-[inset_0_-1px_0_#e2e8f0]">
                <tr className="text-[9.5px] uppercase tracking-[0.06em] text-slate-400">
                  <th className="px-3 py-1.5 font-semibold">When</th>
                  <th className="px-2 py-1.5 font-semibold">Who</th>
                  <th className="px-2 py-1.5 font-semibold">Row</th>
                  <th className="px-2 py-1.5 font-semibold">Column</th>
                  <th className="px-2 py-1.5 font-semibold">Change</th>
                  <th className="px-3 py-1.5 font-semibold">Source</th>
                  <th className="px-3 py-1.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {logRows.map((row) => {
                  if (row.kind === 'batch') {
                    const complete = row.shown === row.entries.length;
                    const batchNote = noteForBatch(notes, row.entries[0]);
                    const editingNote =
                      noteEdit?.kind === 'batch' && noteEdit.key === row.key;
                    return (
                      <tr
                        key={`batch-${row.key}`}
                        className="border-t border-slate-200 bg-slate-50"
                      >
                        <td colSpan={7} className="px-3 py-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="min-w-0 text-[10.5px] text-slate-600">
                              <span className="font-semibold text-slate-800">
                                {row.label}
                              </span>
                              {' · '}
                              {row.entries.length}{' '}
                              {row.entries.length === 1 ? 'change' : 'changes'}
                              {' · '}
                              {when(row.at)}
                              {describeAuditProvenance(
                                row.entries.find((entry) => entry.provenance)
                                  ?.provenance,
                              ) ? (
                                <span className="mt-0.5 block text-[10px] text-slate-500">
                                  {describeAuditProvenance(
                                    row.entries.find((entry) => entry.provenance)
                                      ?.provenance,
                                  )}
                                </span>
                              ) : null}
                              {batchNote && !editingNote ? (
                                <NoteLine
                                  text={batchNote.text}
                                  actor={batchNote.actor}
                                />
                              ) : null}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  openNote(
                                    'batch',
                                    row.key,
                                    batchNote?.text ?? '',
                                  )
                                }
                                aria-label={`${batchNote ? 'Edit' : 'Add'} note for “${row.label}”`}
                                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-sky-400 hover:text-sky-800"
                              >
                                {batchNote ? 'Edit note' : 'Add note'}
                              </button>
                              <button
                                type="button"
                                onClick={() => askRevert(row.label, row.entries)}
                                disabled={!complete}
                                title={
                                  complete
                                    ? undefined
                                    : 'Clear the search or source filter to revert the whole batch'
                                }
                                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-45"
                              >
                                Revert batch
                              </button>
                            </div>
                          </div>
                          {editingNote && noteEdit ? (
                            <NoteEditor
                              text={noteEdit.text}
                              existing={Boolean(batchNote)}
                              onChange={(text) =>
                                setNoteEdit({ ...noteEdit, text })
                              }
                              onSave={saveNote}
                              onCancel={() => setNoteEdit(null)}
                              onRemove={removeNote}
                            />
                          ) : null}
                        </td>
                      </tr>
                    );
                  }

                  const entry = row.entry;
                  const config = configById.get(entry.columnId);
                  // Only the entry's own note shows here: the batch note is
                  // already stated once, in the batch header above.
                  const entryNote = notes.entry[entry.id];
                  const editingEntryNote =
                    noteEdit?.kind === 'entry' && noteEdit.key === entry.id;
                  return (
                    <Fragment key={entry.id}>
                    <tr className="border-t border-slate-100 align-top">
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-500">
                        {when(entry.at)}
                      </td>
                      <td className="max-w-[110px] truncate px-2 py-1.5 text-slate-600">
                        {entry.actor}
                      </td>
                      <td className="max-w-[180px] truncate px-2 py-1.5 text-slate-700">
                        {entry.rowLabel}
                      </td>
                      <td className="max-w-[150px] truncate px-2 py-1.5 text-slate-600">
                        {entry.columnLabel}
                      </td>
                      <td className="px-2 py-1.5 text-slate-700">
                        <span className="text-slate-400 line-through decoration-slate-300">
                          {showValue(entry.previous, config)}
                        </span>
                        <span aria-hidden="true" className="px-1 text-slate-300">
                          →
                        </span>
                        <span className="font-medium">
                          {showValue(entry.next, config)}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-slate-500">
                        {AUDIT_SOURCE_LABEL[entry.source]}
                        {entry.batch &&
                        entry.batch !== AUDIT_SOURCE_LABEL[entry.source] &&
                        entry.batch !== 'Cell edit' ? (
                          <span className="block max-w-[190px] truncate text-[10px] text-slate-400">
                            {entry.batch}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              openNote(
                                'entry',
                                entry.id,
                                entryNote?.text ?? '',
                              )
                            }
                            aria-label={`${entryNote ? 'Edit' : 'Add'} note for ${entry.columnLabel} on ${entry.rowLabel}`}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:border-sky-400 hover:text-sky-800"
                          >
                            {entryNote ? 'Edit note' : 'Note'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              askRevert(
                                `${entry.columnLabel} on ${entry.rowLabel}`,
                                [entry],
                              )
                            }
                            aria-label={`Revert ${entry.columnLabel} on ${entry.rowLabel}`}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-slate-400 hover:text-slate-900"
                          >
                            Revert
                          </button>
                        </div>
                      </td>
                    </tr>
                    {editingEntryNote && noteEdit ? (
                      <tr key={`${entry.id}-editor`} className="border-t border-slate-100 bg-sky-50/40">
                        <td colSpan={7} className="px-3 py-1.5">
                          <NoteEditor
                            text={noteEdit.text}
                            existing={Boolean(entryNote)}
                            onChange={(text) => setNoteEdit({ ...noteEdit, text })}
                            onSave={saveNote}
                            onCancel={() => setNoteEdit(null)}
                            onRemove={removeNote}
                          />
                        </td>
                      </tr>
                    ) : entryNote && !editingEntryNote ? (
                      <tr key={`${entry.id}-note`} className="border-t border-slate-100">
                        <td colSpan={7} className="px-3 py-1">
                          <NoteLine text={entryNote.text} actor={entryNote.actor} />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <p className="border-t border-slate-100 px-3 py-1.5 text-[10px] text-slate-400">
          Stored in this browser with the table; the newest {shown.length} shown,
          up to {AUDIT_CAP} kept. Imports and refreshes record their file, key
          column and counts. A note says why a batch or a single change happened;
          it is kept beside the sealed entries, searched with them, exported as
          the CSV's Note column and carried in backups. “Before tracking” entries are edits that predate
          the log. Reverting writes new, logged changes — it does not erase
          history. Each entry carries the identity that made it and a SHA-256
          position in the chain; in-place edits and removals break the chain,
          but a determined rewrite of this browser's storage is not caught
          without a server that holds the head.
        </p>
      </div>
    </div>
  );
}
