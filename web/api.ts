import type { z } from "zod";
import { errorSchema } from "../shared/contracts/http.js";
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
const connectionLostListeners = new Set<(error: HttpError) => void>();
export function onConnectionLost(
  listener: (error: HttpError) => void,
): () => void {
  connectionLostListeners.add(listener);
  return () => {
    connectionLostListeners.delete(listener);
  };
}
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers:
      body === undefined
        ? {}
        : {
            "Content-Type": "application/json",
            "X-Database-Graph-Request": "1",
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    const error = errorSchema.safeParse(
      await response.json().catch(() => null),
    );
    const failure = new HttpError(
      error.success
        ? error.data.message
        : "The server could not complete the request.",
      response.status,
    );
    if (
      path !== "login" &&
      (response.status === 401 || response.status === 503)
    )
      for (const listener of connectionLostListeners) listener(failure);
    throw failure;
  }
  return schema.parse(response.status === 204 ? null : await response.json());
}
export function message(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Try again.";
}
