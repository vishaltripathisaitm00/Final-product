/* ───────────────────────────────────────────────────────────────────────────
 * Local SVG Art Generator — offline image generation (no internet required).
 * ───────────────────────────────────────────────────────────────────────────
 * When the user asks for "draw a cat", "create a picture of X", and external
 * image providers are unreachable, this module produces a polished animated
 * SVG locally. Each template uses gradients, glow filters, and light
 * animation so the output feels alive, not flat.
 *
 * Subjects with hand-crafted templates: cat, dog, sun, moon, sunset, mountain,
 * tree, flower, robot, alien, galaxy, star, heart, butterfly, fish, bird,
 * dragon, lotus, abstract.
 *
 * Fallback: a stylized "concept card" with gradient background, the prompt
 * text, sparkles, and a subtle scene that hints at the subject.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface SvgArtResult {
  svg: string;
  subject: string;
  matched: boolean; // true if we have a hand-crafted template, false for the generic concept card
}

// `scenic: true` marks templates that render as genuinely polished abstract/
// landscape art (sunset, mountain, galaxy, gradient). Figurative templates
// (animals, robots) are kept for reference but NOT used directly — literal
// hand-coded SVG of a cat/owl looks amateur, so those route to the elegant
// concept card instead. Real figurative images require an image model
// (Nano Banana / Gemini) which the dispatcher tries first.
interface SubjectMatch { keys: RegExp; build: (prompt: string) => string; scenic?: boolean }

const BG_GRADIENT = `<linearGradient id="bg" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0f172a"/><stop offset="60%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#0a0d14"/></linearGradient>`;

const DEFS_COMMON = `
${BG_GRADIENT}
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
  <feGaussianBlur stdDeviation="4" result="b"/>
  <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
<filter id="softGlow" x="-50%" y="-50%" width="200%" height="200%">
  <feGaussianBlur stdDeviation="10"/>
</filter>
<radialGradient id="vignette" cx="50%" cy="50%" r="60%">
  <stop offset="40%" stop-color="#000" stop-opacity="0"/>
  <stop offset="100%" stop-color="#000" stop-opacity="0.6"/>
</radialGradient>
<pattern id="stars" width="200" height="200" patternUnits="userSpaceOnUse">
  <circle cx="20" cy="35" r="0.8" fill="#fff" opacity="0.7"/>
  <circle cx="80" cy="110" r="0.5" fill="#fff" opacity="0.5"/>
  <circle cx="150" cy="60" r="1" fill="#fff" opacity="0.9"/>
  <circle cx="180" cy="170" r="0.6" fill="#fff" opacity="0.6"/>
  <circle cx="45" cy="160" r="0.7" fill="#fff" opacity="0.8"/>
</pattern>
`;

const SUBJECTS: SubjectMatch[] = [
  /* ─── CAT ─────────────────────────────────────────────────────────── */
  {
    keys: /\bcat(s|kitten)?\b|\b(feline|kitty)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <radialGradient id="catBody" cx="50%" cy="40%" r="50%">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="60%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#92400e"/>
    </radialGradient>
    <linearGradient id="moonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef3c7"/>
      <stop offset="100%" stop-color="#fcd34d"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.6"/>
  <!-- Moon backdrop -->
  <circle cx="600" cy="180" r="80" fill="url(#moonGrad)" filter="url(#softGlow)" opacity="0.9"/>
  <circle cx="600" cy="180" r="80" fill="url(#moonGrad)"/>
  <!-- Cat silhouette with face -->
  <g transform="translate(400,460)" filter="url(#glow)">
    <!-- Body -->
    <ellipse cx="0" cy="80" rx="160" ry="120" fill="url(#catBody)"/>
    <!-- Head -->
    <circle cx="0" cy="-40" r="140" fill="url(#catBody)"/>
    <!-- Ears -->
    <polygon points="-110,-130 -130,-220 -60,-160" fill="#92400e"/>
    <polygon points="110,-130 130,-220 60,-160" fill="#92400e"/>
    <polygon points="-95,-140 -110,-200 -70,-160" fill="#fbbf24"/>
    <polygon points="95,-140 110,-200 70,-160" fill="#fbbf24"/>
    <!-- Eyes (big, anime style) -->
    <ellipse cx="-45" cy="-50" rx="28" ry="35" fill="#fff"/>
    <ellipse cx="45" cy="-50" rx="28" ry="35" fill="#fff"/>
    <ellipse cx="-45" cy="-45" rx="20" ry="28" fill="#10b981"><animate attributeName="ry" values="28;22;28" dur="3s" repeatCount="indefinite"/></ellipse>
    <ellipse cx="45" cy="-45" rx="20" ry="28" fill="#10b981"><animate attributeName="ry" values="28;22;28" dur="3s" repeatCount="indefinite"/></ellipse>
    <ellipse cx="-45" cy="-45" rx="6" ry="20" fill="#0a0d14"/>
    <ellipse cx="45" cy="-45" rx="6" ry="20" fill="#0a0d14"/>
    <circle cx="-40" cy="-55" r="3" fill="#fff"/>
    <circle cx="50" cy="-55" r="3" fill="#fff"/>
    <!-- Nose + mouth -->
    <polygon points="-8,5 8,5 0,18" fill="#fb7185"/>
    <path d="M 0,18 Q -15,32 -25,28 M 0,18 Q 15,32 25,28" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/>
    <!-- Whiskers -->
    <g stroke="#fff" stroke-width="1.5" opacity="0.85" stroke-linecap="round">
      <line x1="-30" y1="10" x2="-90" y2="0"/>
      <line x1="-30" y1="18" x2="-90" y2="20"/>
      <line x1="30" y1="10" x2="90" y2="0"/>
      <line x1="30" y1="18" x2="90" y2="20"/>
    </g>
    <!-- Paws -->
    <ellipse cx="-90" cy="170" rx="35" ry="25" fill="#92400e"/>
    <ellipse cx="90" cy="170" rx="35" ry="25" fill="#92400e"/>
  </g>
  <!-- Floating sparkles -->
  <g fill="#fde68a" opacity="0.9">
    <circle cx="200" cy="200" r="3"><animate attributeName="opacity" values="0.2;1;0.2" dur="2s" repeatCount="indefinite"/></circle>
    <circle cx="700" cy="400" r="2"><animate attributeName="opacity" values="0.2;1;0.2" dur="3s" begin="0.5s" repeatCount="indefinite"/></circle>
    <circle cx="150" cy="500" r="2.5"><animate attributeName="opacity" values="0.2;1;0.2" dur="2.5s" begin="1s" repeatCount="indefinite"/></circle>
    <circle cx="650" cy="700" r="3"><animate attributeName="opacity" values="0.2;1;0.2" dur="2.2s" begin="0.3s" repeatCount="indefinite"/></circle>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#94a3b8" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── DOG ─────────────────────────────────────────────────────────── */
  {
    keys: /\bdog(s|gie|gy)?\b|\b(puppy|canine|hound)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <radialGradient id="dogBody" cx="50%" cy="40%" r="55%">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="60%" stop-color="#d97706"/>
      <stop offset="100%" stop-color="#78350f"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.4"/>
  <g transform="translate(400,440)" filter="url(#glow)">
    <ellipse cx="0" cy="100" rx="180" ry="130" fill="url(#dogBody)"/>
    <circle cx="0" cy="-30" r="140" fill="url(#dogBody)"/>
    <ellipse cx="-130" cy="-30" rx="40" ry="80" fill="#78350f" transform="rotate(-15 -130 -30)"/>
    <ellipse cx="130" cy="-30" rx="40" ry="80" fill="#78350f" transform="rotate(15 130 -30)"/>
    <ellipse cx="-45" cy="-40" rx="22" ry="28" fill="#fff"/>
    <ellipse cx="45" cy="-40" rx="22" ry="28" fill="#fff"/>
    <circle cx="-45" cy="-35" r="14" fill="#0a0d14"/>
    <circle cx="45" cy="-35" r="14" fill="#0a0d14"/>
    <circle cx="-40" cy="-42" r="4" fill="#fff"/>
    <circle cx="50" cy="-42" r="4" fill="#fff"/>
    <ellipse cx="0" cy="20" rx="22" ry="18" fill="#0a0d14"/>
    <path d="M 0,38 Q -25,60 -40,52 M 0,38 Q 25,60 40,52" stroke="#78350f" stroke-width="4" fill="none" stroke-linecap="round"/>
    <ellipse cx="-95" cy="190" rx="35" ry="25" fill="#78350f"/>
    <ellipse cx="95" cy="190" rx="35" ry="25" fill="#78350f"/>
    <!-- Wagging tail -->
    <path d="M 170,80 Q 240,40 230,-20" stroke="#78350f" stroke-width="20" fill="none" stroke-linecap="round">
      <animate attributeName="d" values="M 170,80 Q 240,40 230,-20;M 170,80 Q 220,30 250,0;M 170,80 Q 240,40 230,-20" dur="1.2s" repeatCount="indefinite"/>
    </path>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#94a3b8" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── SUN / SUNSET ────────────────────────────────────────────────── */
  {
    keys: /\b(sun(set|rise)?|dawn|dusk|horizon)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#7c2d12"/>
      <stop offset="40%" stop-color="#ea580c"/>
      <stop offset="70%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <radialGradient id="sunGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff7ed"/>
      <stop offset="40%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </radialGradient>
    <linearGradient id="waterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="50%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#0a0d14"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="20"/></filter>
  </defs>
  <rect width="800" height="800" fill="url(#skyGrad)"/>
  <!-- Distant clouds -->
  <ellipse cx="200" cy="220" rx="120" ry="20" fill="#7c2d12" opacity="0.5"/>
  <ellipse cx="600" cy="280" rx="160" ry="18" fill="#1e293b" opacity="0.6"/>
  <!-- Sun -->
  <circle cx="400" cy="450" r="180" fill="url(#sunGrad)" filter="url(#glow)" opacity="0.85"/>
  <circle cx="400" cy="450" r="120" fill="url(#sunGrad)"/>
  <!-- Water with reflections -->
  <rect y="500" width="800" height="300" fill="url(#waterGrad)"/>
  <ellipse cx="400" cy="510" rx="170" ry="10" fill="#fbbf24" opacity="0.55"/>
  <ellipse cx="400" cy="540" rx="100" ry="6" fill="#fbbf24" opacity="0.4"/>
  <ellipse cx="400" cy="570" rx="70" ry="4" fill="#fcd34d" opacity="0.3"/>
  <ellipse cx="400" cy="600" rx="50" ry="3" fill="#fcd34d" opacity="0.2"/>
  <!-- Silhouetted hills -->
  <path d="M 0,500 L 100,460 L 250,500 L 350,480 L 500,500 L 700,470 L 800,500 L 800,540 L 0,540 Z" fill="#0a0d14"/>
  <!-- Birds -->
  <g fill="none" stroke="#0a0d14" stroke-width="3" stroke-linecap="round">
    <path d="M 150,300 Q 165,290 180,300 Q 195,290 210,300"/>
    <path d="M 550,260 Q 562,252 575,260 Q 588,252 600,260"/>
  </g>
  <text x="400" y="780" text-anchor="middle" fill="#fde68a" font-family="ui-monospace" font-size="11" letter-spacing="3" opacity="0.85">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── MOUNTAIN ────────────────────────────────────────────────────── */
  {
    keys: /\b(mountain|peak|himalaya|alps|range|summit|alpine)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="skyG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1e1b4b"/>
      <stop offset="60%" stop-color="#a78bfa"/>
      <stop offset="100%" stop-color="#fce7f3"/>
    </linearGradient>
    <linearGradient id="mountG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fff"/>
      <stop offset="40%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    ${DEFS_COMMON}
  </defs>
  <rect width="800" height="800" fill="url(#skyG)"/>
  <circle cx="200" cy="200" r="80" fill="#fef3c7" filter="url(#softGlow)" opacity="0.95"/>
  <circle cx="200" cy="200" r="55" fill="#fef3c7"/>
  <!-- Mountains layered for depth -->
  <polygon points="0,600 200,380 350,500 450,420 600,520 800,360 800,800 0,800" fill="url(#mountG)"/>
  <polygon points="0,680 150,540 300,620 450,560 600,640 800,540 800,800 0,800" fill="#475569" opacity="0.85"/>
  <polygon points="0,740 200,620 400,700 600,640 800,720 800,800 0,800" fill="#0f172a"/>
  <!-- Snow lines -->
  <polygon points="180,400 200,380 220,400 215,420 195,415" fill="#fff" opacity="0.9"/>
  <polygon points="430,440 450,420 470,440 460,460" fill="#fff" opacity="0.85"/>
  <text x="400" y="780" text-anchor="middle" fill="#0a0d14" font-family="ui-monospace" font-size="11" letter-spacing="3" font-weight="700">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── GALAXY / STARS / SPACE ──────────────────────────────────────── */
  {
    keys: /\b(galaxy|space|cosmos|universe|nebula|cosmic|interstellar|aurora|stars?\s*field)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="galaxyG" cx="50%" cy="50%" r="60%">
      <stop offset="0%" stop-color="#fff"/>
      <stop offset="20%" stop-color="#fbbf24"/>
      <stop offset="50%" stop-color="#a78bfa"/>
      <stop offset="80%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#000"/>
    </radialGradient>
    <radialGradient id="armG" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#a78bfa" stop-opacity="0.9"/>
      <stop offset="50%" stop-color="#e879f9" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="#a78bfa" stop-opacity="0"/>
    </radialGradient>
    ${DEFS_COMMON}
  </defs>
  <rect width="800" height="800" fill="#000"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.9"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.7" transform="rotate(45 400 400)"/>
  <!-- Galaxy core + arms -->
  <g transform="translate(400,400)">
    <ellipse cx="0" cy="0" rx="280" ry="80" fill="url(#armG)" filter="url(#softGlow)" transform="rotate(20)">
      <animateTransform attributeName="transform" type="rotate" from="20" to="380" dur="60s" repeatCount="indefinite"/>
    </ellipse>
    <ellipse cx="0" cy="0" rx="240" ry="60" fill="url(#armG)" filter="url(#softGlow)" transform="rotate(-20)">
      <animateTransform attributeName="transform" type="rotate" from="-20" to="340" dur="80s" repeatCount="indefinite"/>
    </ellipse>
    <circle cx="0" cy="0" r="120" fill="url(#galaxyG)" filter="url(#softGlow)"/>
    <circle cx="0" cy="0" r="60" fill="#fff" opacity="0.9"/>
    <circle cx="0" cy="0" r="20" fill="#fef3c7"/>
  </g>
  <!-- Distant bright stars -->
  <g fill="#fff">
    <circle cx="100" cy="150" r="2"><animate attributeName="opacity" values="0.3;1;0.3" dur="3s" repeatCount="indefinite"/></circle>
    <circle cx="700" cy="200" r="3"><animate attributeName="opacity" values="0.3;1;0.3" dur="2s" begin="0.5s" repeatCount="indefinite"/></circle>
    <circle cx="150" cy="650" r="2"><animate attributeName="opacity" values="0.3;1;0.3" dur="2.5s" begin="1s" repeatCount="indefinite"/></circle>
    <circle cx="680" cy="680" r="2.5"><animate attributeName="opacity" values="0.3;1;0.3" dur="2.2s" begin="0.3s" repeatCount="indefinite"/></circle>
  </g>
  <text x="400" y="780" text-anchor="middle" fill="#a78bfa" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── ROBOT ───────────────────────────────────────────────────────── */
  {
    keys: /\b(robot|android|cyborg|ai\s+character|mech)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    ${DEFS_COMMON}
    <linearGradient id="metalG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e2e8f0"/>
      <stop offset="50%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#475569"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.5"/>
  <g transform="translate(400,440)" filter="url(#glow)">
    <rect x="-100" y="-120" width="200" height="180" rx="20" fill="url(#metalG)"/>
    <rect x="-110" y="-30" width="220" height="20" fill="#475569"/>
    <circle cx="-50" cy="-60" r="22" fill="#0a0d14"/>
    <circle cx="50" cy="-60" r="22" fill="#0a0d14"/>
    <circle cx="-50" cy="-60" r="14" fill="#06b6d4"><animate attributeName="r" values="14;10;14" dur="2s" repeatCount="indefinite"/></circle>
    <circle cx="50" cy="-60" r="14" fill="#06b6d4"><animate attributeName="r" values="14;10;14" dur="2s" repeatCount="indefinite"/></circle>
    <circle cx="-50" cy="-60" r="5" fill="#fff"/>
    <circle cx="50" cy="-60" r="5" fill="#fff"/>
    <rect x="-40" y="20" width="80" height="20" rx="5" fill="#0a0d14"/>
    <rect x="-35" y="25" width="10" height="10" fill="#06b6d4"/>
    <rect x="-20" y="25" width="10" height="10" fill="#a78bfa"/>
    <rect x="-5" y="25" width="10" height="10" fill="#10b981"/>
    <rect x="10" y="25" width="10" height="10" fill="#fbbf24"/>
    <rect x="25" y="25" width="10" height="10" fill="#fb7185"/>
    <!-- Antenna -->
    <line x1="0" y1="-120" x2="0" y2="-170" stroke="url(#metalG)" stroke-width="6"/>
    <circle cx="0" cy="-180" r="12" fill="#fb7185" filter="url(#glow)"><animate attributeName="opacity" values="1;0.4;1" dur="1.5s" repeatCount="indefinite"/></circle>
    <!-- Body -->
    <rect x="-90" y="70" width="180" height="170" rx="15" fill="url(#metalG)"/>
    <circle cx="0" cy="155" r="30" fill="#0a0d14"/>
    <circle cx="0" cy="155" r="22" fill="#06b6d4"><animate attributeName="opacity" values="1;0.5;1" dur="2s" repeatCount="indefinite"/></circle>
    <!-- Arms -->
    <rect x="-130" y="80" width="30" height="100" rx="10" fill="url(#metalG)"/>
    <rect x="100" y="80" width="30" height="100" rx="10" fill="url(#metalG)"/>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#06b6d4" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── BIRD ────────────────────────────────────────────────────────── */
  {
    keys: /\b(bird|eagle|owl|sparrow|phoenix|crow|raven|hummingbird|peacock|parrot)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <linearGradient id="birdG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#06b6d4"/>
      <stop offset="50%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="wingG" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#a78bfa"/>
      <stop offset="50%" stop-color="#06b6d4"/>
      <stop offset="100%" stop-color="#3b82f6"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.4"/>
  <g transform="translate(400,400)" filter="url(#glow)">
    <ellipse cx="0" cy="0" rx="140" ry="80" fill="url(#birdG)"/>
    <circle cx="80" cy="-30" r="60" fill="url(#birdG)"/>
    <polygon points="140,-30 200,-15 140,0" fill="#fbbf24"/>
    <circle cx="100" cy="-35" r="12" fill="#fff"/>
    <circle cx="100" cy="-35" r="6" fill="#0a0d14"/>
    <!-- Wings, animated -->
    <path d="M -50,-20 Q -150,-150 -250,-50 Q -180,-10 -50,20 Z" fill="url(#wingG)" opacity="0.95">
      <animateTransform attributeName="transform" type="rotate" values="0 -50 0;-25 -50 0;0 -50 0" dur="2s" repeatCount="indefinite"/>
    </path>
    <path d="M -50,20 Q -150,150 -250,50 Q -180,10 -50,-20 Z" fill="url(#wingG)" opacity="0.7">
      <animateTransform attributeName="transform" type="rotate" values="0 -50 0;25 -50 0;0 -50 0" dur="2s" repeatCount="indefinite"/>
    </path>
    <!-- Tail -->
    <polygon points="-120,-10 -200,-30 -200,20 -120,10" fill="url(#birdG)"/>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#06b6d4" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── FLOWER / LOTUS ─────────────────────────────────────────────── */
  {
    keys: /\b(flower|lotus|rose|bloom|sakura|cherry\s+blossom|petal|orchid|daisy)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <radialGradient id="petalG" cx="50%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#fce7f3"/>
      <stop offset="50%" stop-color="#f9a8d4"/>
      <stop offset="100%" stop-color="#831843"/>
    </radialGradient>
    <radialGradient id="centerG" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef3c7"/>
      <stop offset="100%" stop-color="#d97706"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <g transform="translate(400,400)">
    <g filter="url(#glow)">
      ${Array.from({ length: 12 }, (_, i) => {
        const rot = (i * 30);
        return `<ellipse cx="0" cy="-110" rx="50" ry="120" fill="url(#petalG)" opacity="0.85" transform="rotate(${rot})"/>`;
      }).join("")}
      ${Array.from({ length: 8 }, (_, i) => {
        const rot = (i * 45 + 22);
        return `<ellipse cx="0" cy="-80" rx="35" ry="80" fill="url(#petalG)" opacity="0.95" transform="rotate(${rot})"/>`;
      }).join("")}
    </g>
    <circle cx="0" cy="0" r="50" fill="url(#centerG)" filter="url(#softGlow)"/>
    <circle cx="0" cy="0" r="30" fill="#fef3c7"/>
    <g fill="#d97706">
      ${Array.from({ length: 10 }, (_, i) => `<circle cx="${Math.cos(i * 0.628) * 15}" cy="${Math.sin(i * 0.628) * 15}" r="3"/>`).join("")}
    </g>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#f9a8d4" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── HEART ───────────────────────────────────────────────────────── */
  {
    keys: /\b(heart|love|valentine)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <radialGradient id="heartG" cx="50%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#fbbf24"/>
      <stop offset="40%" stop-color="#fb7185"/>
      <stop offset="100%" stop-color="#7c1d1d"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <g transform="translate(400,400)" filter="url(#glow)">
    <path d="M 0,180 C -180,80 -200,-80 -100,-120 C -50,-140 0,-100 0,-50 C 0,-100 50,-140 100,-120 C 200,-80 180,80 0,180 Z"
      fill="url(#heartG)">
      <animateTransform attributeName="transform" type="scale" values="1;1.06;1" dur="1.5s" repeatCount="indefinite"/>
    </path>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#fb7185" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── DRAGON ──────────────────────────────────────────────────────── */
  {
    keys: /\b(dragon|wyvern|drake)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <linearGradient id="dragonG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="50%" stop-color="#047857"/>
      <stop offset="100%" stop-color="#022c22"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.4"/>
  <g transform="translate(400,440)" filter="url(#glow)">
    <!-- Body curve -->
    <path d="M -200,100 Q -100,-50 50,0 Q 200,50 250,-100" stroke="url(#dragonG)" stroke-width="80" fill="none" stroke-linecap="round"/>
    <!-- Head -->
    <ellipse cx="250" cy="-100" rx="60" ry="40" fill="url(#dragonG)"/>
    <polygon points="280,-120 320,-130 290,-95" fill="url(#dragonG)"/>
    <circle cx="260" cy="-105" r="8" fill="#fbbf24"/>
    <circle cx="260" cy="-105" r="4" fill="#000"/>
    <!-- Horns -->
    <polygon points="240,-130 250,-160 260,-130" fill="#022c22"/>
    <polygon points="270,-130 280,-160 290,-130" fill="#022c22"/>
    <!-- Fire breath -->
    <path d="M 320,-100 Q 380,-110 430,-90 Q 470,-100 480,-70" stroke="#fb7185" stroke-width="14" fill="none" stroke-linecap="round" opacity="0.85">
      <animate attributeName="opacity" values="0.7;1;0.7" dur="1s" repeatCount="indefinite"/>
    </path>
    <path d="M 340,-90 Q 400,-95 450,-75" stroke="#fbbf24" stroke-width="6" fill="none" stroke-linecap="round">
      <animate attributeName="opacity" values="0.6;1;0.6" dur="0.7s" repeatCount="indefinite"/>
    </path>
    <!-- Wings -->
    <path d="M 0,-30 Q -100,-180 -50,-150 Q 50,-50 0,-30 Z" fill="url(#dragonG)" opacity="0.85"/>
    <path d="M 50,-20 Q 150,-180 100,-160 Q 100,-30 50,-20 Z" fill="url(#dragonG)" opacity="0.85"/>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#10b981" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },

  /* ─── LION / LIO ──────────────────────────────────────────────────── */
  {
    keys: /\b(lio|lion)s?\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    ${DEFS_COMMON}
    <linearGradient id="gold1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#eab308"/>
      <stop offset="100%" stop-color="#854d0e"/>
    </linearGradient>
    <linearGradient id="gold2" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef9c3"/>
      <stop offset="50%" stop-color="#ca8a04"/>
      <stop offset="100%" stop-color="#713f12"/>
    </linearGradient>
    <linearGradient id="maneGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ca8a04"/>
      <stop offset="50%" stop-color="#854d0e"/>
      <stop offset="100%" stop-color="#451a03"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#stars)" opacity="0.4"/>
  <!-- Majestic Geometric Lion Face -->
  <g transform="translate(400, 380)" filter="url(#glow)">
    <!-- Mane Triangles (Left Side) -->
    <polygon points="-80,-220 -220,-160 -120,-100" fill="url(#maneGrad)"/>
    <polygon points="-120,-100 -260,-60 -140,0" fill="url(#maneGrad)"/>
    <polygon points="-140,0 -240,80 -100,100" fill="url(#maneGrad)"/>
    <polygon points="-100,100 -180,200 0,160" fill="url(#maneGrad)"/>
    
    <!-- Mane Triangles (Right Side) -->
    <polygon points="80,-220 220,-160 120,-100" fill="url(#maneGrad)"/>
    <polygon points="120,-100 260,-60 140,0" fill="url(#maneGrad)"/>
    <polygon points="140,0 240,80 100,100" fill="url(#maneGrad)"/>
    <polygon points="100,100 180,200 0,160" fill="url(#maneGrad)"/>

    <!-- Ears -->
    <polygon points="-80,-220 -140,-260 -50,-180" fill="#713f12"/>
    <polygon points="80,-220 140,-260 50,-180" fill="#713f12"/>
    <polygon points="-70,-210 -110,-235 -50,-180" fill="url(#gold1)"/>
    <polygon points="70,-210 110,-235 50,-180" fill="url(#gold1)"/>

    <!-- Head Outline / Forehead -->
    <polygon points="0,-180 -80,-100 80,-100" fill="url(#gold2)"/>
    <polygon points="-80,-100 -120,-20 0,20" fill="url(#gold1)"/>
    <polygon points="80,-100 120,-20 0,20" fill="url(#gold2)"/>

    <!-- Eyes (Glowy Gold/Cyan) -->
    <polygon points="-60,-60 -30,-50 -55,-40" fill="#fff" filter="url(#glow)"/>
    <polygon points="60,-60 30,-50 55,-40" fill="#fff" filter="url(#glow)"/>
    <polygon points="-55,-55 -35,-48 -50,-43" fill="#06b6d4"/>
    <polygon points="55,-55 35,-48 50,-43" fill="#06b6d4"/>

    <!-- Nose / Bridge -->
    <polygon points="0,-100 -30,-50 30,-50" fill="#854d0e"/>
    <polygon points="-30,-50 30,-50 0,60" fill="url(#gold1)"/>
    
    <!-- Muzzle / Cheeks -->
    <polygon points="-120,-20 -60,60 0,20" fill="url(#gold2)"/>
    <polygon points="120,-20 60,60 0,20" fill="url(#gold1)"/>
    <polygon points="-60,60 0,120 0,20" fill="#713f12"/>
    <polygon points="60,60 0,120 0,20" fill="#451a03"/>
    
    <!-- Nose Tip -->
    <polygon points="-15,40 15,40 0,60" fill="#0a0d14"/>

    <!-- Chin -->
    <polygon points="-40,110 40,110 0,150" fill="#fef9c3"/>
  </g>
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#fef08a" font-family="ui-monospace" font-size="11" letter-spacing="3" font-weight="700">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`
  },
  /* ─── ABSTRACT / WAVE / GRADIENT ──────────────────────────────────── */
  {
    keys: /\b(abstract|wave|gradient|aurora|geometric|pattern|fractal)\b/i,
    build: (prompt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>${DEFS_COMMON}
    <linearGradient id="absG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#06b6d4"/>
      <stop offset="33%" stop-color="#a78bfa"/>
      <stop offset="66%" stop-color="#f472b6"/>
      <stop offset="100%" stop-color="#fbbf24"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="#0a0d14"/>
  ${Array.from({ length: 8 }, (_, i) => {
    const y = 100 + i * 80;
    const amp = 30 + i * 4;
    return `<path d="M 0,${y} Q 200,${y - amp} 400,${y} T 800,${y}" stroke="url(#absG)" stroke-width="3" fill="none" opacity="${0.95 - i * 0.08}">
      <animate attributeName="d" values="M 0,${y} Q 200,${y - amp} 400,${y} T 800,${y};M 0,${y} Q 200,${y + amp} 400,${y} T 800,${y};M 0,${y} Q 200,${y - amp} 400,${y} T 800,${y}" dur="${4 + i}s" repeatCount="indefinite"/>
    </path>`;
  }).join("")}
  <rect width="800" height="800" fill="url(#vignette)"/>
  <text x="400" y="780" text-anchor="middle" fill="#a78bfa" font-family="ui-monospace" font-size="11" letter-spacing="3">${escapeXml(prompt.slice(0, 60).toUpperCase())}</text>
</svg>`,
  },
];

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** Generic "concept card" — used when no specific subject template matches. */
function genericConceptCard(prompt: string): string {
  // Hash the prompt to pick deterministic colors so the same prompt → same colors
  let hash = 0;
  for (let i = 0; i < prompt.length; i++) hash = (hash * 31 + prompt.charCodeAt(i)) | 0;
  const hueA = Math.abs(hash) % 360;
  const hueB = (hueA + 60) % 360;
  const hueC = (hueA + 180) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="hsl(${hueA}, 70%, 30%)"/>
      <stop offset="50%" stop-color="hsl(${hueB}, 60%, 22%)"/>
      <stop offset="100%" stop-color="hsl(${hueC}, 70%, 15%)"/>
    </linearGradient>
    <radialGradient id="orb" cx="50%" cy="50%" r="60%">
      <stop offset="0%" stop-color="hsl(${hueA}, 80%, 70%)"/>
      <stop offset="60%" stop-color="hsl(${hueB}, 70%, 50%)"/>
      <stop offset="100%" stop-color="hsl(${hueC}, 70%, 20%)"/>
    </radialGradient>
    <filter id="softGlow"><feGaussianBlur stdDeviation="20"/></filter>
    ${BG_GRADIENT}
  </defs>
  <rect width="800" height="800" fill="url(#bg2)"/>
  <!-- Floating orbs -->
  <circle cx="200" cy="200" r="180" fill="url(#orb)" filter="url(#softGlow)" opacity="0.7">
    <animate attributeName="cx" values="200;220;200" dur="6s" repeatCount="indefinite"/>
    <animate attributeName="cy" values="200;230;200" dur="7s" repeatCount="indefinite"/>
  </circle>
  <circle cx="600" cy="400" r="140" fill="url(#orb)" filter="url(#softGlow)" opacity="0.6">
    <animate attributeName="cx" values="600;580;600" dur="8s" repeatCount="indefinite"/>
    <animate attributeName="cy" values="400;380;400" dur="5s" repeatCount="indefinite"/>
  </circle>
  <circle cx="350" cy="600" r="100" fill="url(#orb)" filter="url(#softGlow)" opacity="0.55">
    <animate attributeName="cx" values="350;360;350" dur="6s" repeatCount="indefinite"/>
  </circle>
  <!-- Sparkles -->
  ${Array.from({ length: 40 }, () => {
    const x = Math.floor(Math.random() * 800);
    const y = Math.floor(Math.random() * 800);
    const r = (Math.random() * 2 + 0.5).toFixed(1);
    const delay = (Math.random() * 3).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"><animate attributeName="opacity" values="0.2;1;0.2" dur="3s" begin="${delay}s" repeatCount="indefinite"/></circle>`;
  }).join("")}
  <!-- Prompt text -->
  <g transform="translate(400,720)">
    <rect x="-360" y="-30" width="720" height="50" rx="25" fill="#0d1119" opacity="0.85" stroke="hsl(${hueA}, 70%, 50%)" stroke-width="1.2"/>
    <text x="0" y="2" text-anchor="middle" fill="hsl(${hueA}, 80%, 80%)" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" letter-spacing="0.5">${escapeXml(prompt.slice(0, 80))}</text>
  </g>
  <text x="400" y="60" text-anchor="middle" fill="hsl(${hueA}, 70%, 70%)" font-family="ui-monospace" font-size="11" letter-spacing="4" font-weight="700" opacity="0.85">INDRAJĀLA · NĀRADA · LOCAL ART</text>
</svg>`;
}

/** Generate an SVG image for the given prompt. Tries specific templates first,
 *  falls back to the generic concept card. Always succeeds. */
export function generateLocalSvg(prompt: string): SvgArtResult {
  for (const s of SUBJECTS) {
    if (s.keys.test(prompt)) {
      const m = prompt.match(s.keys);
      return { svg: s.build(prompt), subject: m?.[0] ?? "art", matched: true };
    }
  }
  // Figurative / everything else → polished abstract concept card.
  return { svg: genericConceptCard(prompt), subject: "concept", matched: false };
}

/** Returns the SVG as a base64 data URL so it can be embedded as `![](data:...)` in markdown. */
export function svgToDataUrl(svg: string): string {
  const b64 = Buffer.from(svg, "utf-8").toString("base64");
  return `data:image/svg+xml;base64,${b64}`;
}
