import React, { useState } from 'react';
import type { OverflowItem } from '../types/document';

interface OverflowDrawerProps {
  open: boolean;
  items: OverflowItem[];
  onClose: () => void;
  onUpdateItem: (id: string, content: string) => void;
  onDeleteItem: (id: string) => void;
  onAddEmptyItem: () => void;
  onInsertItemAtCursor: (content: string) => void;
}

const URL_REGEX = /^https?:\/\/\S+$/i;

export const OverflowDrawer: React.FC<OverflowDrawerProps> = ({
  open,
  items,
  onClose,
  onUpdateItem,
  onDeleteItem,
  onAddEmptyItem,
  onInsertItemAtCursor,
}) => {
  const [editingUrlId, setEditingUrlId] = useState<string | null>(null);

  return (
    <aside
      className="lex-sidebar-right-wrap"
      data-open={open ? 'true' : 'false'}
      aria-label="Overflow Scratchpad"
      aria-hidden={!open}
    >
      <div className="lex-sidebar-right">
        <div className="lex-overflow-header">
          <span className="lex-overflow-title">Overflow</span>
          <button
            type="button"
            className="lex-overflow-close"
            onClick={onClose}
            aria-label="Close Overflow drawer"
            title="Close Overflow"
          >
            ×
          </button>
        </div>

        <div className="lex-overflow-list">
          {items.map((item) => {
            const trimmed = item.content.trim();
            const isPureUrl = URL_REGEX.test(trimmed) && editingUrlId !== item.id;
            const rows = Math.max(2, Math.ceil(item.content.length / 30));

            return (
              <div
                key={item.id}
                className="lex-overflow-card"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', item.content);
                  e.dataTransfer.setData('application/x-lex-overflow', item.content);
                  e.dataTransfer.effectAllowed = 'copyMove';
                }}
              >
                <div className="lex-overflow-card-actions">
                  {isPureUrl && (
                    <button
                      type="button"
                      className="lex-overflow-card-btn"
                      title="Edit URL"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingUrlId(item.id);
                      }}
                    >
                      edit
                    </button>
                  )}
                  <button
                    type="button"
                    className="lex-overflow-card-btn"
                    title="Insert at cursor"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInsertItemAtCursor(item.content);
                    }}
                  >
                    use
                  </button>
                  <button
                    type="button"
                    className="lex-overflow-card-btn"
                    title="Remove scratch block"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteItem(item.id);
                    }}
                  >
                    ×
                  </button>
                </div>

                {isPureUrl ? (
                  <a
                    href={trimmed}
                    target="_blank"
                    rel="noreferrer"
                    className="lex-overflow-url"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {trimmed}
                  </a>
                ) : (
                  <textarea
                    className="lex-overflow-textarea"
                    rows={rows}
                    value={item.content}
                    placeholder="Jot a scratch note, cut paragraph, or reference URL..."
                    aria-label="Editable overflow scratch block"
                    onChange={(e) => onUpdateItem(item.id, e.target.value)}
                    onBlur={() => {
                      if (editingUrlId === item.id) setEditingUrlId(null);
                    }}
                  />
                )}
              </div>
            );
          })}

          <button
            type="button"
            className="lex-overflow-new-btn"
            onClick={onAddEmptyItem}
          >
            + new scratch note
          </button>
        </div>

        <div className="lex-overflow-footer-hint">click or drag onto the page to use</div>
      </div>
    </aside>
  );
};
