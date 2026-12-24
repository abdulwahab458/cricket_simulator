import type { RequestHandler } from "express";
import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";
import {
  createToken,
  hashPassword,
  publicUser,
  verifyPassword,
  type AuthUser,
} from "./auth.helpers.js";

export const signup: RequestHandler = async (req, res) => {
  const { email, password, name } = req.body as {
    email: string;
    password: string;
    name: string;
  };

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw new HttpError("Email is already registered", 409);
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        role: "FAN",
      },
    });
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new HttpError("Email is already registered", 409);
    }
    throw error;
  }

  const authUser: AuthUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  res.status(201).json({
    token: createToken(authUser),
    user: publicUser(authUser),
  });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = req.body as {
    email: string;
    password: string;
  };

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError("Invalid email or password", 401);
  }

  const authUser: AuthUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  res.json({
    token: createToken(authUser),
    user: publicUser(authUser),
  });
};

export const me: RequestHandler = (req, res) => {
  if (!req.user) {
    throw new HttpError("Authentication required", 401);
  }
  res.json({ user: publicUser(req.user) });
};
