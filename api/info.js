const { getConfig } = require("./_lib");

module.exports = async function infoHandler(req, res) {
    const origin = new URL(req.url, `https://${req.headers.host}`).origin;
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
        computerUrl: `${origin}/ordinateur`,
        phoneUrls: [`${origin}/telephone`],
        port: null,
        storage: "supabase"
    }));
};
