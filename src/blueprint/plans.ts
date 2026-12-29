// Where the rooms of each floor plan are, and their doorways. Code comes in at the left and
// leaves at the right. Places and sizes are parts of the whole plan, from 0 to 1. On a phone
// the plan is turned, so that the code moves down. The rooms' names are in blueprint.yaml.

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface Room {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where each doorway starts and ends, as parts of the wall it's in. */
  doorways: Partial<Record<Side, [from: number, to: number]>>;
}

export interface Plan {
  rooms: Room[];
  /** Doorways that start closed, in the order that the code asks for them. */
  asks?: string[];
}

export const entrance = { x: 0.04, y: 0.5 };
export const exit = { x: 0.96, y: 0.5 };

export const plans = {
  restarted: {
    rooms: [
      {
        id: 'model',
        x: 0.18,
        y: 0.07,
        width: 0.25,
        height: 0.46,
        doorways: { left: [0.45, 0.8], bottom: [0.3, 0.65], right: [0.4, 0.75] },
      },
      {
        id: 'dtos',
        x: 0.3,
        y: 0.66,
        width: 0.25,
        height: 0.27,
        doorways: { left: [0.25, 0.75], right: [0.25, 0.75] },
      },
      {
        id: 'api',
        x: 0.6,
        y: 0.2,
        width: 0.22,
        height: 0.44,
        doorways: { left: [0.3, 0.65], bottom: [0.3, 0.65], right: [0.4, 0.75] },
      },
    ],
  },
  quiz: {
    rooms: [
      {
        id: 'answers',
        x: 0.28,
        y: 0.16,
        width: 0.2,
        height: 0.36,
        doorways: { left: [0.35, 0.8], bottom: [0.3, 0.7], right: [0.35, 0.8] },
      },
      {
        id: 'questions',
        x: 0.62,
        y: 0.36,
        width: 0.18,
        height: 0.38,
        doorways: { left: [0.2, 0.7], right: [0.1, 0.55] },
      },
      {
        id: 'scores',
        x: 0.38,
        y: 0.7,
        width: 0.18,
        height: 0.25,
        doorways: { top: [0.3, 0.7], right: [0.25, 0.75] },
      },
    ],
  },
  family: {
    rooms: [
      {
        id: 'names',
        x: 0.19,
        y: 0.08,
        width: 0.2,
        height: 0.34,
        doorways: { left: [0.35, 0.85], right: [0.35, 0.85] },
      },
      {
        id: 'years',
        x: 0.33,
        y: 0.58,
        width: 0.2,
        height: 0.38,
        doorways: { left: [0.2, 0.75], right: [0.2, 0.75] },
      },
      {
        id: 'notes',
        x: 0.62,
        y: 0.14,
        width: 0.2,
        height: 0.42,
        doorways: { left: [0.3, 0.75], bottom: [0.3, 0.7] },
      },
    ],
    asks: ['names-left', 'names-right', 'years-left', 'years-right', 'notes-left', 'notes-bottom'],
  },
} satisfies Record<string, Plan>;

export type PlanName = keyof typeof plans;
