import type {
  AlternativeSpanSegment,
  Block,
  GhostedSpanSegment,
  HeadingBlock,
  InlineMark,
  LexDocument,
  ParagraphBlock,
  Segment,
  TextSegment,
  UndoEntry,
  Variant,
  VariantSource,
} from '../types/document';
import { updatePrecedingArticle } from './phonetics';

let counter = 0;

export function createId(prefix = 'id'): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${counter}_${rand}`;
}

export function cloneDocument(doc: LexDocument): LexDocument {
  return JSON.parse(JSON.stringify(doc)) as LexDocument;
}

export function formatIsoLocalTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function sameMarks(a?: InlineMark[], b?: InlineMark[]): boolean {
  const ma = a ?? [];
  const mb = b ?? [];
  if (ma.length !== mb.length) return false;
  return ma.every((m) => mb.includes(m));
}

/**
 * Normalizes a paragraph's segment list:
 * - Rule 02 (Auto-Unwrap Singletons): any alternative_span with <= 1 variant unwraps to plain text.
 * - Merges adjacent plain text segments with matching marks.
 * - Ensures at least one text segment exists in an empty paragraph.
 */
export function normalizeSegments(segments: Segment[]): Segment[] {
  const out: Segment[] = [];

  const pushText = (text: string, marks?: InlineMark[]) => {
    if (!text) return;
    const cleanMarks = marks && marks.length > 0 ? Array.from(new Set(marks)).sort() : undefined;
    const prev = out[out.length - 1];
    if (prev && prev.type === 'text' && sameMarks(prev.marks, cleanMarks)) {
      prev.text += text;
    } else {
      out.push(cleanMarks ? { type: 'text', text, marks: cleanMarks } : { type: 'text', text });
    }
  };

  for (const seg of segments) {
    if (seg.type === 'text') {
      pushText(seg.text, seg.marks);
    } else if (seg.type === 'alternative_span') {
      if (seg.variants.length === 0) {
        continue;
      }
      if (seg.variants.length === 1) {
        pushText(seg.variants[0].text, seg.marks);
      } else {
        const idx = Math.max(0, Math.min(seg.activeVariantIndex, seg.variants.length - 1));
        out.push({
          ...seg,
          activeVariantIndex: idx,
        });
      }
    } else if (seg.type === 'ghosted_span') {
      if (seg.segments && seg.segments.length > 0) {
        const innerText = seg.segments
          .map((s) =>
            s.type === 'text' ? s.text : s.variants[s.activeVariantIndex]?.text ?? s.variants[0]?.text ?? ''
          )
          .join('');
        if (innerText || seg.segments.length > 0) {
          out.push({
            ...seg,
            text: innerText,
          });
        }
      } else if (seg.text) {
        out.push(seg);
      }
    }
  }

  if (out.length === 0) {
    out.push({ type: 'text', text: '' });
  }
  return out;
}

export function getSegmentActiveText(
  seg: Segment,
  options: { includeGhosted: boolean }
): string {
  if (seg.type === 'text') {
    return seg.text;
  }
  if (seg.type === 'alternative_span') {
    return seg.variants[seg.activeVariantIndex]?.text ?? seg.variants[0]?.text ?? '';
  }
  if (!options.includeGhosted) {
    return '';
  }
  if (seg.segments && seg.segments.length > 0) {
    return seg.segments.map((child) => getSegmentActiveText(child, options)).join('');
  }
  return seg.text;
}

export function getBlockActiveText(
  block: Block,
  options: { includeGhosted: boolean } = { includeGhosted: false }
): string {
  if (block.type === 'heading') {
    return block.variants[block.activeVariantIndex]?.text ?? block.variants[0]?.text ?? '';
  }
  return block.segments.map((seg) => getSegmentActiveText(seg, options)).join('');
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function countDocumentStats(doc: LexDocument): {
  words: number;
  chars: number;
  ghostedWords: number;
  ghostedChars: number;
} {
  let words = 0;
  let chars = 0;
  let ghostedWords = 0;
  let ghostedChars = 0;

  for (const block of doc.blocks) {
    const active = getBlockActiveText(block, { includeGhosted: false });
    const full = getBlockActiveText(block, { includeGhosted: true });
    words += countWords(active);
    chars += active.length;
    const totalWords = countWords(full);
    ghostedWords += Math.max(0, totalWords - countWords(active));
    ghostedChars += Math.max(0, full.length - active.length);
  }

  return { words, chars, ghostedWords, ghostedChars };
}

export function exportCleanPlainText(doc: LexDocument): string {
  return doc.blocks
    .map((block) => getBlockActiveText(block, { includeGhosted: false }).replace(/ {2,}/g, ' ').trimEnd())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && idx < arr.length - 1))
    .join('\n\n');
}

function wrapMarkdownMarks(text: string, marks?: InlineMark[]): string {
  if (!marks || marks.length === 0 || !text) return text;
  let out = text;
  if (marks.includes('code')) out = `\`${out}\``;
  if (marks.includes('bold')) out = `**${out}**`;
  if (marks.includes('italic')) out = `*${out}*`;
  return out;
}

