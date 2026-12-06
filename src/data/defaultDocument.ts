import type { LexDocument, LexPreferences } from '../types/document';

export const DEFAULT_PREFERENCES: LexPreferences = {
  fontSize: 15,
  measureWidth: 660,
  typewriterBuffer: true,
  smartArticles: true,
  aiEndpointUrl: '',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini',
};

export function createSampleDocument(): LexDocument {
  return {
    documentId: 'doc_01J9X8LEX001',
    updatedAt: '2026-04-06T18:56:00Z',
    blocks: [
      {
        id: 'blk_01',
        type: 'heading',
        activeVariantIndex: 0,
        variants: [
          {
            id: 'v1',
            text: 'The Obvious, the Easy, and the Possible',
            source: 'human',
          },
          {
            id: 'v2',
            text: 'The Three Possibilities',
            source: 'human',
          },
          {
            id: 'v3',
            text: 'The Clear, the Easy, the Achievable',
            source: 'human',
          },
        ],
      },
      {
        id: 'blk_02',
        type: 'paragraph',
        segments: [
          { type: 'text', text: 'Much of the ' },
          {
            type: 'alternative_span',
            id: 'span_tension',
            scope: 'word',
            articleLock: false,
            activeVariantIndex: 0,
            variants: [
              { id: 'w1', text: 'tension', source: 'human' },
              { id: 'w2', text: 'pressure', source: 'human' },
              { id: 'w3', text: 'uncertainty', source: 'human' },
              { id: 'w4', text: 'difficulty', source: 'human' },
              { id: 'w5', text: 'struggle', source: 'human' },
              { id: 'w6', text: 'trade-offs', source: 'ai' },
            ],
          },
          {
            type: 'text',
            text: ' in product development and interface design comes from trying to balance the obvious, the easy, and the possible. Figuring out which things go in which position is critical to fully understanding how to make something useful.',
          },
        ],
      },
      {
        id: 'blk_03',
        type: 'paragraph',
        segments: [
          {
            type: 'text',
            text: "Shouldn't everything be obvious? Unless you're making a product that just does one thing — like a ",
          },
          {
            type: 'alternative_span',
            id: 'span_paperclip',
            scope: 'word',
            articleLock: false,
            activeVariantIndex: 0,
            variants: [
              { id: 'p1', text: 'paperclip', source: 'human' },
              { id: 'p2', text: 'thumbtack', source: 'human' },
              { id: 'p3', text: 'eraser', source: 'human' },
              { id: 'p4', text: 'hour', source: 'human' },
              { id: 'p5', text: 'user', source: 'human' },
            ],
          },
          {
            type: 'text',
            text: ", for example — everything won't be obvious. You have to make tough ",
          },
          {
            type: 'alternative_span',
            id: 'span_calls',
            scope: 'word',
            articleLock: false,
            activeVariantIndex: 0,
            variants: [
              { id: 'c1', text: 'calls', source: 'human' },
              { id: 'c2', text: 'decisions', source: 'human' },
            ],
          },
          {
            type: 'text',
            text: ' about what needs to be obvious, what should be easy, and what should be possible.',
          },
        ],
      },
      {
        id: 'blk_04',
        type: 'paragraph',
        activeVariantIndex: 0,
        variants: [
          {
            id: 'pv1',
            source: 'human',
            text: "This isn't the same as prioritizing things. High, medium, low priority doesn't tell you enough about the problem. \"What needs to be obvious?\" is a better question to ask than \"What's high priority?\" Further, priority doesn't tell you anything about cost. And the first thing to internalize is that everything has a cost.",
          },
          {
            id: 'pv2',
            source: 'human',
            text: "Making something obvious has a cost. You can't make everything obvious because you have limited resources. I'm not talking money — although that may be part of it too. I'm primarily talking screen real estate, attention span, comprehension, etc.",
          },
          {
            id: 'pv3',
            source: 'human',
            text: 'Making something obvious is expensive because it often means you have to make a whole bunch of other things less obvious. Obvious dominates and only one thing can truly dominate at a time.',
          },
        ],
        segments: [
          {
            type: 'text',
            text: "This isn't the same as prioritizing things. High, medium, low priority doesn't tell you enough about the problem. \"What needs to be obvious?\" is a better question to ask than \"What's high priority?\" Further, priority doesn't tell you anything about cost. And the first thing to internalize is that everything has a cost.",
          },
        ],
      },
      {
        id: 'blk_05',
        type: 'paragraph',
        segments: [
          {
            type: 'text',
            text: "Beyond obvious, you'll find easy — features users expect without friction.",
          },
          {
            type: 'ghosted_span',
            id: 'ghost_demo',
            text: ' The things that should be easy are the things that people do frequently, but not always.',
          },
          {
            type: 'text',
            text: ' And finally, there are the things that are possible. They need to be possible, just not front and center.',
          },
        ],
      },
    ],
    overflow: [
      {
        id: 'ovf_01',
        createdAt: '2026-04-06T18:40:12Z',
        content:
          'Possible is usually the trickiest category because anything is technically possible given infinite time, and the realistic list of things that should be possible will often be significantly larger than the list of things that should be obvious or easy.',
      },
      {
        id: 'ovf_02',
        createdAt: '2026-04-06T18:45:00Z',
        content: 'https://world.hey.com/jason/the-obvious-the-easy-and-the-possible-2b11a2fb',
      },
    ],
  };
}

export function createBlankDocument(): LexDocument {
  return {
    documentId: `doc_${Date.now().toString(36)}`,
    updatedAt: new Date().toISOString(),
    blocks: [
      {
        id: 'blk_01',
        type: 'heading',
        activeVariantIndex: 0,
        variants: [{ id: 'v1', text: 'Untitled Draft', source: 'human' }],
      },
      {
        id: 'blk_02',
        type: 'paragraph',
        segments: [{ type: 'text', text: 'Start writing here...' }],
      },
    ],
    overflow: [],
  };
}
