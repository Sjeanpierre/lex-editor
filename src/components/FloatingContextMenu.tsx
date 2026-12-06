import React, { useEffect, useRef, useState } from 'react';

export interface ContextMenuState {
  x: number;
  y: number;
  blockId: string;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  ghostSpanId?: string;
  altSpanId?: string;
}

interface FloatingContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onManualAlternatives: () => void;
  onAiAlternatives: () => void;
  onToggleGhost: () => void;
  onStashOverflow: () => void;
}

export const FloatingContextMenu: React.FC<FloatingContextMenuProps> = ({
  menu,
  onClose,
  onManualAlternatives,
  onAiAlternatives,
  onToggleGhost,
  onStashOverflow,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);

  useEffect(() => {
    if (!menu) return;
    setFocusedIndex(0);

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % 4);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 3) % 4);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (focusedIndex === 0) onManualAlternatives();
        else if (focusedIndex === 1) onAiAlternatives();
        else if (focusedIndex === 2) onToggleGhost();
        else if (focusedIndex === 3) onStashOverflow();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menu, focusedIndex, onClose, onManualAlternatives, onAiAlternatives, onToggleGhost, onStashOverflow]);

  if (!menu) return null;

  const menuWidth = 268;
  const menuHeight = 136;
  const left = Math.min(menu.x, window.innerWidth - menuWidth - 12);
  const top = Math.min(menu.y, window.innerHeight - menuHeight - 12);
  const isGhostTarget = Boolean(menu.ghostSpanId);

  const rows = [
    {
      label: 'Alternatives for selection',
      shortcut: 'Ctrl+Shift+A',
      amber: false,
      onClick: onManualAlternatives,
    },
    {
      label: 'AI alternatives for selection',
      shortcut: 'Ctrl+Shift+I',
      amber: false,
      onClick: onAiAlternatives,
    },
    {
      label: isGhostTarget ? 'Revive' : 'Ghost it',
      shortcut: 'Ctrl+Shift+G',
      amber: true,
      onClick: onToggleGhost,
    },
    {
      label: 'Stash this in Overflow',
      shortcut: 'Ctrl+Shift+O',
      amber: false,
      onClick: onStashOverflow,
    },
  ];

  return (
    <div
      ref={menuRef}
      className="lex-context-menu"
      style={{ left: Math.max(12, left), top: Math.max(12, top) }}
      role="menu"
      aria-label="Selection revision actions"
      onContextMenu={(e) => e.preventDefault()}
    >
      {rows.map((row, idx) => (
        <button
          key={row.label}
          type="button"
          role="menuitem"
          data-focused={focusedIndex === idx ? 'true' : 'false'}
          className={`lex-context-row${row.amber ? ' lex-context-row-amber' : ''}`}
          onMouseEnter={() => setFocusedIndex(idx)}
          onClick={() => {
            row.onClick();
            onClose();
          }}
        >
          <span>{row.label}</span>
          <span className="lex-context-shortcut">{row.shortcut}</span>
        </button>
      ))}
    </div>
  );
};
