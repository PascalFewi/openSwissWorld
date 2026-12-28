/**
 * Life: animals, utilities and infrastructure, road vehicles, the rider and the bike.
 * See docs/domains/life.md.
 */
import type { Generator } from '../../core/generator.ts';
import { animal } from './animal.ts';
import { bike } from './bike.ts';
import { bird } from './bird.ts';
import { powerLine, powerSupport } from './power.ts';
import { figure, rider } from './rider.ts';
import { penstock, snowCannon, solarField, towerMast, utilityBuilding, wasteContainers, windTurbine } from './structures.ts';
import { roadVehicle } from './vehicle.ts';

export const generators: Generator[] = [
  animal,
  bird,
  powerSupport,
  powerLine,
  towerMast,
  windTurbine,
  solarField,
  penstock,
  utilityBuilding,
  wasteContainers,
  snowCannon,
  roadVehicle,
  bike,
  rider,
  figure,
];
