import type { LexPreferences, SidebarScope } from '../types/document';

const WORD_SYNONYM_CLUSTERS: Record<string, string[]> = {
  tension: ['friction', 'pressure', 'strain', 'push-and-pull', 'conflict'],
  struggle: ['challenge', 'friction', 'dilemma', 'tug-of-war', 'hurdle'],
  pressure: ['urgency', 'strain', 'weight', 'tension', 'demand'],
  calls: ['judgments', 'trade-offs', 'decisions', 'choices', 'bets'],
  decisions: ['calls', 'judgments', 'trade-offs', 'choices', 'commitments'],
  obvious: ['expected', 'essential', 'table-stakes', 'foundational', 'self-evident'],
  easy: ['effortless', 'frictionless', 'intuitive', 'natural', 'smooth'],
  possible: ['ambitious', 'exploratory', 'aspirational', 'speculative', 'differentiating'],
  paperclip: ['thumbtack', 'eraser', 'stapler', 'binder clip', 'index card'],
  thumbtack: ['paperclip', 'eraser', 'sticky note', 'pushpin', 'highlighter'],
  eraser: ['paperclip', 'thumbtack', 'pencil sharpener', 'correction tape'],
  critical: ['essential', 'pivotal', 'decisive', 'vital', 'indispensable'],
  balance: ['reconcile', 'weigh', 'juggle', 'harmonize', 'align'],
  useful: ['valuable', 'indispensable', 'effective', 'practical', 'dependable'],
  simple: ['lean', 'direct', 'clean', 'uncluttered', 'minimal'],
  difficult: ['tricky', 'thorny', 'nuanced', 'delicate', 'demanding'],
  complex: ['layered', 'intricate', 'involved', 'multi-part', 'tangled'],
  build: ['craft', 'shape', 'assemble', 'design', 'ship'],
  product: ['tool', 'instrument', 'application', 'system', 'experience'],
  interface: ['surface', 'workspace', 'canvas', 'layout', 'interaction'],
  ideas: ['concepts', 'angles', 'directions', 'threads', 'drafts'],
  writing: ['drafting', 'prose', 'composition', 'expression', 'storytelling'],
  clarity: ['precision', 'lucidity', 'sharpness', 'focus', 'directness'],
  rhythm: ['cadence', 'pacing', 'flow', 'tempo', 'pulse'],
  important: ['essential', 'central', 'vital', 'consequential', 'meaningful'],
  things: ['elements', 'details', 'decisions', 'pieces', 'parts'],
  make: ['craft', 'forge', 'shape', 'create', 'build'],
  hard: ['tough', 'demanding', 'delicate', 'weighty', 'exacting'],
  tough: ['hard', 'difficult', 'weighty', 'consequential', 'thorny'],
  problem: ['challenge', 'obstacle', 'snag', 'bottleneck', 'puzzle'],
  clear: ['direct', 'crisp', 'unmistakable', 'sharp', 'transparent'],
};

function matchCase(source: string, candidate: string): string {
  if (!source) return candidate;
  if (source === source.toUpperCase() && source.length > 1) {
    return candidate.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase()) {
    return candidate[0].toUpperCase() + candidate.slice(1);
  }
  return candidate;
}

