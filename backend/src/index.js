export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    if (url.pathname !== "/" && url.pathname !== "/health") return new Response("Not found", { status: 404 });
    try {
      const result = await env.DB.prepare("SELECT 1 AS connected").first();
      if (result?.connected !== 1) throw new Error("Database unavailable");
      return Response.json({ service: "personal-hub-api", status: "ok", database: "connected" });
    } catch {
      return Response.json({ status: "error", database: "disconnected" }, { status: 500 });
    }
  }
};
