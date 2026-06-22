const { getConfig, listCourses, sendJson } = require("./_lib");

module.exports = async function healthHandler(req, res) {
    if (req.method !== "GET") {
        sendJson(res, 405, { error: "Methode non autorisee." });
        return;
    }

    try {
        const config = getConfig();
        await listCourses();

        sendJson(res, 200, {
            ok: true,
            storage: "supabase",
            table: config.table,
            checkedAt: new Date().toISOString()
        });
    } catch (error) {
        sendJson(res, 500, {
            ok: false,
            error: error.message
        });
    }
};
