import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { users } from "./db/schema";
import { AppError } from "./errors";
import { first } from "./first";
import { hashPassword, verifyPassword } from "./passwords";
import { type evalProfileInput, profileInput, saveProfile } from "./profile";
import { issueToken } from "./tokens";

const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
export const loginInput = z.object({ email, password: z.string().min(1).max(200) });
export const signupInput = z.object({ email, password: z.string().min(8).max(200), profile: profileInput });

export async function signUp(db: Db, input: z.output<typeof signupInput>) {
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: input.email, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    if (!user) throw new AppError("EMAIL_TAKEN", "An account with this email already exists.", "Log in instead.", 409);
    await saveProfile(tx, user.id, input.profile);
    return issueToken(tx, user.id, "session");
  });
}

export async function logIn(db: Db, input: z.output<typeof loginInput>) {
  const [user] = await db.select().from(users).where(eq(users.email, input.email));
  if (!(await verifyPassword(input.password, user?.passwordHash)) || !user) {
    throw new AppError("BAD_CREDENTIALS", "Wrong email or password.", "Check both and try again.", 401);
  }
  return issueToken(db, user.id, "session");
}

/** Contract for the automated tests: every call makes a fresh user. */
export async function createEvalUser(db: Db, input: z.output<typeof evalProfileInput>) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .insert(users)
      .values({ email: `eval-${randomUUID()}@eval.invalid`, isEval: true })
      .returning({ id: users.id });
    const { id } = first(rows);
    await saveProfile(tx, id, { ...input, address: `City centre, ${input.city}` });
    return issueToken(tx, id, "mcp");
  });
}
