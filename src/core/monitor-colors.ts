/** The two standard monitor themes. Chart colours describe data, not button states. */
export const MONITOR_COLORS = {
    light: {
        bg: '#FFFFFF', paper: '#FFFFFF', pane: '#F4F4F4', ink: '#191A1C',
        sub: '#45474A', muted: '#62656A', line: '#D6D6D6', track: '#E8E8E8',
        accent: '#456300', soft: '#F2FDC8', highlight: '#456300', meter: '#E51986',
        short: '#0090B6', week: '#6D9100', bar: '#204BFF', selected: '#E51986',
        focus: '#28292C', ok: '#237245', retry: '#875600', fail: '#B5223D',
        c0: '#F0F0F0', c1: '#E51986', c2: '#007B9C', c3: '#5C7A00',
        c4: '#204BFF', c5: '#BB5400', c6: '#00825E', stripe: '#6C6E71',
        warning: '#9D5700', critical: '#C51229', unknown: '#63656B',
    },
    dark: {
        bg: '#141516', paper: '#1C1D1F', pane: '#262628', ink: '#F6F6F6',
        sub: '#D2D4D6', muted: '#B1B4BA', line: '#4C4C4E', track: '#3D3E3F',
        accent: '#D2FF51', soft: '#39421E', highlight: '#D2FF51', meter: '#FF72BC',
        short: '#28D5FE', week: '#C1F629', bar: '#769CFF', selected: '#FF72BC',
        focus: '#F9F9F9', ok: '#88DBA8', retry: '#FFD071', fail: '#FF92A0',
        c0: '#333436', c1: '#FF72BC', c2: '#28D5FE', c3: '#C1F629',
        c4: '#769CFF', c5: '#FF932D', c6: '#46E6A0', stripe: '#A3A6AA',
        warning: '#FFC14F', critical: '#FF848A', unknown: '#AEAFB5',
    },
} as const;
