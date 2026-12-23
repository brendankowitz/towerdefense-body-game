import { describe, expect, it } from 'vitest';
import { BODY_NODES } from '@game/content/body';
import { POSE_WIDTH, SHORTEST, TALLEST, poseFor, poseHeightFor } from './bodyPose';

const HEIGHTS = [SHORTEST, 330, 370, 410, 450, TALLEST];

describe('the figure’s stance', () => {
  it('stands exactly as content draws it when there is room', () => {
    expect(poseFor(TALLEST).nodes).toEqual(BODY_NODES);
  });

  it('uses the height there is, between the shortest and tallest it can stand', () => {
    expect(poseHeightFor(POSE_WIDTH, 400)).toBe(400);
    expect(poseHeightFor(POSE_WIDTH, 100)).toBe(SHORTEST);
    expect(poseHeightFor(POSE_WIDTH * 3, 5000)).toBe(TALLEST);
    // A narrower box is drawn smaller, so the same height holds a taller figure.
    expect(poseHeightFor(POSE_WIDTH / 2, 200)).toBe(400);
  });

  it('keeps every region on the picture and off its neighbours in every stance', () => {
    for (const height of HEIGHTS) {
      const nodes = poseFor(height).nodes.filter((node) => node.connective !== true);
      for (const node of nodes) {
        expect(node.x - node.r, `${node.id} at ${String(height)}`).toBeGreaterThan(0);
        expect(node.x + node.r, `${node.id} at ${String(height)}`).toBeLessThan(POSE_WIDTH);
        expect(node.y - node.r, `${node.id} at ${String(height)}`).toBeGreaterThan(0);
        expect(node.y + node.r, `${node.id} at ${String(height)}`).toBeLessThan(height);
        for (const other of nodes) {
          if (other === node) continue;
          expect(
            Math.hypot(node.x - other.x, node.y - other.y),
            `${node.id} and ${other.id} at ${String(height)}`,
          ).toBeGreaterThan(node.r + other.r);
        }
      }
    }
  });
});
