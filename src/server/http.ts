import { ZodError } from "zod";
import { OrderError } from "./orders";

export async function route<T>(fn: () => T | Promise<T>) {
  try {
    const result = await fn();
    return Response.json(result ?? { ok: true });
  } catch (error) {
    if (error instanceof OrderError) return Response.json({ error: error.message, details: error.details }, { status: error.status });
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return Response.json({ error: `${issue.path.join(".") || "input"}: ${issue.message}` }, { status: 400 });
    }
    console.error("[api]", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function body(request: Request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export function idParam(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new OrderError("Invalid id", 400);
  return id;
}
