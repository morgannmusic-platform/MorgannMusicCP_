export async function handleFeedbackRoutes(request, env, ctx, url) {
    if (!url.pathname.startsWith("/api/feedback")) {
        return null;
    }

    const corsHeaders = {
        "Access-Control-Allow-Origin": env.CORS_ORIGIN || "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Content-Type": "application/json"
    };

    if (request.method === "OPTIONS") {
        return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === "/api/feedback" && request.method === "POST") {
        try {
            const body = await request.json();
            const message = (body.message || "").trim();

            if (!message) {
                return new Response(JSON.stringify({ error: "Le message est requis." }), {
                    status: 400,
                    headers: corsHeaders
                });
            }

            const userEmail = body.email || null;
            const userName = body.name || null;
            const category = body.category || "general";
            const rating = body.rating !== undefined ? Number(body.rating) : null;
            const pageUrl = body.page_url || null;

            const result = await env.DB.prepare(
                `INSERT INTO feedbacks (user_email, user_name, category, rating, message, page_url)
         VALUES (?, ?, ?, ?, ?, ?)`
            )
                .bind(userEmail, userName, category, rating, message, pageUrl)
                .run();

            return new Response(
                JSON.stringify({ success: true, id: result.meta.last_row_id }),
                { status: 201, headers: corsHeaders }
            );
        } catch (err) {
            return new Response(JSON.stringify({ error: err.message }), {
                status: 500,
                headers: corsHeaders
            });
        }
    }

    if (url.pathname === "/api/feedback" && request.method === "GET") {
        try {
            const { results } = await env.DB.prepare(
                `SELECT * FROM feedbacks ORDER BY created_at DESC LIMIT 100`
            ).all();

            return new Response(JSON.stringify({ feedbacks: results }), {
                status: 200,
                headers: corsHeaders
            });
        } catch (err) {
            return new Response(JSON.stringify({ error: err.message }), {
                status: 500,
                headers: corsHeaders
            });
        }
    }

    return new Response(JSON.stringify({ error: "Route feedback introuvable." }), {
        status: 404,
        headers: corsHeaders
    });
}