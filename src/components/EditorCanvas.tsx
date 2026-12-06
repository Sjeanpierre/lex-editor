import React, { useCallback, useLayoutEffect, useRef } from 'react';
import type {
  Block,
  HeadingBlock,
  LexDocument,
  ParagraphBlock,
  Segment,
  ViewMode,
} from '../types/document';
import {
  getBlockActiveText,
} from '../utils/documentAst';
import {
  getBlockVisibleText,
  getCharOffsetInBlock,
  parseParagraphDomToSegments,
  setCaretAtBlockOffset,
} from '../utils/domSelection';

interface DotsProps {
  count: number;
  activeIndex: number;
}

const TrailingDots: React.FC<DotsProps> = React.memo(({ count, activeIndex }) => {
  if (count <= 1) return null;
  const maxDots = 8;
  const visibleCount = Math.min(count, maxDots);
  const isOverflow = count > maxDots;
  const anyNonZeroActive = activeIndex > 0;

  return (
    <span className="lex-dots" contentEditable={false} data-lex-decorative="true" aria-hidden="true">
      {Array.from({ length: visibleCount }).map((_, idx) => {
        const illuminated = anyNonZeroActive && idx === Math.min(activeIndex, visibleCount - 1);
        return <span key={idx} className="lex-dot" data-illuminated={illuminated ? 'true' : 'false'} />;
      })}
      {isOverflow && (
        <span
          className="lex-dot-plus"
          data-illuminated={anyNonZeroActive && activeIndex >= maxDots - 1 ? 'true' : 'false'}
        >
          +
        </span>
      )}
    </span>
  );
});
TrailingDots.displayName = 'TrailingDots';

interface SegmentViewProps {
  seg: Segment;
  blockId: string;
  showDecorations: boolean;
  hideGhosted: boolean;
  activeSpanId?: string;
  insideGhosted?: boolean;
  onHoverSpan: (blockId: string, spanId: string | undefined) => void;
  onFocusSpan: (blockId: string, spanId: string) => void;
  onContextMenuGhost: (e: React.MouseEvent, blockId: string, ghostId: string) => void;
}

function marksClassName(marks?: string[]): string {
  if (!marks || marks.length === 0) return '';
  return marks.map((m) => `lex-mark-${m}`).join(' ');
}

const SegmentView: React.FC<SegmentViewProps> = ({
  seg,
  blockId,
  showDecorations,
  hideGhosted,
  activeSpanId,
  insideGhosted = false,
  onHoverSpan,
  onFocusSpan,
  onContextMenuGhost,
}) => {
  if (seg.type === 'text') {
    const marksAttr = seg.marks && seg.marks.length > 0 ? seg.marks.join(',') : undefined;
    const cls = marksClassName(seg.marks);
    return (
      <span data-seg-type="text" data-marks={marksAttr} className={cls || undefined}>
        {seg.text}
      </span>
    );
  }

  if (seg.type === 'alternative_span') {
    const activeText = seg.variants[seg.activeVariantIndex]?.text ?? seg.variants[0]?.text ?? '';
    const hasAlternates = seg.variants.length > 1;
    const isTargeted = activeSpanId === seg.id;
    const marksAttr = seg.marks && seg.marks.length > 0 ? seg.marks.join(',') : undefined;
    const marksCls = marksClassName(seg.marks);

    return (
      <span
        data-seg-type="alternative_span"
        data-span-id={seg.id}
        data-marks={marksAttr}
        data-active-target={isTargeted ? 'true' : 'false'}
        className={`lex-alt-span${showDecorations && hasAlternates && !insideGhosted ? ' lex-wavy-active' : ''}${marksCls ? ` ${marksCls}` : ''}`}
        aria-label={
          hasAlternates
            ? `Editable variation, option ${seg.activeVariantIndex + 1} of ${seg.variants.length}`
            : undefined
        }
        onMouseEnter={() => {
          if (!insideGhosted) onHoverSpan(blockId, seg.id);
        }}
        onMouseLeave={() => {
          if (!insideGhosted) onHoverSpan(blockId, undefined);
        }}
        onClick={() => {
          if (!insideGhosted && showDecorations) {
            onFocusSpan(blockId, seg.id);
          }
        }}
      >
        <span data-seg-text="true">{activeText}</span>
        {showDecorations && hasAlternates && !insideGhosted && (
          <TrailingDots count={seg.variants.length} activeIndex={seg.activeVariantIndex} />
        )}
      </span>
    );
  }

  // ghosted_span
  if (hideGhosted) {
    return null;
  }

  return (
    <span
      data-seg-type="ghosted_span"
      data-ghost-id={seg.id}
      className="lex-ghost-span"
      aria-description="Ghosted text, excluded from active draft"
      onContextMenu={(e) => onContextMenuGhost(e, blockId, seg.id)}
    >
      {seg.segments && seg.segments.length > 0 ? (
        seg.segments.map((child, idx) => (
          <SegmentView
            key={child.type === 'alternative_span' ? child.id : `gtxt_${idx}`}
            seg={child}
            blockId={blockId}
            showDecorations={false}
            hideGhosted={false}
            activeSpanId={activeSpanId}
            insideGhosted={true}
            onHoverSpan={onHoverSpan}
            onFocusSpan={onFocusSpan}
            onContextMenuGhost={onContextMenuGhost}
          />
        ))
      ) : (
        <span data-seg-text="true">{seg.text}</span>
      )}
    </span>
  );
};

