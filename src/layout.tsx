import React from 'react';
import { View, useWindowDimensions, type ViewStyle } from 'react-native';

/** Sidebar widths: full with labels, or an icon rail on narrower tablets. */
export const SIDE_W = 244;
export const RAIL_W = 76;
export const PANEL_W = 324;

export type Layout = {
  /** Tablets, desktops and anything else with room for a sidebar. */
  wide: boolean;
  /** Wide, but the sidebar shows icons only (iPad portrait, small windows). */
  rail: boolean;
  /** Room for a details panel beside the deck. */
  xl: boolean;
  /** Width left for the screen after the sidebar. */
  content: number;
  width: number;
  height: number;
};

/** One place decides when the phone layout gives way to the large-screen one. */
export function useLayout(): Layout {
  const { width, height } = useWindowDimensions();
  const wide = width >= 700 && height >= 480;
  const rail = wide && width < 1000;
  const side = wide ? (rail ? RAIL_W : SIDE_W) : 0;
  return { wide, rail, xl: wide && width >= 1100, content: width - side, width, height };
}

/** Bottom sheets turn into centered dialogs on large screens. */
export const dialogWrap: ViewStyle = { justifyContent: 'center', alignItems: 'center' };
export const dialogBox: ViewStyle = { width: 540, maxWidth: '92%', borderRadius: 24, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 };

/**
 * Deals its children into side-by-side columns on large screens.
 * The first `lead` children stay full width. With one column it adds nothing.
 */
export function Columns({ children, n, gap = 14, lead = 0 }: { children: React.ReactNode; n: number; gap?: number; lead?: number }) {
  if (n <= 1) return <>{children}</>;
  const kids = React.Children.toArray(children);
  const rest = kids.slice(lead);
  return (
    <>
      {kids.slice(0, lead)}
      <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
        {Array.from({ length: n }, (_, c) => (
          <View key={c} style={{ flex: 1, gap, minWidth: 0 }}>
            {rest.filter((_, i) => i % n === c)}
          </View>
        ))}
      </View>
    </>
  );
}
