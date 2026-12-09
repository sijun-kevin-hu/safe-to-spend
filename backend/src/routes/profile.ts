import type { Express } from "express";
import { requireAuth } from "../middleware/require-auth";
import { profileSchema, type Profile } from "../schemas/profile";

type ProfileResponse = Profile | null | { error: string };

export function registerProfileRoutes(app: Express) {
  app.get<{}, ProfileResponse>("/profile", requireAuth, async (_req, res) => {
    const user = res.locals.user;
    const userSupabase = res.locals.supabase;
    const { data, error } = await userSupabase
      .from("profiles")
      .select("display_name, date_of_birth")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Unable to load profile from Supabase:", error);
      res.status(500).json({ error: "Unable to load profile." });
      return;
    }

    if (!data?.display_name || !data.date_of_birth) {
      res.json(null);
      return;
    }

    const result = profileSchema.safeParse({
      displayName: data.display_name,
      dateOfBirth: data.date_of_birth,
    });
    if (!result.success) {
      console.error("Stored profile failed validation:", result.error);
      res.status(500).json({ error: "Stored profile is invalid." });
      return;
    }

    res.json(result.data);
  });

  app.put<{}, ProfileResponse, unknown>("/profile", requireAuth, async (req, res) => {
    const result = profileSchema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({ error: "Enter a valid full name and date of birth." });
      return;
    }

    const user = res.locals.user;
    const userSupabase = res.locals.supabase;
    const { error } = await userSupabase.from("profiles").upsert(
      {
        id: user.id,
        display_name: result.data.displayName,
        date_of_birth: result.data.dateOfBirth,
      },
      { onConflict: "id" },
    );

    if (error) {
      console.error("Unable to save profile to Supabase:", error);
      res.status(500).json({ error: "Unable to save profile." });
      return;
    }

    res.json(result.data);
  });
}
