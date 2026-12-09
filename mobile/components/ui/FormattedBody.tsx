import { Fragment, type ReactNode } from 'react';
import { Linking, Text, View, type TextStyle } from 'react-native';
import { safeRichLink, type RichNode } from '@/shared/formattedText';
import { RichText } from './RichText';

export function FormattedBody({ doc, color, linkColor }: { doc: RichNode; color: string; linkColor: string }) {
  function inline(node: RichNode, key: number): ReactNode {
    if (node.type === 'hardBreak') return <Text key={key}>{'\n'}</Text>;
    const marks = node.marks ?? [];
    const href = safeRichLink(marks.find(mark => mark.type === 'link')?.attrs?.href);
    const style: TextStyle = {
      ...(marks.some(m => m.type === 'bold') ? { fontWeight: '700' } : {}),
      ...(marks.some(m => m.type === 'italic') ? { fontStyle: 'italic' } : {}),
      ...(marks.some(m => m.type === 'underline') ? { textDecorationLine: 'underline' } : {}),
      ...(marks.some(m => m.type === 'strike') ? { textDecorationLine: 'line-through' } : {}),
    };
    return href ? <Text key={key} style={[style, { color: linkColor, textDecorationLine: 'underline' }]} accessibilityRole="link" onPress={() => Linking.openURL(href).catch(() => {})}>{node.text}</Text>
      : <RichText key={key} text={node.text ?? ''} style={style} linkColor={linkColor} preserveWhitespace />;
  }
  function block(node: RichNode, key: number, depth = 0): ReactNode {
    if (depth > 20) return null;
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      const start = typeof node.attrs?.start === 'number' ? node.attrs.start : 1;
      return <View key={key} style={{ gap: 4, marginVertical: 4 }}>{node.content?.map((item, i) => <View key={i} style={{ flexDirection: 'row', gap: 8 }}><Text style={{ color, fontSize: 15, lineHeight: 24, minWidth: 18 }}>{node.type === 'bulletList' ? '•' : `${start + i}.`}</Text><View style={{ flex: 1 }}>{item.content?.map((child, j) => block(child, j, depth + 1))}</View></View>)}</View>;
    }
    if (node.type === 'paragraph' || node.type === 'heading') return <Text key={key} selectable accessibilityRole={node.type === 'heading' ? 'header' : undefined} style={{ color, fontSize: node.type === 'heading' ? 17 : 15, lineHeight: 24, fontWeight: node.type === 'heading' ? '600' : '400', marginTop: node.type === 'heading' ? 8 : 0, marginBottom: 6 }}>{node.content?.length ? node.content.map(inline) : '\n'}</Text>;
    return <Fragment key={key}>{node.content?.map((child, i) => block(child, i, depth + 1))}</Fragment>;
  }
  return <View>{doc.content?.map((node, i) => block(node, i))}</View>;
}
