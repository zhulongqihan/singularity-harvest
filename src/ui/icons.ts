const paths: Record<string, string> = {
  archive: '<path d="M4 7h16v14H4zM3 3h18v4H3zM9 11h6m-5 3h4"/>',
  orbit: '<circle cx="12" cy="12" r="5.6"/><ellipse cx="12" cy="12" rx="11" ry="3.1" transform="rotate(-33 12 12)"/>',
  audio: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m2-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  settings: '<path d="M4 6h7m5 0h4M4 12h2m5 0h9M4 18h10m5 0h1"/><circle cx="13.5" cy="6" r="2.3"/><circle cx="8.5" cy="12" r="2.3"/><circle cx="16.5" cy="18" r="2.3"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
  time: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>',
  dust: '<path d="m12 2 7 10-7 10-7-10zM5 12h14M12 2v20"/>',
  core: '<path d="m12 2 9 5v10l-9 5-9-5V7zM12 7l5 5-5 5-5-5z"/>'
}
export function icon(name: string, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

const specimens = [
  '<path d="m24 5 16 9v20l-16 9-16-9V14z" fill="#175260"/><path d="m24 5 8 13-2 14-6 11-10-15 2-12z" fill="#64f3ff"/><path d="m8 14 8 2 16 2 8-4m-26 14 16 4 10 2M24 5v0" />',
  '<path d="m24 2 5 12 9 1-1 9 5 7-11 3-7 12-4-12-13-4 6-8-1-8 9-1z" fill="#aa712f"/><path d="m24 2 5 12-5 13-4 7-7-12 8-9z" fill="#ffe08b"/><path d="m13 22 11 5 13-3m-13 3 0 19m0-19 14-12"/>',
  '<path d="m24 3 5 11 6-3-1 10 10 10-13 2-7 10-5-9-15-1 9-12-1-10 7 5z" fill="#83334a"/><path d="m24 7 5 13-5 13-9-11z" fill="#ff7794"/><path d="m4 33 20-8 20 6m-20-6v18"/>',
  '<path d="m43 3-12 24-10 12-12 3 1-13 8-11z" fill="#693978"/><path d="m43 3-18 23-16 16 5-13z" fill="#e4a8ff"/><path d="m10 29 15-3 6 1m-10 12 4-13m12-20-9 5m9 8-5 9"/>'
]
export function crystalIcon(index: number) {
  return `<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width=".85" stroke-linejoin="round">${specimens[index]}</svg>`
}

