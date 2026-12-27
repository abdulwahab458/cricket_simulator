const CHAT_RATE_LIMIT = 5;
const CHAT_RATE_WINDOW_MS = 10_000;

type Reservation = {
  id: number;
  timestamp: number;
  pending: boolean;
};

export class ChatRateLimiter {
  private readonly reservationsByUser = new Map<string, Reservation[]>();
  private nextReservationId = 1;

  reserve(userId: string, now = Date.now()): number | null {
    for (const [activeUserId, reservations] of this.reservationsByUser) {
      const valid = reservations.filter(
        (reservation) =>
          reservation.pending ||
          now - reservation.timestamp < CHAT_RATE_WINDOW_MS,
      );
      if (valid.length === 0) {
        this.reservationsByUser.delete(activeUserId);
      } else if (valid.length !== reservations.length) {
        this.reservationsByUser.set(activeUserId, valid);
      }
    }
    const active = (this.reservationsByUser.get(userId) ?? []).filter(
      (reservation) =>
        reservation.pending ||
        now - reservation.timestamp < CHAT_RATE_WINDOW_MS,
    );
    if (active.length >= CHAT_RATE_LIMIT) {
      this.reservationsByUser.set(userId, active);
      return null;
    }

    const reservationId = this.nextReservationId++;
    active.push({ id: reservationId, timestamp: now, pending: true });
    this.reservationsByUser.set(userId, active);
    return reservationId;
  }

  commit(userId: string, reservationId: number, now = Date.now()): void {
    const active = this.reservationsByUser.get(userId) ?? [];
    const reservation = active.find((entry) => entry.id === reservationId);
    if (reservation) {
      reservation.timestamp = now;
      reservation.pending = false;
    } else {
      active.push({ id: reservationId, timestamp: now, pending: false });
    }
    this.reservationsByUser.set(userId, active);
  }

  release(userId: string, reservationId: number): void {
    const active = this.reservationsByUser.get(userId);
    if (!active) {
      return;
    }
    const remaining = active.filter(
      (reservation) => reservation.id !== reservationId,
    );
    if (remaining.length === 0) {
      this.reservationsByUser.delete(userId);
    } else {
      this.reservationsByUser.set(userId, remaining);
    }
  }
}

export const chatRateLimiter = new ChatRateLimiter();
