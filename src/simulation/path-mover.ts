import type { LatLng } from '@/types';
import { distanceM, interpolate } from '@/utils/geo';

/** Avanza un punto a lo largo de una ruta (lista de coordenadas) */
export class PathMover {
  private index = 0;
  private offsetM = 0;

  constructor(private readonly path: LatLng[]) {}

  get done(): boolean {
    return this.index >= this.path.length - 1;
  }

  get target(): LatLng {
    return this.path[this.path.length - 1];
  }

  position(): LatLng {
    return this.advance(0);
  }

  advance(meters: number): LatLng {
    let left = meters;
    while (this.index < this.path.length - 1) {
      const a = this.path[this.index];
      const b = this.path[this.index + 1];
      const len = distanceM(a, b);
      const rest = len - this.offsetM;
      if (left < rest) {
        this.offsetM += left;
        return interpolate(a, b, len === 0 ? 1 : this.offsetM / len);
      }
      left -= rest;
      this.index++;
      this.offsetM = 0;
    }
    return this.path[this.path.length - 1];
  }

  remainingM(): number {
    if (this.done) {
      return 0;
    }
    let total = distanceM(this.position(), this.path[this.index + 1]);
    for (let i = this.index + 1; i < this.path.length - 1; i++) {
      total += distanceM(this.path[i], this.path[i + 1]);
    }
    return total;
  }
}
