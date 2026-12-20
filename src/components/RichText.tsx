function inline(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(^|\s)\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

/** Small markdown renderer: bold, italics, code, bullets and line breaks. */
export function RichText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="rich">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="rich-gap" />;
        const heading = line.match(/^#{1,4}\s+(.*)$/);
        if (heading) {
          return <p key={i} className="rich-h" dangerouslySetInnerHTML={{ __html: inline(heading[1]) }} />;
        }
        if (/^\s*[-•*]\s+/.test(line)) {
          const content = line.replace(/^\s*[-•*]\s+/, '');
          return (
            <div key={i} className="rich-li">
              <span className="rich-dot">•</span>
              <span dangerouslySetInnerHTML={{ __html: inline(content) }} />
            </div>
          );
        }
        return <p key={i} dangerouslySetInnerHTML={{ __html: inline(line) }} />;
      })}
    </div>
  );
}
