import React, { useRef, useState } from 'react';
import type { LexDocument, LexPreferences } from '../types/document';
import { exportCleanMarkdown, exportCleanPlainText } from '../utils/documentAst';

interface PreferencesModalProps {
  open: boolean;
  preferences: LexPreferences;
  doc: LexDocument;
  onClose: () => void;
  onUpdatePreferences: (patch: Partial<LexPreferences>) => void;
  onResetSample: () => void;
  onNewBlank: () => void;
  onImportDocument: (doc: LexDocument) => void;
  onNotify: (msg: string) => void;
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  preferences,
  doc,
  onClose,
  onUpdatePreferences,
  onResetSample,
  onNewBlank,
  onImportDocument,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);

  if (!open) return null;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied ${label}`);
    } catch {
      onNotify(`Unable to access clipboard`);
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${filename}`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as LexDocument;
      if (!parsed || !Array.isArray(parsed.blocks) || !Array.isArray(parsed.overflow)) {
        setImportError('Invalid Lex AST JSON schema.');
        return;
      }
      setImportError(null);
      onImportDocument(parsed);
      onNotify('Imported Lex JSON AST');
      onClose();
    } catch {
      setImportError('Could not parse JSON file.');
    }
  };

  return (
    <div
      className="lex-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Lex Preferences and Export"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lex-modal">
        <div className="lex-modal-head">
          <span className="lex-modal-title">LEX Preferences &amp; Portable Document</span>
          <button
            type="button"
            className="lex-overflow-close"
            onClick={onClose}
            aria-label="Close preferences"
          >
            ×
          </button>
        </div>

        <div className="lex-modal-section">
          <div className="lex-modal-label">Typography &amp; Measure</div>
          <label className="lex-pref-row">
            <span>Body font size ({preferences.fontSize}px)</span>
            <input
              type="range"
              min={13}
              max={18}
              step={1}
              value={preferences.fontSize}
              onChange={(e) => onUpdatePreferences({ fontSize: Number(e.target.value) })}
            />
          </label>
          <label className="lex-pref-row">
            <span>Line measure ({preferences.measureWidth}px)</span>
            <input
              type="range"
              min={640}
              max={680}
              step={10}
              value={preferences.measureWidth}
              onChange={(e) => onUpdatePreferences({ measureWidth: Number(e.target.value) })}
            />
          </label>
          <label className="lex-pref-row">
            <span>Bottom typewriter buffer (160px)</span>
            <input
              type="checkbox"
              checked={preferences.typewriterBuffer}
              onChange={(e) => onUpdatePreferences({ typewriterBuffer: e.target.checked })}
            />
          </label>
          <label className="lex-pref-row">
            <span>Smart phonetic a / an agreement</span>
            <input
              type="checkbox"
              checked={preferences.smartArticles}
              onChange={(e) => onUpdatePreferences({ smartArticles: e.target.checked })}
            />
          </label>
        </div>

        <div className="lex-modal-section">
          <div className="lex-modal-label">Clean Export &amp; Portable AST</div>
          <div className="lex-btn-row">
            <button
              type="button"
              className="lex-action-btn lex-action-btn-amber"
              onClick={() => copyText(exportCleanMarkdown(doc), 'Clean Markdown')}
            >
              Copy Clean Markdown
            </button>
            <button
              type="button"
              className="lex-action-btn"
              onClick={() =>
                downloadFile(exportCleanMarkdown(doc), 'lex-draft.md', 'text/markdown;charset=utf-8')
              }
            >
              Download .md
            </button>
            <button
              type="button"
              className="lex-action-btn"
              onClick={() => copyText(exportCleanPlainText(doc), 'Clean Plaintext')}
            >
              Copy Plaintext
            </button>
            <button
              type="button"
              className="lex-action-btn"
              onClick={() =>
                downloadFile(
                  JSON.stringify(doc, null, 2),
                  `${doc.documentId || 'lex-document'}.lex.json`,
                  'application/json'
                )
              }
            >
              Export AST (.json)
            </button>
            <button
              type="button"
              className="lex-action-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Import AST (.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>
          {importError && (
            <div style={{ fontSize: 11.5, color: '#F87171' }}>{importError}</div>
          )}
        </div>

        <div className="lex-modal-section">
          <div className="lex-modal-label">Document Workspace</div>
          <div className="lex-btn-row">
            <button
              type="button"
              className="lex-action-btn"
              onClick={() => {
                onResetSample();
                onClose();
              }}
            >
              Restore Sample Essay
            </button>
            <button
              type="button"
              className="lex-action-btn"
              onClick={() => {
                onNewBlank();
                onClose();
              }}
            >
              New Blank Draft
            </button>
          </div>
        </div>

        <div className="lex-modal-section">
          <div className="lex-modal-label">Optional Live AI Endpoint (Local Engine Active by Default)</div>
          <input
            type="url"
            className="lex-input-field"
            placeholder="OpenAI-compatible endpoint URL (optional)"
            value={preferences.aiEndpointUrl}
            onChange={(e) => onUpdatePreferences({ aiEndpointUrl: e.target.value })}
          />
          <input
            type="password"
            className="lex-input-field"
            placeholder="API Key (stored locally in browser)"
            value={preferences.aiApiKey}
            onChange={(e) => onUpdatePreferences({ aiApiKey: e.target.value })}
          />
        </div>

        <div className="lex-modal-section">
          <div className="lex-modal-label">Keyboard &amp; Markdown Matrix</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <div><code>↑ / ↓</code> — Cycle inline / hovered / focused variations</div>
            <div><code>Ctrl+Shift+A</code> — Open manual Alternatives sidebar</div>
            <div><code>Ctrl+Shift+I</code> — Generate AI alternatives (bot provenance)</div>
            <div><code>Ctrl+Shift+G</code> — Ghost selection (11% dim) / Revive</div>
            <div><code>Ctrl+Shift+O</code> — Stash selection into Overflow drawer</div>
            <div><code>Cmd/Ctrl+Z</code> — Global undo &amp; single-step AI batch undo</div>
            <div><code>Ctrl+Shift+R</code> — Toggle Revision Mode chrome</div>
            <div><code>Cmd/Ctrl+B / I / E</code> — Bold, italic, inline code on selection</div>
            <div><code># / ## / ### / - / &gt;</code> — Block heading, bullet, quote prefixes</div>
            <div><code>**bold** / *italic* / `code`</code> — Inline Markdown auto-formatting</div>
            <div><code>Esc</code> — Dismiss menu / modal / sidebar input</div>
          </div>
        </div>
      </div>
    </div>
  );
};