export function exportCleanMarkdown(doc: LexDocument): string {
  return doc.blocks
    .map((block) => {
      if (block.type === 'heading') {
        const text = getBlockActiveText(block, { includeGhosted: false }).replace(/ {2,}/g, ' ').trimEnd();
        const hashes = '#'.repeat(block.level ?? 1);
        return text ? `${hashes} ${text}` : '';
      }
      const line = block.segments
        .map((seg) => {
          if (seg.type === 'ghosted_span') return '';
          if (seg.type === 'text') return wrapMarkdownMarks(seg.text, seg.marks);
          const active = seg.variants[seg.activeVariantIndex]?.text ?? seg.variants[0]?.text ?? '';
          return wrapMarkdownMarks(active, seg.marks);
        })
        .join('')
        .replace(/ {2,}/g, ' ')
        .trimEnd();
      if (!line) return '';
      if (block.blockStyle === 'bullet') return `- ${line}`;
      if (block.blockStyle === 'quote') return `> ${line}`;
      return line;
    })
    .filter((line) => line.length > 0)
    .join('\n\n');
}

/**
 * Applies smart a/an agreement to the text segment immediately preceding `spanIndex`.
 */
export function applySmartArticleAt(
  segments: Segment[],
  spanIndex: number,
  targetWord: string
): { segments: Segment[]; changed: boolean } {
  if (spanIndex <= 0) return { segments, changed: false };
  const prev = segments[spanIndex - 1];
  if (!prev || prev.type !== 'text') return { segments, changed: false };

  const res = updatePrecedingArticle(prev.text, targetWord);
  if (!res.changed) return { segments, changed: false };

  const next = segments.slice();
  next[spanIndex - 1] = { type: 'text', text: res.text };
  return { segments: next, changed: true };
}

/**
 * Syncs a paragraph's active variant entry when its segments change.
 */
function syncParagraphVariantFromSegments(block: ParagraphBlock): ParagraphBlock {
  if (!block.variants || block.variants.length === 0) return block;
  const idx = block.activeVariantIndex ?? 0;
  const text = getBlockActiveText(block, { includeGhosted: true });
  const nextVariants = block.variants.map((v, i) =>
    i === idx ? { ...v, text, segments: block.segments } : v
  );
  return {
    ...block,
    variants: nextVariants,
  };
}

/**
 * Cycles an inline alternative_span (word or sentence scope) forward or backward.
 * Respects Rule 03 (does not cycle spans inside ghosted_span) and Rule 04 (articleLock).
 */
export function cycleAlternativeSpan(
  doc: LexDocument,
  blockId: string,
  spanId: string,
  direction: 1 | -1,
  smartArticles = true
): { doc: LexDocument; changed: boolean; articleAutoSwapped: boolean; activeText: string; index: number; total: number } {
  let changed = false;
  let articleAutoSwapped = false;
  let activeText = '';
  let index = 0;
  let total = 0;

  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId || block.type !== 'paragraph') return block;

    const spanIndex = block.segments.findIndex(
      (seg) => seg.type === 'alternative_span' && seg.id === spanId
    );
    if (spanIndex === -1) return block;

    const span = block.segments[spanIndex] as AlternativeSpanSegment;
    if (span.variants.length <= 1) return block;

    const nextIdx = (span.activeVariantIndex + direction + span.variants.length) % span.variants.length;
    const nextText = span.variants[nextIdx].text;
    const updatedSpan: AlternativeSpanSegment = {
      ...span,
      activeVariantIndex: nextIdx,
    };

    let nextSegments = block.segments.slice();
    nextSegments[spanIndex] = updatedSpan;

    if (smartArticles && span.scope === 'word' && !span.articleLock) {
      const articleResult = applySmartArticleAt(nextSegments, spanIndex, nextText);
      nextSegments = articleResult.segments;
      articleAutoSwapped = articleResult.changed;
    }

    changed = true;
    activeText = nextText;
    index = nextIdx;
    total = span.variants.length;

    return syncParagraphVariantFromSegments({
      ...block,
      segments: normalizeSegments(nextSegments),
    });
  });

  if (!changed) {
    return { doc, changed: false, articleAutoSwapped: false, activeText: '', index: 0, total: 0 };
  }

  return {
    doc: {
      ...doc,
      updatedAt: new Date().toISOString(),
      blocks,
    },
    changed: true,
    articleAutoSwapped,
    activeText,
    index,
    total,
  };
}

/**
 * Selects a specific variant index on a span, heading, or paragraph.
 */
export function selectVariantIndex(
  doc: LexDocument,
  blockId: string,
  spanId: string | undefined,
  targetIndex: number,
  smartArticles = true
): { doc: LexDocument; articleAutoSwapped: boolean } {
  let articleAutoSwapped = false;
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading') {
      const idx = Math.max(0, Math.min(targetIndex, block.variants.length - 1));
      return { ...block, activeVariantIndex: idx };
    }

    if (spanId) {
      const spanIndex = block.segments.findIndex(
        (seg) => seg.type === 'alternative_span' && seg.id === spanId
      );
      if (spanIndex === -1) return block;
      const span = block.segments[spanIndex] as AlternativeSpanSegment;
      const idx = Math.max(0, Math.min(targetIndex, span.variants.length - 1));
      const nextText = span.variants[idx].text;
      let nextSegments = block.segments.slice();
      nextSegments[spanIndex] = { ...span, activeVariantIndex: idx };
      if (smartArticles && span.scope === 'word' && !span.articleLock) {
        const res = applySmartArticleAt(nextSegments, spanIndex, nextText);
        nextSegments = res.segments;
        articleAutoSwapped = res.changed;
      }
      return syncParagraphVariantFromSegments({
        ...block,
        segments: normalizeSegments(nextSegments),
      });
    }

    // Paragraph-level variant selection
    if (block.variants && block.variants.length > 0) {
      const idx = Math.max(0, Math.min(targetIndex, block.variants.length - 1));
      const chosen = block.variants[idx];
      const nextSegments: Segment[] = chosen.segments
        ? JSON.parse(JSON.stringify(chosen.segments))
        : [{ type: 'text', text: chosen.text }];
      return {
        ...block,
        activeVariantIndex: idx,
        segments: normalizeSegments(nextSegments),
      };
    }

    return block;
  });

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    articleAutoSwapped,
  };
}

