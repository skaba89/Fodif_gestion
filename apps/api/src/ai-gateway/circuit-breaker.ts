/** Opens after consecutive failures, then lets exactly one trial call through once the pause is over. */
export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private trialRunning = false;

  constructor(
    private readonly threshold = 3,
    private readonly pauseMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  tryAcquire(): boolean {
    if (this.openedAt === null) return true;
    if (this.trialRunning || this.now() - this.openedAt < this.pauseMs) return false;
    this.trialRunning = true;
    return true;
  }

  success(): void {
    this.failures = 0;
    this.openedAt = null;
    this.trialRunning = false;
  }

  failure(): void {
    this.failures += 1;
    if (this.trialRunning || this.failures >= this.threshold) this.openedAt = this.now();
    this.trialRunning = false;
  }
}
