import { useEffect } from 'react';

function elementFor(node: Node | null): Element | null {
  if (!node) return null;
  return node instanceof Element ? node : node.parentElement;
}

function isEditable(element: Element | null) {
  return Boolean(element?.closest('input, textarea, select, [contenteditable="true"], [data-copy-allowed]'));
}

function protectedSurface(element: Element | null) {
  return element?.closest('.protected-copy') || null;
}

export function ContentProtection() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (protectedSurface(target) && !isEditable(target)) event.preventDefault();
    };

    const onDragStart = (event: DragEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (protectedSurface(target) && !isEditable(target)) event.preventDefault();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'c' && key !== 's') return;
      const target = event.target instanceof Element ? event.target : null;
      const active = document.activeElement instanceof Element ? document.activeElement : null;
      if (isEditable(target) || isEditable(active)) return;
      const selection = window.getSelection();
      const selectedProtectedContent = Boolean(protectedSurface(elementFor(selection?.anchorNode || null)) || protectedSurface(elementFor(selection?.focusNode || null)));
      const focusedProtectedContent = Boolean(protectedSurface(target) || protectedSurface(active));
      if ((key === 'c' && selectedProtectedContent) || (key === 's' && (selectedProtectedContent || focusedProtectedContent))) event.preventDefault();
    };

    const onCopy = (event: ClipboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const active = document.activeElement instanceof Element ? document.activeElement : null;
      if (isEditable(target) || isEditable(active)) return;
      const selection = window.getSelection();
      if (protectedSurface(elementFor(selection?.anchorNode || null)) || protectedSurface(elementFor(selection?.focusNode || null))) event.preventDefault();
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('copy', onCopy);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('copy', onCopy);
    };
  }, []);

  return null;
}
