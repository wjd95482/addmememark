/**
 * Decides when an interstitial may be shown.
 * AdMob policy: at most one per two user actions, and never right at app launch.
 * The interval therefore also counts from app start.
 */
export function createGate({ everyActions, minIntervalSeconds }, now = Date.now) {
  const every = Math.max(2, everyActions ?? 3);
  const interval = Math.max(0, minIntervalSeconds ?? 60) * 1000;
  let actions = 0;
  let last = now();
  return {
    /** Counts one user action and says whether an ad is allowed at this point. */
    action() {
      actions += 1;
      return actions >= every && now() - last >= interval;
    },
    /** Call when an ad was really shown. */
    shown() {
      actions = 0;
      last = now();
    },
  };
}
