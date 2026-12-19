export const DEFAULT_COOLDOWN_SECONDS = 60;

/** Whole seconds left until `until` (epoch ms), never negative. */
export const remainingSeconds = (until: number, now: number): number => Math.max(0, Math.ceil((until - now) / 1000));

/** Epoch ms when the cooldown ends. Falls back to the documented one minute if the server sent no delay. */
export const cooldownEnd = (now: number, retryAfterSeconds?: number): number =>
  now + (retryAfterSeconds && retryAfterSeconds > 0 ? retryAfterSeconds : DEFAULT_COOLDOWN_SECONDS) * 1000;

export const cooldownMessage = (seconds: number): string =>
  `This call was just scored. You can re-run it in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
