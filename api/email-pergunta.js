/*
 * POST /api/email-pergunta  { perguntaId }   (aluno logado)
 * Avisa o professor por e-mail que chegou uma pergunta nova.
 * A pergunta é lida do banco com o token do próprio aluno, então só dá para avisar
 * sobre uma pergunta que ele mesmo acabou de salvar.
 */
'use strict';
const { preparar, corpo, verificarToken, chamarResend, remetente, esc, modeloEmail, DATABASE_URL, ADMIN_EMAIL, SITE_URL } = require('./_comum');

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    let usuario;
    try { usuario = await verificarToken(token); } catch (e) { return res.status(401).json({ ok: false, erro: 'Faça login de novo.' }); }

    const id = String(corpo(req).perguntaId || '');
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) { return res.status(400).json({ ok: false, erro: 'Pergunta inválida.' }); }

    let p;
    try {
        const r = await fetch(DATABASE_URL + '/perguntas/' + encodeURIComponent(usuario.sub) + '/' + id + '.json?auth=' + encodeURIComponent(token));
        if (!r.ok) { throw new Error('status ' + r.status); }
        p = await r.json();
    } catch (e) {
        return res.status(502).json({ ok: false, erro: 'Não foi possível ler a pergunta.' });
    }
    if (!p || !p.texto) { return res.status(404).json({ ok: false, erro: 'Pergunta não encontrada.' }); }
    if (!p.criadoEm || Date.now() - p.criadoEm > 10 * 60 * 1000) {
        return res.status(409).json({ ok: false, erro: 'Esta pergunta já foi avisada.' });
    }

    const destino = process.env.EMAIL_PROFESSOR || ADMIN_EMAIL;
    const emailAluno = String(usuario.email || p.email || '');
    const html = modeloEmail(
        'Pergunta nova de ' + (p.nome || 'um aluno'),
        '<p style="margin:0 0 8px;color:#666666;font-size:13px;">' + esc(p.aulaTitulo || 'Aula') + ' · ' + esc(emailAluno) + '</p>' +
        '<div style="background:#f5f5f5;border:1px solid #dddddd;border-radius:10px;padding:14px 16px;color:#222222;white-space:pre-wrap;">' + esc(p.texto) + '</div>' +
        '<p style="margin:12px 0 0;">Responda pelo painel do administrador, na aba <strong style="color:#222222;">Perguntas</strong>. A resposta aparece para o aluno na aula.</p>',
        'Responder no painel', SITE_URL + '/admin');
    try {
        const payload = {
            from: remetente(),
            to: [destino],
            subject: 'Pergunta nova: ' + String(p.aulaTitulo || 'aula').slice(0, 80),
            html
        };
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAluno)) { payload.reply_to = emailAluno; }
        await chamarResend('/emails', payload);
        return res.status(200).json({ ok: true });
    } catch (e) {
        return res.status(502).json({ ok: false, erro: e.message });
    }
};
