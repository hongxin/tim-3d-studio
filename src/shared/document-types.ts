/** Semantic document vocabulary shared by the core and the browser contract. */
export type Unit = 'm' | 'cm' | 'mm' | 'um' | 'in' | 'ft';

export interface Material {
  /** Display sRGB color (#RRGGBB). Converted to linear for glTF/PBR. */
  color: string;
  metallic: number;
  roughness: number;
  opacity: number;
  name?: string;
}

export type HistoryActor = 'agent' | 'human' | 'system';

export interface HistoryEntry {
  id: string;
  rev: number;
  actor: HistoryActor;
  action: string;
  label: string;
  at: string;
}
