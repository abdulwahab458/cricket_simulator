import { Activity, LoaderCircle, Pause, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useSimulationMutation } from "../hooks/useMatchData";
import { getApiErrorMessage } from "../lib/api-client";
import type { Match, SimulationAction } from "../types/api";
import { Button, Card, Eyebrow, ErrorMessage } from "./primitives";

const actions: Array<{
  action: SimulationAction;
  label: string;
  icon: typeof Play;
  variant: "primary" | "secondary" | "danger";
}> = [
  { action: "START", label: "Start", icon: Play, variant: "primary" },
  { action: "PAUSE", label: "Pause", icon: Pause, variant: "secondary" },
  { action: "RESUME", label: "Resume", icon: Play, variant: "secondary" },
  { action: "RESTART", label: "Restart cycle", icon: RotateCcw, variant: "danger" },
];

export function AdminControls({ match }: { match: Match }) {
  const simulation = useSimulationMutation(match.id);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const runAction = (action: SimulationAction) => {
    setFeedback("");
    setError("");
    simulation.mutate(action, {
      onSuccess: (result) => {
        setFeedback(`Simulation is now ${result.simulationStatus.toLowerCase()}.`);
      },
      onError: (cause: unknown) => {
        setError(getApiErrorMessage(cause, "Simulation control failed."));
      },
    });
  };

  return (
    <Card className="admin-card">
      <div className="section-heading">
        <div>
          <Eyebrow>ADMIN ONLY</Eyebrow>
          <h2>Simulation controls</h2>
        </div>
        <span className="icon-bubble admin-bubble"><ShieldCheck size={17} /></span>
      </div>
      <div className="admin-status">
        <Activity size={15} />
        <span>Current status</span>
        <strong>{match.simulationStatus}</strong>
      </div>
      <div className="admin-actions">
        {actions.map(({ action, label, icon: Icon, variant }) => (
          <Button
            key={action}
            type="button"
            variant={variant}
            disabled={simulation.isPending}
            onClick={() => runAction(action)}
          >
            {simulation.isPending && simulation.variables === action
              ? <LoaderCircle className="spin" size={15} />
              : <Icon size={15} />}
            {label}
          </Button>
        ))}
      </div>
      {feedback && <p className="success-message" role="status">{feedback}</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <p className="panel-footnote">Changes are enforced and persisted by the backend.</p>
    </Card>
  );
}
