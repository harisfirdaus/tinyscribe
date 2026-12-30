# TinyScribe DESIGN.md
# Berdasarkan analisis design system ElevenLabs (VoltAgent/awesome-design-md)
# Substitute font display: EB Garamond (Waldenburg terlisensi) weight 300

version: alpha
name: TinyScribe-design

colors:
  primary: "#292524"
  primary-active: "#0c0a09"
  ink: "#0c0a09"
  body: "#4e4e4e"
  body-strong: "#292524"
  muted: "#777169"
  muted-soft: "#a8a29e"
  hairline: "#e7e5e4"
  hairline-soft: "#f0efed"
  hairline-strong: "#d6d3d1"
  canvas: "#f5f5f5"
  canvas-soft: "#fafafa"
  canvas-deep: "#0c0a09"
  surface-card: "#ffffff"
  surface-strong: "#f0efed"
  surface-dark: "#0c0a09"
  surface-dark-elevated: "#1c1917"
  on-primary: "#ffffff"
  on-dark: "#ffffff"
  on-dark-soft: "#a8a29e"
  gradient-mint: "#a7e5d3"
  gradient-peach: "#f4c5a8"
  gradient-lavender: "#c8b8e0"
  gradient-sky: "#a8c8e8"
  gradient-rose: "#e8b8c4"
  semantic-error: "#dc2626"
  semantic-success: "#16a34a"

typography:
  display-lg: { fontFamily: "'EB Garamond', 'Times New Roman', serif", fontSize: 36px, fontWeight: 300, lineHeight: 1.17, letterSpacing: -0.36px }
  display-md: { fontFamily: "'EB Garamond', serif", fontSize: 32px, fontWeight: 300, lineHeight: 1.13, letterSpacing: -0.32px }
  display-sm: { fontFamily: "'EB Garamond', serif", fontSize: 24px, fontWeight: 300, lineHeight: 1.2, letterSpacing: 0 }
  title-md: { fontFamily: "'Inter', sans-serif", fontSize: 20px, fontWeight: 500, lineHeight: 1.35, letterSpacing: 0 }
  title-sm: { fontFamily: "'Inter', sans-serif", fontSize: 18px, fontWeight: 500, lineHeight: 1.44, letterSpacing: 0.18px }
  body-md: { fontFamily: "'Inter', sans-serif", fontSize: 16px, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0.16px }
  body-sm: { fontFamily: "'Inter', sans-serif", fontSize: 15px, fontWeight: 400, lineHeight: 1.47, letterSpacing: 0.15px }
  caption: { fontFamily: "'Inter', sans-serif", fontSize: 14px, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0 }
  caption-uppercase: { fontFamily: "'Inter', sans-serif", fontSize: 12px, fontWeight: 600, lineHeight: 1.4, letterSpacing: 0.96px, textTransform: uppercase }
  button: { fontFamily: "'Inter', sans-serif", fontSize: 15px, fontWeight: 500, lineHeight: 1.0, letterSpacing: 0 }

rounded: { none: 0px, xs: 4px, sm: 6px, md: 8px, lg: 12px, xl: 16px, xxl: 24px, pill: 9999px }

spacing: { xxs: 4px, xs: 8px, sm: 12px, base: 16px, md: 20px, lg: 24px, xl: 32px, xxl: 48px }

elevation:
  - "1px hairline border ({colors.hairline}) pada card"
  - "single soft shadow: 0 4px 16px rgba(0,0,0,0.04) untuk hover card"
  - "gradient orb radial hanya untuk atmosfer, bukan surface"

components:
  top-nav: { backgroundColor: "{colors.canvas}", textColor: "{colors.ink}", height: 64px, border: "1px {colors.hairline} bottom" }
  button-primary: { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.pill}", padding: "10px 20px", height: 40px }
  button-outline: { backgroundColor: transparent, textColor: "{colors.ink}", border: "1px {colors.hairline-strong}", rounded: "{rounded.pill}", padding: "9px 19px" }
  button-tertiary-text: { backgroundColor: transparent, textColor: "{colors.body}" }
  feature-card: { backgroundColor: "{colors.surface-card}", border: "1px {colors.hairline}", rounded: "{rounded.xl}", padding: 24px }
  text-input: { backgroundColor: "{colors.surface-card}", border: "1px {colors.hairline-strong}", rounded: "{rounded.md}", padding: "12px 16px", height: 44px, focus: "2px {colors.ink}" }
  badge-pill: { backgroundColor: "{colors.surface-strong}", textColor: "{colors.ink}", typography: "{typography.caption-uppercase}", rounded: "{rounded.pill}", padding: "4px 10px" }
  voice-row: { backgroundColor: transparent, divider: "1px {colors.hairline}", icon: "32px circle {colors.surface-strong}", padding: "12px 0" }

dos:
  - "Ink pill (#292524) adalah satu-satunya warna CTA"
  - "Display serif weight 300, tidak pernah bold"
  - "Inter body dengan tracking +0.15px"
  - "Gradient orb (mint/peach/lavender/sky/rose) hanya dekorasi atmosfer"
  - "Pill untuk semua tombol; card radius 16px"

donts:
  - "Tidak ada warna aksen saturasi lain (no neon)"
  - "Jangan bold display copy"
  - "Jangan pakai gradient orb sebagai fill tombol/warna teks"
  - "Jangan radius tajam (0px) pada tombol"

responsive:
  - "mobile (<640px): display 32px, card 1-up, spacing lebih rapat"
  - "content max-width 880px (app), touch target >= 40px"