/**
 * Cycles heading or paragraph-level variants.
 */
export function cycleBlockVariant(
  doc: LexDocument,
  blockId: string,
  direction: 1 | -1
): { doc: LexDocument; changed: boolean; activeText: string; index: number; total: number } {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block || !block.variants || block.variants.length <= 1) {
    return { doc, changed: false, activeText: '', index: 0, total: 0 };
  }
  const current = block.activeVariantIndex ?? 0;
  const total = block.variants.length;
  const nextIdx = (current + direction + total) % total;
  const res = selectVariantIndex(doc, blockId, undefined, nextIdx, false);
  const updatedBlock = res.doc.blocks.find((b) => b.id === blockId)!;
  return {
    doc: res.doc,
    changed: true,
    activeText: getBlockActiveText(updatedBlock, { includeGhosted: true }),
    index: nextIdx,
    total,
  };
}

/**
 * Rule 01: In-Place Editing of Active Variants.
 * Updates `variants[activeVariantIndex].text` directly without splitting the span.
 */
export function updateSpanActiveTextInPlace(
  doc: LexDocument,
  blockId: string,
  spanId: string,
  newText: string,
  smartArticles = true
): { doc: LexDocument; articleAutoSwapped: boolean } {
  let articleAutoSwapped = false;
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId || block.type !== 'paragraph') return block;
    const spanIndex = block.segments.findIndex(
      (seg) => seg.type === 'alternative_span' && seg.id === spanId
    );
    if (spanIndex === -1) return block;
    const span = block.segments[spanIndex] as AlternativeSpanSegment;
    const nextVariants = span.variants.map((v, i) =>
      i === span.activeVariantIndex ? { ...v, text: newText } : v
    );
    let nextSegments = block.segments.slice();
    nextSegments[spanIndex] = { ...span, variants: nextVariants };
    if (smartArticles && span.scope === 'word' && !span.articleLock) {
      const res = applySmartArticleAt(nextSegments, spanIndex, newText);
      nextSegments = res.segments;
      articleAutoSwapped = res.changed;
    }
    return syncParagraphVariantFromSegments({
      ...block,
      segments: nextSegments,
    });
  });

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    articleAutoSwapped,
  };
}

/**
 * Adds a variant to an existing span, heading, or paragraph.
 */
export function addVariantToTarget(
  doc: LexDocument,
  blockId: string,
  spanId: string | undefined,
  text: string,
  source: VariantSource,
  selectNew = true,
  smartArticles = true
): { doc: LexDocument; variantId: string; articleAutoSwapped: boolean } {
  const variantId = createId('var');
  let articleAutoSwapped = false;

  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading') {
      const nextVariants: Variant[] = [...block.variants, { id: variantId, text, source }];
      return {
        ...block,
        variants: nextVariants,
        activeVariantIndex: selectNew ? nextVariants.length - 1 : block.activeVariantIndex,
      };
    }

    if (spanId) {
      const spanIndex = block.segments.findIndex(
        (seg) => seg.type === 'alternative_span' && seg.id === spanId
      );
      if (spanIndex === -1) return block;
      const span = block.segments[spanIndex] as AlternativeSpanSegment;
      const nextVariants: Variant[] = [...span.variants, { id: variantId, text, source }];
      const nextActive = selectNew ? nextVariants.length - 1 : span.activeVariantIndex;
      let nextSegments = block.segments.slice();
      nextSegments[spanIndex] = {
        ...span,
        variants: nextVariants,
        activeVariantIndex: nextActive,
      };
      if (selectNew && smartArticles && span.scope === 'word' && !span.articleLock) {
        const res = applySmartArticleAt(nextSegments, spanIndex, text);
        nextSegments = res.segments;
        articleAutoSwapped = res.changed;
      }
      return syncParagraphVariantFromSegments({
        ...block,
        segments: normalizeSegments(nextSegments),
      });
    }

    // Paragraph scope
    const existingVariants =
      block.variants && block.variants.length > 0
        ? block.variants
        : [
            {
              id: createId('pvar'),
              text: getBlockActiveText(block, { includeGhosted: true }),
              source: 'human' as VariantSource,
              segments: block.segments,
            },
          ];
    const nextVariants = [
      ...existingVariants,
      { id: variantId, text, source, segments: [{ type: 'text', text }] as Segment[] },
    ];
    const nextActive = selectNew ? nextVariants.length - 1 : block.activeVariantIndex ?? 0;
    const chosen = nextVariants[nextActive];
    return {
      ...block,
      variants: nextVariants,
      activeVariantIndex: nextActive,
      segments: chosen.segments
        ? normalizeSegments(chosen.segments)
        : ([{ type: 'text', text: chosen.text }] as Segment[]),
    };
  });

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    variantId,
    articleAutoSwapped,
  };
}

/**
 * Removes a single variant; triggers Rule 02 automatic singleton unwrapping
 * when `variants.length === 1`.
 */
