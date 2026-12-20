const glyphs: Record<string, string> = {
  chat: 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9h8M8 13h5',
  undo: 'M9 5 3 11l6 6M4 11h10c5 0 7 3 7 8',
  redo: 'm15 5 6 6-6 6m5-6H10c-5 0-7 3-7 8',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  duplicate: 'M8 8h12v12H8zM4 15V4h11',
  frame: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 9h6v6H9z',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  focus: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM12 1v6m0 10v6M1 12h6m10 0h6',
  details: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zm6 10h4v6h-4z',
  history: 'M4 5v5h5M4 10a8.5 8.5 0 1 1 1 7m7-10v6l3 2',
  left: 'M4 3v18m4-15h12v4H8zm0 8h8v4H8z',
  top: 'M3 4h18M6 8v12h4V8zm8 0v8h4V8z',
  row: 'M2 7h4v10H2zM10 7h4v10h-4zm8 0h4v10h-4z',
  column: 'M7 2h10v4H7zm0 8h10v4H7zm0 8h10v4H7z',
  grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
};
export function Glyph({ name }: { name: string }) {
  return (
    <svg
      aria-hidden="true"
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={glyphs[name]} />
    </svg>
  );
}

export function Instrument({ name }: { name: string }) {
  return (
    <svg className="instrument" aria-hidden="true" viewBox="0 0 40 40" width="38" height="38">
      {name === 'sticky' && (
        <g transform="rotate(-7 20 20)">
          <rect x="6" y="7" width="28" height="28" rx="3" fill="#b8954c" />
          <path fill="#f5da87" d="M6 8Q6 5 9 5H31Q34 5 34 8V24L24 34H9Q6 34 6 31Z" />
          <path d="M24 34V27Q24 24 27 24H34" fill="#fff1bf" />
          <path d="M7 7H33" stroke="#fff5c6" />
        </g>
      )}
      {name === 'text' && (
        <path
          fill="#f3eee3"
          d="M7 6H33L34 15H32Q31 9 26 9H22V29Q22 32 27 32V34H13V32Q18 32 18 29V9H14Q9 9 8 15H6Z"
        />
      )}
      {name === 'rectangle' && (
        <>
          <rect x="5" y="8" width="30" height="26" rx="6" fill="#527686" />
          <rect x="5" y="7" width="30" height="24" rx="6" fill="#9abfce" stroke="#cbe0e8" />
        </>
      )}
      {name === 'ellipse' && (
        <>
          <circle cx="20" cy="21" r="14" fill="#8c6552" />
          <circle cx="20" cy="19" r="13.5" fill="#e9a47e" stroke="#ffd2b4" />
        </>
      )}
      {name === 'frame' && (
        <g fill="none" stroke="#d1d0c5" strokeWidth="2">
          <rect x="7" y="7" width="26" height="26" strokeDasharray="4 3" />
          <path d="M6 13V6H13M27 6H34V13M6 27V34H13M27 34H34V27" />
        </g>
      )}
      {name === 'note' && (
        <g>
          <rect x="4" y="12" rx="6" width="32" height="22" fill="#557365" />
          <rect x="4" y="7" rx="6" width="32" height="23" fill="#a2ccba" stroke="#c3e5d7" />
          <path d="M10 14h19M10 19h12" stroke="#496e60" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}
      {name === 'pen' && (
        <g transform="rotate(36 20 20)">
          <path d="M15 28V5Q15 2 18 2H22Q25 2 25 5V28L20 38Z" fill="#e6c39d" />
          <path d="M15 5h10v23H15z" fill="#e99155" />
          <path d="M22 5h3v23h-3" fill="#ac5837" />
          <path d="M15 6H25" stroke="#f3ece0" strokeWidth="4" />
          <path d="M18 34h4l-2 4" fill="#999" />
        </g>
      )}
      {name==='eraser'&&<g transform="rotate(34 20 20)">
       <rect x="10" y="4" width="21" height="32" rx="4" fill="#a86063"/>
       <rect x="9" y="3" width="20" height="31" rx="4" fill="#ef9f9a"/>
       <path d="M9 13H29V25H9Z" fill="#f4e7d6"/>
       <path d="M29 13L31 15V27L29 25Z" fill="#b3a698"/>
       <path d="M10 6Q10 4 13 4H26" stroke="#ffd5c2" fill="none"/>
       <path d="M13 19H24" stroke="#b5a995" strokeWidth="2"/>
      </g>}
      {name === 'image' && (
        <g transform="rotate(7 20 20)">
          <rect x="5" y="5" width="30" height="31" rx="3" fill="#eae6da" />
          <path d="M8 8H32V29H8Z" fill="#8aa7bc" />
          <circle cx="25" cy="14" r="3.4" fill="#ffe1a4" />
          <path d="M8 21L15 15L29 29H8Z" fill="#567465" />
          <path d="M14 29L27 19L32 23V29" fill="#324e48" />
        </g>
      )}
    </svg>
  );
}
