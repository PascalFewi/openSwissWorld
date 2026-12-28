/**
 * Generators every domain relies on: materials, trims, palettes, surfaces and ensembles.
 */
import type { Generator } from '../../core/generator.ts';
import { ensemble } from './ensemble.ts';
import { material, palette, surface, trim } from './library.ts';

export const generators: Generator[] = [material, trim, palette, surface, ensemble];
