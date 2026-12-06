import React, { useEffect, useRef, useState } from 'react';
import type {
  ActiveTarget,
  AlternativeSpanSegment,
  Block,
  LexDocument,
  ParagraphBlock,
  SidebarScope,
  Variant,
} from '../types/document';
import { getBlockActiveText } from '../utils/documentAst';
import { BotGlyph } from './Icons';

interface AlternativesSidebarProps {
  open: boolean;
  doc: LexDocument;
  target: ActiveTarget | null;
  isAiStreaming: boolean;
  focusAddSignal: number;
  onChangeScope: (scope: SidebarScope) => void;
  onSelectTarget: (target: ActiveTarget) => void;
  onSelectVariant: (index: number) => void;
  onAddVariant: (text: string) => void;
  onDeleteVariant: (variantId: string) => void;
  onRotate: () => void;
  onClear: () => void;
  onTriggerAi: () => void;
}

function findSpanInBlock(block: Block | undefined, spanId: string | undefined): AlternativeSpanSegment | null {
  if (!block || block.type !== 'paragraph' || !spanId) return null;
  const found = block.segments.find(
    (s): s is AlternativeSpanSegment => s.type === 'alternative_span' && s.id === spanId
  );
  return found ?? null;
}

export const AlternativesSidebar: React.FC<AlternativesSidebarProps> = ({
  open,
  doc,
  target,
  isAiStreaming,
  focusAddSignal,
  onChangeScope,
  onSelectTarget,
  onSelectVariant,
  onAddVariant,
  onDeleteVariant,
  onRotate,
  onClear,
  onTriggerAi,
}) => {
  const [draft, setDraft] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && focusAddSignal > 0) {
      const id = window.setTimeout(() => {
        addInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [open, focusAddSignal]);

  const activeScope: SidebarScope = target?.scope ?? 'word';
  const block = doc.blocks.find((b) => b.id === target?.blockId) ?? doc.blocks[0];
  const span = findSpanInBlock(block, target?.spanId);

  // Resolve current variants and active index based on scope
  let variants: Array<{ id: string; text: string; source: 'human' | 'ai' }> = [];
  let activeIndex = 0;
  let targetLabel = 'No active span';

  if (block) {
    if (activeScope === 'paragraph') {
      if (block.type === 'heading') {
        variants = block.variants;
        activeIndex = block.activeVariantIndex;
        targetLabel = 'TARGET: HEADING';
      } else {
        const para = block as ParagraphBlock;
        if (para.variants && para.variants.length > 0) {
          variants = para.variants.map((v) => ({ id: v.id, text: v.text, source: v.source }));
          activeIndex = para.activeVariantIndex ?? 0;
        } else {
          variants = [
            {
              id: 'current_para',
              text: getBlockActiveText(para, { includeGhosted: true }),
              source: 'human',
            },
          ];
          activeIndex = 0;
        }
        targetLabel = 'TARGET: PARAGRAPH';
      }
    } else if (span) {
      variants = span.variants;
      activeIndex = span.activeVariantIndex;
      targetLabel = `TARGET: ${span.scope.toUpperCase()} SPAN`;
    } else if (block.type === 'heading') {
      variants = block.variants;
      activeIndex = block.activeVariantIndex;
      targetLabel = 'TARGET: HEADING';
    } else {
      // Find spans in current block matching or any span in document
      const blockSpans = block.segments.filter(
        (s): s is AlternativeSpanSegment => s.type === 'alternative_span'
      );
      if (blockSpans.length > 0) {
        const first = blockSpans[0];
        variants = first.variants;
        activeIndex = first.activeVariantIndex;
        targetLabel = `TARGET: ${first.scope.toUpperCase()} SPAN`;
      } else {
        targetLabel = 'SELECT PROSE TO ADD';
      }
    }
  }

  // Collect all inline spans in the document for quick jumping when no span is focused
  const availableSpans: Array<{ blockId: string; span: AlternativeSpanSegment }> = [];
  for (const b of doc.blocks) {
    if (b.type === 'paragraph') {
      for (const s of b.segments) {
        if (s.type === 'alternative_span') {
          availableSpans.push({ blockId: b.id, span: s });
        }
      }
    }
  }

  const handleCommitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddVariant(trimmed);
    setDraft('');
  };

  return (
    <aside
      className="lex-sidebar-left-wrap"
      data-open={open ? 'true' : 'false'}
      aria-label="Alternatives Sidebar"
      aria-hidden={!open}
    >
      <div className="lex-sidebar-left">
        <div className="lex-sidebar-tabs" role="tablist" aria-label="Variation scope">
          {(['word', 'sentence', 'paragraph'] as SidebarScope[]).map((scope) => (
            <button
              key={scope}
              type="button"
              role="tab"
              aria-selected={activeScope === scope}
              data-active={activeScope === scope ? 'true' : 'false'}
              className="lex-sidebar-tab"
              onClick={() => onChangeScope(scope)}
            >
              {scope.charAt(0).toUpperCase() + scope.slice(1)}
            </button>
          ))}
        </div>

        <div className="lex-sidebar-meta">
          <span>{targetLabel}</span>
          {variants.length > 1 && <span>↑/↓ cycle</span>}
        </div>

        <div className="lex-variant-list">
          {variants.length > 0 ? (
            <>
              {variants.map((variant: Variant, idx: number) => {
                const isActive = idx === activeIndex;
                return (
                  <div
                    key={variant.id}
                    className="lex-variant-row"
                    data-active={isActive ? 'true' : 'false'}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectVariant(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectVariant(idx);
                      }
                    }}
                  >
                    <span className="lex-provenance-col" title={variant.source === 'ai' ? 'AI suggestion' : 'Human variation'}>
                      {variant.source === 'ai' ? <BotGlyph size={12} /> : '•'}
                    </span>
                    <span className="lex-variant-label">{variant.text}</span>
                    {variants.length > 1 && (
                      <button
                        type="button"
                        className="lex-variant-delete"
                        aria-label={`Remove variation ${variant.text}`}
                        title="Remove variation"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteVariant(variant.id);
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}

              {isAiStreaming && (
                <div className="lex-ai-streaming-row" aria-live="polite">
                  <span className="lex-provenance-col">•</span>
                  <span className="lex-ai-streaming-dots">
                    <span>.</span>
                    <span>.</span>
                    <span>.</span>
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="lex-sidebar-empty">
              Highlight any word or sentence on the canvas and press{' '}
              <code>Ctrl+Shift+A</code> (or right-click) to create variations.
              {availableSpans.length > 0 && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    Active spans in draft
                  </div>
                  {availableSpans.map(({ blockId, span: s }) => (
                    <button
                      key={s.id}
                      type="button"
                      className="lex-micro-btn"
                      style={{ textAlign: 'left', color: 'var(--text-secondary)' }}
                      onClick={() =>
                        onSelectTarget({
                          blockId,
                          spanId: s.id,
                          scope: s.scope,
                        })
                      }
                    >
                      • {s.variants[s.activeVariantIndex]?.text} ({s.variants.length})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lex-sidebar-add-wrap">
          <input
            ref={addInputRef}
            type="text"
            className="lex-sidebar-add-input"
            placeholder="+ add variation..."
            value={draft}
            aria-label="Add new variation"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleCommitDraft();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setDraft('');
                addInputRef.current?.blur();
              }
            }}
          />
        </div>

        <div className="lex-sidebar-footer">
          <div className="lex-sidebar-footer-actions">
            <button
              type="button"
              className="lex-micro-btn"
              disabled={variants.length <= 1}
              onClick={onRotate}
              title="Cycle to next variation"
            >
              rotate
            </button>
            <button
              type="button"
              className="lex-micro-btn"
              onClick={() => {
                if (draft.trim()) {
                  handleCommitDraft();
                } else {
                  addInputRef.current?.focus();
                }
              }}
              title="Add variation"
            >
              add
            </button>
            <button
              type="button"
              className="lex-micro-btn"
              disabled={variants.length <= 1}
              onClick={onClear}
              title="Keep active variation and unwrap alternates"
            >
              clear
            </button>
          </div>

          <button
            type="button"
            className="lex-micro-btn lex-micro-btn-ai"
            disabled={isAiStreaming || variants.length === 0}
            onClick={onTriggerAi}
            title="Generate AI alternatives (Ctrl+Shift+I)"
          >
            +AI
          </button>
        </div>
      </div>
    </aside>
  );
};
