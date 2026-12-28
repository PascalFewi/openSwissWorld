/**
 * Vegetation and natural objects: trees, shrubs, hedges, ground plants, rocks, deadwood.
 * Woodland and verge compositions are ensembles (generic kind) in catalogue/ensembles/forest
 * and catalogue/ensembles/vegetation.
 */
import type { Generator } from '../../core/generator.ts';
import { deadwood } from './deadwood.ts';
import { groundPlant } from './ground-plant.ts';
import { hedge } from './hedge.ts';
import { shrub, tree } from './plant.ts';
import { rock } from './rock.ts';

export const generators: Generator[] = [tree, shrub, hedge, groundPlant, rock, deadwood];