export function removeVariantFromTarget(
  doc: LexDocument,
  blockId: string,
  spanId: string | undefined,
  variantId: string,
  smartArticles = true
): LexDocument {
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading') {
      if (block.variants.length <= 1) return block;
      const removedIdx = block.variants.findIndex((v) => v.id === variantId);
      if (removedIdx === -1) return block;
      const nextVariants = block.variants.filter((v) => v.id !== variantId);
      const nextIdx = Math.max(0, Math.min(block.activeVariantIndex, nextVariants.length - 1));
      return { ...block, variants: nextVariants, activeVariantIndex: nextIdx };
    }

    if (spanId) {
      const spanIndex = block.segments.findIndex(
        (seg) => seg.type === 'alternative_span' && seg.id === spanId
      );
      if (spanIndex === -1) return block;
      const span = block.segments[spanIndex] as AlternativeSpanSegment;
      const nextVariants = span.variants.filter((v) => v.id !== variantId);
      if (nextVariants.length === 0) return block;

      const nextActive = Math.max(0, Math.min(span.activeVariantIndex, nextVariants.length - 1));
      let nextSegments = block.segments.slice();
      nextSegments[spanIndex] = {
        ...span,
        variants: nextVariants,
        activeVariantIndex: nextActive,
      };
      if (smartArticles && span.scope === 'word' && !span.articleLock) {
        const res = applySmartArticleAt(nextSegments, spanIndex, nextVariants[nextActive].text);
        nextSegments = res.segments;
      }
      return syncParagraphVariantFromSegments({
        ...block,
        segments: normalizeSegments(nextSegments),
      });
    }

    // Paragraph variants
    if (!block.variants || block.variants.length <= 1) return block;
    const nextVariants = block.variants.filter((v) => v.id !== variantId);
    const nextActive = Math.max(0, Math.min(block.activeVariantIndex ?? 0, nextVariants.length - 1));
    if (nextVariants.length === 1) {
      const only = nextVariants[0];
      return {
        id: block.id,
        type: 'paragraph' as const,
        segments: only.segments
          ? normalizeSegments(only.segments)
          : ([{ type: 'text', text: only.text }] as Segment[]),
      };
    }
    const chosen = nextVariants[nextActive];
    return {
      ...block,
      variants: nextVariants,
      activeVariantIndex: nextActive,
      segments: chosen.segments
        ? normalizeSegments(chosen.segments)
        : ([{ type: 'text', text: chosen.text }] as Segment[]),
    };
  });

  return { ...doc, updatedAt: new Date().toISOString(), blocks };
}

/**
 * Clears all alternate variations except index 0 (or baseline), unwrapping span cleanly.
 */
export function clearTargetAlternatives(
  doc: LexDocument,
  blockId: string,
  spanId: string | undefined,
  smartArticles = true
): LexDocument {
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading') {
      const keep = block.variants[block.activeVariantIndex] ?? block.variants[0];
      return {
        ...block,
        variants: [{ ...keep }],
        activeVariantIndex: 0,
      };
    }

    if (spanId) {
      const spanIndex = block.segments.findIndex(
        (seg) => seg.type === 'alternative_span' && seg.id === spanId
      );
      if (spanIndex === -1) return block;
      const span = block.segments[spanIndex] as AlternativeSpanSegment;
      const keep = span.variants[span.activeVariantIndex] ?? span.variants[0];
      let nextSegments = block.segments.slice();
      nextSegments[spanIndex] = {
        ...span,
        variants: [keep],
        activeVariantIndex: 0,
      };
      if (smartArticles && span.scope === 'word' && !span.articleLock) {
        const res = applySmartArticleAt(nextSegments, spanIndex, keep.text);
        nextSegments = res.segments;
      }
      return syncParagraphVariantFromSegments({
        ...block,
        segments: normalizeSegments(nextSegments),
      });
    }

    // Clear paragraph variants keeping active text
    return {
      id: block.id,
      type: 'paragraph' as const,
      segments: block.segments,
    };
  });

  return { ...doc, updatedAt: new Date().toISOString(), blocks };
}

/**
 * Wraps a character range [startOffset, endOffset] inside a paragraph block into an alternative_span.
 * If the range falls inside an existing alternative_span, returns that existing spanId.
 */
export function wrapRangeAsAlternativeSpan(
  doc: LexDocument,
  blockId: string,
  startOffset: number,
  endOffset: number,
  scopeHint?: 'word' | 'sentence'
): { doc: LexDocument; spanId: string | null; created: boolean } {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block || block.type !== 'paragraph') {
    return { doc, spanId: null, created: false };
  }

  let cursor = 0;
  for (const seg of block.segments) {
    const len = getSegmentActiveText(seg, { includeGhosted: true }).length;
    const segStart = cursor;
    const segEnd = cursor + len;
    cursor = segEnd;

    if (seg.type === 'alternative_span') {
      // Selection inside or matching existing alternative span
      if (startOffset >= segStart && endOffset <= segEnd) {
        return { doc, spanId: seg.id, created: false };
      }
    }
  }

  if (endOffset <= startOffset) {
    return { doc, spanId: null, created: false };
  }

  // Split plain text segments around [startOffset, endOffset]
  const nextSegments: Segment[] = [];
  let pos = 0;
  let collectedText = '';
  let inserted = false;
  const newSpanId = createId('span');

  const flushCollectedAsSpan = () => {
    if (inserted || !collectedText) return;
    const isSentence = scopeHint === 'sentence' || /\s/.test(collectedText.trim());
    nextSegments.push({
      type: 'alternative_span',
      id: newSpanId,
      scope: scopeHint ?? (isSentence ? 'sentence' : 'word'),
      articleLock: false,
      activeVariantIndex: 0,
      variants: [{ id: createId('var'), text: collectedText, source: 'human' }],
    });
    inserted = true;
  };

  for (const seg of block.segments) {
    const segText = getSegmentActiveText(seg, { includeGhosted: true });
    const segStart = pos;
    const segEnd = pos + segText.length;
    pos = segEnd;

    if (segEnd <= startOffset || segStart >= endOffset) {
      if (segStart >= endOffset) flushCollectedAsSpan();
      nextSegments.push(seg);
      continue;
    }

    if (seg.type === 'text') {
      const localStart = Math.max(0, startOffset - segStart);
      const localEnd = Math.min(segText.length, endOffset - segStart);
      const before = segText.slice(0, localStart);
      const middle = segText.slice(localStart, localEnd);
      const after = segText.slice(localEnd);

      if (before) nextSegments.push({ type: 'text', text: before });
      collectedText += middle;
      if (segEnd >= endOffset) {
        flushCollectedAsSpan();
      }
      if (after) nextSegments.push({ type: 'text', text: after });
    } else {
      // Overlapping non-text segment (e.g. alternative_span inside sentence selection)
      collectedText += segText;
      if (segEnd >= endOffset) {
        flushCollectedAsSpan();
      }
    }
  }
  flushCollectedAsSpan();

  if (!inserted) {
    return { doc, spanId: null, created: false };
  }

  const blocks = doc.blocks.map((b) =>
    b.id === blockId && b.type === 'paragraph'
      ? syncParagraphVariantFromSegments({ ...b, segments: nextSegments })
      : b
  );

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    spanId: newSpanId,
    created: true,
  };
}

