import type {
  AlternativeSpanSegment,
  GhostedSpanSegment,
  InlineMark,
  ParagraphBlock,
  Segment,
} from '../types/document';
import { getSegmentActiveText, normalizeSegments } from './documentAst';

export interface BlockSelectionInfo {
  blockId: string;
  startOffset: number;
  endOffset: number;
  isCollapsed: boolean;
  selectedText: string;
  altSpanId?: string;
  ghostSpanId?: string;
}

function isDecorativeNode(node: Node): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof HTMLElement && cur.dataset.lexDecorative === 'true') {
      return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

/**
 * Computes the character offset of (targetNode, targetOffset) within `blockEl`,
 * ignoring decorative nodes (trailing dots, margin bars, etc.).
 */
export function getCharOffsetInBlock(
  blockEl: HTMLElement,
  targetNode: Node,
  targetOffset: number
): number {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isDecorativeNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });

  let offset = 0;
  let current = walker.nextNode();

  // If targetNode is an Element (e.g., caret placed between child elements or empty block)
  if (targetNode.nodeType !== Node.TEXT_NODE) {
    const range = document.createRange();
    range.selectNodeContents(blockEl);
    try {
      range.setEnd(targetNode, targetOffset);
    } catch {
      return 0;
    }
    const walker2 = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        return isDecorativeNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    let textNode = walker2.nextNode();
    let total = 0;
    while (textNode) {
      const nodeRange = document.createRange();
      nodeRange.selectNodeContents(textNode);
      const cmp = range.compareBoundaryPoints(Range.END_TO_END, nodeRange);
      if (cmp >= 0) {
        total += textNode.textContent?.length ?? 0;
      } else {
        break;
      }
      textNode = walker2.nextNode();
    }
    return total;
  }

  while (current) {
    if (current === targetNode) {
      return offset + Math.min(targetOffset, current.textContent?.length ?? 0);
    }
    offset += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }

  return offset;
}

/**
 * Finds the nearest ancestor block element with `data-block-id`.
 */
export function findClosestBlockElement(node: Node | null): HTMLElement | null {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof HTMLElement && cur.dataset.blockId) {
      return cur;
    }
    cur = cur.parentNode;
  }
  return null;
}

/**
 * Finds the nearest ancestor segment attribute if present.
 */
function findAncestorAttr(node: Node | null, attr: 'spanId' | 'ghostId'): string | undefined {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof HTMLElement && cur.dataset[attr]) {
      return cur.dataset[attr];
    }
    cur = cur.parentNode;
  }
  return undefined;
}

/**
 * Extracts structured selection info from the current browser Selection.
 */
export function getSelectionInfoInEditor(rootEl: HTMLElement | null): BlockSelectionInfo | null {
  if (!rootEl) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!rootEl.contains(range.commonAncestorContainer)) return null;

  const startBlock = findClosestBlockElement(range.startContainer);
  const endBlock = findClosestBlockElement(range.endContainer);
  if (!startBlock) return null;

  const blockId = startBlock.dataset.blockId!;
  const startOffset = getCharOffsetInBlock(startBlock, range.startContainer, range.startOffset);
  const endOffset =
    endBlock && endBlock === startBlock
      ? getCharOffsetInBlock(startBlock, range.endContainer, range.endOffset)
      : getBlockVisibleText(startBlock).length;

  const lo = Math.min(startOffset, endOffset);
  const hi = Math.max(startOffset, endOffset);

  const altSpanId = findAncestorAttr(range.startContainer, 'spanId');
  const ghostSpanId = findAncestorAttr(range.startContainer, 'ghostId');

  return {
    blockId,
    startOffset: lo,
    endOffset: hi,
    isCollapsed: lo === hi,
    selectedText: getBlockVisibleText(startBlock).slice(lo, hi),
    altSpanId,
    ghostSpanId,
  };
}

export function getBlockVisibleText(blockEl: HTMLElement): string {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isDecorativeNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  let out = '';
  let node = walker.nextNode();
  while (node) {
    out += node.textContent ?? '';
    node = walker.nextNode();
  }
  return out;
}

/**
 * Places the DOM selection caret at `charOffset` inside `[data-block-id="${blockId}"]`.
 */
