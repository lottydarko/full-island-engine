/**
 * Elevator arrival bell for the Warehouse War / Horror modes.
 *
 * Relocated out of the removed hotelSystems.ts (Dec 1, 2026): the bell
 * synthesis itself is shared game audio — the WarehouseWarDirector's
 * horror-mode elevator arrival has always rung it — so it survives the
 * hotel level's removal here, byte-for-byte the same sound.
 */
class ElevatorBellAudio {
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playElevatorBell(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(988, t0);
    g.gain.setValueAtTime(0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.88);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }
}

const sharedElevatorBellAudio = new ElevatorBellAudio();

export function playWarehouseElevatorBell(): void {
  sharedElevatorBellAudio.playElevatorBell();
}
