markdown

# INDRAJĀLA — Sovereign Auth Chamber: Apple Liquid Glass Login Page

## Master Implementation Prompt — Fully Animated, Responsive, Mouse‑Interactive, World‑Class Authentication Experience

**You are a world‑class frontend architect, motion designer, and React/Three.js specialist.** Your task is to build a completely new login page for INDRAJĀLA inside `ui/aether/src/components/auth/AuthChamber.tsx`, replacing the existing login UI entirely. The design must be inspired by the Dribbble concept at `https://dribbble.com/shots/15553476-Apple-Login-Page-Redesign-Concept` and Apple's own Liquid Glass design language introduced at WWDC 2025 — combining frosted glassmorphism, a live interactive 3D particle background driven by mouse movement, SF Pro typography, and staggered spring animations. Every component must run at 60 fps and be fully responsive.

---

## 0. Design References — Study These Before Coding

### 0.1 Primary Design Inspiration

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 1 | **Apple Login Page Redesign Concept** (Dribbble) | `https://dribbble.com/shots/15553476-Apple-Login-Page-Redesign-Concept` | Centered glass card on a rich coloured background with subtle supporting graphics. Minimalist look, different colour palette from standard Apple white. The background is NOT an image — it's a coloured field with animated elements. |
| 2 | **Liquid Glass Login UI — iOS Inspired** (Dribbble) | `https://dribbble.com/shots/27040398-Liquid-Glass-Login-UI-iOS-Inspired-Figma-Design` | Smooth transparency, soft blur, clean minimal interface. Calm and premium login experience with fresh glass‑like feel. |
| 3 | **Apple Liquid Glass Design Language** (WWDC 2025) | Study articles at `https://dev.to/gruszdev/apples-liquid-glass-revolution` and `https://dev.to/kevinbism/recreating-apples-liquid-glass-effect-with-pure-css-3gpl` | Dynamic material properties, translucent surfaces, backdrop‑blur with saturation, specular highlights via pseudo‑elements, inset box‑shadow for inner glow, rgba borders for glass edges, context‑aware transformations |
| 4 | **Apple's Liquid Glass CSS Guide** | `https://dev.to/gruszdev/apples-liquid-glass-revolution-how-glassmorphism-is-shaping-ui-design-in-2025-with-css-code-1221` | Practical CSS: `backdrop-filter: blur() saturate(180%)`, `rgba(255,255,255,0.15)` backgrounds, `inset 0 4px 20px rgba(255,255,255,0.3)` for inner glow, `border: 1px solid rgba(255,255,255,0.8)` |

### 0.2 Typography Reference

| # | Reference | URL | What to Use |
|---|-----------|-----|-------------|
| 5 | **SF Pro Fonts for Web** | `https://github.com/SethBurkart123/sf-pro-fonts` | Self‑host SF Pro Display (headings), SF Pro Text (body), SF Mono (input text). Install via `@import "https://sethburkart123.github.io/sf-pro-fonts/fonts.css"` or self‑host the `.woff2` files. Weights: 400 (Regular), 500 (Medium), 600 (Semibold), 700 (Bold). |
| 6 | **Inter — Free SF Pro Alternative** | `https://github.com/rsms/inter` | If SF Pro cannot be self‑hosted, use Inter as a near‑identical free alternative. Inter is "closely related to SF Pro" and "crafted and designed for computer screens." |

### 0.3 Interactive 3D Background Reference

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 7 | **3D Particle Banner (R3F + Three.js)** | `https://github.com/sathvik-23/3js-banner-herosection` | 100 interactive particles, dynamic line connections between nearby particles (within 100px), real‑time mouse tracking with particle connections, smooth edge bouncing, responsive viewport fill. MIT license. |
| 8 | **R3F Flow Field Particles (GPGPU)** | `https://github.com/sebastien-lempens/r3f-flow-field-particles` | GPU‑computed particle flow, mouse repulsion, customizable shapes (disc, ring, sphere, square), dynamic colour control, light source for realistic shading. MIT license. |
| 9 | **TsParticles (React)** | `https://github.com/tsparticles/tsparticles` | Lightweight particle library with `react-tsparticles` binding. Interactive mouse‑responsive particles, multiple preset themes, Canvas‑based for high performance. Install: `npm install react-tsparticles tsparticles`. |
| 10 | **Shader 3 — Mouse‑Interactive Glass Shader** | `https://www.shadcnblocks.com/block/shader3` | Full‑screen shader background with glass‑like refraction, SDF circles, fresnel and lambert lighting. Built with shadcn/ui and R3F. |

