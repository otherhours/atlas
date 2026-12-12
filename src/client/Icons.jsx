import React from 'react';

const drawings = {
  search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
  pin: <><path d="M9 3h6l-1 6 3 4v2H7v-2l3-4zM12 15v6"/></>,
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
