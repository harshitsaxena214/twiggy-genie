import { handle, readBody, requireUser } from "@/lib/http";
import { getProfile, profileInput, profileView, saveProfile } from "@/lib/profile";

export const GET = (request: Request) =>
  handle(async (db) => profileView(await getProfile(db, await requireUser(db, request))));

export const PUT = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    return profileView(await saveProfile(db, userId, await readBody(request, profileInput)));
  });