### 0.4 Glassmorphism Component Libraries

| # | Reference | URL | What to Use |
|---|-----------|-----|-------------|
| 11 | **shadcn-glass-ui** | `https://dev.to/yhooi2/introducing-shadcn-glass-ui-a-glassmorphism-component-library-for-react-4cpl` | Drop‑in glassmorphism for shadcn/ui projects. `npx shadcn@latest add @shadcn-glass-ui/button-glass`. 57 production‑ready components, 3‑layer token system, React 19.2 + Tailwind v4.1 + Vite 7. |
| 12 | **nextjs-glassmorphic-starter** | `https://github.com/Vishal-1756/nextjs-glassmorphic-starter` | Next.js 14+ boilerplate with Tailwind v4, shadcn/ui, GSAP, reusable `GlassCard`. Study its `glass-surface` class and token system. MIT license. |
| 13 | **AuthLab React** | `https://github.com/DevAmirHub/authlab-react` | Dark glassmorphism login/register with React 19, Formik + Yup validation, Toast notifications, Remember Me. Study its form validation patterns and glassmorphism CSS. |
| 14 | **21st.dev Sign‑Up Component** | `https://21st.dev/community/components/easemize/sign-up` | Multi‑step auth UI with glassmorphism design, fluid animated gradient background, micro‑interactions, confetti on success. Install: `npx shadcn@latest add https://21st.dev/r/easemize/sign-up`. |

### 0.5 Animation Reference

| # | Reference | URL | What to Use |
|---|-----------|-----|-------------|
| 15 | **Motion** (FKA Framer Motion) | Already installed in INDRAJĀLA | All animations: staggered entrance, spring physics, typewriter effects, hover/tap gestures |
| 16 | **React Login Staggered Animation Block** | `https://www.shadcn.io` (search "React Login Staggered Animation") | Logo scales in first, title fades up, each form field slides in one by one, submit button scales into view |

---

## 1. Technology Stack for This Component

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Framework | React 19 + TypeScript + Vite 6 | Already in INDRAJĀLA |
| Styling | Tailwind CSS v4 + CSS custom properties | Already in INDRAJĀLA. Add Liquid Glass tokens |
| Glass Effects | `shadcn-glass-ui` OR custom CSS | Frosted glass cards, inputs, buttons |
| 3D Background | React Three Fiber (`@react-three/fiber`) + `@react-three/drei` + Three.js | Interactive particle network responding to mouse |
| 2D Background | `react-tsparticles` + `tsparticles` | Fallback for non‑WebGL browsers; lighter weight option |
| Animation | Motion (already installed) | Staggered entrance, hover effects, button transitions |
| Typography | SF Pro Display + SF Pro Text (self‑hosted) OR Inter (free fallback) | Apple‑style typography |
| Form Validation | Zod + React Hook Form (or Formik + Yup) | Input validation with glass‑styled error states |
| Icons | Lucide React (already installed) | User, Lock, Mail, Eye, EyeOff, ArrowRight, Shield |
| State | React `useState` + `useForm` | Local form state |
| Routing | React Router (already installed) | Navigate to main app on success |

---

## 2. Complete Visual Specification

### 2.1 Background — Interactive 3D Particle Field

The background is NOT a static image. It is a **live, animated 3D particle system** that fills the entire viewport and responds to mouse movement.

**Primary implementation (WebGL — React Three Fiber):**

Port patterns from `https://github.com/sathvik-23/3js-banner-herosection`:

- **Particle count:** 150 (increased from 100 for richer effect)
- **Particle shape:** Small glowing dots (`sphereGeometry`, radius 0.03)
- **Particle colour:** Cyan `#00f5ff` with opacity 0.6 (INDRAJĀLA HoloNova cyan). Particles near the mouse cursor brighten to `#22d3ee` with opacity 0.9
- **Connections:** Lines drawn between particles within 100px of each other. Line colour: `#06b6d4` at opacity 0.15. Lines near mouse cursor increase to opacity 0.35
- **Mouse interaction:** Particles are gently attracted toward the mouse cursor position (force proportional to distance, max force at 200px). The mouse creates a "wake" — particles within 150px are pulled toward the cursor, creating a flowing, liquid feel
- **Movement:** Each particle has a base velocity with slight random drift. Particles bounce off viewport edges
- **Depth:** A subtle parallax effect — particles at different z‑depths move at slightly different speeds
- **Performance:** Uses `useFrame` from R3F. Particle positions updated in a single `BufferGeometry` for efficient rendering. Target: 60fps on desktop

