import { ArrowLeft, CircleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { AdminControls } from "../components/AdminControls";
import { useMatchesQuery } from "../hooks/useMatchData";
import { getApiErrorMessage } from "../lib/api-client";

export function AdminPage() {
  const matches = useMatchesQuery();
  const match = matches.data?.find((item) => item.id === "demo");

  return (
    <main className="page-wrap admin-page">
      <Link to="/" className="back-link"><ArrowLeft size={15} /> Back to match centre</Link>
      <p className="eyebrow">KRIKBUZZ OPERATIONS</p>
      <h1>Match controls</h1>
      <p className="page-intro">Manage the demo simulation. Every action is verified and persisted by the backend.</p>
      {matches.isLoading ? (
        <div className="skeleton skeleton-card" />
      ) : matches.isError ? (
        <p className="inline-state error-state" role="alert">
          <CircleAlert size={16} /> {getApiErrorMessage(matches.error, "Match state is unavailable.")}
        </p>
      ) : match ? (
        <AdminControls match={match} />
      ) : (
        <p className="inline-state">The demo match is not available.</p>
      )}
    </main>
  );
}
