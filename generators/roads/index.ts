/**
 * Roads domain (GPT chapters 05A and 05B): road profiles, surfaces, markings, cross-section
 * components, point features, junctions, bridges, tunnel portals, avalanche galleries, retaining
 * walls, rockfall protection and road ensembles. See docs/domains/roads.md.
 */
import type { Generator } from '../../core/generator.ts';
import { bridge } from './bridge.ts';
import { roadComponent } from './component.ts';
import { roadEnsemble } from './ensemble.ts';
import { roadFeature } from './feature.ts';
import { roadJunction } from './junction.ts';
import { roadMarking } from './marking.ts';
import { roadProfile } from './profile.ts';
import { roadSurface } from './surface.ts';
import { avalancheGallery, tunnelPortal } from './tunnel.ts';
import { retainingWall, rockfallBarrier } from './wall.ts';

export const generators: Generator[] = [
  roadProfile,
  roadSurface,
  roadMarking,
  roadComponent,
  roadFeature,
  roadJunction,
  bridge,
  tunnelPortal,
  avalancheGallery,
  retainingWall,
  rockfallBarrier,
  roadEnsemble,
];
