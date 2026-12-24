import type { TextureMapType } from '../types';

export function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot === -1) return '';
  return filename.slice(dot + 1).toLowerCase();
}

export function getBaseName(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot === -1) return filename;
  return filename.slice(0, dot);
}

export function detectTextureType(filename: string): TextureMapType {
  const lower = getBaseName(filename).toLowerCase();

  const rules: Array<{ type: TextureMapType; tokens: string[] }> = [
    { type: 'MaskMap', tokens: ['maskmap', 'mask_map', 'hdrpmask', 'arm', 'orm'] },
    { type: 'Normal', tokens: ['normal', 'norm', 'nrm', 'nor', '_n', '-n', 'bump'] },
    { type: 'Roughness', tokens: ['roughness', 'rough', 'rgh', '_r'] },
    { type: 'Metallic', tokens: ['metallic', 'metalness', 'metal', 'met', '_m'] },
    { type: 'AO', tokens: ['ambientocclusion', 'occlusion', 'ao', 'occ'] },
    { type: 'Height', tokens: ['height', 'displacement', 'disp', 'hgt'] },
    { type: 'Emission', tokens: ['emission', 'emissive', 'emit', 'glow'] },
    { type: 'Opacity', tokens: ['opacity', 'alpha', 'transp', 'cutout'] },
    {
      type: 'Albedo',
      tokens: ['albedo', 'basecolor', 'base_color', 'diffuse', 'diff', 'color', 'alb', 'bc', 'col', 'basemap'],
    },
  ];

  for (const rule of rules) {
    for (const token of rule.tokens) {
      if (token.startsWith('_') || token.startsWith('-')) {
        if (lower.endsWith(token) || lower.includes(token + '_') || lower.includes(token + '-')) {
          return rule.type;
        }
      } else {
        const re = new RegExp(`(^|[_\\-.\\s])${token}($|[_\\-.\\s0-9])`, 'i');
        if (re.test(lower) || lower.includes(token)) {
          return rule.type;
        }
      }
    }
  }

  return 'Custom';
}
