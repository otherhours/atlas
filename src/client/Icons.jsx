import React from 'react';

const drawings = {
  commands: <path d="M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V9Z" />,
  home: <path d="M3 10 12 3l9 7v10H15v-7H9v7H3z" />,
  weight: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M7.5 8.5a8 8 0 0 1 9 0M12 12l2-4" />
    </>
  ),
  planning: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4m8-4v4M8 15l3 3 5-5" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 20v-1a7 6 0 0 1 14 0v1M16 5a3 3 0 0 1 0 6m2 3q4 1 4 6" />
    </>
  ),
  finance: (
    <>
      <path d="M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12q0 2 2 2h15V8" />
      <path d="M21 12h-5v4h5z" />
    </>
  ),
  movies: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 4l-3 6m10-6-3 6" />
    </>
  ),
  logs: (
    <>
      <rect x="5" y="3" width="15" height="18" rx="2" />
      <path d="M3 8h4m-4 4h4m-4 4h4M11 8h5m-5 4h4" />
    </>
  ),
  work: <path d="m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4" />,
  pipeline: (
    <>
      <circle cx="5" cy="6" r="2.5" />
      <circle cx="19" cy="6" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="M8 6h8M5 9v5q0 4 4 4h7" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  sort: <path d="m8 9 4-4 4 4m0 6-4 4-4-4" />,
  appearance: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4m8-4v4" />
    </>
  ),
  trash: <path d="M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7" />,
  sliders: <path d="M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z" />,
  columns: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m6-16v16" />
    </>
  ),
  close: <path d="M6 6l12 12M6 18 18 6" />,
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  external: <path d="M6 18 18 6M7 6h11v11" />,
  plusBox: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M8 12h8m-4-4v8" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 6 3 4v2H7v-2l3-4zM12 15v6" />
    </>
  ),
  chart: (
    <>
      <path d="M3 4v15h17M6 14l4-4 3 2 5-7" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M10 4v16" />
    </>
  ),
  page: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h5" />
    </>
  ),
  edit: (
    <>
      <path d="M12 19H5v-5L16 3l5 5-11 11M13 6l5 5" />
    </>
  ),
  arrow: <path d="m9 5 7 7-7 7" />,
  left: <path d="m15 5-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: (
    <>
      <path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 4 16 4 16 0v-13M4 12c0 4 16 4 16 0" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  logout: (
    <>
      <path d="M9 4H4v16h5M8 12h13m-5-5 5 5-5 5" />
    </>
  ),
  check: <path d="m4 12 5 5L20 6" />,
};
export function Icon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[name] || drawings.page}
    </svg>
  );
}
