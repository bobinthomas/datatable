import { useEffect, useRef } from 'react';
import { registerAnnounceRegion } from './announce';

/**
 * The table's live regions. Mounted for the lifetime of the table (a live
 * region must exist before content changes to be announced) and read by
 * `announce()`; visually hidden but present for assistive technology.
 */
export function AnnounceRegions() {
  const politeRef = useRef<HTMLDivElement | null>(null);
  const assertiveRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    registerAnnounceRegion('polite', politeRef.current);
    registerAnnounceRegion('assertive', assertiveRef.current);
    return () => {
      registerAnnounceRegion('polite', null);
      registerAnnounceRegion('assertive', null);
    };
  }, []);

  return (
    <>
      <div
        ref={politeRef}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-announce="polite"
        className="sr-only"
      />
      <div
        ref={assertiveRef}
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        data-announce="assertive"
        className="sr-only"
      />
    </>
  );
}
