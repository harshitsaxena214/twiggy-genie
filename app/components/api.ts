import type { z } from "zod";
import type { cartOutput, orderOutput, previewOutput } from "@/lib/mcp/schemas";

export type Cart = z.infer<typeof cartOutput>;
export type Preview = z.infer<typeof previewOutput>;
export type Order = z.infer<typeof orderOutput>;
export interface Profile {
  address: string;
  city: string;
  diet: string;
  allergens: string[];
  budget: number | null;
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? "Something went wrong. Please try again.");
  return data as T;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