export function setCaretAtBlockOffset(
  rootEl: HTMLElement | null,
  blockId: string,
  charOffset: number
): boolean {
  if (!rootEl) return false;
  const blockEl = rootEl.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`);
  if (!blockEl) return false;

  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isDecorativeNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });

  let remaining = Math.max(0, charOffset);
  let lastTextNode: Text | null = null;
  let current = walker.nextNode() as Text | null;

  while (current) {
    lastTextNode = current;
    const len = current.textContent?.length ?? 0;
    if (remaining <= len) {
      const sel = window.getSelection();
      if (!sel) return false;
      const range = document.createRange();
      range.setStart(current, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }
    remaining -= len;
    current = walker.nextNode() as Text | null;
  }

  const sel = window.getSelection();
  if (!sel) return false;
  const range = document.createRange();
  if (lastTextNode) {
    range.setStart(lastTextNode, lastTextNode.textContent?.length ?? 0);
    range.collapse(true);
  } else {
    range.selectNodeContents(blockEl);
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
  return true;
}

/**
 * Collects plain text inside a segment element, skipping decorative children.
 */
function readElementNonDecorativeText(el: Node): string {
  if (el.nodeType === Node.TEXT_NODE) {
    return isDecorativeNode(el) ? '' : el.textContent ?? '';
  }
  if (!(el instanceof HTMLElement)) return '';
  if (el.dataset.lexDecorative === 'true') return '';
  let text = '';
  for (const child of Array.from(el.childNodes)) {
    if (child instanceof HTMLElement && child.tagName === 'BR') continue;
    text += readElementNonDecorativeText(child);
  }
  return text;
}

function parseMarksAttr(raw?: string): InlineMark[] | undefined {
  if (!raw) return undefined;
  const list = raw
    .split(',')
    .map((m) => m.trim())
    .filter((m): m is InlineMark => m === 'bold' || m === 'italic' || m === 'code');
  return list.length > 0 ? list : undefined;
}

/**
 * Reconstructs ParagraphBlock segments from its DOM after an `input` event,
 * enforcing Rule 01 (in-place mutation of active variant text).
 */
export function parseParagraphDomToSegments(
  blockEl: HTMLElement,
  previousBlock: ParagraphBlock
): Segment[] {
  const prevAltMap = new Map<string, AlternativeSpanSegment>();
  const prevGhostMap = new Map<string, GhostedSpanSegment>();

  const collectFromSegs = (segs: Segment[]) => {
    for (const s of segs) {
      if (s.type === 'alternative_span') {
        prevAltMap.set(s.id, s);
      } else if (s.type === 'ghosted_span') {
        prevGhostMap.set(s.id, s);
        if (s.segments) collectFromSegs(s.segments);
      }
    }
  };
  collectFromSegs(previousBlock.segments);

  const nextSegments: Segment[] = [];

  for (const child of Array.from(blockEl.childNodes)) {
    if (child instanceof HTMLElement && child.dataset.lexDecorative === 'true') {
      continue;
    }

    if (child.nodeType === Node.TEXT_NODE) {
      const txt = child.textContent ?? '';
      if (txt) nextSegments.push({ type: 'text', text: txt });
      continue;
    }

    if (!(child instanceof HTMLElement)) continue;
    if (child.tagName === 'BR') continue;

    const segType = child.dataset.segType;
    if (segType === 'alternative_span' && child.dataset.spanId) {
      const prevSpan = prevAltMap.get(child.dataset.spanId);
      const editedText = readElementNonDecorativeText(child);
      if (prevSpan) {
        if (!editedText) {
          // If the user cleared the active variant text completely, drop active variant or unwrap
          const remaining = prevSpan.variants.filter((_, i) => i !== prevSpan.activeVariantIndex);
          if (remaining.length <= 1) {
            if (remaining[0]) nextSegments.push({ type: 'text', text: remaining[0].text });
          } else {
            nextSegments.push({
              ...prevSpan,
              variants: remaining,
              activeVariantIndex: 0,
            });
          }
        } else {
          // Rule 01: mutate variants[activeVariantIndex].text in place
          nextSegments.push({
            ...prevSpan,
            variants: prevSpan.variants.map((v, i) =>
              i === prevSpan.activeVariantIndex ? { ...v, text: editedText } : v
            ),
          });
        }
      } else if (editedText) {
        nextSegments.push({ type: 'text', text: editedText });
      }
    } else if (segType === 'ghosted_span' && child.dataset.ghostId) {
      const prevGhost = prevGhostMap.get(child.dataset.ghostId);
      const editedText = readElementNonDecorativeText(child);
      if (editedText) {
        if (prevGhost?.segments && prevGhost.segments.length > 0) {
          // Preserve nested structure if text unchanged, else update nested text cleanly
          const prevJoined = prevGhost.segments.map((s) => getSegmentActiveText(s, { includeGhosted: true })).join('');
          if (prevJoined === editedText) {
            nextSegments.push(prevGhost);
          } else {
            nextSegments.push({
              type: 'ghosted_span',
              id: child.dataset.ghostId,
              text: editedText,
            });
          }
        } else {
          nextSegments.push({
            type: 'ghosted_span',
            id: child.dataset.ghostId,
            text: editedText,
          });
        }
      }
    } else {
      const txt = readElementNonDecorativeText(child);
      const marks = parseMarksAttr(child.dataset.marks);
      if (txt) nextSegments.push(marks ? { type: 'text', text: txt, marks } : { type: 'text', text: txt });
    }
  }

  return normalizeSegments(nextSegments);
}

/**
 * Resolves a screen point (x, y) during Overflow drag-and-drop to a target
 * (blockId, charOffset, caretRect) inside the editor canvas.
 */
export function resolveCaretAtPoint(
  rootEl: HTMLElement | null,
  clientX: number,
  clientY: number
): {
  blockId: string;
  offset: number;
  rect: { left: number; top: number; height: number };
} | null {
  if (!rootEl) return null;

  let range: Range | null = null;
  const docAny = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };

  if (typeof docAny.caretRangeFromPoint === 'function') {
    range = docAny.caretRangeFromPoint(clientX, clientY);
  } else if (typeof docAny.caretPositionFromPoint === 'function') {
    const pos = docAny.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
      range.collapse(true);
    }
  }

  if (!range || !rootEl.contains(range.startContainer)) {
    return null;
  }

  const blockEl = findClosestBlockElement(range.startContainer);
  if (!blockEl || !blockEl.dataset.blockId) return null;

  const offset = getCharOffsetInBlock(blockEl, range.startContainer, range.startOffset);
  const rects = range.getClientRects();
  let rect = rects[0];
  if (!rect) {
    const blockRect = blockEl.getBoundingClientRect();
    rect = new DOMRect(clientX, blockRect.top, 2, 22);
  }

  return {
    blockId: blockEl.dataset.blockId,
    offset,
    rect: {
      left: rect.left,
      top: rect.top,
      height: Math.max(18, rect.height || 22),
    },
  };
}
