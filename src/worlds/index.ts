import type { World } from '../core/world';
import { DioramaWorld } from './diorama';
import { WahlenWorld } from './wahlen';
import { StudioWorld } from './studio';
import { ForensicWorld } from './forensic';
import { LabWorld } from './lab';
import { IntimateWorld } from './intimate';

export function createWorlds(): World[] {
  return [
    new DioramaWorld(),
    new WahlenWorld(),
    new StudioWorld(),
    new ForensicWorld(),
    new LabWorld(),
    new IntimateWorld(),
  ];
}