**The background colour behind the particles:** Deep void `#06090f` with a subtle radial gradient at the center — `#0a1628` at center fading to `#06090f` at edges. This creates the "Apple coloured background" effect from the Dribbble concept.

**Fallback implementation (Canvas 2D — TsParticles):**

For browsers without WebGL support or for a lighter alternative, use `react-tsparticles`:

- Install: `npm install react-tsparticles tsparticles`
- Use the "links" preset with cyan particles
- Mouse interactivity: particles repelled by cursor on hover, attracted on click
- Same colour scheme: `#00f5ff` particles, `#06b6d4` links

### 2.2 The Glass Card — Liquid Glass Login Panel

The login form lives inside a **single centered glass card** inspired by Apple's Liquid Glass and the Dribbble concept.

**Position:** Absolutely centered both horizontally and vertically. On mobile, the card fills 90% of the viewport width.

**CSS Specification (Liquid Glass):**

```css
.auth-glass-card {
  /* Frosted glass background */
  background: rgba(10, 14, 23, 0.55);  /* INDRAJĀLA deep surface at 55% opacity */
  backdrop-filter: blur(24px) saturate(180%);
  -webkit-backdrop-filter: blur(24px) saturate(180%);

  /* Glass border */
  border: 1px solid rgba(6, 182, 212, 0.18);
  border-radius: 2px;  /* INDRAJĀLA hyper‑angular geometry */

  /* Depth */
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.06),
    inset 0 4px 20px rgba(6, 182, 212, 0.08);

  /* Dimensions */
  width: 420px;
  max-width: 90vw;
  padding: 48px 40px;
}

/* Liquid highlight — the "shine" that makes it look like real glass */
.auth-glass-card::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.08) 0%,
    rgba(255, 255, 255, 0.02) 40%,
    rgba(255, 255, 255, 0) 60%
  );
  border-radius: inherit;
  pointer-events: none;
}

2.3 INDRAJĀLA Logo — Animated Circular Motion

IMPORTANT: Do NOT use a PNG logo file. The logo is rendered as an inline SVG that animates in a circular motion.

Specification:

    The logo is an SVG element drawn inline in the component. It consists of a central geometric shape (a stylized "I" or net pattern) surrounded by orbiting ring elements

    Circular motion: Three thin orbital rings rotate around the central shape at different speeds:

        Ring 1 (innermost): 8s rotation, clockwise

        Ring 2 (middle): 12s rotation, counter‑clockwise

        Ring 3 (outermost): 18s rotation, clockwise

    Colour: Cyan #00f5ff for the central shape, #06b6d4 at 60% opacity for the rings

    Size: 56×56px (desktop), 44×44px (mobile)

    Animation: On page mount, the central shape draws itself in (SVG stroke-dasharray + stroke-dashoffset animated from full offset to 0 over 1.5s). The rings begin rotating after the central shape animation completes

    Hover: On hover, the rings speed up 2× and the central shape emits a subtle cyan glow (filter: drop-shadow(0 0 8px rgba(0, 245, 255, 0.5)))

    The logo is NOT a link. It is a decorative element that establishes brand identity

Reference for SVG animation pattern:

    SVG line drawing: https://css-tricks.com/svg-line-animation-works/

    Motion SVG: https://motion.dev/docs/react-svg

2.4 Typography Hierarchy
Element	Font Family	Weight	Size	Colour
"INDRAJĀLA" brand name	SF Pro Display (or Inter)	700 (Bold)	1.5rem / 24px	#f1f5f9 (HoloNova text primary)
"Welcome back" subtitle	SF Pro Text (or Inter)	400 (Regular)	0.9375rem / 15px	#94a3b8 (HoloNova text secondary)
Input labels	SF Pro Text	500 (Medium)	0.8125rem / 13px	#94a3b8
Input text (user typing)	SF Mono (or Geist Mono)	400	0.9375rem / 15px	#f1f5f9
Placeholder text	SF Pro Text	400 (Italic)	0.9375rem / 15px	#64748b (HoloNova text muted)
"Unlock" button	SF Pro Display	600 (Semibold)	1rem / 16px	#0a0e17 (text inverse on cyan bg)
Error message	SF Pro Text	400	0.75rem / 12px	#f87171 (HoloNova red)
SSO button labels	SF Pro Text	500	0.875rem / 14px	#94a3b8
"Forgot password?" link	SF Pro Text	400	0.8125rem / 13px	#06b6d4 (HoloNova cyan)
2.5 Form Elements

Email Input:

    shadcn Input wrapped in a glass container

    Left icon: Lucide Mail (16px, #64748b)

    Placeholder: "you@company.com"

    Focus state: border changes to rgba(6, 182, 212, 0.5), subtle cyan glow (box-shadow: 0 0 0 3px rgba(6, 182, 212, 0.12))

    Error state: border changes to rgba(248, 113, 113, 0.5), red glow

Password Input:

    shadcn Input wrapped in a glass container

    Left icon: Lucide Lock (16px, #64748b)

    Right icon: Lucide Eye / EyeOff toggle (16px, #64748b, clickable to toggle visibility)

    Placeholder: "••••••••••"

    Same focus/error states as email

"Unlock" Button:

    Full width, cyan #06b6d4 background

    Text: "Unlock" with Lucide ArrowRight icon on the right

    Hover: scale: 1.02, background shifts to #0891b2, box-shadow: 0 0 20px rgba(6, 182, 212, 0.25)

    Press: scale: 0.98

    Loading state: Lucide Loader spinner replaces text, button disabled

    All transitions: 150ms spring (Motion whileHover, whileTap)

SSO Buttons:

    Below the Unlock button, a divider: "or continue with" in text-micro Inter uppercase, #64748b

    Three small pill buttons in a row:

        "Azure AD" with Lucide Building2 icon

        "Okta" with Lucide Shield icon

        "Keycloak" with Lucide Key icon

    Each button: glass surface (rgba(255,255,255,0.06)), border rgba(255,255,255,0.08), hover shifts to rgba(255,255,255,0.12)

Additional Elements:

    "Forgot password?" link below the password field, right‑aligned

    "Remember me" checkbox (optional, toggles session persistence)

2.6 Staggered Entrance Animation

On page mount, elements appear in this order (Motion staggerChildren: 0.1):

    0ms: Background particles begin rendering (instant)

    200ms: Glass card fades in + scales up (initial={{ opacity: 0, scale: 0.95 }})

    400ms: Logo SVG draws itself (1.5s animation, begins at 400ms)

    700ms: "INDRAJĀLA" brand name fades up (initial={{ opacity: 0, y: 12 }})

    850ms: "Welcome back" subtitle fades up

    1000ms: Email input slides in from left (initial={{ opacity: 0, x: -20 }})

    1150ms: Password input slides in from right (initial={{ opacity: 0, x: 20 }})

    1300ms: "Unlock" button scales up (initial={{ opacity: 0, scale: 0.9 }})

    1450ms: Divider + SSO buttons fade in

    1600ms: "Forgot password?" link fades in

2.7 Error & Success States

Error State:

    On failed login: the glass card does a subtle horizontal shake (Motion animate={{ x: [0, -8, 8, -8, 8, 0] }}, 400ms)

    The affected input gets a red border + red glow

    An error message appears below the form: "Invalid credentials. Please try again." in SF Pro Text 400, #f87171

    The error message fades in (150ms) and has a Lucide AlertCircle icon on the left

Loading State:

    "Unlock" button shows spinner

    Inputs become disabled with reduced opacity (0.6)

    Cursor changes to wait on the button

Success State:

    On successful login: the glass card briefly glows cyan (box-shadow transition to 0 0 40px rgba(6,182,212,0.3), 300ms)

    The button shows a Lucide Check icon

    After 500ms, the entire page transitions to the OracleCommandCenter (route change with AnimatePresence crossfade)

2.8 Responsive Breakpoints
Breakpoint	Width	Behaviour
Desktop	≥ 768px	Full layout: glass card 420px wide, 150 particles, 3D R3F background
Mobile	< 768px	Glass card fills 90% width, padding reduced to 32px 24px, logo 44×44px, particle count reduced to 80, TsParticles 2D fallback preferred for battery life
3. Complete File Structure After Implementation
text

ui/aether/src/components/auth/
├── AuthChamber.tsx                 # Main login page component (replaces existing)
├── GlassCard.tsx                   # Reusable Liquid Glass card wrapper
├── AnimatedLogo.tsx                # SVG logo with circular orbital rings
├── ParticleBackground.tsx          # R3F 3D particle system (primary)
├── ParticleBackground2D.tsx        # TsParticles 2D fallback
├── LoginForm.tsx                   # Email + password + Unlock button + SSO
├── StaggeredEntrance.tsx           # Animation wrapper with staggerChildren
└── auth-chamber.test.tsx           # Unit tests

ui/aether/src/
├── globals.css                     # Add Liquid Glass CSS custom properties
└── lib/
    └── glass-tokens.ts             # Liquid Glass design tokens

4. CSS Custom Properties to Add to globals.css
css

:root {
  /* === LIQUID GLASS TOKENS === */
  --glass-bg: rgba(10, 14, 23, 0.55);
  --glass-bg-hover: rgba(10, 14, 23, 0.70);
  --glass-border: rgba(6, 182, 212, 0.18);
  --glass-border-focus: rgba(6, 182, 212, 0.50);
  --glass-border-error: rgba(248, 113, 113, 0.50);
  --glass-blur: blur(24px) saturate(180%);
  --glass-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  --glass-shadow-glow: 0 0 40px rgba(6, 182, 212, 0.3);
  --glass-inner-glow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  --glass-highlight: linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 40%, rgba(255,255,255,0) 60%);
  --glass-input-bg: rgba(255, 255, 255, 0.04);
  --glass-input-bg-focus: rgba(255, 255, 255, 0.08);

  /* === AUTH CHAMBER COLOURS === */
  --auth-bg-void: #06090f;
  --auth-bg-glow: #0a1628;

  /* === TYPOGRAPHY (SF Pro) === */
  --font-display: 'SF Pro Display', 'Inter', system-ui, sans-serif;
  --font-text: 'SF Pro Text', 'Inter', system-ui, sans-serif;
  --font-mono: 'SF Mono', 'Geist Mono', 'JetBrains Mono', monospace;
}

5. Font Loading Strategy

    Self‑host SF Pro: Download .woff2 files from https://github.com/SethBurkart123/sf-pro-fonts and place in ui/aether/public/fonts/sf-pro/

    Define @font-face rules in globals.css for SF Pro Display (weights 400, 500, 600, 700), SF Pro Text (weights 400, 500), and SF Mono (weight 400)

    Fallback chain: 'SF Pro Display', 'Inter', system-ui, sans-serif — Inter is the free near‑identical alternative if SF Pro fails to load

    Font loading strategy: font-display: swap on all @font-face declarations. Preload the 700‑weight SF Pro Display file via <link rel="preload"> in index.html

6. Implementation Sequence
Phase 1 — Install Dependencies

Inside ui/aether/:
bash

# Glassmorphism component library
npx shadcn@latest add @shadcn-glass-ui/button-glass
npx shadcn@latest add @shadcn-glass-ui/input-glass
npx shadcn@latest add @shadcn-glass-ui/card-glass

# tsParticles for 2D particle fallback
npm install react-tsparticles tsparticles

# Form validation
npm install react-hook-form zod @hookform/resolvers

Confirm that motion (FKA framer-motion), @react-three/fiber, @react-three/drei, three, lucide-react, and react-router-dom are already installed.
Phase 2 — Create the Animated SVG Logo

In ui/aether/src/components/auth/AnimatedLogo.tsx:

    Draw the INDRAJĀLA sigil as an inline SVG: a central geometric "I" shape or net‑pattern motif

    Add three orbital rings as <circle> elements with stroke-dasharray and stroke-dashoffset for line‑drawing animation

    Use Motion's animate to rotate each ring at different speeds

    On mount, animate stroke-dashoffset from its full value to 0 over 1.5s

    The rings are thin (1px stroke), cyan coloured at varying opacities

    The entire SVG is 56×56px (desktop) and responsive via viewBox

Study the SVG line‑drawing technique at https://css-tricks.com/svg-line-animation-works/.
Phase 3 — Create the 3D Particle Background

In ui/aether/src/components/auth/ParticleBackground.tsx:

    Port the pattern from https://github.com/sathvik-23/3js-banner-herosection

    Use @react-three/fiber <Canvas> with camera={{ position: [0, 0, 5], fov: 60 }}

    Create 150 particles as a BufferGeometry with Float32Array for positions

    Each particle has a random initial position, velocity, and z‑depth

    In useFrame, update particle positions: move by velocity, bounce off edges, apply gentle attraction toward mouse cursor

    Draw connection lines between particles within 100px using LineSegments

    Colours: particles #00f5ff at opacity 0.6, connections #06b6d4 at opacity 0.15

    Mouse position: track via usePointer or useThree((state) => state.pointer) and pass as uniform

    Particles near cursor (within 150px) brighten and are pulled toward the cursor

    Set gl.setClearColor('#06090f', 1) for the void background

    Add a subtle radial gradient overlay via CSS on a div above the canvas: radial-gradient(ellipse at center, #0a1628 0%, #06090f 70%)

Performance optimisation: Use useMemo for geometry, useRef for mutable state that doesn't trigger re‑renders, and limit useFrame work to position updates only.
Phase 4 — Create the 2D Particle Fallback

In ui/aether/src/components/auth/ParticleBackground2D.tsx:

    Use react-tsparticles with the links preset

    Configure particles: 80 count, cyan colour, mouse interactivity (repulse on hover)

    Detect WebGL support via a simple check; use this component if WebGL is unavailable

Phase 5 — Create the Glass Card

In ui/aether/src/components/auth/GlassCard.tsx:

    A reusable wrapper component that applies the Liquid Glass CSS

    Props: children, className, width, maxWidth

    Uses the CSS from Section 2.2 with all glass tokens

    The ::after pseudo‑element creates the liquid shine

Phase 6 — Build the Login Form

In ui/aether/src/components/auth/LoginForm.tsx:

    Email field with Lucide Mail icon

    Password field with Lucide Lock + Eye/EyeOff toggle

    "Unlock" button with loading, success, and error states

    SSO buttons (Azure AD, Okta, Keycloak)

    "Forgot password?" link

    Form validation with Zod + React Hook Form

    On submit: call the existing INDRAJĀLA auth API endpoint

    On success: navigate to / (OracleCommandCenter)

    On error: shake animation + error message

Phase 7 — Assemble the Auth Chamber

In ui/aether/src/components/auth/AuthChamber.tsx:

    Full‑screen container (w-screen h-screen overflow-hidden relative)

    ParticleBackground (or ParticleBackground2D fallback) fills the entire viewport as the background layer (z‑index 0)

    Centered GlassCard containing AnimatedLogo + brand name + subtitle + LoginForm (z‑index 10)

    The staggered entrance animation wraps all elements inside the card

    On successful login, navigate away with AnimatePresence

Phase 8 — Add Staggered Animation Logic

In ui/aether/src/components/auth/StaggeredEntrance.tsx:

    Wraps children in a Motion div with initial="hidden" animate="visible"

    Uses Motion's staggerChildren: 0.1 on the container

    Each child uses variants={{ hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0 } }}

7. Clone Commands for Reference Repos
bash

# === STUDY THESE — DO NOT COPY DIRECTLY ===
git clone https://github.com/sathvik-23/3js-banner-herosection auth-repo/3js-banner
git clone https://github.com/sebastien-lempens/r3f-flow-field-particles auth-repo/r3f-particles
git clone https://github.com/SethBurkart123/sf-pro-fonts auth-repo/sf-pro-fonts
git clone https://github.com/Vishal-1756/nextjs-glassmorphic-starter auth-repo/glassmorphic-starter
git clone https://github.com/DevAmirHub/authlab-react auth-repo/authlab-react
git clone https://github.com/rsms/inter auth-repo/inter-font

8. Verification Checklist

    Particle background renders at 60fps on desktop Chrome/Firefox/Safari

    Particles respond to mouse movement — flowing toward cursor, brightening near it

    Particle connections draw between nearby particles

    Glass card has correct backdrop‑blur + saturate effect

    Glass card ::after pseudo‑element produces visible liquid shine

    INDRAJĀLA SVG logo animates on mount — central shape draws itself, rings rotate

    Logo rings rotate at 3 different speeds in alternating directions

    All 10 staggered entrance steps animate in correct order

    Email and password inputs have correct focus, error, and disabled states

    Password visibility toggle works (Eye / EyeOff icon swap)

    "Unlock" button has hover scale, press scale, loading spinner, and success check

    Form validation shows errors with red border + message

    Failed login triggers card shake + error message

    Successful login transitions to OracleCommandCenter

    SSO buttons render and are clickable

    "Forgot password?" link is present

    SF Pro fonts load correctly (or Inter fallback renders identically)

    All text meets WCAG AA contrast (≥ 4.5:1 for normal text)

    Responsive: on mobile (< 768px), card fills 90% width, logo scales down

    TsParticles 2D fallback works when WebGL is unavailable

    prefers-reduced-motion disables all animations, particles become static

    No PNG logo file is used — logo is entirely inline SVG

    Background has no static image — it is entirely live‑rendered particles





