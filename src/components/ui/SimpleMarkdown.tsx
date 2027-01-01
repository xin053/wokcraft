import type { ReactNode } from 'react';

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900 dark:text-stone-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export interface SimpleMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Lightweight, XSS-safe React Markdown renderer for structured culinary principle cards
 * (supports headings, bullet lists, numbered lists, and bold emphasis without raw HTML).
 */
export function SimpleMarkdown({ content, className = '' }: SimpleMarkdownProps) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={keyPrefix} className="list-disc space-y-1.5 pl-5">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-${idx}`);
      return;
    }
    if (line.startsWith('### ') || line.startsWith('## ')) {
      flushList(`list-${idx}`);
      const headingText = line.replace(/^#{2,3}\s+/, '');
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="pt-1 text-sm font-bold text-stone-900 dark:text-stone-100"
        >
          {renderInlineBold(headingText)}
        </h4>,
      );
      return;
    }
    if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^([-*]|\d+\.)\s+/, ''));
      return;
    }
    flushList(`list-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineBold(line)}
      </p>,
    );
  });

  flushList('list-end');

  return <div className={`space-y-2 ${className}`}>{blocks}</div>;
}
