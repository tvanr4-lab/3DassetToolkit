export type ToolId =
  | 'packager'
  | 'normal'
  | 'resizer'
  | 'pbr-converter'
  | 'atlas'
  | 'albedo-to-pbr'
  | 'seamless';

export type TextureMapType =
  | 'Albedo'
  | 'Normal'
  | 'Roughness'
  | 'Metallic'
  | 'AO'
  | 'Height'
  | 'Emission'
  | 'Opacity'
  | 'MaskMap'
  | 'Custom';

export const TEXTURE_MAP_TYPES: TextureMapType[] = [
  'Albedo',
  'Normal',
  'Roughness',
  'Metallic',
  'AO',
  'Height',
  'Emission',
  'Opacity',
  'MaskMap',
  'Custom',
];

export const DEFAULT_TYPE_SUFFIXES: Record<TextureMapType, string> = {
  Albedo: 'albedo',
  Normal: 'normal',
  Roughness: 'roughness',
  Metallic: 'metallic',
  AO: 'ao',
  Height: 'height',
  Emission: 'emission',
  Opacity: 'opacity',
  MaskMap: 'maskmap',
  Custom: 'custom',
};

export interface LoadedImage {
  file: File;
  url: string;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
}
