type TimerHandle = ReturnType<typeof setTimeout>;

type Scheduler = {
  setTimeout(callback: () => void, delayMs: number): TimerHandle;
  clearTimeout(timer: TimerHandle): void;
};

export const SIMULATION_INTERVAL_MS = 1000;

const systemScheduler: Scheduler = {
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (timer) => clearTimeout(timer),
};

export class SimulationLoop {
  private enabled = false;
  private timer: TimerHandle | undefined;
  private inFlight: Promise<void> | undefined;

  get isEnabled(): boolean {
    return this.enabled;
  }

  constructor(
    private readonly deliver: () => Promise<unknown>,
    private readonly intervalMs = SIMULATION_INTERVAL_MS,
    private readonly scheduler: Scheduler = systemScheduler,
    private readonly logError: (error: unknown) => void = (error) =>
      console.error("Demo simulation delivery failed:", error),
  ) {}

  start(): void {
    if (this.enabled) {
      return;
    }
    this.enabled = true;
    this.schedule(0);
  }

  stop(): void {
    this.enabled = false;
    if (this.timer !== undefined) {
      this.scheduler.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  async stopAndWait(): Promise<void> {
    this.stop();
    await this.inFlight;
  }

  private schedule(delayMs: number): void {
    if (!this.enabled || this.timer !== undefined) {
      return;
    }
    this.timer = this.scheduler.setTimeout(() => {
      this.timer = undefined;
      void this.runOnce();
    }, delayMs);
  }

  private async runOnce(): Promise<void> {
    if (!this.enabled || this.inFlight) {
      return;
    }

    this.inFlight = Promise.resolve()
      .then(() => this.deliver())
      .then(() => undefined)
      .catch((error: unknown) => {
        this.logError(error);
      })
      .finally(() => {
        this.inFlight = undefined;
        this.schedule(this.intervalMs);
      });
    await this.inFlight;
  }
}
