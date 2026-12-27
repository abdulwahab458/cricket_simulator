import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, LoaderCircle, UserPlus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../lib/api-client";
import { Brand, Button, ErrorMessage } from "../components/primitives";

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters.").max(128),
});
type SignupValues = z.infer<typeof signupSchema>;

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) });

  const submit = handleSubmit(async (values) => {
    setServerError("");
    try {
      await signup(values);
      navigate("/", { replace: true });
    } catch (error: unknown) {
      setServerError(getApiErrorMessage(error, "We couldn’t create your account."));
    }
  });

  return (
    <main className="auth-page page-wrap">
      <section className="auth-panel">
        <div className="auth-brand-row">
          <Brand compact />
          <Link to="/" className="back-link"><ArrowLeft size={15} /> Back to match</Link>
        </div>
        <div className="auth-copy">
          <p className="eyebrow">PULL UP A SEAT</p>
          <h1>Good cricket is better together.</h1>
          <p>Make your call, follow every delivery, and join the conversation.</p>
        </div>
        <form className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
          <label className="field-label" htmlFor="signup-name">Your name</label>
          <input
            id="signup-name"
            className="text-input"
            autoComplete="name"
            placeholder="How should fans know you?"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "signup-name-error" : undefined}
            {...register("name")}
          />
          {errors.name && <span id="signup-name-error" className="field-error">{errors.name.message}</span>}

          <label className="field-label" htmlFor="signup-email">Email address</label>
          <input
            id="signup-email"
            className="text-input"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "signup-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && <span id="signup-email-error" className="field-error">{errors.email.message}</span>}

          <label className="field-label" htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
            className="text-input"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "signup-password-error" : undefined}
            {...register("password")}
          />
          {errors.password && <span id="signup-password-error" className="field-error">{errors.password.message}</span>}
          {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
          <Button type="submit" disabled={isSubmitting} className="form-submit">
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : <UserPlus size={17} />}
            {isSubmitting ? "Creating account…" : "Create fan account"}
            {!isSubmitting && <ArrowRight size={17} className="button-tail" />}
          </Button>
        </form>
        <p className="auth-switch">
          Already in the stands? <Link to="/login">Sign in</Link>
        </p>
        <p className="auth-note">Fan accounts are created with the FAN role.</p>
      </section>
      <aside className="auth-aside">
        <div className="auth-aside-glow" />
        <div className="aside-match-label"><span className="status-dot" /> MADE FOR MATCH DAY</div>
        <div className="aside-score aside-score-stack">
          <div className="team-monogram team-monogram-large">K</div>
          <strong>THE GAME<br />IS BETTER<br /><em>TOGETHER.</em></strong>
        </div>
        <div className="aside-tagline">
          <span>Predict the over.</span>
          <span>Back your team.</span>
          <span>Keep it classy.</span>
        </div>
        <p className="aside-footnote">Krikbuzz Live · Your seat is waiting</p>
      </aside>
    </main>
  );
}
