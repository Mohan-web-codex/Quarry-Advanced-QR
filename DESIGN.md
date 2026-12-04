# Quarry design system

## Visual direction

Operate-mode product UI: a pale neutral workspace with crisp black type, one blue-violet action color, and a dark preview/editor surface for the generated code. The UI should feel like a focused studio, not a marketing dashboard.

## Tokens

```css
--ink: #101010;
--ink-soft: #3d424b;
--muted: #69717e;
--line: #dfe3ea;
--surface: #ffffff;
--surface-soft: #f5f6f8;
--surface-cool: #f0f3f8;
--accent: #8039df;
--accent-dark: #5e25b3;
--accent-wash: #eee7fb;
--dark: #191736;
--radius-sm: 10px;
--radius-md: 16px;
--radius-lg: 24px;
```

## Typography

Use SF Pro Display where available, with a system sans fallback. Use a compact product scale: 44px workspace headings, 22px panel headings, 15–16px body copy, and 12–13px metadata. Avoid decorative display faces in controls.

## Layout

Desktop uses a 244px left rail, a fluid center composer, and a 360px preview rail. Content edges align across the shell. At 1024px the rail becomes a compact header; at 760px the preview moves below the composer; at 640px the app becomes one column with full-width actions.

## Components

- One control vocabulary: 44px rounded inputs and buttons with a 10–16px radius.
- Primary actions use blue violet; secondary actions use white with a line.
- Preview surfaces use arsenic/dark ink and a quiet violet status line.
- QR finder patterns stay black and untouched in custom compositions.
- Grid guides are visible while editing and disappear from exports.

## Interaction

Use 150–220ms ease-out transitions. Hover lifts linked panels by 2px; buttons press by 1px. Canvas dragging is direct and pointer-based. Respect `prefers-reduced-motion` by disabling decorative transitions while keeping state changes visible.

## Responsive behavior

The desktop shell collapses structurally, not through tiny typography. On phone widths, the left navigation becomes a top bar, controls stack, and the QR preview stays near the primary action. Touch targets remain at least 44px.
