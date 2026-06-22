const { getCourse, getJsonBody, requireAccess, sendJson, updateCourse } = require("../../_lib");

module.exports = async function periodHandler(req, res) {
    try {
        if (!requireAccess(req, res)) {
            return;
        }

        const id = req.query.id;

        if (req.method !== "POST") {
            sendJson(res, 405, { error: "Methode non autorisee." });
            return;
        }

        const body = getJsonBody(req);
        const period = body.period === "apres_midi" ? "apres_midi" : body.period === "matin" ? "matin" : null;

        if (!period) {
            sendJson(res, 400, { error: "Demi-journee invalide." });
            return;
        }

        const existing = await getCourse(id);
        if (!existing) {
            sendJson(res, 404, { error: "Course introuvable." });
            return;
        }

        const updated = await updateCourse(id, {
            ...existing,
            period
        });

        sendJson(res, 200, updated);
    } catch (error) {
        sendJson(res, 500, { error: error.message });
    }
};
