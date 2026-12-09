import { useEffect } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextB, TextItalic, TextUnderline, TextH, ListBullets, ListNumbers, ArrowCounterClockwise, ArrowClockwise, TextAa } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { currentDocument, documentText, plainDocument, type FormattedBody } from '../../../mobile/shared/formattedText';
import { formattedTextClasses } from './FormattedText';

export default function RichTextEditorContent({ value, rich, onChange, label = 'Page text', id }: {
  value: string;
  rich?: FormattedBody;
  onChange: (body: string, rich: FormattedBody) => void;
  label?: string;
  id?: string;
}) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [3] }, codeBlock: false, code: false, horizontalRule: false, link: { openOnClick: false } })],
    content: currentDocument(value, rich) ?? plainDocument(value),
    editorProps: { attributes: { role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', ...(id ? { id } : {}), class: `${formattedTextClasses} min-h-32 max-h-[50vh] overflow-y-auto px-3 py-3 text-sm text-foreground outline-none` } },
    onUpdate: ({ editor }) => {
      const doc = editor.getJSON();
      const text = documentText(doc);
      onChange(text, { text, doc });
    },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => editor ? {
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), underline: editor.isActive('underline'),
    heading: editor.isActive('heading'), bulletList: editor.isActive('bulletList'), orderedList: editor.isActive('orderedList'),
    undo: editor.can().undo(), redo: editor.can().redo(),
  } : null });

  useEffect(() => {
    if (!editor) return;
    const next = currentDocument(value, rich);
    if (next ? JSON.stringify(next) !== JSON.stringify(editor.getJSON()) : documentText(editor.getJSON()) !== value) {
      editor.commands.setContent(next ?? plainDocument(value), { emitUpdate: false });
    }
  }, [editor, value, rich]);

  if (!editor) return null;
  const controls = [
    { label: 'Bold', Icon: TextB, active: state?.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: 'Italic', Icon: TextItalic, active: state?.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: 'Underline', Icon: TextUnderline, active: state?.underline, run: () => editor.chain().focus().toggleUnderline().run() },
    { label: 'Heading', Icon: TextH, active: state?.heading, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { label: 'Bullet list', Icon: ListBullets, active: state?.bulletList, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: 'Numbered list', Icon: ListNumbers, active: state?.orderedList, run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: 'Clear formatting', Icon: TextAa, run: () => editor.chain().focus().unsetAllMarks().clearNodes().run() },
    { label: 'Undo', Icon: ArrowCounterClockwise, disabled: !state?.undo, run: () => editor.chain().focus().undo().run() },
    { label: 'Redo', Icon: ArrowClockwise, disabled: !state?.redo, run: () => editor.chain().focus().redo().run() },
  ];
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card focus-within:ring-2 focus-within:ring-ring/40">
      <div role="group" aria-label={`${label} formatting`} className="flex flex-wrap items-center gap-0.5 border-b border-border bg-secondary/50 p-1">
        {controls.map(({ label, Icon, active, disabled, run }) => <Button key={label} type="button" variant="ghost" aria-label={label} title={label} aria-pressed={active} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={run} className={`h-11 w-11 rounded-md p-0 ${active ? 'bg-foreground text-background hover:bg-foreground/90 hover:text-background' : 'text-muted-foreground'}`}><Icon className="size-4" /></Button>)}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
