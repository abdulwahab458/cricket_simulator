import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, LoaderCircle, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../lib/api-client";
import { Brand, Button, ErrorMessage } from "../components/primitives";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});
type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });
  const demoAdmin = import.meta.env.DEV &&
      import.meta.env.VITE_DEMO_ADMIN_EMAIL?.trim() &&
      import.meta.env.VITE_DEMO_ADMIN_PASSWORD
    ? {
        email: import.meta.env.VITE_DEMO_ADMIN_EMAIL.trim(),
        password: import.meta.env.VITE_DEMO_ADMIN_PASSWORD,
      }
    : null;

  const submit = handleSubmit(async (values) => {
    setServerError("");
    try {
      await login(values);
      const destination = (location.state as { from?: { pathname?: string } } | null)
        ?.from?.pathname ?? "/";
      navigate(destination, { replace: true });
    } catch (error: unknown) {
      setServerError(getApiErrorMessage(error, "We couldn’t sign you in."));
    }
  });

  return (
    <main className="auth-page page-wrap">
      <section className="auth-panel">
        <div className="auth-brand-row">
          <Brand compact />
          <Link to="/" className="back-link">
            <ArrowLeft size={15} /> Back to match
          </Link>
        </div>
        <div className="auth-copy">
          <p className="eyebrow">WELCOME BACK</p>
          <h1>Get back in the game.</h1>
          <p>Your match is moving. Pick up right where you left off.</p>
        </div>
        <form className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
          <label className="field-label" htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            className="text-input"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && <span id="login-email-error" className="field-error">{errors.email.message}</span>}

          <div className="field-label-row">
            <label className="field-label" htmlFor="login-password">Password</label>
          </div>
          <input
            id="login-password"
            className="text-input"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "login-password-error" : undefined}
            {...register("password")}
          />
          {errors.password && <span id="login-password-error" className="field-error">{errors.password.message}</span>}
          {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
          <Button type="submit" disabled={isSubmitting} className="form-submit">
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : <LockKeyhole size={17} />}
            {isSubmitting ? "Signing in…" : "Sign in"}
            {!isSubmitting && <ArrowRight size={17} className="button-tail" />}
          </Button>
        </form>
        {demoAdmin && (
          <aside className="demo-credentials" aria-label="Assignment admin credentials">
            <div>
              <strong>Assignment admin login</strong>
              <span>Local development demo account</span>
            </div>
            <dl>
              <div><dt>Email</dt><dd>{demoAdmin.email}</dd></div>
              <div><dt>Password</dt><dd>{demoAdmin.password}</dd></div>
            </dl>
            <button
              className="demo-credentials-action"
              type="button"
              onClick={() => {
                setValue("email", demoAdmin.email);
                setValue("password", demoAdmin.password);
              }}
            >
              Fill login form
            </button>
          </aside>
        )}
        <p className="auth-switch">
          New to the stands? <Link to="/signup">Create an account</Link>
        </p>
        <p className="auth-note">Your account is protected with secure sign-in.</p>
      </section>
      <aside className="auth-aside">
        <div className="auth-aside-glow" />
        <div className="aside-match-label">
          <span className="status-dot" /> LIVE MATCH CENTRE
        </div>
        <div className="aside-score">
          <div className="aside-team"><span className="team-monogram">IN</span><span>INDIA</span></div>
          <strong>—</strong>
          <div className="aside-team"><span className="team-monogram team-monogram-gold">AU</span><span>AUSTRALIA</span></div>
        </div>
        <div className="aside-tagline">
          <span>Every ball.</span>
          <span>Every fan.</span>
          <span>Right here.</span>
        </div>
        <p className="aside-footnote">India vs Australia · T20</p>
      </aside>
    </main>
  );
}
