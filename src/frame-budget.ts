const sampleCount = 36;
const slowFrame = 22;
const minimumScale = 0.64;

export class FrameBudget {
  scale = 1;
  private frames = 0;
  private slowFrames = 0;
  private cleanWindows = 0;

  resetSample() {
    this.frames = this.slowFrames = this.cleanWindows = 0;
  }

  sample(milliseconds: number) {
    if (milliseconds <= 0) return false;
    this.frames++;
    if (milliseconds > slowFrame) this.slowFrames++;
    if (this.frames < sampleCount) return false;
    const previous = this.scale;
    if (this.slowFrames >= 7) {
      this.scale = Math.max(minimumScale, this.scale - 0.12);
      this.cleanWindows = 0;
    } else if (this.slowFrames <= 1) {
      this.cleanWindows++;
      if (this.cleanWindows >= 5) {
        this.scale = Math.min(1, this.scale + 0.08);
        this.cleanWindows = 0;
      }
    } else {
      this.cleanWindows = 0;
    }
    this.frames = this.slowFrames = 0;
    return this.scale !== previous;
  }
}
