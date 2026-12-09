import express = require("express");
import { allowCrossOrigin } from "./middleware/cors";
import { requireAuth } from "./middleware/require-auth";
import { registerPlanRoutes } from "./routes/plan";
import { registerProfileRoutes } from "./routes/profile";

const app: express.Express = express();
const port = Number(process.env.PORT) || 3000;

type AuthResponse = { id: string; email: string | null } | { error: string };

app.use(allowCrossOrigin);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get<{}, AuthResponse>("/auth/me", requireAuth, (_req, res) => {
  const user = res.locals.user;

  res.json({
    id: user.id,
    email: user.email ?? null,
  });
});

registerProfileRoutes(app);
registerPlanRoutes(app);

app.listen(port, () => {
  console.log(`Backend listening on port ${port}`);
});
