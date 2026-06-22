const { deleteCourse, getCourse, requireAccess, sendJson } = require("../_lib");

module.exports = async function courseByIdHandler(req, res) {
    try {
        if (!requireAccess(req, res)) {
            return;
        }

        const id = req.query.id;

        if (req.method === "DELETE") {
            const existing = await getCourse(id);
            if (!existing) {
                sendJson(res, 404, { error: "Course introuvable." });
                return;
            }

            await deleteCourse(id);
            sendJson(res, 200, { ok: true });
            return;
        }

        sendJson(res, 405, { error: "Methode non autorisee." });
    } catch (error) {
        sendJson(res, 500, { error: error.message });
    }
};
