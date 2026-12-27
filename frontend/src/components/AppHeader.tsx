import { ChevronDown, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Brand, Button } from "./primitives";

export function AppHeader() {
  const { user, logout } = useAuth();
  return (
    <header className="app-header">
      <div className="header-inner">
        <Brand />
        <nav className="top-nav" aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Match centre
          </NavLink>
          {user?.role === "ADMIN" && (
            <NavLink
              to="/admin"
              className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              Controls
            </NavLink>
          )}
        </nav>
        <div className="header-actions">
          {user ? (
            <>
              <span className="user-chip">
                <UserRound size={15} aria-hidden="true" />
                <span>{user.name}</span>
                <span className={`role-tag role-${user.role.toLowerCase()}`}>
                  {user.role}
                </span>
              </span>
              <Button
                variant="quiet"
                className="logout-button"
                onClick={logout}
                aria-label="Log out"
              >
                <LogOut size={16} />
                <span>Log out</span>
              </Button>
            </>
          ) : (
            <>
              <Link className="header-login" to="/login">Log in</Link>
              <Link className="button button-primary header-join" to="/signup">
                Join the fans
                <ChevronDown size={15} className="join-arrow" />
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
