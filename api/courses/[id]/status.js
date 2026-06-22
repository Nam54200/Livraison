const { getCourse, getJsonBody, requireAccess, sendJson, updateCourse } = require("../../_lib");

module.exports = async function statusHandler(req, res) {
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
        const status = ["a_faire", "en_cours", "termine"].includes(body.status) ? body.status : null;

        if (!status) {
            sendJson(res, 400, { error: "Statut invalide." });
            return;
        }

        const existing = await getCourse(id);
        if (!existing) {
            sendJson(res, 404, { error: "Course introuvable." });
            return;
        }

        const patch = {
            ...existing,
            status
        };

        if (status === "en_cours" && !existing.startedAt) {
            patch.startedAt = new Date().toISOString();
        }

        if (status === "termine") {
            patch.completedAt = new Date().toISOString();
        } else {
            patch.completedAt = null;
        }

        const updated = await updateCourse(id, patch);
        sendJson(res, 200, updated);
    } catch (error) {
        sendJson(res, 500, { error: error.message });
    }
};
