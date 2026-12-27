import { getMenu } from "@/lib/catalogue";
import { handle, requireUser } from "@/lib/http";
import { getProfile } from "@/lib/profile";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async (db) => getMenu(db, await getProfile(db, await requireUser(db, request)), (await params).id));
