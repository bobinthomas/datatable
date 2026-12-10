/**
 * The grab bar that marks a dialog as a bottom sheet on phones. Decorative and
 * hidden from `sm` up, where the same dialog is a centred panel.
 */
export function SheetGrip() {
  return (
    <div
      className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden"
      aria-hidden="true"
    />
  );
}
