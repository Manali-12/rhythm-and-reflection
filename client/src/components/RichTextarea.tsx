import { useRef, useState } from 'react';

type SharedProps = {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
};

type Props = SharedProps & {
  /** Multi-line (default) or single-line input mode. */
  singleLine?: boolean;
  className?: string;
  rows?: number;
  id?: string;
  /** Fired when Enter is pressed (single-line mode only; textareas keep newlines). */
  onEnter?: () => void;
};

const SWATCHES = ['#e11d48', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#9333ea', '#7c3aed'];

/**
 * Text field (input or textarea) with a markdown formatting toolbar:
 * **bold**, *italic*, [link](https://…), {{#RRGGBB|colour}}.
 * Values stay plain text — render with `renderRich()` wherever they're displayed.
 */
export function RichTextarea({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
  singleLine,
  className,
  rows = 3,
  id,
  onEnter,
}: Props) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const [swatchesOpen, setSwatchesOpen] = useState(false);

  /** Wrap the current selection (or placeholder text) in `open`…`close`. */
  const wrap = (open: string, close: string, placeholderText: string) => {
    const ta = ref.current;
    if (!ta || disabled) return;
    const { selectionStart: s, selectionEnd: e } = ta;
    const selected = value.slice(s, e);
    const inner = selected || placeholderText;
    const next = value.slice(0, s) + open + inner + close + value.slice(e);
    onChange(next);
    const innerStart = s + open.length;
    requestAnimationFrame(() => {
      ta.focus();
      // Select the inserted text so typing replaces it (or keeps extending the selection).
      ta.setSelectionRange(innerStart, innerStart + inner.length);
    });
    setSwatchesOpen(false);
  };

  const wrapLink = () => {
    const ta = ref.current;
    if (!ta || disabled) return;
    const { selectionStart: s, selectionEnd: e } = ta;
    const selected = value.slice(s, e) || 'link text';
    const url = 'https://';
    const next = value.slice(0, s) + `[${selected}](${url})` + value.slice(e);
    onChange(next);
    const urlStart = s + selected.length + 3; // `[` + selected + `](`
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(urlStart, urlStart + url.length);
    });
    setSwatchesOpen(false);
  };

  const wrapColour = (hex: string) => {
    wrap(`{{#${hex}|`, '}}', 'coloured text');
  };

  const field = singleLine ? (
    <input
      ref={ref as React.RefObject<HTMLInputElement>}
      type="text"
      id={id}
      className={className}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  ) : (
    <textarea
      ref={ref as React.RefObject<HTMLTextAreaElement>}
      id={id}
      className={className}
      rows={rows}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );

  const btn = (label: React.ReactNode, title: string, onClick: () => void, active = false) => (
    <button
      type="button"
      className={`rich-btn ${active ? 'active' : ''}`}
      title={title}
      aria-label={title}
      // Keep the caret/selection in the field when the button is clicked.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );

  return (
    <div className="rich-field">
      <div className="rich-bar" role="toolbar" aria-label="Text formatting">
        {btn(<strong>B</strong>, 'Bold', () => wrap('**', '**', 'bold text'))}
        {btn(<em>I</em>, 'Italic', () => wrap('*', '*', 'italic text'))}
        {btn(<span>🔗</span>, 'Add link', wrapLink)}
        {btn(
          <span>🎨</span>,
          'Change text colour',
          () => setSwatchesOpen((v) => !v),
          swatchesOpen,
        )}
        {swatchesOpen && (
          <span className="rich-swatches" role="listbox" aria-label="Colours">
            {SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className="rich-swatch"
                style={{ background: hex }}
                aria-label={`Colour ${hex}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => wrapColour(hex)}
              />
            ))}
          </span>
        )}
      </div>
      {field}
    </div>
  );
}
