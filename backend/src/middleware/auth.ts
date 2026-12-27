import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "FAN" | "ADMIN";
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const authorization = req.header("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new HttpError("Authentication required", 401);
  }

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) {
    throw new HttpError("Authentication required", 401);
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload & Partial<AuthUser>;
    if (
      typeof payload.id !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string" ||
      (payload.role !== "FAN" && payload.role !== "ADMIN")
    ) {
      throw new HttpError("Invalid authentication token", 401);
    }

    req.user = {
      id: payload.id,
      name: payload.name,
      email: payload.email,
      role: payload.role,
    };
    next();
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError("Invalid or expired authentication token", 401);
  }
}

export function authorize(...allowedRoles: AuthUser["role"][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new HttpError("Authentication required", 401);
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw new HttpError(` ${req.user.role}s are forbidden in here`, 403);
    }
    next();
  };
}
