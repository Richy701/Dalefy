import { lazy, Suspense, type ComponentProps } from 'react';
const Editor = lazy(() => import('./RichTextEditorContent'));
export function RichTextEditor(props: ComponentProps<typeof Editor>) {
  return <Suspense fallback={<div role="status" className="min-h-44 rounded-lg border border-border p-3 text-sm text-muted-foreground">Loading editor…</div>}><Editor {...props} /></Suspense>;
}
