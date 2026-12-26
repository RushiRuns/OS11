import React from 'react';

/** Line icons for a project's menus */
const PATHS = {
  group: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  sort: <path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16" />,
  filter: <path d="M22 3H2l8 9.46V19l4 2v-8.54z" />,
  milestone: <path d="M12 3l9 9-9 9-9-9z" />,
  template: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>
  ),
  export: <path d="M12 3v12M7 11l5 5 5-5M5 21h14" />,
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1" />
      <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" />
    </>
  ),
  someday: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  trash: <path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  pin: <path d="M12 16v6M8 3h8M9 3v7l-3 6h12l-3-6V3" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  folder: <path d="M3 6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  tools: <path d="M14.5 6a4.5 4.5 0 0 0-5 6L3 18.5l2.5 2.5 6.5-6.5a4.5 4.5 0 0 0 6-5l-3 3-3.5-3.5z" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 12 5 5 9-10" />,
  area: <path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  colour: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9h9" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="m6 9 6 6 6-6" />,
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  repeat: <path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />,
  done: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  pause: <path d="M9 5v14M15 5v14" />,
  note: <path d="M4 7h16M4 12h16M4 17h10" />,
  gauge: <path d="M4.5 18a9 9 0 1 1 15 0M12 14l4-4" />,
  flag: <path d="M5 21V4h12l-2 4 2 4H5" />,
  ruler: <path d="M4 16 16 4l4 4L8 20zM9 11l2 2M12 8l2 2" />,
  reset: <path d="M4 5v5h5M4.5 10a8 8 0 1 1 0 5" />,
  minus: <path d="M5 12h14" />,
  play: <path d="m8 5 11 7-11 7z" />,
};

export function ProjectMenuIcon({ name }: { name: keyof typeof PATHS }): React.ReactElement {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
