import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlternativesSidebar } from './components/AlternativesSidebar';
import { EditorCanvas } from './components/EditorCanvas';
import { FloatingContextMenu, type ContextMenuState } from './components/FloatingContextMenu';
import {
  CleanPreviewIcon,
  DocViewIcon,
  FullscreenIcon,
  LeftSidebarIcon,
  OutlineViewIcon,
  RightDrawerIcon,
  SettingsGearIcon,
} from './components/Icons';
import { OverflowDrawer } from './components/OverflowDrawer';
import { PreferencesModal } from './components/PreferencesModal';
import { createBlankDocument, createSampleDocument, DEFAULT_PREFERENCES } from './data/defaultDocument';
import type {
  ActiveTarget,
  AlternativeSpanSegment,
  LexDocument,
  LexPreferences,
  ParagraphBlock,
  Segment,
  SidebarScope,
  UndoEntry,
  ViewMode,
} from './types/document';
import { generateAiAlternatives } from './utils/aiAlternatives';
import {
  addVariantToTarget,
  appendAiBatchToSpan,
  applyInlineMarkdownSyntax,
  applyUndoEntry,
  clearTargetAlternatives,
  cloneDocument,
  countDocumentStats,
  createId,
  cycleAlternativeSpan,
  cycleBlockVariant,
  formatIsoLocalTimestamp,
  getBlockActiveText,
  getSegmentActiveText,
  ghostRangeInBlock,
  insertTextAtOffset,
  lockSpanArticleIfPrecedingEdited,
  normalizeSegments,
  removeVariantFromTarget,
  reviveGhostedSpan,
  selectVariantIndex,
  stashRangeToOverflow,
  toggleMarkOnRange,
  wrapRangeAsAlternativeSpan,
} from './utils/documentAst';
import {
  getSelectionInfoInEditor,
  resolveCaretAtPoint,
  setCaretAtBlockOffset,
} from './utils/domSelection';

const DOC_STORAGE_KEY = 'lex_document_v1';
const PREFS_STORAGE_KEY = 'lex_preferences_v1';

