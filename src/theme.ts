export type FleetThemeId = 'grafite-azul' | 'central-operacoes' | 'azul-marinho-vidro' | 'infernalista' | 'claro-moderno';
export interface FleetTheme { id: FleetThemeId; name: string; description: string; mode: 'light'|'dark'; bg: string; panel: string; text: string; accent: string; }
export const FLEET_THEMES: FleetTheme[] = [
  { id:'grafite-azul', name:'Grafite Azul', description:'Grafite escuro com azul', mode:'dark', bg:'#0f172a', panel:'#1e293b', text:'#e2e8f0', accent:'#38bdf8' },
  { id:'central-operacoes', name:'Central de Operações', description:'Preto com verde neon', mode:'dark', bg:'#050807', panel:'#0d1512', text:'#d1fae5', accent:'#22c55e' },
  { id:'azul-marinho-vidro', name:'Azul Marinho Vidro', description:'Marinho profundo com ciano', mode:'dark', bg:'#0b1226', panel:'#112233', text:'#e0f2fe', accent:'#22d3ee' },
  { id:'infernalista', name:'Infernalista', description:'Roxo sombrio com laranja', mode:'dark', bg:'#160a24', panel:'#251239', text:'#f3e8ff', accent:'#f97316' },
  { id:'claro-moderno', name:'Claro Moderno', description:'Claro e limpo com verde-azulado', mode:'light', bg:'#f8fafc', panel:'#ffffff', text:'#0f172a', accent:'#0d9488' },
];
export function getFleetTheme(id: string | null | undefined): FleetTheme { return FLEET_THEMES.find(t=>t.id===id) ?? FLEET_THEMES[0]; }
export function applyFleetTheme(theme: FleetTheme) {
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.classList.toggle('dark', theme.mode === 'dark');
  root.style.setProperty('--fc-bg', theme.bg);
  root.style.setProperty('--fc-panel', theme.panel);
  root.style.setProperty('--fc-text', theme.text);
  root.style.setProperty('--fc-accent', theme.accent);
}