/**
 * Ghosts a character range [startOffset, endOffset] inside a paragraph block.
 * Composable (Rule 03): any alternative_span inside the selection is preserved
 * inside ghosted_span.segments without losing its variants!
 */
export function ghostRangeInBlock(
  doc: LexDocument,
  blockId: string,
  startOffset: number,
  endOffset: number
): { doc: LexDocument; ghostId: string | null } {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block || block.type !== 'paragraph' || endOffset <= startOffset) {
    return { doc, ghostId: null };
  }

  const nextSegments: Segment[] = [];
  const innerSegments: Array<TextSegment | AlternativeSpanSegment> = [];
  let pos = 0;
  let ghostInserted = false;
  const ghostId = createId('ghost');

  const flushGhost = () => {
    if (ghostInserted || innerSegments.length === 0) return;
    const hasNestedAlt = innerSegments.some((s) => s.type === 'alternative_span');
    const combinedText = innerSegments
      .map((s) =>
        s.type === 'text' ? s.text : s.variants[s.activeVariantIndex]?.text ?? s.variants[0]?.text ?? ''
      )
      .join('');
    const ghostSeg: GhostedSpanSegment = hasNestedAlt
      ? { type: 'ghosted_span', id: ghostId, text: combinedText, segments: innerSegments }
      : { type: 'ghosted_span', id: ghostId, text: combinedText };
    nextSegments.push(ghostSeg);
    ghostInserted = true;
  };

  for (const seg of block.segments) {
    const segText = getSegmentActiveText(seg, { includeGhosted: true });
    const segStart = pos;
    const segEnd = pos + segText.length;
    pos = segEnd;

    if (segEnd <= startOffset || segStart >= endOffset) {
      if (segStart >= endOffset) flushGhost();
      nextSegments.push(seg);
      continue;
    }

    if (seg.type === 'text') {
      const localStart = Math.max(0, startOffset - segStart);
      const localEnd = Math.min(segText.length, endOffset - segStart);
      const before = segText.slice(0, localStart);
      const middle = segText.slice(localStart, localEnd);
      const after = segText.slice(localEnd);

      if (before) nextSegments.push({ type: 'text', text: before });
      if (middle) innerSegments.push({ type: 'text', text: middle });
      if (segEnd >= endOffset) flushGhost();
      if (after) nextSegments.push({ type: 'text', text: after });
    } else if (seg.type === 'alternative_span') {
      // Rule 03: preserve alternative_span cleanly inside ghosted_span
      innerSegments.push(seg);
      if (segEnd >= endOffset) flushGhost();
    } else if (seg.type === 'ghosted_span') {
      // Already ghosted segment in range
      if (seg.segments && seg.segments.length > 0) {
        innerSegments.push(...seg.segments);
      } else {
        innerSegments.push({ type: 'text', text: seg.text });
      }
      if (segEnd >= endOffset) flushGhost();
    }
  }
  flushGhost();

  if (!ghostInserted) {
    return { doc, ghostId: null };
  }

  const blocks = doc.blocks.map((b) =>
    b.id === blockId && b.type === 'paragraph'
      ? syncParagraphVariantFromSegments({ ...b, segments: normalizeSegments(nextSegments) })
      : b
  );

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    ghostId,
  };
}

/**
 * Revives a ghosted_span back to 100% opacity, restoring any nested alternative_spans.
 */
export function reviveGhostedSpan(doc: LexDocument, blockId: string, ghostId: string): LexDocument {
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId || block.type !== 'paragraph') return block;
    const nextSegments: Segment[] = [];
    for (const seg of block.segments) {
      if (seg.type === 'ghosted_span' && seg.id === ghostId) {
        if (seg.segments && seg.segments.length > 0) {
          nextSegments.push(...seg.segments);
        } else {
          nextSegments.push({ type: 'text', text: seg.text });
        }
      } else {
        nextSegments.push(seg);
      }
    }
    return syncParagraphVariantFromSegments({
      ...block,
      segments: normalizeSegments(nextSegments),
    });
  });

  return { ...doc, updatedAt: new Date().toISOString(), blocks };
}