function loadInitialDocument(): LexDocument {
  try {
    const raw = localStorage.getItem(DOC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LexDocument;
      if (parsed && Array.isArray(parsed.blocks) && Array.isArray(parsed.overflow)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return createSampleDocument();
}

function loadInitialPreferences(): LexPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<LexPreferences>) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_PREFERENCES;
}

export const App: React.FC = () => {
  const [doc, setDoc] = useState<LexDocument>(loadInitialDocument);
  const [preferences, setPreferences] = useState<LexPreferences>(loadInitialPreferences);

  // State A by default: revisionMode = false
  const [revisionMode, setRevisionMode] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('editor');
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>('blk_02');
  const [activeTarget, setActiveTarget] = useState<ActiveTarget | null>({
    blockId: 'blk_02',
    spanId: 'span_tension',
    scope: 'word',
  });
  const [focusAddSignal, setFocusAddSignal] = useState(0);
  const [isAiStreaming, setIsAiStreaming] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dropCaret, setDropCaret] = useState<{
    blockId: string;
    offset: number;
    left: number;
    top: number;
    height: number;
  } | null>(null);
  const [ariaAnnouncement, setAriaAnnouncement] = useState('');
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [timestamp, setTimestamp] = useState(() => formatIsoLocalTimestamp());

  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const pendingCaretRef = useRef<{ blockId: string; offset: number } | null>(null);
  const hoveredRef = useRef<{ blockId: string; spanId?: string } | null>(null);
  const lastTypingUndoTimeRef = useRef<number>(0);
  const lastAutoSwapRef = useRef<{ blockId: string; spanId: string } | null>(null);
  const lastSelectionRef = useRef<{
    blockId: string;
    startOffset: number;
    endOffset: number;
    selectedText: string;
    altSpanId?: string;
    ghostSpanId?: string;
  } | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sync CSS variables for preferences
  useEffect(() => {
    document.documentElement.style.setProperty('--editor-font-size', `${preferences.fontSize}px`);
    document.documentElement.style.setProperty('--editor-measure', `${preferences.measureWidth}px`);
  }, [preferences.fontSize, preferences.measureWidth]);

  // Persist document and preferences
  useEffect(() => {
    try {
      localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // ignore quota errors
    }
  }, [doc]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // ignore
    }
  }, [preferences]);

  // Update timestamp every 30s
  useEffect(() => {
    const id = window.setInterval(() => {
      setTimestamp(formatIsoLocalTimestamp());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
    }, 1800);
  }, []);

  const pushSnapshot = useCallback((label: string, snapshotDoc: LexDocument) => {
    setUndoStack((prev) => [
      ...prev.slice(-99),
      { kind: 'snapshot', label, document: cloneDocument(snapshotDoc) },
    ]);
  }, []);

  const stats = useMemo(() => countDocumentStats(doc), [doc]);

  const toggleRevisionMode = useCallback(() => {
    setRevisionMode((prev) => {
      const next = !prev;
      if (!next) {
        setLeftOpen(false);
        setRightOpen(false);
        setContextMenu(null);
      }
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if blocked by iframe/permissions
    }
  }, []);

  const handleUpdateHeading = useCallback(
    (blockId: string, newText: string) => {
      const now = Date.now();
      if (now - lastTypingUndoTimeRef.current > 650) {
        pushSnapshot('Edit heading', doc);
      }
      lastTypingUndoTimeRef.current = now;

      setDoc((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        blocks: prev.blocks.map((b) => {
          if (b.id !== blockId || b.type !== 'heading') return b;
          const nextVariants = b.variants.map((v, i) =>
            i === b.activeVariantIndex ? { ...v, text: newText } : v
          );
          return { ...b, variants: nextVariants };
        }),
      }));
    },
    [doc, pushSnapshot]
  );

  const handleUpdateParagraph = useCallback(
    (blockId: string, nextSegments: Segment[]) => {
      const now = Date.now();
      if (now - lastTypingUndoTimeRef.current > 650) {
        pushSnapshot('Edit paragraph', doc);
      }
      lastTypingUndoTimeRef.current = now;

      // Block-level Markdown prefix auto-convert (#, ##, ###, -, *, >)
      const firstSeg = nextSegments[0];
      if (firstSeg && firstSeg.type === 'text' && (!firstSeg.marks || firstSeg.marks.length === 0)) {
        const headingMatch = firstSeg.text.match(/^(#{1,3})\s(.*)$/);
        if (headingMatch && nextSegments.length === 1) {
          const level = headingMatch[1].length as 1 | 2 | 3;
          const rest = headingMatch[2];
          pushSnapshot('Convert to heading', doc);
          setDoc((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            blocks: prev.blocks.map((b) =>
              b.id === blockId
                ? {
                    id: b.id,
                    type: 'heading' as const,
                    level,
                    activeVariantIndex: 0,
                    variants: [{ id: createId('v'), text: rest, source: 'human' as const }],
                  }
                : b
            ),
          }));
          if (pendingCaretRef.current?.blockId === blockId) {
            pendingCaretRef.current.offset = Math.max(0, pendingCaretRef.current.offset - (level + 1));
          }
          return;
        }

        const styleMatch = firstSeg.text.match(/^([-*>])\s(.*)$/);
        if (styleMatch) {
          const marker = styleMatch[1];
          const rest = styleMatch[2];
          const nextStyle: 'bullet' | 'quote' = marker === '>' ? 'quote' : 'bullet';
          const trimmedSegs = normalizeSegments([
            ...(rest ? [{ type: 'text' as const, text: rest }] : []),
            ...nextSegments.slice(1),
          ]);
          pushSnapshot(`Convert to ${nextStyle}`, doc);
          setDoc((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            blocks: prev.blocks.map((b) =>
              b.id === blockId && b.type === 'paragraph'
                ? { ...b, blockStyle: nextStyle, segments: trimmedSegs }
                : b
            ),
          }));
          if (pendingCaretRef.current?.blockId === blockId) {
            pendingCaretRef.current.offset = Math.max(0, pendingCaretRef.current.offset - 2);
          }
          return;
        }
      }

      // Inline Markdown auto-convert (**bold**, *italic*, `code`)
      const inlineMd = applyInlineMarkdownSyntax(nextSegments);
      const effectiveSegments = inlineMd.segments;
      if (inlineMd.converted && pendingCaretRef.current?.blockId === blockId) {
        pendingCaretRef.current.offset = Math.max(0, pendingCaretRef.current.offset + inlineMd.caretDelta);
      }

      // Check Rule 04: if user manually edited a/an immediately before an auto-swapped span, lock it
      let lockSpanId: string | null = null;
      if (lastAutoSwapRef.current && lastAutoSwapRef.current.blockId === blockId) {
        const prevBlk = doc.blocks.find((b) => b.id === blockId) as ParagraphBlock | undefined;
        const targetSpanId = lastAutoSwapRef.current.spanId;
        if (prevBlk) {
          const prevIdx = prevBlk.segments.findIndex(
            (s) => s.type === 'alternative_span' && s.id === targetSpanId
          );
          const nextIdx = effectiveSegments.findIndex(
            (s) => s.type === 'alternative_span' && s.id === targetSpanId
          );
          if (prevIdx > 0 && nextIdx > 0) {
            const prevBefore = prevBlk.segments[prevIdx - 1];
            const nextBefore = effectiveSegments[nextIdx - 1];
            if (
              prevBefore?.type === 'text' &&
              nextBefore?.type === 'text' &&
              prevBefore.text !== nextBefore.text &&
              /\b(?:a|an)\s*$/i.test(nextBefore.text.trimEnd())
            ) {
              lockSpanId = targetSpanId;
            }
          }
        }
        lastAutoSwapRef.current = null;
      }

      setDoc((prev) => {
        const updated: LexDocument = {
          ...prev,
          updatedAt: new Date().toISOString(),
          blocks: prev.blocks.map((b) => {
            if (b.id !== blockId || b.type !== 'paragraph') return b;
            const norm = normalizeSegments(effectiveSegments);
            if (!b.variants || b.variants.length === 0) {
              return { ...b, segments: norm };
            }
            const activeIdx = b.activeVariantIndex ?? 0;
            const fullText = norm.map((s) => getSegmentActiveText(s, { includeGhosted: true })).join('');
            return {
              ...b,
              segments: norm,
              variants: b.variants.map((v, i) =>
                i === activeIdx ? { ...v, text: fullText, segments: norm } : v
              ),
            };
          }),
        };
        return lockSpanId ? lockSpanArticleIfPrecedingEdited(updated, blockId, lockSpanId) : updated;
      });
    },
    [doc, pushSnapshot]
  );

  const handleSplitBlock = useCallback(
    (blockId: string, caretOffset: number) => {
      pushSnapshot('Split paragraph', doc);
      const newBlockId = createId('blk');

      setDoc((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === blockId);
        if (idx === -1) return prev;
        const block = prev.blocks[idx];

        if (block.type === 'heading') {
          const text = block.variants[block.activeVariantIndex]?.text ?? '';
          const before = text.slice(0, caretOffset);
          const after = text.slice(caretOffset);
          const updatedHeading = {
            ...block,
            variants: block.variants.map((v, i) =>
              i === block.activeVariantIndex ? { ...v, text: before } : v
            ),
          };
          const newPara: ParagraphBlock = {
            id: newBlockId,
            type: 'paragraph',
            segments: [{ type: 'text', text: after }],
          };
          const blocks = prev.blocks.slice();
          blocks.splice(idx, 1, updatedHeading, newPara);
          return { ...prev, updatedAt: new Date().toISOString(), blocks };
        }

        const beforeSegs: Segment[] = [];
        const afterSegs: Segment[] = [];
        let pos = 0;

        for (const seg of block.segments) {
          const segText = getSegmentActiveText(seg, { includeGhosted: true });
          const segStart = pos;
          const segEnd = pos + segText.length;
          pos = segEnd;

          if (segEnd <= caretOffset) {
            beforeSegs.push(seg);
          } else if (segStart >= caretOffset) {
            afterSegs.push(seg);
          } else {
            const local = caretOffset - segStart;
            if (seg.type === 'text') {
              if (local > 0) beforeSegs.push({ type: 'text', text: seg.text.slice(0, local) });
              if (local < seg.text.length) afterSegs.push({ type: 'text', text: seg.text.slice(local) });
            } else {
              // Keep non-text span intact on whichever side has more text
              if (local >= segText.length / 2) {
                beforeSegs.push(seg);
              } else {
                afterSegs.push(seg);
              }
            }
          }
        }

        // Pressing Enter on an empty bullet/quote exits list/quote mode
        if (
          (block.blockStyle === 'bullet' || block.blockStyle === 'quote') &&
          getBlockActiveText(block, { includeGhosted: true }).trim() === ''
        ) {
          const blocks = prev.blocks.map((b) =>
            b.id === block.id && b.type === 'paragraph'
              ? { ...b, blockStyle: 'paragraph' as const }
              : b
          );
          return { ...prev, updatedAt: new Date().toISOString(), blocks };
        }

        const updatedCurr: ParagraphBlock = {
          ...block,
          segments: normalizeSegments(beforeSegs),
        };
        const newPara: ParagraphBlock = {
          id: newBlockId,
          type: 'paragraph',
          blockStyle: block.blockStyle === 'bullet' ? 'bullet' : undefined,
          segments: normalizeSegments(afterSegs),
        };
        const blocks = prev.blocks.slice();
        blocks.splice(idx, 1, updatedCurr, newPara);
        return { ...prev, updatedAt: new Date().toISOString(), blocks };
      });

      const currBlock = doc.blocks.find((b) => b.id === blockId);
      const exitedStyle =
        currBlock?.type === 'paragraph' &&
        (currBlock.blockStyle === 'bullet' || currBlock.blockStyle === 'quote') &&
        getBlockActiveText(currBlock, { includeGhosted: true }).trim() === '';
      if (!exitedStyle) {
        setFocusedBlockId(newBlockId);
        pendingCaretRef.current = { blockId: newBlockId, offset: 0 };
      } else {
        pendingCaretRef.current = { blockId, offset: 0 };
      }
    },
    [doc, pushSnapshot]
  );

  const handleMergeWithPrevious = useCallback(
    (blockId: string) => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      const currBlock = doc.blocks[idx];

      // Backspace at offset 0 on a bullet/quote/H2/H3 converts it back to a plain paragraph first
      if (currBlock.type === 'paragraph' && (currBlock.blockStyle === 'bullet' || currBlock.blockStyle === 'quote')) {
        pushSnapshot('Clear block style', doc);
        setDoc((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          blocks: prev.blocks.map((b) =>
            b.id === blockId && b.type === 'paragraph' ? { ...b, blockStyle: 'paragraph' } : b
          ),
        }));
        pendingCaretRef.current = { blockId, offset: 0 };
        return;
      }

      if (currBlock.type === 'heading' && (currBlock.level === 2 || currBlock.level === 3)) {
        pushSnapshot('Convert heading to paragraph', doc);
        const text = currBlock.variants[currBlock.activeVariantIndex]?.text ?? '';
        setDoc((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          blocks: prev.blocks.map((b) =>
            b.id === blockId
              ? { id: b.id, type: 'paragraph' as const, segments: [{ type: 'text' as const, text }] }
              : b
          ),
        }));
        pendingCaretRef.current = { blockId, offset: 0 };
        return;
      }

      if (idx <= 0) return;

      const prevBlock = doc.blocks[idx - 1];
      const joinOffset = getBlockActiveText(prevBlock, { includeGhosted: true }).length;

      pushSnapshot('Merge block', doc);

      setDoc((prev) => {
        const blocks = prev.blocks.slice();
        if (prevBlock.type === 'heading') {
          const prevText = prevBlock.variants[prevBlock.activeVariantIndex]?.text ?? '';
          const currText = getBlockActiveText(currBlock, { includeGhosted: true });
          const mergedHeading = {
            ...prevBlock,
            variants: prevBlock.variants.map((v, i) =>
              i === prevBlock.activeVariantIndex ? { ...v, text: prevText + currText } : v
            ),
          };
          blocks.splice(idx - 1, 2, mergedHeading);
        } else {
          const currSegs: Segment[] =
            currBlock.type === 'paragraph'
              ? currBlock.segments
              : [{ type: 'text', text: getBlockActiveText(currBlock, { includeGhosted: true }) }];
          const mergedPara: ParagraphBlock = {
            id: prevBlock.id,
            type: 'paragraph',
            segments: normalizeSegments([...prevBlock.segments, ...currSegs]),
          };
          blocks.splice(idx - 1, 2, mergedPara);
        }
        return { ...prev, updatedAt: new Date().toISOString(), blocks };
      });

      setFocusedBlockId(prevBlock.id);
      pendingCaretRef.current = { blockId: prevBlock.id, offset: joinOffset };
    },
    [doc, pushSnapshot]
  );

  const handleCycleInline = useCallback(
    (blockId: string, spanId: string | undefined, direction: 1 | -1) => {
      if (spanId) {
        const res = cycleAlternativeSpan(doc, blockId, spanId, direction, preferences.smartArticles);
        if (!res.changed) return;
        pushSnapshot('Cycle variation', doc);
        setDoc(res.doc);
        if (res.articleAutoSwapped) {
          lastAutoSwapRef.current = { blockId, spanId };
        }
        setActiveTarget({
          blockId,
          spanId,
          scope: res.activeText.includes(' ') ? 'sentence' : 'word',
        });
        setAriaAnnouncement(
          `Selected variation ${res.index + 1} of ${res.total}: ${res.activeText}`
        );
      } else {
        const res = cycleBlockVariant(doc, blockId, direction);
        if (!res.changed) return;
        pushSnapshot('Cycle block variation', doc);
        setDoc(res.doc);
        setActiveTarget({ blockId, scope: 'paragraph' });
        setAriaAnnouncement(
          `Selected variation ${res.index + 1} of ${res.total}: ${res.activeText}`
        );
      }
    },
    [doc, preferences.smartArticles, pushSnapshot]
  );

  // Resolve current selection or saved context selection
  const resolveActiveSelection = useCallback(() => {
    const live = getSelectionInfoInEditor(canvasRef.current);
    if (live && (!live.isCollapsed || live.ghostSpanId || live.altSpanId)) {
      return live;
    }
    return lastSelectionRef.current;
  }, []);

  const handleManualAlternatives = useCallback(
    (explicitSel?: typeof lastSelectionRef.current) => {
      const sel = explicitSel ?? resolveActiveSelection();
      setRevisionMode(true);
      setLeftOpen(true);

      if (!sel) {
        setFocusAddSignal((n) => n + 1);
        return;
      }

      const block = doc.blocks.find((b) => b.id === sel.blockId);
      if (!block) return;

      if (block.type === 'heading') {
        setActiveTarget({ blockId: block.id, scope: 'paragraph' });
        setFocusAddSignal((n) => n + 1);
        return;
      }

      if (sel.altSpanId) {
        const span = block.segments.find(
          (s): s is AlternativeSpanSegment => s.type === 'alternative_span' && s.id === sel.altSpanId
        );
        setActiveTarget({
          blockId: block.id,
          spanId: sel.altSpanId,
          scope: span?.scope ?? 'word',
        });
        setFocusAddSignal((n) => n + 1);
        return;
      }

      if (sel.endOffset > sel.startOffset) {
        const scopeHint: 'word' | 'sentence' = /\s/.test(sel.selectedText.trim())
          ? 'sentence'
          : 'word';
        const wrapped = wrapRangeAsAlternativeSpan(
          doc,
          sel.blockId,
          sel.startOffset,
          sel.endOffset,
          scopeHint
        );
        if (wrapped.spanId) {
          if (wrapped.created) {
            pushSnapshot('Create variation span', doc);
            setDoc(wrapped.doc);
          }
          setActiveTarget({
            blockId: sel.blockId,
            spanId: wrapped.spanId,
            scope: scopeHint,
          });
          setFocusAddSignal((n) => n + 1);
        }
      } else {
        setActiveTarget({ blockId: sel.blockId, scope: 'paragraph' });
        setFocusAddSignal((n) => n + 1);
      }
    },
    [doc, pushSnapshot, resolveActiveSelection]
  );

  const handleAiAlternatives = useCallback(
    async (explicitSel?: typeof lastSelectionRef.current) => {
      if (isAiStreaming) return;
      const sel = explicitSel ?? resolveActiveSelection();

      let targetBlockId = activeTarget?.blockId ?? focusedBlockId ?? doc.blocks[0]?.id;
      let targetSpanId = activeTarget?.spanId;
      let targetScope: SidebarScope = activeTarget?.scope ?? 'word';
      let workingDoc = doc;
      let createdSpan = false;
      const preBatchDoc = cloneDocument(doc);

      if (sel && (sel.endOffset > sel.startOffset || sel.altSpanId)) {
        targetBlockId = sel.blockId;
        const blk = doc.blocks.find((b) => b.id === sel.blockId);
        if (blk?.type === 'heading') {
          targetSpanId = undefined;
          targetScope = 'paragraph';
        } else if (sel.altSpanId) {
          targetSpanId = sel.altSpanId;
          const span = blk?.type === 'paragraph'
            ? (blk.segments.find(
                (s) => s.type === 'alternative_span' && s.id === sel.altSpanId
              ) as AlternativeSpanSegment | undefined)
            : undefined;
          targetScope = span?.scope ?? 'word';
        } else if (sel.endOffset > sel.startOffset) {
          const scopeHint: 'word' | 'sentence' = /\s/.test(sel.selectedText.trim())
            ? 'sentence'
            : 'word';
          const wrapped = wrapRangeAsAlternativeSpan(
            doc,
            sel.blockId,
            sel.startOffset,
            sel.endOffset,
            scopeHint
          );
          if (wrapped.spanId) {
            workingDoc = wrapped.doc;
            targetSpanId = wrapped.spanId;
            targetScope = scopeHint;
            createdSpan = wrapped.created;
          }
        }
      }

      if (!targetBlockId) return;
      const targetBlock = workingDoc.blocks.find((b) => b.id === targetBlockId);
      if (!targetBlock) return;

      let selectedText = '';
      if (targetBlock.type === 'heading') {
        selectedText = targetBlock.variants[targetBlock.activeVariantIndex]?.text ?? '';
      } else if (targetSpanId) {
        const sp = targetBlock.segments.find(
          (s): s is AlternativeSpanSegment => s.type === 'alternative_span' && s.id === targetSpanId
        );
        selectedText = sp ? sp.variants[sp.activeVariantIndex]?.text ?? sp.variants[0]?.text ?? '' : '';
      } else {
        selectedText = getBlockActiveText(targetBlock, { includeGhosted: false });
      }

      if (!selectedText.trim()) return;

      setRevisionMode(true);
      setLeftOpen(true);
      setDoc(workingDoc);
      setActiveTarget({
        blockId: targetBlockId,
        spanId: targetSpanId,
        scope: targetScope,
      });

      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      setIsAiStreaming(true);

      try {
        const contextText = getBlockActiveText(targetBlock, { includeGhosted: false });
        const suggestions = await generateAiAlternatives(
          selectedText,
          contextText,
          targetScope,
          preferences,
          controller.signal
        );

        let latestDocSnapshot: LexDocument = workingDoc;
        let addedIds: string[] = [];

        setDoc((curr) => {
          const res = appendAiBatchToSpan(curr, targetBlockId, targetSpanId, suggestions);
          addedIds = res.addedVariantIds;
          latestDocSnapshot = res.doc;
          return res.doc;
        });

        // Push atomic single-step ai_batch undo entry
        if (addedIds.length > 0) {
          setUndoStack((prev) => [
            ...prev.slice(-99),
            {
              kind: 'ai_batch',
              label: 'AI alternatives batch',
              blockId: targetBlockId,
              spanId: targetSpanId ?? '__paragraph__',
              addedVariantIds: addedIds,
              createdSpan,
              previousDocument: preBatchDoc,
            },
          ]);
        } else if (latestDocSnapshot !== workingDoc) {
          pushSnapshot('AI alternatives', preBatchDoc);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          showToast('Could not generate AI alternatives');
        }
      } finally {
        setIsAiStreaming(false);
      }
    },
    [activeTarget, doc, focusedBlockId, isAiStreaming, preferences, pushSnapshot, resolveActiveSelection, showToast]
  );

  const handleToggleGhost = useCallback(
    (explicitSel?: typeof lastSelectionRef.current) => {
      const sel = explicitSel ?? resolveActiveSelection();
      if (!sel) return;

      if (sel.ghostSpanId) {
        pushSnapshot('Revive ghosted prose', doc);
        setDoc((prev) => reviveGhostedSpan(prev, sel.blockId, sel.ghostSpanId!));
        showToast('Revived ghosted text');
        return;
      }

      if (sel.endOffset > sel.startOffset) {
        const res = ghostRangeInBlock(doc, sel.blockId, sel.startOffset, sel.endOffset);
        if (res.ghostId) {
          pushSnapshot('Ghost prose', doc);
          setDoc(res.doc);
          window.getSelection()?.removeAllRanges();
        }
      }
    },
    [doc, pushSnapshot, resolveActiveSelection, showToast]
  );

  const handleStashOverflow = useCallback(
    (explicitSel?: typeof lastSelectionRef.current) => {
      const sel = explicitSel ?? resolveActiveSelection();
      if (!sel || sel.endOffset <= sel.startOffset) return;

      const res = stashRangeToOverflow(doc, sel.blockId, sel.startOffset, sel.endOffset, true);
      if (res.overflowId) {
        pushSnapshot('Stash in Overflow', doc);
        setDoc(res.doc);
        setRevisionMode(true);
        setRightOpen(true);
        window.getSelection()?.removeAllRanges();
        showToast('Stashed in Overflow');
      }
    },
    [doc, pushSnapshot, resolveActiveSelection, showToast]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setDoc((curr) => applyUndoEntry(last, curr));
    if (last.kind === 'ai_batch') {
      showToast('Removed AI alternatives batch');
    } else {
      showToast(`Undid: ${last.label}`);
    }
  }, [showToast, undoStack]);

  // Global keyboard shortcuts matrix
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const isFormInput =
        targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement;

      // Cmd/Ctrl + Z: Global Undo & Single-Step AI Batch Undo
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (!isFormInput && undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
          return;
        }
      }

      // Inline Markdown Formatting Shortcuts: Cmd/Ctrl + B (bold), I (italic), E or ` (code)
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !isFormInput && viewMode === 'editor') {
        const lower = e.key.toLowerCase();
        const mark =
          lower === 'b' ? 'bold' : lower === 'i' ? 'italic' : lower === 'e' || e.key === '`' ? 'code' : null;
        if (mark) {
          const sel = getSelectionInfoInEditor(canvasRef.current);
          if (sel && sel.endOffset > sel.startOffset) {
            e.preventDefault();
            pushSnapshot(`Toggle ${mark}`, doc);
            setDoc((prev) => toggleMarkOnRange(prev, sel.blockId, sel.startOffset, sel.endOffset, mark));
            return;
          }
        }
      }

      // Ctrl + Shift + R: Keyboard toggle for Revision Mode
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        toggleRevisionMode();
        return;
      }

      // Ctrl + Shift + A / I / G / O
      if (e.ctrlKey && e.shiftKey) {
        const key = e.key.toLowerCase();
        if (key === 'a') {
          e.preventDefault();
          handleManualAlternatives();
          return;
        }
        if (key === 'i') {
          e.preventDefault();
          void handleAiAlternatives();
          return;
        }
        if (key === 'g') {
          e.preventDefault();
          handleToggleGhost();
          return;
        }
        if (key === 'o') {
          e.preventDefault();
          handleStashOverflow();
          return;
        }
      }

      // Escape dismisses modals / menus
      if (e.key === 'Escape') {
        if (contextMenu) {
          e.preventDefault();
          setContextMenu(null);
        } else if (prefsOpen) {
          e.preventDefault();
          setPrefsOpen(false);
        }
        return;
      }

      // Hover-based ArrowUp / ArrowDown inline cycling even when canvas isn't focused
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !isFormInput &&
        !contextMenu &&
        !prefsOpen &&
        viewMode === 'editor' &&
        hoveredRef.current
      ) {
        // If focus is already inside contentEditable, BlockRow's onKeyDown handles it cleanly
        const activeInEditor =
          targetEl && canvasRef.current && canvasRef.current.contains(targetEl);
        if (!activeInEditor) {
          const { blockId, spanId } = hoveredRef.current;
          const blk = doc.blocks.find((b) => b.id === blockId);
          const canCycle =
            Boolean(spanId) ||
            (blk?.type === 'heading' && blk.variants.length > 1) ||
            (blk?.type === 'paragraph' && (blk.variants?.length ?? 0) > 1);
          if (canCycle) {
            e.preventDefault();
            handleCycleInline(blockId, spanId, e.key === 'ArrowDown' ? 1 : -1);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    contextMenu,
    doc.blocks,
    handleAiAlternatives,
    handleCycleInline,
    handleManualAlternatives,
    handleStashOverflow,
    handleToggleGhost,
    handleUndo,
    prefsOpen,
    toggleRevisionMode,
    undoStack.length,
    viewMode,
  ]);

  // Context Menu handlers
  const handleContextMenuBlock = useCallback(
    (e: React.MouseEvent, blockId: string) => {
      const sel = getSelectionInfoInEditor(canvasRef.current);
      if (sel && (!sel.isCollapsed || sel.ghostSpanId || sel.altSpanId)) {
        e.preventDefault();
        lastSelectionRef.current = sel;
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          blockId: sel.blockId,
          startOffset: sel.startOffset,
          endOffset: sel.endOffset,
          selectedText: sel.selectedText,
          ghostSpanId: sel.ghostSpanId,
          altSpanId: sel.altSpanId,
        });
        return;
      }

      // Allow right-clicking directly on an underlined span without dragging a selection
      const targetEl = e.target as HTMLElement | null;
      const spanEl = targetEl?.closest<HTMLElement>('[data-span-id]');
      if (spanEl?.dataset.spanId) {
        e.preventDefault();
        const spanId = spanEl.dataset.spanId;
        const blk = doc.blocks.find((b) => b.id === blockId);
        const span =
          blk?.type === 'paragraph'
            ? (blk.segments.find(
                (s) => s.type === 'alternative_span' && s.id === spanId
              ) as AlternativeSpanSegment | undefined)
            : undefined;
        const text = span?.variants[span.activeVariantIndex]?.text ?? '';
        const ctxSel = {
          blockId,
          startOffset: 0,
          endOffset: text.length,
          selectedText: text,
          altSpanId: spanId,
        };
        lastSelectionRef.current = ctxSel;
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          ...ctxSel,
        });
      }
    },
    [doc.blocks]
  );

  const handleContextMenuGhost = useCallback(
    (e: React.MouseEvent, blockId: string, ghostId: string) => {
      e.preventDefault();
      e.stopPropagation();
      const ctxSel = {
        blockId,
        startOffset: 0,
        endOffset: 0,
        selectedText: '',
        ghostSpanId: ghostId,
      };
      lastSelectionRef.current = ctxSel;
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        ...ctxSel,
      });
    },
    []
  );

  // Sidebar actions
  const handleSidebarSelectVariant = useCallback(
    (index: number) => {
      if (!activeTarget) return;
      pushSnapshot('Select variation', doc);
      const res = selectVariantIndex(
        doc,
        activeTarget.blockId,
        activeTarget.scope === 'paragraph' ? undefined : activeTarget.spanId,
        index,
        preferences.smartArticles
      );
      setDoc(res.doc);
      if (res.articleAutoSwapped && activeTarget.spanId) {
        lastAutoSwapRef.current = { blockId: activeTarget.blockId, spanId: activeTarget.spanId };
      }
    },
    [activeTarget, doc, preferences.smartArticles, pushSnapshot]
  );

  const handleSidebarAddVariant = useCallback(
    (text: string) => {
      const targetBlockId = activeTarget?.blockId ?? focusedBlockId ?? doc.blocks[0]?.id;
      if (!targetBlockId) return;
      const spanId =
        activeTarget?.scope === 'paragraph' ? undefined : activeTarget?.spanId;

      pushSnapshot('Add variation', doc);
      const res = addVariantToTarget(
        doc,
        targetBlockId,
        spanId,
        text,
        'human',
        true,
        preferences.smartArticles
      );
      setDoc(res.doc);
      if (res.articleAutoSwapped && spanId) {
        lastAutoSwapRef.current = { blockId: targetBlockId, spanId };
      }
    },
    [activeTarget, doc, focusedBlockId, preferences.smartArticles, pushSnapshot]
  );

  const handleSidebarDeleteVariant = useCallback(
    (variantId: string) => {
      if (!activeTarget) return;
      pushSnapshot('Remove variation', doc);
      const spanId = activeTarget.scope === 'paragraph' ? undefined : activeTarget.spanId;
      const nextDoc = removeVariantFromTarget(
        doc,
        activeTarget.blockId,
        spanId,
        variantId,
        preferences.smartArticles
      );
      setDoc(nextDoc);

      // If span auto-unwrapped (Rule 02), clear spanId from activeTarget
      if (spanId) {
        const blk = nextDoc.blocks.find((b) => b.id === activeTarget.blockId);
        const stillExists =
          blk?.type === 'paragraph' &&
          blk.segments.some((s) => s.type === 'alternative_span' && s.id === spanId);
        if (!stillExists) {
          setActiveTarget({ blockId: activeTarget.blockId, scope: 'word' });
        }
      }
    },
    [activeTarget, doc, preferences.smartArticles, pushSnapshot]
  );

  const handleSidebarRotate = useCallback(() => {
    if (!activeTarget) return;
    handleCycleInline(
      activeTarget.blockId,
      activeTarget.scope === 'paragraph' ? undefined : activeTarget.spanId,
      1
    );
  }, [activeTarget, handleCycleInline]);

  const handleSidebarClear = useCallback(() => {
    if (!activeTarget) return;
    pushSnapshot('Clear variations', doc);
    const spanId = activeTarget.scope === 'paragraph' ? undefined : activeTarget.spanId;
    setDoc((prev) =>
      clearTargetAlternatives(prev, activeTarget.blockId, spanId, preferences.smartArticles)
    );
    if (spanId) {
      setActiveTarget({ blockId: activeTarget.blockId, scope: activeTarget.scope });
    }
  }, [activeTarget, doc, preferences.smartArticles, pushSnapshot]);

  // Overflow drag-and-drop onto canvas
  const handleCanvasDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('application/x-lex-overflow') && !e.dataTransfer.types.includes('text/plain')) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const hit = resolveCaretAtPoint(canvasRef.current, e.clientX, e.clientY);
    if (hit) {
      setDropCaret({
        blockId: hit.blockId,
        offset: hit.offset,
        left: hit.rect.left,
        top: hit.rect.top,
        height: hit.rect.height,
      });
    }
  }, []);

  const handleCanvasDragLeave = useCallback(() => {
    setDropCaret(null);
  }, []);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      const payload =
        e.dataTransfer.getData('application/x-lex-overflow') ||
        e.dataTransfer.getData('text/plain');
      if (!payload) {
        setDropCaret(null);
        return;
      }
      e.preventDefault();
      const hit =
        resolveCaretAtPoint(canvasRef.current, e.clientX, e.clientY) ??
        (dropCaret ? { blockId: dropCaret.blockId, offset: dropCaret.offset } : null);
      setDropCaret(null);

      if (!hit) return;
      pushSnapshot('Insert from Overflow', doc);
      setDoc((prev) => insertTextAtOffset(prev, hit.blockId, hit.offset, payload));
      pendingCaretRef.current = { blockId: hit.blockId, offset: hit.offset + payload.length };
      showToast('Inserted from Overflow');
    },
    [doc, dropCaret, pushSnapshot, showToast]
  );

  const handleInsertOverflowAtCursor = useCallback(
    (content: string) => {
      const sel = getSelectionInfoInEditor(canvasRef.current);
      const targetBlockId = sel?.blockId ?? focusedBlockId ?? doc.blocks[doc.blocks.length - 1]?.id;
      if (!targetBlockId) return;
      const targetBlock = doc.blocks.find((b) => b.id === targetBlockId);
      const offset =
        sel?.startOffset ??
        (targetBlock ? getBlockActiveText(targetBlock, { includeGhosted: true }).length : 0);

      pushSnapshot('Insert from Overflow', doc);
      setDoc((prev) => insertTextAtOffset(prev, targetBlockId, offset, content));
      pendingCaretRef.current = { blockId: targetBlockId, offset: offset + content.length };
      showToast('Inserted at cursor');
    },
    [doc, focusedBlockId, pushSnapshot, showToast]
  );

  return (
    <div
      className="lex-shell"
      data-revision={revisionMode ? 'true' : 'false'}
      data-view={viewMode}
    >
      {/* Screen Reader Polite Live Region */}
      <div className="lex-sr-only" aria-live="polite" aria-atomic="true">
        {ariaAnnouncement}
      </div>

      {/* Top-Left Live Word/Char Trigger (Always Visible) */}
      <button
        type="button"
        className="lex-word-counter"
        data-revision={revisionMode ? 'true' : 'false'}
        onClick={toggleRevisionMode}
        title={revisionMode ? 'Hide revision chrome (Ctrl+Shift+R)' : 'Reveal revision mode (Ctrl+Shift+R)'}
        aria-pressed={revisionMode}
      >
        <span>
          {stats.words} {stats.words === 1 ? 'word' : 'words'} {stats.chars}{' '}
          {stats.chars === 1 ? 'char' : 'chars'}
        </span>
        <span className="lex-revision-dot" aria-hidden="true" />
      </button>

      {/* Top-Center Mode Pill (State B Only) */}
      <div
        className="lex-mode-pill lex-chrome-fade"
        role="group"
        aria-label="Workspace view mode"
      >
        <button
          type="button"
          className="lex-mode-pill-btn"
          data-active={viewMode === 'editor' ? 'true' : 'false'}
          onClick={() => setViewMode('editor')}
          title="Editor / Prose View"
          aria-label="Editor / Prose View"
        >
          <DocViewIcon />
        </button>
        <button
          type="button"
          className="lex-mode-pill-btn"
          data-active={viewMode === 'outline' ? 'true' : 'false'}
          onClick={() => setViewMode('outline')}
          title="Outline / Structure View"
          aria-label="Outline / Structure View"
        >
          <OutlineViewIcon />
        </button>
        <button
          type="button"
          className="lex-mode-pill-btn"
          data-active={viewMode === 'preview' ? 'true' : 'false'}
          onClick={() => setViewMode('preview')}
          title="Clean Reading Preview (hides ghosted spans & underlines)"
          aria-label="Clean Reading Preview"
        >
          <CleanPreviewIcon />
        </button>
      </div>

      {/* Top-Right Fullscreen Toggle (Always Visible) */}
      <button
        type="button"
        className="lex-fullscreen-btn"
        onClick={() => void toggleFullscreen()}
        title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
      >
        <FullscreenIcon active={isFullscreen} />
      </button>

      {/* Left Alternatives Sidebar (240px) */}
      <AlternativesSidebar
        open={revisionMode && leftOpen}
        doc={doc}
        target={activeTarget}
        isAiStreaming={isAiStreaming}
        focusAddSignal={focusAddSignal}
        onChangeScope={(scope) => {
          setActiveTarget((prev) => ({
            blockId: prev?.blockId ?? focusedBlockId ?? doc.blocks[0]?.id ?? 'blk_01',
            spanId: scope === 'paragraph' ? undefined : prev?.spanId,
            scope,
          }));
        }}
        onSelectTarget={(nextTarget) => setActiveTarget(nextTarget)}
        onSelectVariant={handleSidebarSelectVariant}
        onAddVariant={handleSidebarAddVariant}
        onDeleteVariant={handleSidebarDeleteVariant}
        onRotate={handleSidebarRotate}
        onClear={handleSidebarClear}
        onTriggerAi={() => void handleAiAlternatives()}
      />

      {/* Primary Centered Prose Canvas */}
      <EditorCanvas
        doc={doc}
        revisionMode={revisionMode}
        viewMode={viewMode}
        typewriterBuffer={preferences.typewriterBuffer}
        focusedBlockId={focusedBlockId}
        activeSpanId={activeTarget?.spanId}
        canvasRef={canvasRef}
        pendingCaretRef={pendingCaretRef}
        onUpdateBlockHeading={handleUpdateHeading}
        onUpdateBlockParagraph={handleUpdateParagraph}
        onSplitBlock={handleSplitBlock}
        onMergeWithPrevious={handleMergeWithPrevious}
        onCycleInline={handleCycleInline}
        onFocusBlock={(blockId) => {
          setFocusedBlockId(blockId);
          const sel = getSelectionInfoInEditor(canvasRef.current);
          if (sel) lastSelectionRef.current = sel;
        }}
        onHoverBlock={(blockId) => {
          if (blockId) {
            hoveredRef.current = { blockId, spanId: hoveredRef.current?.spanId };
          } else {
            hoveredRef.current = null;
          }
        }}
        onHoverSpan={(blockId, spanId) => {
          hoveredRef.current = spanId ? { blockId, spanId } : { blockId };
        }}
        onFocusSpan={(blockId, spanId) => {
          const blk = doc.blocks.find((b) => b.id === blockId);
          const sp =
            blk?.type === 'paragraph'
              ? (blk.segments.find(
                  (s) => s.type === 'alternative_span' && s.id === spanId
                ) as AlternativeSpanSegment | undefined)
              : undefined;
          setActiveTarget({
            blockId,
            spanId,
            scope: sp?.scope ?? 'word',
          });
        }}
        onFocusBlockTarget={(blockId, scope) => {
          setActiveTarget({ blockId, scope });
          setLeftOpen(true);
        }}
        onContextMenuBlock={handleContextMenuBlock}
        onContextMenuGhost={handleContextMenuGhost}
        onJumpToOutlineBlock={(blockId) => {
          setViewMode('editor');
          setFocusedBlockId(blockId);
          window.requestAnimationFrame(() => {
            setCaretAtBlockOffset(canvasRef.current, blockId, 0);
          });
        }}
        onCanvasDragOver={handleCanvasDragOver}
        onCanvasDragLeave={handleCanvasDragLeave}
        onCanvasDrop={handleCanvasDrop}
      />

      {/* Right Overflow Scratchpad Drawer (260px) */}
      <OverflowDrawer
        open={revisionMode && rightOpen}
        items={doc.overflow}
        onClose={() => setRightOpen(false)}
        onUpdateItem={(id, content) => {
          setDoc((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            overflow: prev.overflow.map((item) => (item.id === id ? { ...item, content } : item)),
          }));
        }}
        onDeleteItem={(id) => {
          pushSnapshot('Delete overflow note', doc);
          setDoc((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            overflow: prev.overflow.filter((item) => item.id !== id),
          }));
        }}
        onAddEmptyItem={() => {
          pushSnapshot('Add overflow note', doc);
          setDoc((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            overflow: [
              ...prev.overflow,
              { id: createId('ovf'), createdAt: new Date().toISOString(), content: '' },
            ],
          }));
        }}
        onInsertItemAtCursor={handleInsertOverflowAtCursor}
      />

      {/* Bottom-Left Utility Dock (State B Only) */}
      <div className="lex-utility-dock lex-chrome-fade">
        <button
          type="button"
          className="lex-dock-btn"
          data-active={leftOpen ? 'true' : 'false'}
          onClick={() => setLeftOpen((prev) => !prev)}
          title="Toggle Left Alternatives Sidebar"
          aria-label="Toggle Left Alternatives Sidebar"
          aria-pressed={leftOpen}
        >
          <LeftSidebarIcon />
        </button>
        <button
          type="button"
          className="lex-dock-btn"
          data-active={rightOpen ? 'true' : 'false'}
          onClick={() => setRightOpen((prev) => !prev)}
          title="Toggle Right Overflow Drawer"
          aria-label="Toggle Right Overflow Drawer"
          aria-pressed={rightOpen}
        >
          <RightDrawerIcon />
        </button>
        <button
          type="button"
          className="lex-dock-btn"
          data-active={prefsOpen ? 'true' : 'false'}
          onClick={() => setPrefsOpen(true)}
          title="Editor Preferences & Clean Export"
          aria-label="Editor Preferences & Clean Export"
        >
          <SettingsGearIcon />
        </button>
      </div>

      {/* Bottom-Center LEX Brand Pill (State B Only) */}
      <button
        type="button"
        className="lex-brand-badge lex-chrome-fade"
        onClick={() => setPrefsOpen(true)}
        title="LEX v1.0 — Preferences, Export & Keyboard Shortcuts"
      >
        LEX
      </button>

      {/* Bottom-Right Session Timestamp (State B Only) */}
      <div className="lex-timestamp lex-chrome-fade" aria-label="Session timestamp">
        {timestamp}
      </div>

      {/* Floating 268px Context Menu */}
      <FloatingContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onManualAlternatives={() => {
          if (contextMenu) handleManualAlternatives(contextMenu);
        }}
        onAiAlternatives={() => {
          if (contextMenu) void handleAiAlternatives(contextMenu);
        }}
        onToggleGhost={() => {
          if (contextMenu) handleToggleGhost(contextMenu);
        }}
        onStashOverflow={() => {
          if (contextMenu) handleStashOverflow(contextMenu);
        }}
      />

      {/* Amber Drag-and-Drop Caret Indicator */}
      {dropCaret && (
        <div
          className="lex-drop-caret"
          style={{
            left: dropCaret.left,
            top: dropCaret.top,
            height: dropCaret.height,
          }}
        />
      )}

      {/* Subtle Transient Toast */}
      {statusToast && <div className="lex-status-toast">{statusToast}</div>}

      {/* Preferences & Export Modal */}
      <PreferencesModal
        open={prefsOpen}
        preferences={preferences}
        doc={doc}
        onClose={() => setPrefsOpen(false)}
        onUpdatePreferences={(patch) => setPreferences((prev) => ({ ...prev, ...patch }))}
        onResetSample={() => {
          pushSnapshot('Restore sample essay', doc);
          const sample = createSampleDocument();
          setDoc(sample);
          setActiveTarget({ blockId: 'blk_02', spanId: 'span_tension', scope: 'word' });
          showToast('Restored sample essay');
        }}
        onNewBlank={() => {
          pushSnapshot('New blank draft', doc);
          const blank = createBlankDocument();
          setDoc(blank);
          setActiveTarget({ blockId: 'blk_01', scope: 'paragraph' });
          showToast('Created blank draft');
        }}
        onImportDocument={(imported) => {
          pushSnapshot('Import AST', doc);
          setDoc(imported);
        }}
        onNotify={showToast}
      />
    </div>
  );
};

export default App;
