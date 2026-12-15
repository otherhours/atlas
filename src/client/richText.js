// Keep parsing work and the number of generated elements bounded. Oversized input
// is still displayed as text, rather than silently discarded.
const MAX_INPUT = 100_000;
const MAX_LINES = 5_000;
const MAX_INLINE = 4_000;
const INLINE = /`([^`\n]{1,256})`|\*\*([^*\n]{1,256})\*\*|\*([^*\n]{1,256})\*|\[([^\]\n]{1,256})\]\(([^\s()]{1,2048})\)/g;

export function safeRichTextHref(value) {
  if (/^\/pages\/[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value)) return value;
  if (!/^https:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? value : null;
  } catch {
    return null;
  }
}

export function parseInline(text) {
  if (text.length > MAX_INLINE) return [{ type: 'text', text }];
  const result = [];
  let position = 0;
  INLINE.lastIndex = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index;
    if (index > position) result.push({ type: 'text', text: text.slice(position, index) });
    const href = match[5] && safeRichTextHref(match[5]);
    if (match[5] && (!href || (index > 0 && text[index - 1] === '!'))) {
      result.push({ type: 'text', text: match[0] });
    } else if (match[1]) result.push({ type: 'code', text: match[1] });
    else if (match[2]) result.push({ type: 'strong', text: match[2] });
    else if (match[3]) result.push({ type: 'em', text: match[3] });
    else result.push({ type: 'link', text: match[4], href });
    position = index + match[0].length;
  }
  if (position < text.length) result.push({ type: 'text', text: text.slice(position) });
  return result;
}

export function parseRichText(value) {
  const text = typeof value === 'string' ? value : '';
  if (!text) return [];
  if (text.length > MAX_INPUT) return [{ type: 'paragraph', content: [{ type: 'text', text }] }];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > MAX_LINES) return [{ type: 'paragraph', content: [{ type: 'text', text }] }];
  const blocks = [];
  let paragraph = [];
  let contiguous = false;
  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', content: parseInline(paragraph.join('\n')) });
    paragraph = [];
  };
  for (const line of lines) {
    if (!line.trim()) { flush(); contiguous = false; continue; }
    const heading = /^(#{3,5})[ \t]+(.+)$/.exec(line);
    const quote = /^>[ \t]?(.*)$/.exec(line);
    const list = /^[-*][ \t]+(.+)$/.exec(line) || /^(\d{1,9})\.[ \t]+(.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', level: heading[1].length, content: parseInline(heading[2]) });
    } else if (quote) {
      flush();
      const previous = blocks.at(-1);
      if (contiguous && previous?.type === 'quote') previous.lines.push(parseInline(quote[1]));
      else blocks.push({ type: 'quote', lines: [parseInline(quote[1])] });
    } else if (list) {
      flush();
      const ordered = list.length === 3;
      const previous = blocks.at(-1);
      if (contiguous && previous?.type === 'list' && previous.ordered === ordered) previous.items.push(parseInline(list[ordered ? 2 : 1]));
      else blocks.push({ type: 'list', ordered, items: [parseInline(list[ordered ? 2 : 1])] });
    } else {
      contiguous = false;
      paragraph.push(line);
      continue;
    }
    contiguous = true;
  }
  flush();
  return blocks;
}
