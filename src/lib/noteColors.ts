import type { AppNote } from './types';

export const noteColors = [
  { name: 'Lavanda', value: '#dfd3f4' },
  { name: 'Rosa', value: '#f4c8dc' },
  { name: 'Coral', value: '#f0c7b9' },
  { name: 'Amarillo', value: '#f4dea8' },
  { name: 'Verde lima', value: '#dfe8b7' },
  { name: 'Menta', value: '#c2e6d5' },
  { name: 'Azul', value: '#c9def4' },
  { name: 'Turquesa', value: '#a7dfdf' },
  { name: 'Gris', value: '#d7dbe4' },
] as const;

export function getNoteColor(note: AppNote): string | null {
  const saved = note.properties?.note_color;
  const value = saved === undefined ? note.color : saved;
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

export function noteColorText(color: string): '#000000' | '#ffffff' {
  const channels = [1, 3, 5].map(index => {
    const channel = parseInt(color.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? '#000000' : '#ffffff';
}
