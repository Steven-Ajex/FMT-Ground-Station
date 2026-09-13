interface WorkspaceIconProps {
  name: string
  size?: number
}

const paths: Record<string, string> = {
  flight: 'M12 3 3 20l9-4 9 4L12 3Zm0 0v13',
  route: 'M5 5h10a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h10M5 2v6M19 18v5',
  vtol: 'M4 6h16M12 6v13M8 15l4 4 4-4M4 3v6M20 3v6',
  sliders: 'M4 7h7m4 0h5M4 17h3m4 0h9M11 4v6M7 14v6',
  compass: 'M12 2v3m0 14v3M2 12h3m14 0h3M16 8l-3 5-5 3 3-5 5-3Z',
  radio:
    'M6 6a8 8 0 0 0 0 12m12-12a8 8 0 0 1 0 12M9 9a4 4 0 0 0 0 6m6-6a4 4 0 0 1 0 6M12 11v2',
  terminal: 'm5 6 5 6-5 6m8 0h6',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  chevron: 'm9 5 7 7-7 7',
  panel: 'M3 4h18v16H3V4Zm12 0v16',
  close: 'm6 6 12 12M6 18 18 6',
  connection: 'M4 14a8 8 0 0 1 16 0M7 17a5 5 0 0 1 10 0M11 20h2',
  clock: 'M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
}

export function WorkspaceIcon({ name, size = 20 }: WorkspaceIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.flight} />
    </svg>
  )
}
