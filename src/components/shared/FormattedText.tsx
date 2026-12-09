import type { ReactNode } from 'react';
import { currentDocument, safeRichLink, type FormattedBody, type RichNode } from '../../../mobile/shared/formattedText';
import { Linkify } from '@/lib/linkify';
import { cn } from '@/lib/utils';

export const formattedTextClasses = 'break-words leading-relaxed [&_p]:min-h-[1em] [&_p+p]:mt-2 [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:font-semibold [&_h3]:text-base [&_h3:first-child]:mt-0 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_li]:my-1 [&_li_p]:my-0 [&_blockquote]:pl-4 [&_blockquote]:italic [&_a]:underline [&_a]:underline-offset-2';

function renderNode(node: RichNode, key: number, depth = 0): ReactNode {
  if (depth > 20) return null;
  if (node.type === 'text') {
    let text: ReactNode = <Linkify text={node.text ?? ''} />;
    const href = safeRichLink(node.marks?.find(mark => mark.type === 'link')?.attrs?.href);
    if (href) text = <a href={href} target="_blank" rel="noopener noreferrer" className="text-link" onClick={e => e.stopPropagation()}>{node.text}</a>;
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') text = <strong>{text}</strong>;
      if (mark.type === 'italic') text = <em>{text}</em>;
      if (mark.type === 'underline') text = <u>{text}</u>;
      if (mark.type === 'strike') text = <s>{text}</s>;
    }
    return <span key={key}>{text}</span>;
  }
  const children = node.content?.map((child, i) => renderNode(child, i, depth + 1));
  switch (node.type) {
    case 'hardBreak': return <br key={key} />;
    case 'paragraph': return <p key={key}>{children ?? <br />}</p>;
    case 'heading': return <h3 key={key}>{children}</h3>;
    case 'bulletList': return <ul key={key}>{children}</ul>;
    case 'orderedList': return <ol key={key} start={typeof node.attrs?.start === 'number' ? node.attrs.start : 1}>{children}</ol>;
    case 'listItem': return <li key={key}>{children}</li>;
    case 'blockquote': return <blockquote key={key}>{children}</blockquote>;
    default: return <span key={key}>{children}</span>;
  }
}

export function FormattedText({ body, rich, className }: { body: string; rich?: FormattedBody; className?: string }) {
  const doc = currentDocument(body, rich);
  return <div className={cn(formattedTextClasses, className)}>{doc ? doc.content?.map((node, i) => renderNode(node, i)) : <p className="whitespace-pre-line"><Linkify text={body} /></p>}</div>;
}