/**
 * Extracts text in [startOffset, endOffset] from a block and stashes it at top of overflow[].
 * If `removeFromCanvas` is true (default), removes that slice cleanly from the paragraph.
 */
export function stashRangeToOverflow(
  doc: LexDocument,
  blockId: string,
  startOffset: number,
  endOffset: number,
  removeFromCanvas = true
): { doc: LexDocument; overflowId: string | null } {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block || endOffset <= startOffset) {
    return { doc, overflowId: null };
  }

  const fullText = getBlockActiveText(block, { includeGhosted: true });
  const selectedText = fullText.slice(startOffset, endOffset).trim();
  if (!selectedText) {
    return { doc, overflowId: null };
  }

  const overflowId = createId('ovf');
  const newOverflowItem = {
    id: overflowId,
    createdAt: new Date().toISOString(),
    content: selectedText,
  };

  let blocks = doc.blocks;
  if (removeFromCanvas && block.type === 'paragraph') {
    const nextSegments: Segment[] = [];
    let pos = 0;
    for (const seg of block.segments) {
      const segText = getSegmentActiveText(seg, { includeGhosted: true });
      const segStart = pos;
      const segEnd = pos + segText.length;
      pos = segEnd;

      if (segEnd <= startOffset || segStart >= endOffset) {
        nextSegments.push(seg);
        continue;
      }

      if (seg.type === 'text') {
        const localStart = Math.max(0, startOffset - segStart);
        const localEnd = Math.min(segText.length, endOffset - segStart);
        const before = segText.slice(0, localStart);
        const after = segText.slice(localEnd);
        if (before) nextSegments.push({ type: 'text', text: before });
        if (after) nextSegments.push({ type: 'text', text: after });
      } else if (segStart < startOffset || segEnd > endOffset) {
        // Partially overlapped non-text: keep remainder as plain text
        const before = segText.slice(0, Math.max(0, startOffset - segStart));
        const after = segText.slice(Math.min(segText.length, endOffset - segStart));
        if (before) nextSegments.push({ type: 'text', text: before });
        if (after) nextSegments.push({ type: 'text', text: after });
      }
      // Fully contained segments are removed cleanly
    }

    blocks = doc.blocks.map((b) =>
      b.id === blockId && b.type === 'paragraph'
        ? syncParagraphVariantFromSegments({ ...b, segments: normalizeSegments(nextSegments) })
        : b
    );
  }

  return {
    doc: {
      ...doc,
      updatedAt: new Date().toISOString(),
      blocks,
      overflow: [newOverflowItem, ...doc.overflow],
    },
    overflowId,
  };
}

/**
 * Inserts plain text cleanly into a block at character `offset` (for Overflow drag-and-drop).
 */
export function insertTextAtOffset(
  doc: LexDocument,
  blockId: string,
  offset: number,
  textToInsert: string
): LexDocument {
  if (!textToInsert) return doc;
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading') {
      const active = block.variants[block.activeVariantIndex]?.text ?? '';
      const clamped = Math.max(0, Math.min(offset, active.length));
      const updated = active.slice(0, clamped) + textToInsert + active.slice(clamped);
      const nextVariants = block.variants.map((v, i) =>
        i === block.activeVariantIndex ? { ...v, text: updated } : v
      );
      return { ...block, variants: nextVariants } as HeadingBlock;
    }

    const nextSegments: Segment[] = [];
    let pos = 0;
    let inserted = false;

    for (const seg of block.segments) {
      const segText = getSegmentActiveText(seg, { includeGhosted: true });
      const segStart = pos;
      const segEnd = pos + segText.length;
      pos = segEnd;

      if (!inserted && offset >= segStart && offset <= segEnd) {
        const localOffset = offset - segStart;
        if (seg.type === 'text') {
          nextSegments.push({
            type: 'text',
            text: seg.text.slice(0, localOffset) + textToInsert + seg.text.slice(localOffset),
          });
        } else if (seg.type === 'alternative_span') {
          // Insert outside the span unless strictly inside
          if (localOffset === 0) {
            nextSegments.push({ type: 'text', text: textToInsert }, seg);
          } else if (localOffset >= segText.length) {
            nextSegments.push(seg, { type: 'text', text: textToInsert });
          } else {
            const cur = seg.variants[seg.activeVariantIndex];
            const updatedText = cur.text.slice(0, localOffset) + textToInsert + cur.text.slice(localOffset);
            nextSegments.push({
              ...seg,
              variants: seg.variants.map((v, i) =>
                i === seg.activeVariantIndex ? { ...v, text: updatedText } : v
              ),
            });
          }
        } else {
          // Ghosted span: insert as plain text outside
          if (localOffset === 0) {
            nextSegments.push({ type: 'text', text: textToInsert }, seg);
          } else {
            nextSegments.push(seg, { type: 'text', text: textToInsert });
          }
        }
        inserted = true;
      } else {
        nextSegments.push(seg);
      }
    }

    if (!inserted) {
      nextSegments.push({ type: 'text', text: textToInsert });
    }

    return syncParagraphVariantFromSegments({
      ...block,
      segments: normalizeSegments(nextSegments),
    });
  });

  return {
    ...doc,
    updatedAt: new Date().toISOString(),
    blocks,
  };
}

/**
 * Appends a batch of AI-generated variants to an alternative_span (or heading),
 * returning both the updated doc and the added variant IDs for atomic ai_batch undo.
 */
