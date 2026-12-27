import { Radio } from "lucide-react";
import type { ConnectionStatus } from "../hooks/useMatchSocket";

const statusLabel: Record<ConnectionStatus, string> = {
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
  disconnected: "Offline",
};

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return (
    <span className={`connection-badge connection-${status}`}>
      <Radio size={14} aria-hidden="true" />
      <span>{statusLabel[status]}</span>
    </span>
  );
}
