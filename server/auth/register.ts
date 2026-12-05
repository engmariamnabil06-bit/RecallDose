import bcrypt from "bcryptjs";
import { db } from "../db.js";

type RegisterInput = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  university?: string;
  faculty?: string;
  year?: string;
  specialization?: string;
};

export async function registerUser(input: RegisterInput) {
  const email = input.email.trim().toLowerCase();

  if (!email || !email.includes("@")) {
    throw new Error("Invalid email");
  }

  if (!input.password || input.password.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }

  if (!input.firstName?.trim() || !input.lastName?.trim()) {
    throw new Error("First name and last name are required");
  }

  // Check if email already exists
  const existingUser = await db.orm.public.User
    .where({ email })
    .first();

  if (existingUser) {
    throw new Error("Email already registered");
  }

  // Hash password
  const passwordHash = await bcrypt.hash(input.password, 12);

  // Create user
  const user = await db.orm.public.User.create({
    email,
    passwordHash,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
  });

  try {
    const trialStartedAt = new Date();
    const trialEndsAt = new Date(trialStartedAt.getTime() + 60 * 24 * 60 * 60 * 1000);

    // Every new student starts with a full-access 60-day trial.
    await db.orm.public.Subscription.create({
      userId: user.id,
      plan: "FREE_TRIAL",
      status: "TRIALING",
      trialStartedAt,
      trialEndsAt,
    });

    // Create the learner profile before returning a usable account.
    await db.orm.public.Profile.create({
      userId: user.id,
      university: input.university?.trim() || null,
      faculty: input.faculty?.trim() || null,
      year: input.year?.trim() || null,
      specialization: input.specialization?.trim() || null,
    });
  } catch (error) {
    // Avoid leaving a half-created account if trial/profile initialization fails.
    await db.orm.public.User.where({ id: user.id }).delete().catch((cleanupError) => {
      console.error("Could not roll back incomplete registration", cleanupError);
    });
    throw error;
  }

  // Never return passwordHash
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    emailVerified: user.emailVerified,
  };
}