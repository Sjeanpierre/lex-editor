import { describe, expect, it } from 'vitest';
import { createSampleDocument } from '../data/defaultDocument';
import {
  addVariantToTarget,
  appendAiBatchToSpan,
  applyInlineMarkdownSyntax,
  applyUndoEntry,
  countDocumentStats,
  cycleAlternativeSpan,
  cycleBlockVariant,
  exportCleanMarkdown,
  exportCleanPlainText,
  ghostRangeInBlock,
  insertTextAtOffset,
  lockSpanArticleIfPrecedingEdited,
  removeVariantFromTarget,
  reviveGhostedSpan,
  stashRangeToOverflow,
  toggleMarkOnRange,
  updateSpanActiveTextInPlace,
  wrapRangeAsAlternativeSpan,
} from './documentAst';
import { shouldUseAn, updatePrecedingArticle } from './phonetics';
import type { AlternativeSpanSegment, GhostedSpanSegment, ParagraphBlock } from '../types/document';

describe('Phonetic a/an Agreement', () => {
  it('handles consonant vs vowel vs glide vs silent-h onsets', () => {
    expect(shouldUseAn('paperclip')).toBe(false);
    expect(shouldUseAn('thumbtack')).toBe(false);
    expect(shouldUseAn('eraser')).toBe(true);
    expect(shouldUseAn('hour')).toBe(true);
    expect(shouldUseAn('honest')).toBe(true);
    expect(shouldUseAn('user')).toBe(false);
    expect(shouldUseAn('university')).toBe(false);
    expect(shouldUseAn('one-off')).toBe(false);
    expect(shouldUseAn('umbrella')).toBe(false === false); // true
    expect(shouldUseAn('unusual')).toBe(true);
    expect(shouldUseAn('unique')).toBe(false);
    expect(shouldUseAn('URL')).toBe(false);
    expect(shouldUseAn('HTML')).toBe(true);
  });

  it('preserves article casing on update', () => {
    expect(updatePrecedingArticle('like a ', 'eraser')).toEqual({
      text: 'like an ',
      changed: true,
    });
    expect(updatePrecedingArticle('A ', 'hour')).toEqual({
      text: 'An ',
      changed: true,
    });
    expect(updatePrecedingArticle('An ', 'user')).toEqual({
      text: 'A ',
      changed: true,
    });
  });

  it('mutates article automatically in live span cycling unless locked', () => {
    let doc = createSampleDocument();
    // paperclip -> thumbtack (a -> a) -> eraser (a -> an)
    let res = cycleAlternativeSpan(doc, 'blk_03', 'span_paperclip', 1, true);
    doc = res.doc;
    expect(res.activeText).toBe('thumbtack');
    expect(res.articleAutoSwapped).toBe(false);

    res = cycleAlternativeSpan(doc, 'blk_03', 'span_paperclip', 1, true);
    doc = res.doc;
    expect(res.activeText).toBe('eraser');
    expect(res.articleAutoSwapped).toBe(true);
    const blk3 = doc.blocks.find((b) => b.id === 'blk_03') as ParagraphBlock;
    expect(blk3.segments[0]).toEqual({
      type: 'text',
      text: "Shouldn't everything be obvious? Unless you're making a product that just does one thing — like an ",
    });

    // Lock article override (Rule 04) and cycle to user -> stays "an" if locked
    doc = lockSpanArticleIfPrecedingEdited(doc, 'blk_03', 'span_paperclip');
    res = cycleAlternativeSpan(doc, 'blk_03', 'span_paperclip', 1, true); // eraser -> hour
    res = cycleAlternativeSpan(res.doc, 'blk_03', 'span_paperclip', 1, true); // hour -> user
    expect(res.activeText).toBe('user');
    expect(res.articleAutoSwapped).toBe(false);
  });
});

