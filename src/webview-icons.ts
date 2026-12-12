// Decorative marks share a 16-unit grid. Keep fill on the path because some
// host and toolbar rules set fill on the outer SVG.
function icon(path: string, size = 14, className = 'icon'): string {
    return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const clock = icon('M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM8 4v4l3 1.5');
const chat = icon('M2 2.5h12v9H8l-3.5 2.7v-2.7H2ZM5 6h6M5 8.5h3');
const lens = 'M11.5 6.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM10 10l4.5 4.5';
const lockBody = 'M3 7h10v7H3ZM8 10v1';

export const ICON = {
    chart: icon('M2 2v12h12M5 10V8M9 10V4M13 10V6'),
    clock,
    chat,
    compress: icon('M2 2l4 4M2 6h4V2m8 12-4-4m0 4v-4h4M14 2l-4 4m0-4v4h4M2 14l4-4m0 4v-4H2'),
    refresh: icon('M14 2v4h-4m4 0a6 6 0 1 0-.6 5'),
    bolt: icon('M9.5 1 2.8 9H7l-.5 6 6.7-8H9Z'),
    user: icon('M11 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM2.5 14a5.7 4.5 0 0 1 11 0'),
    image: icon('M1.5 2.5h13v11h-13ZM2 12l4-5 3.5 4 2-2 3 3M11 5.5h.1', 10),
    shield: icon('M8 1.3 2.5 3.4v4q0 4.5 5.5 7.3 5.5-2.8 5.5-7.3v-4ZM5.5 8l1.7 1.7 3.5-3.8'),
    git: icon('M8 1 1 8l7 7 7-7ZM5 4l6 6M8 7v4'),
    branch: icon('M4 5v6m0-1c0-4 8 0 8-5M6 3a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM14 3a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM6 13a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z'),
    star: icon('M8 1.3l2 4.3 4.7.6-3.4 3.3.8 4.7L8 12l-4.1 2.2.8-4.7-3.4-3.3L6 5.6Z'),
    copy: icon('M5.5 5.5h9v9h-9ZM2 10V2h8'),
    database: icon('M2.5 4a5.5 2.5 0 1 0 11 0 5.5 2.5 0 1 0-11 0Zm0 0v8a5.5 2.5 0 0 0 11 0V4M2.5 8a5.5 2.5 0 0 0 11 0'),
    file: icon('M3 1.5h6l4 4v9H3ZM9 2v4h4M6 9h4M6 11.5h3'),
    folder: icon('M1.5 3h5l2 2h6v8.5h-13ZM2 7h12'),
    timeline: clock,
    trash: icon('M2 4h12M6 4V2h4v2M4 4l.5 10h7L12 4M7 7v4M9 7v4'),
    zoom: icon(lens + 'M4 6.5h5M6.5 4v5'),
    search: icon(lens),
    externalLink: icon('M6 3H2v11h11v-4M9 2h5v5M14 2 7 9'),
    windows: icon('M2 3l12-1.5v13L2 13ZM2 8h12M7 3v10'),
    heart: icon('M8 14C6 12 1.5 9 1.5 5.5A3.5 3.5 0 0 1 8 3.7a3.5 3.5 0 0 1 6.5 1.8C14.5 9 10 12 8 14Z'),
    overview: icon('M2 2h5v5H2ZM9 2h5v5H9ZM2 9h5v5H2ZM9 9h5v5H9Z'),
    requests: icon('M2 12.5h12M4 9.5v-3M8 9.5v-6M12 9.5v-4.5'),
    sessions: chat,
    context: icon('M8 1.5a6.5 6.5 0 1 0 6.5 6.5H8ZM10.5 1.8a6.5 6.5 0 0 1 3.7 3.7h-3.7Z'),
    usage: icon('M2 3h12v11H2ZM2 6.5h12M5 1.5v3m6-3v3'),
    quotas: icon('M2 11.5a6 6 0 1 1 12 0M8 9l3-3M5 13h6'),
    settings: icon('M2 4h2m3 0h7M2 8h7m3 0h2M2 12h3m3 0h6M4 2.5h3v3H4ZM9 6.5h3v3H9ZM5 10.5h3v3H5Z'),
    about: icon('M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM8 7.5v4M8 4.5v.2'),
    help: icon('M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM6 6a2 2 0 1 1 3 1.7Q8 8.2 8 9.3M8 11.5v.1'),
    lock: icon(lockBody + 'M5 7V5a3 3 0 0 1 6 0v2'),
    unlock: icon(lockBody + 'M5 7V5a3 3 0 0 1 5.6-1.5'),
    close: icon('M4 4l8 8m0-8-8 8'),
    chevron: icon('M4 6l4 4 4-4', 12, 'native-hud-toggle-chevron'),
} as const;
