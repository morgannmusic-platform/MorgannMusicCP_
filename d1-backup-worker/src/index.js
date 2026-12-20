export default {
	async scheduled(event, env, ctx) {
		ctx.waitUntil(runBackup(env));
	},

	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (url.pathname === "/run-backup") {
			const auth = request.headers.get("Authorization");
			if (auth !== `Bearer ${env.BACKUP_SECRET}`) {
				return new Response("Unauthorized", { status: 401 });
			}
			const key = await runBackup(env);
			return Response.json({ ok: true, file: key });
		}
		return new Response("Not found", { status: 404 });
	}
};

async function runBackup(env) {
	const { results: tables } = await env.DB.prepare(
		`SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`
	).all();

	const backup = {
		created_at: new Date().toISOString(),
		tables: {}
	};

	for (const table of tables) {
		const { results: rows } = await env.DB.prepare(
			`SELECT * FROM "${table.name}"`
		).all();
		backup.tables[table.name] = {
			schema: table.sql,
			rows
		};
	}

	const date = new Date().toISOString().slice(0, 10);
	const key = `d1-backups/backup-${date}.json`;

	await env.STORAGE.put(key, JSON.stringify(backup), {
		httpMetadata: { contentType: "application/json" }
	});

	return key;
}