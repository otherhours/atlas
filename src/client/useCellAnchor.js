import { useLayoutEffect } from 'react';

// Native modal focus containment keeps the row stable during the write. Align
// the input to its cell, then clamp the editor when near the viewport edges.
export function useCellAnchor(node, anchor) {
  useLayoutEffect(() => {
    if (!anchor) return;
    const dialog = node.current;
    const viewport = window.visualViewport;
    function place() {
      const cell = anchor.getBoundingClientRect();
      const x = viewport?.offsetLeft || 0;
      const y = viewport?.offsetTop || 0;
      const w = viewport?.width || window.innerWidth;
      const h = viewport?.height || window.innerHeight;
      dialog.style.width = Math.min(w - 16, Math.max(288, cell.width + 16)) + 'px';
      dialog.style.maxHeight = Math.max(64, h - 16) + 'px';
      const input = dialog.querySelector('input, textarea');
      const inset = input.getBoundingClientRect().top - dialog.getBoundingClientRect().top;
      const top = cell.top + (cell.height - input.offsetHeight) / 2 - inset;
      dialog.style.left = Math.max(x + 8, Math.min(cell.left - 8, x + w - dialog.offsetWidth - 8)) + 'px';
      dialog.style.top = Math.max(y + 8, Math.min(top, y + h - dialog.offsetHeight - 8)) + 'px';
    }
    const observer = new ResizeObserver(place);
    observer.observe(dialog);
    observer.observe(anchor);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [node, anchor]);
}
