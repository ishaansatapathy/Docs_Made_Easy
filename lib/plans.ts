// What docs cost. One payment, no subscription. The engine and the page read the same list.
/** So many docs are free for everybody. */
export const FREE = 1;
export const PLANS = {
  five: { docs: 5, rupees: 99 },
  ten: { docs: 10, rupees: 179 },
  fifteen: { docs: 15, rupees: 249 },
} as const satisfies Record<string, { docs: number; rupees: number }>;
export type PlanId = keyof typeof PLANS;
export const PLAN_IDS = Object.keys(PLANS) as [PlanId, ...PlanId[]];
/** How many docs somebody has, and how many of them have lessons made for them. open: a payment has begun and we do not know yet how it ended. */
export interface Room { used: number; total: number; open: boolean }
/** What the engine says about paying. on: one can buy. test: no real money moves. mine: of the person who has signed in. */
export interface Selling { on: boolean; test: boolean; mine?: Room }
