const glyphs: Record<string, string> = {
  plus:'M4 12H20M12 4V20',minus:'M4 12H20',down:'M5 9L12 16L19 9',out:'M5 19L19 5M7 5H19V17',
  fit:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
  pointer:'M4 2L21 15L13 16L9 22Z',
  hand:'M6 12V5a1.6 1.6 0 0 1 3.2 0v5V3a1.6 1.6 0 0 1 3.2 0v7V4a1.6 1.6 0 0 1 3.2 0v7V6a1.6 1.6 0 0 1 3.2 0v8c0 9-10 11-14 4l-3-6c-1-2 1-3 2.5-1L6 14Z',
  arrow:'M2 12H22M17 7L22 12L17 17',rectangle:'M4 4H20V20H4Z',ellipse:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  pen:'M2 22L6 8L18 2L22 6L16 18ZM2 22L11 13M13 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  chat: 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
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
