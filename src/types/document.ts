export type VariantSource = 'human' | 'ai';
export type InlineMark = 'bold' | 'italic' | 'code';

export interface Variant {
  id: string;
  text: string;
  source: VariantSource;
}

export interface TextSegment {
  type: 'text';
  text: string;
  marks?: InlineMark[];
}

export interface AlternativeSpanSegment {
  type: 'alternative_span';
  id: string;
  scope: 'word' | 'sentence';
  articleLock: boolean;
  activeVariantIndex: number;
  variants: Variant[];
  marks?: InlineMark[];
}

export interface GhostedSpanSegment {
  type: 'ghosted_span';
  id: string;
  text: string;
  /**
   * Composable support: if a ghosted range contained one or more
   * alternative_span segments, preserve them losslessly until Revive.
   */
  segments?: Array<TextSegment | AlternativeSpanSegment>;
}

export type Segment = TextSegment | AlternativeSpanSegment | GhostedSpanSegment;

export interface HeadingBlock {
  id: string;
  type: 'heading';
  level?: 1 | 2 | 3;
  activeVariantIndex: number;
  variants: Variant[];
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  blockStyle?: 'paragraph' | 'bullet' | 'quote';
  segments: Segment[];
  /**
   * Optional paragraph-level variations. When variants.length > 1,
   * a 2px vertical bar renders 14px to the left of the paragraph.
   */
  activeVariantIndex?: number;
  variants?: Array<{
    id: string;
    text: string;
    source: VariantSource;
    segments?: Segment[];
  }>;
}

export type Block = HeadingBlock | ParagraphBlock;

export interface OverflowItem {
  id: string;
  createdAt: string;
  content: string;
}

export interface LexDocument {
  documentId: string;
  updatedAt: string;
  blocks: Block[];
  overflow: OverflowItem[];
}

export type ViewMode = 'editor' | 'outline' | 'preview';
export type SidebarScope = 'word' | 'sentence' | 'paragraph';

export interface ActiveTarget {
  blockId: string;
  spanId?: string;
  scope: SidebarScope;
}

export interface LexPreferences {
  fontSize: number;
  measureWidth: number;
  typewriterBuffer: boolean;
  smartArticles: boolean;
  aiEndpointUrl: string;
  aiApiKey: string;
  aiModel: string;
}

export type UndoEntry =
  | {
      kind: 'snapshot';
      label: string;
      document: LexDocument;
    }
  | {
      kind: 'ai_batch';
      label: string;
      blockId: string;
      spanId: string;
      addedVariantIds: string[];
      createdSpan: boolean;
      previousDocument: LexDocument;
    };
