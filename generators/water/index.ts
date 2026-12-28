/**
 * Water domain (GPT chapter 03): water surfaces, structures, boats and gravel bars.
 * Shores and river compositions are generic ensembles (catalogue/ensembles/water/).
 */
import type { Generator } from '../../core/generator.ts';
import { boat } from './boats.ts';
import { gravelBar } from './gravel-bar.ts';
import { waterBarrier, waterPier, waterQuay, waterSlipway } from './structures.ts';
import { waterSurface } from './surface.ts';
import { waterStudyKind } from './shore-study.ts';

export const generators: Generator[] = [waterSurface, waterBarrier, waterPier, waterQuay, waterSlipway, boat, gravelBar, waterStudyKind];
