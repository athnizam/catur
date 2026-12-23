// Curated realistic board themes and crafted Staunton SVG pieces

export const BOARD_THEMES = {
  walnut: {
    id: 'walnut',
    name: 'Tournament Walnut & Maple',
    light: '#ead6b3',
    dark: '#8f5d38',
    frame: '#3a2214',
    coordLight: '#704526',
    coordDark: '#f2e0c0',
    grainOpacity: '0.11'
  },
  rosewood: {
    id: 'rosewood',
    name: 'Classic Rosewood',
    light: '#f0d9b5',
    dark: '#6e2e24',
    frame: '#2d110d',
    coordLight: '#592119',
    coordDark: '#f5e4c8',
    grainOpacity: '0.10'
  },
  marble: {
    id: 'marble',
    name: 'Carrara Marble & Slate',
    light: '#e4e7ec',
    dark: '#5b6b7c',
    frame: '#232a33',
    coordLight: '#43505e',
    coordDark: '#edf0f5',
    grainOpacity: '0.07'
  },
  tournament: {
    id: 'tournament',
    name: 'Championship Green',
    light: '#eeeed2',
    dark: '#5c8545',
    frame: '#24361d',
    coordLight: '#4b6e37',
    coordDark: '#f5f5dc',
    grainOpacity: '0.04'
  },
  obsidian: {
    id: 'obsidian',
    name: 'Midnight Obsidian & Brass',
    light: '#c9b897',
    dark: '#383842',
    frame: '#19191f',
    coordLight: '#2b2b33',
    coordDark: '#ded0b4',
    grainOpacity: '0.06'
  }
};

// Shared SVG gradient defs injected once into the board container or embedded cleanly per piece
const WHITE_FILL = '#fbf6eb';
const WHITE_SHADE = '#d9cbb3';
const WHITE_STROKE = '#241c15';

const BLACK_FILL = '#332d29';
const BLACK_SHADE = '#181412';
const BLACK_STROKE = '#120e0b';
const BLACK_DETAIL = '#e8dcc8';

function wrapSvg(idSuffix, inner) {
  const wpId = `wpGrad_${idSuffix}`;
  const bpId = `bpGrad_${idSuffix}`;
  const body = inner
    .replaceAll('url(#wpGrad)', `url(#${wpId})`)
    .replaceAll('url(#bpGrad)', `url(#${bpId})`);
  return `<svg viewBox="0 0 45 45" class="piece-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="${wpId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fffdf8"/>
        <stop offset="65%" stop-color="#efe3cd"/>
        <stop offset="100%" stop-color="#ceb794"/>
      </linearGradient>
      <linearGradient id="${bpId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4e4742"/>
        <stop offset="55%" stop-color="#2b2522"/>
        <stop offset="100%" stop-color="#14100e"/>
      </linearGradient>
    </defs>
    ${body}
  </svg>`;
}

