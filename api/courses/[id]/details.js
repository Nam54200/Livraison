const { getCourse, getJsonBody, requireAccess, sendJson, updateCourse } = require("../../_lib");

module.exports = async function detailsHandler(req, res) {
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
        const title = String(body.title || "").trim();
        const remark = String(body.remark || "").trim();

        if (!title) {
            sendJson(res, 400, { error: "Le titre est obligatoire." });
            return;
        }

        const existing = await getCourse(id);
        if (!existing) {
            sendJson(res, 404, { error: "Course introuvable." });
            return;
        }

        const updated = await updateCourse(id, {
            ...existing,
            title,
            remark
        });

        sendJson(res, 200, updated);
    } catch (error) {
        sendJson(res, 500, { error: error.message });
    }
};
