import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const PARAMS = { N: 16384, r: 8, p: 5 };
const KEY_LENGTH = 32;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, PARAMS, (error, key) => (error ? reject(error) : resolve(key))),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

const DUMMY = `${Buffer.alloc(16).toString("base64url")}.${Buffer.alloc(KEY_LENGTH).toString("base64url")}`;

/** With no stored hash it still does the full work, so timing does not reveal which emails exist. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [salt = "", key = ""] = (stored ?? DUMMY).split(".");
  const matches = timingSafeEqual(
    await derive(password, Buffer.from(salt, "base64url")),
    Buffer.from(key, "base64url"),
  );
  return matches && Boolean(stored);
}