export const PIECE_SVGS = {
  wP: wrapSvg('wP', `
    <path d="M22.5,9 C19.5,9 17.5,11.2 17.5,14 C17.5,15.8 18.4,17.3 19.8,18.2 C16.6,19.8 15,23.2 15,26.8 C15,29 15.9,30.8 17.1,32.2 L13.5,36.5 C12.7,37.4 12.2,38.5 12.2,39.5 L32.8,39.5 C32.8,38.5 32.3,37.4 31.5,36.5 L27.9,32.2 C29.1,30.8 30,29 30,26.8 C30,23.2 28.4,19.8 25.2,18.2 C26.6,17.3 27.5,15.8 27.5,14 C27.5,11.2 25.5,9 22.5,9 Z"
      fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16.5,20.2 C19.5,21.2 25.5,21.2 28.5,20.2" fill="none" stroke="${WHITE_STROKE}" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M14,37 L31,37" fill="none" stroke="${WHITE_STROKE}" stroke-width="1.2" stroke-linecap="round"/>
  `),

  bP: wrapSvg('bP', `
    <path d="M22.5,9 C19.5,9 17.5,11.2 17.5,14 C17.5,15.8 18.4,17.3 19.8,18.2 C16.6,19.8 15,23.2 15,26.8 C15,29 15.9,30.8 17.1,32.2 L13.5,36.5 C12.7,37.4 12.2,38.5 12.2,39.5 L32.8,39.5 C32.8,38.5 32.3,37.4 31.5,36.5 L27.9,32.2 C29.1,30.8 30,29 30,26.8 C30,23.2 28.4,19.8 25.2,18.2 C26.6,17.3 27.5,15.8 27.5,14 C27.5,11.2 25.5,9 22.5,9 Z"
      fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16.8,20.2 C19.5,21.1 25.5,21.1 28.2,20.2" fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.1" stroke-opacity="0.7" stroke-linecap="round"/>
    <path d="M14,37 L31,37" fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.1" stroke-opacity="0.65" stroke-linecap="round"/>
  `),

  wR: wrapSvg('wR', `
    <g fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9,39 L36,39 L36,36 L9,36 Z"/>
      <path d="M12,36 L12,32 L33,32 L33,36 Z"/>
      <path d="M11,14 L11,9 L15,9 L15,11 L20,11 L20,9 L25,9 L25,11 L30,11 L30,9 L34,9 L34,14 Z"/>
      <path d="M34,14 L31,17 L14,17 L11,14 Z"/>
      <path d="M31,17 L31,29.5 L14,29.5 L14,17 Z"/>
      <path d="M31,29.5 L32.5,32 L12.5,32 L14,29.5 Z"/>
      <path d="M14,20 L31,20 M14,27 L31,27" fill="none" stroke-width="1"/>
    </g>
  `),

  bR: wrapSvg('bR', `
    <g fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9,39 L36,39 L36,36 L9,36 Z"/>
      <path d="M12.5,32 L14,29.5 L31,29.5 L32.5,32 Z"/>
      <path d="M12,36 L12,32 L33,32 L33,36 Z"/>
      <path d="M14,29.5 L14,16.5 L31,16.5 L31,29.5 Z"/>
      <path d="M14,16.5 L11,14 L34,14 L31,16.5 Z"/>
      <path d="M11,14 L11,9 L15,9 L15,11 L20,11 L20,9 L25,9 L25,11 L30,11 L30,9 L34,9 L34,14 Z"/>
    </g>
    <g fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.1" stroke-opacity="0.72" stroke-linecap="round">
      <path d="M12,35.5 L33,35.5"/>
      <path d="M13,31.5 L32,31.5"/>
      <path d="M14,29 L31,29"/>
      <path d="M14,16.5 L31,16.5"/>
      <path d="M11.5,14 L33.5,14"/>
    </g>
  `),

  wN: wrapSvg('wN', `
    <g fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22,10 C32.5,11 38.5,18 38,39 L15,39 C15,30 25,32.5 23,18"/>
      <path d="M24,18 C24.38,20.91 18.45,25.37 16,27 C13,29 13.18,31.34 11,31 C9.96,30.06 12.41,27.96 11,28 C10,28 11.19,29.23 10,30 C9,30 5.99,31 6,26 C6,24 12,14 12,14 C12,14 13.89,12.1 14,10.5 C13.27,9.51 13.5,8.5 13.5,7.5 C14.5,6.5 16.5,10 16.5,10 L18.5,10 C18.5,10 19.28,8.01 21,7 C22,7 22,10 22,10"/>
      <circle cx="15" cy="15.5" r="0.9" fill="${WHITE_STROKE}"/>
      <path d="M9.5,25.5 C9.2,26.1 8.8,26.4 8.3,26.3" fill="none"/>
      <path d="M13,36.5 L36.5,36.5" fill="none" stroke-width="1.1"/>
    </g>
  `),

  bN: wrapSvg('bN', `
    <g fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22,10 C32.5,11 38.5,18 38,39 L15,39 C15,30 25,32.5 23,18"/>
      <path d="M24,18 C24.38,20.91 18.45,25.37 16,27 C13,29 13.18,31.34 11,31 C9.96,30.06 12.41,27.96 11,28 C10,28 11.19,29.23 10,30 C9,30 5.99,31 6,26 C6,24 12,14 12,14 C12,14 13.89,12.1 14,10.5 C13.27,9.51 13.5,8.5 13.5,7.5 C14.5,6.5 16.5,10 16.5,10 L18.5,10 C18.5,10 19.28,8.01 21,7 C22,7 22,10 22,10"/>
    </g>
    <circle cx="15" cy="15.5" r="1" fill="${BLACK_DETAIL}" opacity="0.9"/>
    <path d="M24.55,10.4 L24.1,11.85 L24.6,12 C27.75,13 30.25,14.49 32.5,18.75 C34.75,23.01 35.75,29.06 35.25,38 L35.2,38.5 L37.45,38.5 L37.5,38 C38,28.94 36.62,22.15 34.25,17.66 C31.88,13.17 28.46,11.02 25.06,10.5 Z"
      fill="${BLACK_DETAIL}" opacity="0.22"/>
    <path d="M15.5,36.5 L36,36.5" fill="none" stroke="${BLACK_DETAIL}" stroke-width="1" stroke-opacity="0.65"/>
  `),

  wB: wrapSvg('wB', `
    <g fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9,36 C12.39,35.03 19.11,36.43 22.5,34 C25.89,36.43 32.61,35.03 36,36 C36,36 37.65,36.54 39,38 C38.32,38.97 37.35,38.99 36,38.5 C32.61,37.53 25.89,38.96 22.5,37.5 C19.11,38.96 12.39,37.53 9,38.5 C7.65,38.99 6.68,38.97 6,38 C7.35,36.54 9,36 9,36 Z"/>
      <path d="M15,32 C17.5,34.5 27.5,34.5 30,32 C30.5,30.5 30,30 30,30 C30,27.5 27.5,26 27.5,26 C33,24.5 33.5,14.5 22.5,10.5 C11.5,14.5 12,24.5 17.5,26 C17.5,26 15,27.5 15,30 C15,30 14.5,30.5 15,32 Z"/>
      <circle cx="22.5" cy="8" r="2.5"/>
      <path d="M17.5,26 L27.5,26 M15,30 L30,30 M22.5,15.5 L22.5,20.5 M20,18 L25,18" fill="none"/>
    </g>
  `),

  bB: wrapSvg('bB', `
    <g fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9,36 C12.39,35.03 19.11,36.43 22.5,34 C25.89,36.43 32.61,35.03 36,36 C36,36 37.65,36.54 39,38 C38.32,38.97 37.35,38.99 36,38.5 C32.61,37.53 25.89,38.96 22.5,37.5 C19.11,38.96 12.39,37.53 9,38.5 C7.65,38.99 6.68,38.97 6,38 C7.35,36.54 9,36 9,36 Z"/>
      <path d="M15,32 C17.5,34.5 27.5,34.5 30,32 C30.5,30.5 30,30 30,30 C30,27.5 27.5,26 27.5,26 C33,24.5 33.5,14.5 22.5,10.5 C11.5,14.5 12,24.5 17.5,26 C17.5,26 15,27.5 15,30 C15,30 14.5,30.5 15,32 Z"/>
      <circle cx="22.5" cy="8" r="2.5"/>
    </g>
    <path d="M17.5,26 L27.5,26 M15,30 L30,30 M22.5,15.5 L22.5,20.5 M20,18 L25,18"
      fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.3" stroke-opacity="0.82" stroke-linecap="round"/>
  `),

  wQ: wrapSvg('wQ', `
    <g fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="6" cy="12" r="2.3"/>
      <circle cx="14" cy="9" r="2.3"/>
      <circle cx="22.5" cy="8" r="2.3"/>
      <circle cx="31" cy="9" r="2.3"/>
      <circle cx="39" cy="12" r="2.3"/>
      <path d="M9,26 C17.5,24.5 30,24.5 36,26 L38.5,13.5 L31,25 L30.7,10.9 L25.5,24.5 L22.5,10 L19.5,24.5 L14.3,10.9 L14,25 L6.5,13.5 Z"/>
      <path d="M9,26 C9,28 10.5,28 11.5,30 C12.5,31.5 12.5,31 12,33.5 C10.5,34.5 10.5,36 10.5,36 C9,37.5 11,38.5 11,38.5 C17.5,39.5 27.5,39.5 34,38.5 C34,38.5 35.5,37.5 34,36 C34,36 34.5,34.5 33,33.5 C32.5,31 32.5,31.5 33.5,30 C34.5,28 36,28 36,26 C27.5,24.5 17.5,24.5 9,26 Z"/>
      <path d="M11.5,30 C15,29 30,29 33.5,30 M12,33.5 C18,32.5 27,32.5 33,33.5" fill="none" stroke-width="1.1"/>
    </g>
  `),

  bQ: wrapSvg('bQ', `
    <g fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="6" cy="12" r="2.3"/>
      <circle cx="14" cy="9" r="2.3"/>
      <circle cx="22.5" cy="8" r="2.3"/>
      <circle cx="31" cy="9" r="2.3"/>
      <circle cx="39" cy="12" r="2.3"/>
      <path d="M9,26 C17.5,24.5 30,24.5 36,26 L38.5,13.5 L31,25 L30.7,10.9 L25.5,24.5 L22.5,10 L19.5,24.5 L14.3,10.9 L14,25 L6.5,13.5 Z"/>
      <path d="M9,26 C9,28 10.5,28 11.5,30 C12.5,31.5 12.5,31 12,33.5 C10.5,34.5 10.5,36 10.5,36 C9,37.5 11,38.5 11,38.5 C17.5,39.5 27.5,39.5 34,38.5 C34,38.5 35.5,37.5 34,36 C34,36 34.5,34.5 33,33.5 C32.5,31 32.5,31.5 33.5,30 C34.5,28 36,28 36,26 C27.5,24.5 17.5,24.5 9,26 Z"/>
    </g>
    <g fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.1" stroke-opacity="0.78" stroke-linecap="round">
      <path d="M11,29 C19,28 26,28 34,29"/>
      <path d="M12.5,32 C18.5,31 26.5,31 32.5,32"/>
      <path d="M11.5,35.5 C18.5,36.5 26.5,36.5 33.5,35.5"/>
    </g>
  `),

  wK: wrapSvg('wK', `
    <g fill="url(#wpGrad)" stroke="${WHITE_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22.5,11.63 L22.5,6 M20,8 L25,8" fill="none" stroke-width="1.8"/>
      <path d="M22.5,25 C22.5,25 27,17.5 25.5,14.5 C25.5,14.5 24.5,12 22.5,12 C20.5,12 19.5,14.5 19.5,14.5 C18,17.5 22.5,25 22.5,25"/>
      <path d="M11.5,37 C17,40.5 27,40.5 32.5,37 L32.5,30 C32.5,30 41.5,25.5 38.5,19.5 C34.5,13 25,16 22.5,23.5 L22.5,27 L22.5,23.5 C19,16 9.5,13 6.5,19.5 C3.5,25.5 11.5,29.5 11.5,29.5 Z"/>
      <path d="M11.5,30 C17,27 27,27 32.5,30 M11.5,33.5 C17,30.5 27,30.5 32.5,33.5 M11.5,37 C17,34 27,34 32.5,37" fill="none" stroke-width="1.2"/>
    </g>
  `),

  bK: wrapSvg('bK', `
    <g fill="url(#bpGrad)" stroke="${BLACK_STROKE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22.5,11.63 L22.5,6 M20,8 L25,8" fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.8"/>
      <path d="M22.5,25 C22.5,25 27,17.5 25.5,14.5 C25.5,14.5 24.5,12 22.5,12 C20.5,12 19.5,14.5 19.5,14.5 C18,17.5 22.5,25 22.5,25"/>
      <path d="M11.5,37 C17,40.5 27,40.5 32.5,37 L32.5,30 C32.5,30 41.5,25.5 38.5,19.5 C34.5,13 25,16 22.5,23.5 L22.5,27 L22.5,23.5 C19,16 9.5,13 6.5,19.5 C3.5,25.5 11.5,29.5 11.5,29.5 Z"/>
    </g>
    <g fill="none" stroke="${BLACK_DETAIL}" stroke-width="1.15" stroke-opacity="0.78" stroke-linecap="round">
      <path d="M11.5,30 C17,27 27,27 32.5,30"/>
      <path d="M11.5,33.5 C17,30.5 27,30.5 32.5,33.5"/>
      <path d="M11.5,37 C17,34 27,34 32.5,37"/>
    </g>
  `)
};

export function renderPieceHtml(pieceKey) {
  return PIECE_SVGS[pieceKey] || '';
}
