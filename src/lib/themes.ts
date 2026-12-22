export interface ThemePreset {
  id: string;
  name: string;
  /** Small preview gradient for the Settings grid. */
  swatch: string;
}

/** Built-in background scenes. They are pure CSS gradients, so they cost no storage and work offline. */
export const THEME_PRESETS: ThemePreset[] = [
  { id: 'none', name: 'Plain', swatch: 'linear-gradient(135deg, #f4f5fb, #e9e5ff)' },
  { id: 'aurora', name: 'Aurora', swatch: 'linear-gradient(135deg, #818cf8, #34d399 55%, #f472b6)' },
  { id: 'sunset', name: 'Sunset', swatch: 'linear-gradient(135deg, #fb923c, #f43f5e 55%, #fbbf24)' },
  { id: 'ocean', name: 'Ocean', swatch: 'linear-gradient(135deg, #38bdf8, #2563eb 55%, #2dd4bf)' },
  { id: 'forest', name: 'Forest', swatch: 'linear-gradient(135deg, #22c55e, #0d9488 55%, #a3e635)' },
  { id: 'blossom', name: 'Blossom', swatch: 'linear-gradient(135deg, #f472b6, #a78bfa 55%, #fdba74)' },
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #1e1b4b, #4338ca 55%, #0f172a)' },
 { id: 'lavender', name: 'Lavender', swatch: 'linear-gradient(135deg, #c4b5fd, #e9d5ff 55%, #a5b4fc)' },
 { id: 'ember', name: 'Ember', swatch: 'linear-gradient(135deg, #ef4444, #f97316 55%, #be123c)' },
 { id: 'mint', name: 'Mint', swatch: 'linear-gradient(135deg, #6ee7b7, #5eead4 55%, #86efac)' },
 { id: 'rose', name: 'Rose', swatch: 'linear-gradient(135deg, #fb7185, #f472b6 55%, #fda4af)' },
 { id: 'slate', name: 'Slate', swatch: 'linear-gradient(135deg, #64748b, #334155 55%, #475569)' },
 { id: 'sand', name: 'Sand', swatch: 'linear-gradient(135deg, #d9b482, #fbe0b2 55%, #cbd5e1)' },
 { id: 'candy', name: 'Candy', swatch: 'linear-gradient(135deg, #f0abfc, #67e8f9 55%, #fda4af)' },
];