describe('AST Invariants & Non-Destructive Operations', () => {
  it('Rule 01: mutates active variant in place when typing inside span', () => {
    const doc = createSampleDocument();
    const res = updateSpanActiveTextInPlace(doc, 'blk_02', 'span_tension', 'friction', true);
    const blk2 = res.doc.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    const span = blk2.segments[1] as AlternativeSpanSegment;
    expect(span.variants[0].text).toBe('friction');
    expect(span.variants.length).toBe(6);
  });

  it('Rule 02: auto-unwraps singleton alternative_span back to plain text', () => {
    let doc = createSampleDocument();
    // span_calls has 2 variants: calls, decisions
    doc = removeVariantFromTarget(doc, 'blk_03', 'span_calls', 'c2', true);
    const blk3 = doc.blocks.find((b) => b.id === 'blk_03') as ParagraphBlock;
    expect(blk3.segments.some((s) => s.type === 'alternative_span' && s.id === 'span_calls')).toBe(false);
    // Should merge into adjacent text segments cleanly
    expect(blk3.segments.filter((s) => s.type === 'text').map((s) => (s as { text: string }).text).join('')).toContain(
      'make tough calls about'
    );
  });

  it('Rule 03: composably ghosts a range containing an alternative_span and revives without losing variants', () => {
    const doc = createSampleDocument();
    // blk_02 starts with "Much of the tension in product..."
    // Ghost indices 8..22 ("the tension in")
    const ghosted = ghostRangeInBlock(doc, 'blk_02', 8, 22);
    expect(ghosted.ghostId).toBeTruthy();
    const blk2 = ghosted.doc.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    const gSpan = blk2.segments.find((s) => s.type === 'ghosted_span') as GhostedSpanSegment;
    expect(gSpan).toBeTruthy();
    expect(gSpan.segments?.some((s) => s.type === 'alternative_span' && s.id === 'span_tension')).toBe(true);

    // Revive and verify all 6 variants of span_tension are intact
    const revived = reviveGhostedSpan(ghosted.doc, 'blk_02', gSpan.id);
    const revivedBlk = revived.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    const restoredSpan = revivedBlk.segments.find(
      (s) => s.type === 'alternative_span' && s.id === 'span_tension'
    ) as AlternativeSpanSegment;
    expect(restoredSpan).toBeTruthy();
    expect(restoredSpan.variants.length).toBe(6);
  });

  it('Single-step AI batch undo removes all AI rows and unwraps if singleton remains', () => {
    const original = createSampleDocument();
    const wrapped = wrapRangeAsAlternativeSpan(original, 'blk_02', 0, 4, 'word'); // "Much"
    expect(wrapped.spanId).toBeTruthy();
    const batch = appendAiBatchToSpan(wrapped.doc, 'blk_02', wrapped.spanId!, [
      'Most',
      'Plenty',
      'A lot',
      'Muchness',
    ]);
    expect(batch.addedVariantIds.length).toBe(4);

    const undone = applyUndoEntry(
      {
        kind: 'ai_batch',
        label: 'AI alternatives',
        blockId: 'blk_02',
        spanId: wrapped.spanId!,
        addedVariantIds: batch.addedVariantIds,
        createdSpan: true,
        previousDocument: original,
      },
      batch.doc
    );

    const blk2 = undone.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    expect(blk2.segments.some((s) => s.type === 'alternative_span' && s.id === wrapped.spanId)).toBe(
      false
    );
    expect((blk2.segments[0] as { text: string }).text.startsWith('Much of the ')).toBe(true);
  });

  it('Excludes ghosted spans from word count and clean Markdown/plaintext exports', () => {
    const doc = createSampleDocument();
    const stats = countDocumentStats(doc);
    expect(stats.ghostedWords).toBeGreaterThan(10);

    const plain = exportCleanPlainText(doc);
    const md = exportCleanMarkdown(doc);
    expect(plain).not.toContain('The things that should be easy are the things that people do frequently');
    expect(md).toContain('# The Obvious, the Easy, and the Possible');
    expect(md).not.toContain('Possible is usually the trickiest category'); // overflow excluded
  });

  it('Supports stashing to Overflow and inserting back at offset', () => {
    const doc = createSampleDocument();
    const stashed = stashRangeToOverflow(doc, 'blk_02', 0, 12, true);
    expect(stashed.overflowId).toBeTruthy();
    expect(stashed.doc.overflow[0].content).toBe('Much of the');

    const reinserted = insertTextAtOffset(stashed.doc, 'blk_02', 0, 'Much of the ');
    const blk2 = reinserted.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    expect((blk2.segments[0] as { text: string }).text.startsWith('Much of the')).toBe(true);
  });

  it('Supports cycling heading & paragraph variants and adding variants', () => {
    let doc = createSampleDocument();
    const cycledHeading = cycleBlockVariant(doc, 'blk_01', 1);
    expect(cycledHeading.activeText).toBe('The Three Possibilities');

    const cycledPara = cycleBlockVariant(cycledHeading.doc, 'blk_04', 1);
    expect(cycledPara.activeText).toContain('Making something obvious has a cost.');

    const added = addVariantToTarget(cycledPara.doc, 'blk_02', 'span_tension', 'friction', 'human');
    const blk2 = added.doc.blocks.find((b) => b.id === 'blk_02') as ParagraphBlock;
    const span = blk2.segments[1] as AlternativeSpanSegment;
    expect(span.variants[span.activeVariantIndex].text).toBe('friction');
  });

  it('Supports inline Markdown marks, auto-conversion, and Markdown export', () => {
    let doc = createSampleDocument();
    // Toggle bold across "Much of the tension"
    doc = toggleMarkOnRange(doc, 'blk_02', 0, 19, 'bold');
    const mdBold = exportCleanMarkdown(doc);
    expect(mdBold).toContain('**Much of the ****tension**');

    // Toggle bold off again
    doc = toggleMarkOnRange(doc, 'blk_02', 0, 19, 'bold');
    expect(exportCleanMarkdown(doc)).not.toContain('**Much of the');

    // Inline auto-conversion for **bold**, *italic*, and `code`
    const conv = applyInlineMarkdownSyntax([{ type: 'text', text: 'Use **bold** and `code` here' }]);
    expect(conv.converted).toBe(true);
    expect(conv.segments.some((s) => s.type === 'text' && s.marks?.includes('bold') && s.text === 'bold')).toBe(
      true
    );
  });
});