interface BlockRowProps {
  block: Block;
  revisionMode: boolean;
  viewMode: ViewMode;
  isFocused: boolean;
  activeSpanId?: string;
  onBlockInput: (blockId: string, el: HTMLElement) => void;
  onBlockFocus: (blockId: string) => void;
  onBlockKeyDown: (e: React.KeyboardEvent<HTMLElement>, block: Block) => void;
  onHoverBlock: (blockId: string | undefined) => void;
  onHoverSpan: (blockId: string, spanId: string | undefined) => void;
  onFocusSpan: (blockId: string, spanId: string) => void;
  onFocusBlockTarget: (blockId: string, scope: 'paragraph') => void;
  onContextMenuBlock: (e: React.MouseEvent, blockId: string) => void;
  onContextMenuGhost: (e: React.MouseEvent, blockId: string, ghostId: string) => void;
}

const BlockRow: React.FC<BlockRowProps> = React.memo(
  ({
    block,
    revisionMode,
    viewMode,
    isFocused,
    activeSpanId,
    onBlockInput,
    onBlockFocus,
    onBlockKeyDown,
    onHoverBlock,
    onHoverSpan,
    onFocusSpan,
    onFocusBlockTarget,
    onContextMenuBlock,
    onContextMenuGhost,
  }) => {
    const showDecorations = revisionMode && viewMode === 'editor';
    const hideGhosted = viewMode === 'preview';
    const isEditable = viewMode === 'editor';

    if (block.type === 'heading') {
      const heading = block as HeadingBlock;
      const activeText = heading.variants[heading.activeVariantIndex]?.text ?? '';
      const hasAlternates = heading.variants.length > 1;
      const HeadingTag = heading.level === 2 ? 'h2' : heading.level === 3 ? 'h3' : 'h1';

      return (
        <div
          className="lex-block-wrap"
          data-focused={isFocused ? 'true' : 'false'}
          onMouseEnter={() => onHoverBlock(heading.id)}
          onMouseLeave={() => onHoverBlock(undefined)}
        >
          <HeadingTag
            data-block-id={heading.id}
            data-block-type="heading"
            data-heading-level={heading.level ?? 1}
            className={`lex-heading lex-heading-${heading.level ?? 1}`}
            contentEditable={isEditable}
            suppressContentEditableWarning
            spellCheck={false}
            aria-label={
              hasAlternates
                ? `Document heading, option ${heading.activeVariantIndex + 1} of ${heading.variants.length}`
                : 'Document heading'
            }
            onInput={(e) => onBlockInput(heading.id, e.currentTarget)}
            onFocus={() => onBlockFocus(heading.id)}
            onKeyDown={(e) => onBlockKeyDown(e, heading)}
            onClick={() => {
              if (showDecorations && hasAlternates) {
                onFocusBlockTarget(heading.id, 'paragraph');
              }
            }}
            onContextMenu={(e) => onContextMenuBlock(e, heading.id)}
          >
            <span
              className={showDecorations && hasAlternates ? 'lex-wavy-active' : undefined}
              data-seg-text="true"
            >
              {activeText}
            </span>
            {showDecorations && hasAlternates && (
              <TrailingDots count={heading.variants.length} activeIndex={heading.activeVariantIndex} />
            )}
          </HeadingTag>
        </div>
      );
    }

    const para = block as ParagraphBlock;
    const hasParaVariants = (para.variants?.length ?? 0) > 1;
    const blockStyle = para.blockStyle ?? 'paragraph';

    return (
      <div
        className="lex-block-wrap"
        data-focused={isFocused ? 'true' : 'false'}
        onMouseEnter={() => onHoverBlock(para.id)}
        onMouseLeave={() => onHoverBlock(undefined)}
      >
        {showDecorations && hasParaVariants && (
          <div
            className="lex-para-margin-bar"
            title="Paragraph variations (ArrowUp/ArrowDown on hover or click to inspect)"
            onClick={() => onFocusBlockTarget(para.id, 'paragraph')}
          />
        )}
        <p
          data-block-id={para.id}
          data-block-type="paragraph"
          data-block-style={blockStyle}
          className={`lex-paragraph${blockStyle !== 'paragraph' ? ` lex-block-${blockStyle}` : ''}`}
          contentEditable={isEditable}
          suppressContentEditableWarning
          spellCheck={false}
          onInput={(e) => onBlockInput(para.id, e.currentTarget)}
          onFocus={() => onBlockFocus(para.id)}
          onKeyDown={(e) => onBlockKeyDown(e, para)}
          onContextMenu={(e) => onContextMenuBlock(e, para.id)}
        >
          {para.segments.map((seg, idx) => (
            <SegmentView
              key={
                seg.type === 'alternative_span' || seg.type === 'ghosted_span'
                  ? seg.id
                  : `txt_${idx}`
              }
              seg={seg}
              blockId={para.id}
              showDecorations={showDecorations}
              hideGhosted={hideGhosted}
              activeSpanId={activeSpanId}
              onHoverSpan={onHoverSpan}
              onFocusSpan={onFocusSpan}
              onContextMenuGhost={onContextMenuGhost}
            />
          ))}
        </p>
      </div>
    );
  }
);
BlockRow.displayName = 'BlockRow';