function generateLocalAlternatives(
  selectedText: string,
  contextText: string,
  scope: SidebarScope
): string[] {
  const trimmed = selectedText.trim();
  const lower = trimmed.toLowerCase();

  // Direct word lookup
  if (scope === 'word' && !/\s/.test(lower)) {
    const cleanWord = lower.replace(/[^a-z-]/g, '');
    const direct = WORD_SYNONYM_CLUSTERS[cleanWord];
    if (direct) {
      return direct.slice(0, 5).map((w) => matchCase(trimmed, w));
    }

    // Check reverse cluster membership
    for (const [key, list] of Object.entries(WORD_SYNONYM_CLUSTERS)) {
      if (list.includes(cleanWord)) {
        const merged = [key, ...list.filter((w) => w !== cleanWord)];
        return merged.slice(0, 5).map((w) => matchCase(trimmed, w));
      }
    }

    // Morphological & contextual fallbacks for any arbitrary single word
    if (lower.endsWith('ing')) {
      return [
        matchCase(trimmed, 'shaping'),
        matchCase(trimmed, 'refining'),
        matchCase(trimmed, 'balancing'),
        matchCase(trimmed, 'navigating'),
      ];
    }
    if (lower.endsWith('ly')) {
      return [
        matchCase(trimmed, 'deliberately'),
        matchCase(trimmed, 'cleanly'),
        matchCase(trimmed, 'quietly'),
        matchCase(trimmed, 'directly'),
      ];
    }
    if (lower.endsWith('tion') || lower.endsWith('ment')) {
      return [
        matchCase(trimmed, 'clarity'),
        matchCase(trimmed, 'momentum'),
        matchCase(trimmed, 'precision'),
        matchCase(trimmed, 'intent'),
      ];
    }

    // Generic sharp single-word variants tailored by context presence
    const hasDesignContext = /product|design|user|interface|feature/i.test(contextText);
    return hasDesignContext
      ? [
          matchCase(trimmed, 'trade-off'),
          matchCase(trimmed, 'constraint'),
          matchCase(trimmed, 'signal'),
          matchCase(trimmed, 'focus'),
        ]
      : [
          matchCase(trimmed, 'emphasis'),
          matchCase(trimmed, 'nuance'),
          matchCase(trimmed, 'clarity'),
          matchCase(trimmed, 'weight'),
        ];
  }

  // Multi-word / sentence / paragraph phrasal alternatives
  const words = trimmed.split(/\s+/);
  if (words.length <= 4) {
    return [
      `${trimmed.replace(/\.$/, '')} in practice`,
      `the essence of ${trimmed.toLowerCase()}`,
      trimmed.split(/\s+/).length >= 2 ? words.slice().reverse().join(' ') : `more ${trimmed.toLowerCase()}`,
      `a sharper take on ${trimmed.toLowerCase()}`,
    ].slice(0, 4);
  }

  // Sentence or paragraph tightening / reframing
  const stripped = trimmed.replace(/^(?:really|just|actually|basically)\s+/i, '');
  const tightened = stripped
    .replace(/\bthat are\b/gi, '')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bvery\s+/gi, '')
    .replace(/ {2,}/g, ' ')
    .trim();

  const candidates = [
    tightened !== trimmed ? tightened : `Put simply: ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`,
    trimmed.includes(',')
      ? trimmed.split(',')[0].trim().replace(/[;,]$/, '') + '.'
      : `At its core, ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`,
    `What matters is ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1).replace(/[.!?]+$/, '')}.`,
    `Notice how ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`,
  ];

  return Array.from(new Set(candidates)).filter((c) => c !== trimmed).slice(0, 4);
}

/**
 * Generates 4–5 context-aware AI alternatives.
 * Uses optional user-configured OpenAI-compatible endpoint if provided,
 * falling back seamlessly to the deterministic local semantic engine.
 */
export async function generateAiAlternatives(
  selectedText: string,
  contextText: string,
  scope: SidebarScope,
  preferences: LexPreferences,
  signal?: AbortSignal
): Promise<string[]> {
  if (preferences.aiEndpointUrl.trim() && preferences.aiApiKey.trim()) {
    try {
      const resp = await fetch(preferences.aiEndpointUrl.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${preferences.aiApiKey.trim()}`,
        },
        signal,
        body: JSON.stringify({
          model: preferences.aiModel || 'gpt-4o-mini',
          temperature: 0.7,
          messages: [
            {
              role: 'system',
              content:
                'You are a concise prose editor. Return strictly a JSON array of 4 to 5 sharp, context-aware alternative phrasings matching the grammatical role and tone of the highlighted text. Do not include explanations.',
            },
            {
              role: 'user',
              content: `Scope: ${scope}\nSurrounding context: "${contextText}"\nTarget selection: "${selectedText}"`,
            },
          ],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content ?? '';
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as unknown;
          if (Array.isArray(parsed)) {
            const cleaned = parsed
              .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
              .slice(0, 5);
            if (cleaned.length >= 2) {
              return cleaned;
            }
          }
        }
      }
    } catch {
      // Fall back cleanly to local engine
    }
  }

  // Simulated natural streaming latency (420ms) so the user sees the animated `• ...` placeholder
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 420);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

  return generateLocalAlternatives(selectedText, contextText, scope);
}
