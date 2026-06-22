const { getJsonBody, insertCourse, listCourses, requireAccess, sendJson } = require("../_lib");
const { randomUUID } = require("crypto");

module.exports = async function coursesHandler(req, res) {
    try {
        if (!requireAccess(req, res)) {
            return;
        }

        if (req.method === "GET") {
            const courses = await listCourses();
            sendJson(res, 200, courses);
            return;
        }

        if (req.method === "POST") {
            const body = getJsonBody(req);
            const title = String(body.title || "").trim();
            const remark = String(body.remark || "").trim();
            const urgent = !!body.urgent;
            const period = body.period === "apres_midi" ? "apres_midi" : "matin";

            if (!title) {
                sendJson(res, 400, { error: "Le titre est obligatoire." });
                return;
            }

            const course = await insertCourse({
                id: randomUUID().replace(/-/g, ""),
                title,
                remark,
                urgent,
                period,
                status: "a_faire"
            });

            sendJson(res, 201, course);
            return;
        }

        sendJson(res, 405, { error: "Methode non autorisee." });
    } catch (error) {
        sendJson(res, 500, { error: error.message });
    }
};
