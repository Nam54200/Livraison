function getConfig() {
    const baseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const table = process.env.SUPABASE_TABLE || "courses";

    if (!baseUrl || !serviceKey) {
        throw new Error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.");
    }

    return {
        baseUrl: baseUrl.replace(/\/$/, ""),
        serviceKey,
        table
    };
}

function getJsonBody(req) {
    if (!req || !req.body) {
        return {};
    }

    if (typeof req.body === "string") {
        try {
            return JSON.parse(req.body);
        } catch {
            return {};
        }
    }

    return req.body;
}

function sendJson(res, statusCode, value) {
    res.statusCode = statusCode;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(value));
}

function hasAccess(req) {
    const expectedCode = String(process.env.APP_ACCESS_CODE || "").trim();

    if (!expectedCode) {
        return true;
    }

    const headerValue = req.headers["x-app-code"];
    const providedCode = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    return String(providedCode || "").trim() === expectedCode;
}

function requireAccess(req, res) {
    if (hasAccess(req)) {
        return true;
    }

    sendJson(res, 401, { error: "Code d'acces requis." });
    return false;
}

function toCourse(row) {
    if (!row) {
        return null;
    }

    return {
        id: row.id,
        title: row.title,
        remark: row.remark || "",
        urgent: !!row.urgent,
        period: row.period || "matin",
        status: row.status || "a_faire",
        createdAt: row.created_at || row.createdAt || null,
        updatedAt: row.updated_at || row.updatedAt || null,
        startedAt: row.started_at || row.startedAt || null,
        completedAt: row.completed_at || row.completedAt || null
    };
}

function fromCourse(payload) {
    const now = new Date().toISOString();
    return {
        id: payload.id,
        title: payload.title,
        remark: payload.remark || "",
        urgent: !!payload.urgent,
        period: payload.period === "apres_midi" ? "apres_midi" : "matin",
        status: payload.status || "a_faire",
        created_at: payload.created_at || payload.createdAt || now,
        updated_at: payload.updated_at || payload.updatedAt || now,
        started_at: payload.started_at || payload.startedAt || null,
        completed_at: payload.completed_at || payload.completedAt || null
    };
}

async function supabaseRequest(path, options = {}) {
    const { baseUrl, serviceKey, table } = getConfig();
    const url = `${baseUrl}/rest/v1/${table}${path}`;
    const headers = {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: "application/json",
        ...(options.headers || {})
    };

    if (options.body && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
        ...options,
        headers
    });

    const text = await response.text();
    if (!response.ok) {
        throw new Error(text || `Supabase request failed with ${response.status}`);
    }

    if (!text) {
        return null;
    }

    return JSON.parse(text);
}

async function listCourses() {
    const rows = await supabaseRequest("?select=*&order=created_at.desc", {
        method: "GET"
    });

    return Array.isArray(rows) ? rows.map(toCourse) : [];
}

async function getCourse(id) {
    const rows = await supabaseRequest(`?select=*&id=eq.${encodeURIComponent(id)}&limit=1`, {
        method: "GET"
    });

    return Array.isArray(rows) && rows.length ? toCourse(rows[0]) : null;
}

async function insertCourse(course) {
    const row = fromCourse(course);
    const rows = await supabaseRequest("", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation"
        },
        body: JSON.stringify(row)
    });

    return Array.isArray(rows) && rows.length ? toCourse(rows[0]) : null;
}

async function updateCourse(id, patch) {
    const now = new Date().toISOString();
    const row = fromCourse({ id, ...patch, updatedAt: now });
    const rows = await supabaseRequest(`?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation"
        },
        body: JSON.stringify(row)
    });

    return Array.isArray(rows) && rows.length ? toCourse(rows[0]) : null;
}

async function deleteCourse(id) {
    await supabaseRequest(`?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE"
    });
    return true;
}

module.exports = {
    getJsonBody,
    getConfig,
    getCourse,
    insertCourse,
    listCourses,
    deleteCourse,
    requireAccess,
    sendJson,
    updateCourse,
    toCourse
};
