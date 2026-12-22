import bcrypt from "bcryptjs";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { defaultTeacherId } from "../study-tools/teacher.js";
import { TRIAL_CLOCK_ENABLED, TRIAL_SIGNUP_DAYS, TRIAL_UNSTARTED_BACKSTOP_DAYS } from "../plans/entitlements.js";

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

/**
 * Creates the student's profile, and never fails because of the teacher column.
 *
 * teacherVoice is a nullable column that may not be in the database yet (it needs
 * a migration, and the migration needs the production URL). Signing up must not
 * depend on that: if the column is missing the row is created without it, and the
 * student still gets a teacher, because the voice is derived from the account id
 * when nothing is stored.
 */
async function createProfile(userId: string, input: RegisterInput) {
  const base = {
    userId,
    university: input.university?.trim() || null,
    faculty: input.faculty?.trim() || null,
    year: input.year?.trim() || null,
    specialization: input.specialization?.trim() || null,
  };
  // The teacher column is not in the contract yet, because a column the database
  // does not have breaks the insert rather than defaulting to null. Signing up
  // must not depend on it: the student gets the teacher their account id maps to,
  // and the stored choice starts working the day the column is migrated in.
  await db.orm.public.Profile.create(base);
}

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

  const existingUser = await db.orm.public.User.where({ email }).first();

  if (existingUser) {
    throw new Error("Email already registered");
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const user = await db.orm.public.User.create({
    email,
    passwordHash,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
  });

  try {
    const trialStartedAt = Temporal.Now.instant();
    // The 15 free days start at the first lecture upload, not here. Until then
    // this is the backstop: a month from sign-up, so an account that never
    // uploads does not keep the full product forever.
    // With the clock switched off this is the promise the site makes today: 60
    // days from sign-up. With it on, the 15 days start at the first lecture
    // upload and this date is only the backstop for an account that never
    // uploads, so a dormant trial cannot run forever.
    const trialEndsAt = trialStartedAt.add({
      hours: 24 * (TRIAL_CLOCK_ENABLED ? TRIAL_UNSTARTED_BACKSTOP_DAYS : TRIAL_SIGNUP_DAYS),
    });

    await db.orm.public.Subscription.create({
      userId: user.id,
      plan: "FREE_TRIAL",
      status: "TRIALING",
      trialStartedAt,
      trialEndsAt,
    });

    await createProfile(user.id, input);
  } catch (error) {
    await db.orm.public.User.where({ id: user.id }).delete().catch((cleanupError) => {
      console.error("Could not roll back incomplete registration", cleanupError);
    });
    throw error;
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    emailVerified: user.emailVerified,
  };
}