export interface EditorCanvasProps {
  doc: LexDocument;
  revisionMode: boolean;
  viewMode: ViewMode;
  typewriterBuffer: boolean;
  focusedBlockId: string | null;
  activeSpanId?: string;
  canvasRef: React.RefObject<HTMLDivElement>;
  pendingCaretRef: React.MutableRefObject<{ blockId: string; offset: number } | null>;
  onUpdateBlockHeading: (blockId: string, newText: string) => void;
  onUpdateBlockParagraph: (blockId: string, nextSegments: Segment[]) => void;
  onSplitBlock: (blockId: string, caretOffset: number) => void;
  onMergeWithPrevious: (blockId: string) => void;
  onCycleInline: (blockId: string, spanId: string | undefined, direction: 1 | -1) => void;
  onFocusBlock: (blockId: string) => void;
  onHoverBlock: (blockId: string | undefined) => void;
  onHoverSpan: (blockId: string, spanId: string | undefined) => void;
  onFocusSpan: (blockId: string, spanId: string) => void;
  onFocusBlockTarget: (blockId: string, scope: 'paragraph') => void;
  onContextMenuBlock: (e: React.MouseEvent, blockId: string) => void;
  onContextMenuGhost: (e: React.MouseEvent, blockId: string, ghostId: string) => void;
  onJumpToOutlineBlock: (blockId: string) => void;
  onCanvasDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onCanvasDragLeave: () => void;
  onCanvasDrop: (e: React.DragEvent<HTMLDivElement>) => void;
}

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  doc,
  revisionMode,
  viewMode,
  typewriterBuffer,
  focusedBlockId,
  activeSpanId,
  canvasRef,
  pendingCaretRef,
  onUpdateBlockHeading,
  onUpdateBlockParagraph,
  onSplitBlock,
  onMergeWithPrevious,
  onCycleInline,
  onFocusBlock,
  onHoverBlock,
  onHoverSpan,
  onFocusSpan,
  onFocusBlockTarget,
  onContextMenuBlock,
  onContextMenuGhost,
  onJumpToOutlineBlock,
  onCanvasDragOver,
  onCanvasDragLeave,
  onCanvasDrop,
}) => {
  const hoveredSpanRef = useRef<{ blockId: string; spanId: string } | null>(null);
  const hoveredBlockRef = useRef<string | null>(null);

  const handleHoverSpan = useCallback(
    (blockId: string, spanId: string | undefined) => {
      hoveredSpanRef.current = spanId ? { blockId, spanId } : null;
      onHoverSpan(blockId, spanId);
    },
    [onHoverSpan]
  );

  const handleHoverBlock = useCallback(
    (blockId: string | undefined) => {
      hoveredBlockRef.current = blockId ?? null;
      onHoverBlock(blockId);
    },
    [onHoverBlock]
  );

  // Restore caret position cleanly after React re-renders
  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (!pending) return;
    pendingCaretRef.current = null;
    setCaretAtBlockOffset(canvasRef.current, pending.blockId, pending.offset);
  });

  const handleBlockInput = useCallback(
    (blockId: string, el: HTMLElement) => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const offset = getCharOffsetInBlock(el, sel.anchorNode!, sel.anchorOffset);
        pendingCaretRef.current = { blockId, offset };
      }

      const target = doc.blocks.find((b) => b.id === blockId);
      if (!target) return;

      if (target.type === 'heading') {
        const txt = getBlockVisibleText(el);
        onUpdateBlockHeading(blockId, txt);
      } else {
        const nextSegs = parseParagraphDomToSegments(el, target);
        onUpdateBlockParagraph(blockId, nextSegs);
      }
    },
    [doc.blocks, onUpdateBlockHeading, onUpdateBlockParagraph, pendingCaretRef]
  );

  const handleBlockKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, block: Block) => {
      if (viewMode !== 'editor') return;

      const el = e.currentTarget;
      const sel = window.getSelection();

      // Enter splits block cleanly
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const offset =
          sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)
            ? getCharOffsetInBlock(el, sel.anchorNode!, sel.anchorOffset)
            : getBlockActiveText(block, { includeGhosted: true }).length;
        onSplitBlock(block.id, offset);
        return;
      }

      // Backspace at offset 0 merges with previous block
      if (e.key === 'Backspace' && sel && sel.isCollapsed && el.contains(sel.anchorNode)) {
        const offset = getCharOffsetInBlock(el, sel.anchorNode!, sel.anchorOffset);
        if (offset === 0) {
          e.preventDefault();
          onMergeWithPrevious(block.id);
          return;
        }
      }

      // ArrowUp / ArrowDown inline cycling vs normal block navigation
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const direction: 1 | -1 = e.key === 'ArrowDown' ? 1 : -1;

        // 1. Caret inside an active (non-ghosted) alternative_span
        let caretSpanId: string | undefined;
        let inGhosted = false;
        if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          let cur: Node | null = sel.anchorNode;
          while (cur && cur !== el) {
            if (cur instanceof HTMLElement) {
              if (cur.dataset.segType === 'ghosted_span') inGhosted = true;
              if (cur.dataset.spanId && !caretSpanId) caretSpanId = cur.dataset.spanId;
            }
            cur = cur.parentNode;
          }
        }

        if (caretSpanId && !inGhosted) {
          e.preventDefault();
          onCycleInline(block.id, caretSpanId, direction);
          return;
        }

        // 2. Pointer hovering an alternative_span
        if (hoveredSpanRef.current) {
          e.preventDefault();
          onCycleInline(hoveredSpanRef.current.blockId, hoveredSpanRef.current.spanId, direction);
          return;
        }

        // 3. Heading with variants (single heading line -> ArrowUp/ArrowDown or Alt+Arrow cycles)
        if (
          block.type === 'heading' &&
          block.variants.length > 1 &&
          (hoveredBlockRef.current === block.id || e.altKey)
        ) {
          e.preventDefault();
          onCycleInline(block.id, undefined, direction);
          return;
        }

        // 4. Paragraph with variants (when hovering or Alt+Arrow)
        if (
          block.type === 'paragraph' &&
          (block.variants?.length ?? 0) > 1 &&
          (hoveredBlockRef.current === block.id || e.altKey)
        ) {
          e.preventDefault();
          onCycleInline(block.id, undefined, direction);
          return;
        }

        // 5. Normal multi-block caret movement at first/last offset
        if (sel && sel.isCollapsed && el.contains(sel.anchorNode)) {
          const offset = getCharOffsetInBlock(el, sel.anchorNode!, sel.anchorOffset);
          const len = getBlockVisibleText(el).length;
          const idx = doc.blocks.findIndex((b) => b.id === block.id);
          if (e.key === 'ArrowUp' && offset === 0 && idx > 0) {
            e.preventDefault();
            const prev = doc.blocks[idx - 1];
            const prevLen = getBlockActiveText(prev, { includeGhosted: true }).length;
            setCaretAtBlockOffset(canvasRef.current, prev.id, prevLen);
          } else if (e.key === 'ArrowDown' && offset >= len && idx < doc.blocks.length - 1) {
            e.preventDefault();
            const next = doc.blocks[idx + 1];
            setCaretAtBlockOffset(canvasRef.current, next.id, 0);
          }
        }
      }
    },
    [
      canvasRef,
      doc.blocks,
      onCycleInline,
      onMergeWithPrevious,
      onSplitBlock,
      viewMode,
    ]
  );

  if (viewMode === 'outline') {
    return (
      <div className="lex-canvas-shell" ref={canvasRef}>
        <div className="lex-canvas-measure" data-buffer={typewriterBuffer ? 'true' : 'false'}>
          <div className="lex-outline-view">
            <div className="lex-outline-header">
              <span>Document Structure &amp; Revision Inventory</span>
              <span>{doc.blocks.length} blocks</span>
            </div>
            {doc.blocks.map((block, idx) => {
              const active = getBlockActiveText(block, { includeGhosted: false });
              const altCount =
                block.type === 'heading'
                  ? block.variants.length > 1
                    ? 1
                    : 0
                  : block.segments.filter((s) => s.type === 'alternative_span').length;
              const ghostCount =
                block.type === 'paragraph'
                  ? block.segments.filter((s) => s.type === 'ghosted_span').length
                  : 0;
              const paraVariantCount =
                block.type === 'paragraph' ? block.variants?.length ?? 0 : block.variants.length;

              return (
                <button
                  key={block.id}
                  type="button"
                  className="lex-outline-item"
                  onClick={() => onJumpToOutlineBlock(block.id)}
                >
                  <div className="lex-outline-item-title">
                    {block.type === 'heading' ? `# ${active}` : active.slice(0, 140) + (active.length > 140 ? '...' : '')}
                  </div>
                  <div className="lex-outline-item-meta">
                    <span>
                      {block.type === 'heading' ? 'Heading' : `Paragraph ${idx}`}
                    </span>
                    {paraVariantCount > 1 && (
                      <span className="lex-outline-badge">
                        {paraVariantCount} {block.type === 'heading' ? 'title' : 'paragraph'} variants
                      </span>
                    )}
                    {altCount > 0 && block.type === 'paragraph' && (
                      <span className="lex-outline-badge">{altCount} inline spans</span>
                    )}
                    {ghostCount > 0 && <span>{ghostCount} ghosted clause(s)</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="lex-canvas-shell"
      ref={canvasRef}
      onDragOver={onCanvasDragOver}
      onDragLeave={onCanvasDragLeave}
      onDrop={onCanvasDrop}
    >
      <div className="lex-canvas-measure" data-buffer={typewriterBuffer ? 'true' : 'false'}>
        {doc.blocks.map((block) => (
          <BlockRow
            key={block.id}
            block={block}
            revisionMode={revisionMode}
            viewMode={viewMode}
            isFocused={focusedBlockId === block.id}
            activeSpanId={activeSpanId}
            onBlockInput={handleBlockInput}
            onBlockFocus={onFocusBlock}
            onBlockKeyDown={handleBlockKeyDown}
            onHoverBlock={handleHoverBlock}
            onHoverSpan={handleHoverSpan}
            onFocusSpan={onFocusSpan}
            onFocusBlockTarget={onFocusBlockTarget}
            onContextMenuBlock={onContextMenuBlock}
            onContextMenuGhost={onContextMenuGhost}
          />
        ))}
      </div>
    </div>
  );
};
