import { useEffect, type EffectCallback, type ReactElement, type ReactNode } from 'react';
import { View, Text, Pressable, Linking } from 'react-native-web';
import { CaretLeft } from '@phosphor-icons/react';
import { usePreview, useTheme } from './context';
export { useRouter, useLocalSearchParams } from './context';
// The preview has one screen in focus at a time, so focus is just being mounted
export const useFocusEffect = (effect: EffectCallback) => { useEffect(effect, [effect]); };
export const Link = {};
type BoxProps = { style?: unknown; children?: ReactNode };
type GradientStops = { colors: string[]; locations?: number[] };
function Screen({ options }: { options: { headerShown?: boolean; headerTransparent?: boolean; title?: string; headerTintColor?: string } }) {
  const { back, route, statusHeight } = usePreview(); const { C } = useTheme();
  if (options.headerShown === false) return null;
  const transparent = options.headerTransparent || !options.title;
  const floating = transparent && !options.title;
  return <View pointerEvents="box-none" style={[{ height: 48, flexDirection: 'row', alignItems: 'center', zIndex: 50 }, transparent ? { position:'absolute',top:statusHeight,left:0,right:0 } : { backgroundColor:C.bg }]}>
    {route.pathname !== '/trip/[id]' && <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={[{padding:12}, floating && {marginLeft: 14, borderRadius: 22, backgroundColor: options.headerTintColor === "#fff" ? "rgba(0,0,0,.38)" : C.card, backdropFilter: "blur(14px)"}]}><CaretLeft size={20} color={options.headerTintColor || C.textPrimary}/></Pressable>}
    {!!options.title && <Text style={{color: C.textPrimary,fontSize:17,fontWeight:'600'}}>{options.title}</Text>}
  </View>;
}
export const Stack = { Screen };
export function useSafeAreaInsets() {
  const { statusHeight, textScale } = usePreview();
  return { top: statusHeight, right: 0, bottom: 22 / textScale, left: 0 };
}
export const SafeAreaView = View;
export function LinearGradient({ colors, locations, start, end, style, children, ...props }: BoxProps & GradientStops & { start?: { x: number; y: number }; end?: { x: number; y: number }; [prop: string]: unknown }) {
  const x=(end?.x ?? 0)-(start?.x ?? 0); const y=(end?.y ?? 1)-(start?.y ?? 0);
  const angle=Math.atan2(x,-y)*180/Math.PI;
  return <View {...props} style={[style,{backgroundImage:`linear-gradient(${angle}deg, ${colors.map((c,i)=>`${c} ${(locations?.[i] ?? i/(colors.length-1))*100}%`).join(',')})`}]}>{children}</View>;
}
export default function MaskedView({maskElement,style,children}: BoxProps & { maskElement: ReactElement<GradientStops> }) {
  const {colors,locations}=maskElement.props;
  const mask=`linear-gradient(to bottom, ${colors.map((c,i)=>`${c} ${(locations?.[i] ?? i/(colors.length-1))*100}%`).join(',')})`;
  return <View style={[style,{maskImage:mask,WebkitMaskImage:mask}]}>{children}</View>;
}
export function BlurView({style,children,intensity}: BoxProps & { intensity?: number }) { return <View style={[style,{backdropFilter:`blur(${(intensity || 50)/5}px)`}]}>{children}</View>; }
// Device-only side effects intentionally have no browser equivalent.
export const selectionAsync = async () => {};
export const impactAsync = async () => {};
export const notificationAsync = async () => {};
export const ImpactFeedbackStyle = { Light:'light', Medium:'medium', Heavy:'heavy' };
export const NotificationFeedbackType = { Success:'success', Error:'error' };
export const setStringAsync = (text:string) => navigator.clipboard.writeText(text);
export const openDocument = (url:string) => Linking.openURL(url);
export const authHeaders = async (): Promise<Record<string, string>> => ({});
// expo-glass-effect: no Liquid Glass on the web, so callers take their plain fallback
export const isLiquidGlassAvailable = () => false;
export function GlassView({ style, children }: BoxProps) { return <View style={style}>{children}</View>; }
// expo-symbols: SF Symbols only exist on Apple platforms
export function SymbolView({ size = 18, style }: { size?: number; style?: unknown }) { return <View style={[{ width: size, height: size }, style]} />; }
