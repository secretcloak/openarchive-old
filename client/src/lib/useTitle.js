import { useEffect } from 'react';

/** Sets the browser tab title for a page. */
export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · OpenArchive` : 'OpenArchive · Free digital library and web archive';
  }, [title]);
}
