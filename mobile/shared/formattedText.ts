export interface RichNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: RichNode[];
}

export interface FormattedBody {
  text: string;
  doc: RichNode;
}

export function currentDocument(body: string, rich?: FormattedBody): RichNode | undefined {
  return rich?.text === body && rich.doc?.type === 'doc' ? rich.doc : undefined;
}

export function plainDocument(text: string): RichNode {
  const content: RichNode[] = [];
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*(?:([•*-])|\d+[.)])\s+(.+)$/);
    if (match) {
      const type = match[1] ? 'bulletList' : 'orderedList';
      let list = content.at(-1);
      if (list?.type !== type) {
        list = { type, content: [] };
        content.push(list);
      }
      list.content!.push({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: match[2] }] }] });
    } else {
      content.push({ type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}) });
    }
  }
  return { type: 'doc', content };
}

export function documentText(node: RichNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = node.content ?? [];
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    const start = typeof node.attrs?.start === 'number' ? node.attrs.start : 1;
    return children.map((child, i) => `${node.type === 'bulletList' ? '•' : `${start + i}.`} ${documentText(child)}`).join('\n');
  }
  return children.map(documentText).join(['doc', 'listItem', 'blockquote'].includes(node.type ?? '') ? '\n' : '');
}

export function safeRichLink(value: unknown): string | undefined {
  return typeof value === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(value.trim()) ? value.trim() : undefined;
}
