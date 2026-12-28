/**
 * Environment domain: sky and light, far terrain, ground cover and biomes.
 * GPT chapters 01 (Alpine light, ground studies) and 10 (seasons and weather).
 */
import type { Generator } from '../../core/generator.ts';
import { biome } from './biome.ts';
import { farTerrain } from './far-terrain.ts';
import { groundCover } from './ground-cover.ts';
import { sky } from './sky.ts';

export const generators: Generator[] = [sky, farTerrain, groundCover, biome];
