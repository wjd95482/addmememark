import { UserError } from './project.js';

/** The same calculation backwards: how many daily users a monthly goal takes. */
export function usersForGoal({ goal, impressions, ecpmLow, ecpmHigh, fillRate = 1 }) {
  for (const [name, v] of Object.entries({ goal, impressions, 'ecpm-low': ecpmLow, 'ecpm-high': ecpmHigh, 'fill-rate': fillRate })) {
    if (!Number.isFinite(v) || v <= 0) throw new UserError(`${name} must be a number above 0.`);
  }
  if (ecpmLow > ecpmHigh) throw new UserError('ecpm-low must not be greater than ecpm-high.');
  if (fillRate > 1) throw new UserError('fill-rate must be between 0 and 1.');
  const users = (ecpm) => Math.ceil((goal * 1000) / (ecpm * impressions * fillRate * 30));
  return { goal, dailyUsersBest: users(ecpmHigh), dailyUsersWorst: users(ecpmLow) };
}

/**
 * Monthly revenue range. eCPM is always supplied by the caller: it varies too much by
 * country, format and app category for a built-in default to be honest.
 */
export function estimate({ dau, impressions, ecpmLow, ecpmHigh, fillRate = 1 }) {
  for (const [name, v] of Object.entries({ dau, impressions, ecpmLow, ecpmHigh, fillRate })) {
    if (!Number.isFinite(v) || v < 0) throw new UserError(`${name} must be a number of 0 or more.`);
  }
  if (ecpmLow > ecpmHigh) throw new UserError('ecpm-low must not be greater than ecpm-high.');
  if (fillRate > 1) throw new UserError('fill-rate must be between 0 and 1.');
  const monthlyImpressions = dau * impressions * fillRate * 30;
  const at = (ecpm) => Math.round((monthlyImpressions * ecpm) / 10) / 100;
  return { monthlyImpressions: Math.round(monthlyImpressions), low: at(ecpmLow), high: at(ecpmHigh) };
}