export function appendAiBatchToSpan(
  doc: LexDocument,
  blockId: string,
  spanId: string | undefined,
  suggestions: string[]
): { doc: LexDocument; addedVariantIds: string[] } {
  const addedVariantIds: string[] = [];
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId) return block;

    if (block.type === 'heading' || !spanId) {
      const existingTexts = new Set(
        (block.variants ?? []).map((v) => v.text.trim().toLowerCase())
      );
      const uniqueNew: Variant[] = [];
      for (const s of suggestions) {
        const clean = s.trim();
        if (!clean || existingTexts.has(clean.toLowerCase())) continue;
        existingTexts.add(clean.toLowerCase());
        const id = createId('ai');
        addedVariantIds.push(id);
        uniqueNew.push({ id, text: clean, source: 'ai' });
      }
      if (block.type === 'heading') {
        return { ...block, variants: [...block.variants, ...uniqueNew] };
      }
      const existing =
        block.variants && block.variants.length > 0
          ? block.variants
          : [
              {
                id: createId('pvar'),
                text: getBlockActiveText(block, { includeGhosted: true }),
                source: 'human' as VariantSource,
                segments: block.segments,
              },
            ];
      return {
        ...block,
        activeVariantIndex: block.activeVariantIndex ?? 0,
        variants: [
          ...existing,
          ...uniqueNew.map((v) => ({
            ...v,
            segments: [{ type: 'text', text: v.text }] as Segment[],
          })),
        ],
      };
    }

    const spanIndex = block.segments.findIndex(
      (seg) => seg.type === 'alternative_span' && seg.id === spanId
    );
    if (spanIndex === -1) return block;
    const span = block.segments[spanIndex] as AlternativeSpanSegment;
    const existingTexts = new Set(span.variants.map((v) => v.text.trim().toLowerCase()));
    const uniqueNew: Variant[] = [];
    for (const s of suggestions) {
      const clean = s.trim();
      if (!clean || existingTexts.has(clean.toLowerCase())) continue;
      existingTexts.add(clean.toLowerCase());
      const id = createId('ai');
      addedVariantIds.push(id);
      uniqueNew.push({ id, text: clean, source: 'ai' });
    }
    const nextSegments = block.segments.slice();
    nextSegments[spanIndex] = {
      ...span,
      variants: [...span.variants, ...uniqueNew],
    };
    return syncParagraphVariantFromSegments({
      ...block,
      segments: nextSegments,
    });
  });

  return {
    doc: { ...doc, updatedAt: new Date().toISOString(), blocks },
    addedVariantIds,
  };
}

/**
 * Single-step undo handler supporting atomic `ai_batch` removal and singleton unwrap.
 */
export function applyUndoEntry(entry: UndoEntry, currentDoc: LexDocument): LexDocument {
  if (entry.kind === 'snapshot') {
    return cloneDocument(entry.document);
  }

  // Atomic ai_batch undo: remove all newly added AI options in one step
  // and unwrap span back to plain text if only the original item remains.
  const removeSet = new Set(entry.addedVariantIds);
  const blocks = currentDoc.blocks.map((block) => {
    if (block.id !== entry.blockId) return block;

    if (block.type === 'heading') {
      const nextVariants = block.variants.filter((v) => !removeSet.has(v.id));
      const safeVariants = nextVariants.length > 0 ? nextVariants : block.variants.slice(0, 1);
      return {
        ...block,
        variants: safeVariants,
        activeVariantIndex: Math.min(block.activeVariantIndex, safeVariants.length - 1),
      };
    }

    if (entry.spanId === '__paragraph__') {
      const nextVariants = (block.variants ?? []).filter((v) => !removeSet.has(v.id));
      if (nextVariants.length <= 1) {
        const only = nextVariants[0];
        return {
          id: block.id,
          type: 'paragraph' as const,
          segments: only?.segments ? normalizeSegments(only.segments) : block.segments,
        };
      }
      const nextActive = Math.min(block.activeVariantIndex ?? 0, nextVariants.length - 1);
      const chosen = nextVariants[nextActive];
      return {
        ...block,
        variants: nextVariants,
        activeVariantIndex: nextActive,
        segments: chosen.segments
          ? normalizeSegments(chosen.segments)
          : ([{ type: 'text', text: chosen.text }] as Segment[]),
      };
    }

    const spanIndex = block.segments.findIndex(
      (seg) => seg.type === 'alternative_span' && seg.id === entry.spanId
    );
    if (spanIndex === -1) return block;
    const span = block.segments[spanIndex] as AlternativeSpanSegment;
    const remaining = span.variants.filter((v) => !removeSet.has(v.id));
    if (remaining.length === 0) return block;
    const activeStillExists = remaining.some(
      (v) => v.id === span.variants[span.activeVariantIndex]?.id
    );
    const nextActive = activeStillExists
      ? remaining.findIndex((v) => v.id === span.variants[span.activeVariantIndex]?.id)
      : 0;
    let nextSegments = block.segments.slice();
    nextSegments[spanIndex] = {
      ...span,
      variants: remaining,
      activeVariantIndex: Math.max(0, nextActive),
    };
    if (span.scope === 'word' && !span.articleLock) {
      const res = applySmartArticleAt(nextSegments, spanIndex, remaining[Math.max(0, nextActive)].text);
      nextSegments = res.segments;
    }
    return syncParagraphVariantFromSegments({
      ...block,
      segments: normalizeSegments(nextSegments),
    });
  });

  return {
    ...currentDoc,
    updatedAt: new Date().toISOString(),
    blocks,
  };
}

