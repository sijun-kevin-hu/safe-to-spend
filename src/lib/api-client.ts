import { supabase } from "./supabase";

type ApiRequest = {
  body?: unknown;
  headers?: Record<string, string>;
  errorMessage: string;
};

/** Shared transport; each resource validates and confirms its own response. */
export async function requestApi(
  userId: string,
  path: string,
  { body, headers, errorMessage }: ApiRequest,
) {
  if (!supabase) throw new Error("Authentication is not configured.");
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== userId) {
    throw new Error("Please sign in again.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || "https://safe-to-spend-chi.vercel.app";
  try {
    const response = await fetch(`${apiUrl}${path}`, {
      method: body ? "PUT" : "GET",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        "Content-Type": "application/json",
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401 ? "Your session expired. Please sign in again." : errorMessage,
      );
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
