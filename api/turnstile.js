/*
 * POST /api/turnstile  { token }
 * Confere no Cloudflare se o "Não sou robô" (Turnstile) foi resolvido de verdade.
 */
'use strict';
const { preparar, corpo } = require('./_comum');

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const { token } = corpo(req);
    if (!process.env.TURNSTILE_SECRET_KEY) {
        return res.status(500).json({ ok: false, erro: 'TURNSTILE_SECRET_KEY não configurada na Vercel.' });
    }
    if (!token) { return res.status(400).json({ ok: false, erro: 'Confirme que você não é um robô.' }); }
    try {
        const form = new URLSearchParams();
        form.append('secret', process.env.TURNSTILE_SECRET_KEY);
        form.append('response', String(token));
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        if (ip) { form.append('remoteip', ip); }
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
        const json = await r.json();
        if (json.success) { return res.status(200).json({ ok: true }); }
        return res.status(403).json({ ok: false, erro: 'Verificação "Não sou robô" falhou. Tente de novo.', codigos: json['error-codes'] || [] });
    } catch (e) {
        return res.status(502).json({ ok: false, erro: 'Não foi possível falar com o Cloudflare.' });
    }
};