/**
 * Sets `articleLock: true` on an alternative_span when the user manually edits the
 * immediately preceding `a` or `an` token (Rule 04).
 */
export function lockSpanArticleIfPrecedingEdited(
  doc: LexDocument,
  blockId: string,
  spanId: string
): LexDocument {
  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId || block.type !== 'paragraph') return block;
    return {
      ...block,
      segments: block.segments.map((seg) =>
        seg.type === 'alternative_span' && seg.id === spanId
          ? { ...seg, articleLock: true }
          : seg
      ),
    };
  });
  return { ...doc, blocks };
}

/**
 * Finds the alternative_span or ghosted_span at a given character offset inside a paragraph.
 */
export function findSegmentAtOffset(
  block: Block,
  offset: number
): { segment: Segment; start: number; end: number } | null {
  if (block.type !== 'paragraph') return null;
  let pos = 0;
  for (const seg of block.segments) {
    const len = getSegmentActiveText(seg, { includeGhosted: true }).length;
    const start = pos;
    const end = pos + len;
    pos = end;
    if (offset >= start && offset <= end) {
      return { segment: seg, start, end };
    }
  }
  return null;
}

/**
 * Toggles an inline Markdown mark ('bold' | 'italic' | 'code') over [startOffset, endOffset]
 * in a paragraph block, preserving any alternative_span variations.
 */
export function toggleMarkOnRange(
  doc: LexDocument,
  blockId: string,
  startOffset: number,
  endOffset: number,
  mark: InlineMark
): LexDocument {
  if (endOffset <= startOffset) return doc;

  const blocks = doc.blocks.map((block) => {
    if (block.id !== blockId || block.type !== 'paragraph') return block;

    // First pass: check if every character in the range already has `mark`
    let allHaveMark = true;
    let pos = 0;
    for (const seg of block.segments) {
      const len = getSegmentActiveText(seg, { includeGhosted: true }).length;
      const segStart = pos;
      const segEnd = pos + len;
      pos = segEnd;
      if (segEnd <= startOffset || segStart >= endOffset) continue;
      if (seg.type === 'ghosted_span') continue;
      if (!seg.marks?.includes(mark)) {
        allHaveMark = false;
        break;
      }
    }

    const applyMark = (marks?: InlineMark[]): InlineMark[] | undefined => {
      const base = marks ? [...marks] : [];
      if (allHaveMark) {
        const filtered = base.filter((m) => m !== mark);
        return filtered.length > 0 ? filtered : undefined;
      }
      if (!base.includes(mark)) base.push(mark);
      return base;
    };

    const nextSegments: Segment[] = [];
    pos = 0;

    for (const seg of block.segments) {
      const segText = getSegmentActiveText(seg, { includeGhosted: true });
      const segStart = pos;
      const segEnd = pos + segText.length;
      pos = segEnd;

      if (segEnd <= startOffset || segStart >= endOffset || seg.type === 'ghosted_span') {
        nextSegments.push(seg);
        continue;
      }

      if (seg.type === 'text') {
        const localStart = Math.max(0, startOffset - segStart);
        const localEnd = Math.min(segText.length, endOffset - segStart);
        const before = segText.slice(0, localStart);
        const middle = segText.slice(localStart, localEnd);
        const after = segText.slice(localEnd);

        if (before) nextSegments.push({ type: 'text', text: before, marks: seg.marks });
        if (middle) nextSegments.push({ type: 'text', text: middle, marks: applyMark(seg.marks) });
        if (after) nextSegments.push({ type: 'text', text: after, marks: seg.marks });
      } else if (seg.type === 'alternative_span') {
        nextSegments.push({
          ...seg,
          marks: applyMark(seg.marks),
        });
      }
    }

    return syncParagraphVariantFromSegments({
      ...block,
      segments: normalizeSegments(nextSegments),
    });
  });

  return {
    ...doc,
    updatedAt: new Date().toISOString(),
    blocks,
  };
}

/**
 * Detects inline Markdown delimiters (**bold**, *italic*, `code`) in plain text segments
 * and converts them into marked TextSegments, returning the character delta for caret adjustment.
 */
export function applyInlineMarkdownSyntax(segments: Segment[]): {
  segments: Segment[];
  converted: boolean;
  caretDelta: number;
} {
  let converted = false;
  let caretDelta = 0;
  const out: Segment[] = [];

  for (const seg of segments) {
    if (seg.type !== 'text' || seg.marks?.includes('code')) {
      out.push(seg);
      continue;
    }

    // Match **bold**, *italic*, or `code`
    const match = seg.text.match(/^(.*?)(\*\*([^*\n]+)\*\*|`([^`\n]+)`|\*([^*\n]+)\*)(.*)$/);
    if (!match) {
      out.push(seg);
      continue;
    }

    const [, prefix, fullToken, boldText, codeText, italicText, suffix] = match;
    const inner = boldText ?? codeText ?? italicText ?? '';
    const mark: InlineMark = boldText ? 'bold' : codeText ? 'code' : 'italic';
    const baseMarks = seg.marks ?? [];
    const nextMarks = baseMarks.includes(mark) ? baseMarks : [...baseMarks, mark];

    if (prefix) out.push({ type: 'text', text: prefix, marks: seg.marks });
    out.push({ type: 'text', text: inner, marks: nextMarks });
    if (suffix) out.push({ type: 'text', text: suffix, marks: seg.marks });

    converted = true;
    caretDelta -= fullToken.length - inner.length;
  }

  return {
    segments: converted ? normalizeSegments(out) : segments,
    converted,
    caretDelta,
  };
}
