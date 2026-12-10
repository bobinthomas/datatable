/**
 * Screen-reader announcements.
 *
 * A live region only speaks content that arrives *after* it is in the
 * document, so the regions are mounted once by `<AnnounceRegions />` and this
 * module writes into them directly. Writing `textContent` rather than React
 * state also lets the same message be spoken twice in a row, which is what a
 * user tapping an arrow key on a resize handle expects.
 */
export type Politeness = 'polite' | 'assertive';

const regions: Partial<Record<Politeness, HTMLElement>> = Object.create(null);
const timers: Partial<Record<Politeness, number>> = Object.create(null);

/** Delay before writing, so a repeated message still registers as a change. */
const REPEAT_GAP_MS = 60;

export function registerAnnounceRegion(
  politeness: Politeness,
  element: HTMLElement | null,
): void {
  if (element) regions[politeness] = element;
  else delete regions[politeness];
}

/** Speaks a message through the matching live region. */
export function announce(
  message: string,
  politeness: Politeness = 'polite',
): void {
  const text = message.trim();
  const region = regions[politeness];
  if (text === '' || !region) return;

  if (timers[politeness] != null) {
    window.clearTimeout(timers[politeness]);
  }
  region.textContent = '';
  timers[politeness] = window.setTimeout(() => {
    region.textContent = text;
    delete timers[politeness];
  }, REPEAT_GAP_MS);
}
