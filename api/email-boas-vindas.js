/*
 * POST /api/email-boas-vindas  { nome, email, senha }
 * Envia ao aluno recém-cadastrado o e-mail com login, senha e o link da página de login.
 * Quem pode chamar:
 *  - o administrador (cadastro feito no painel), para qualquer e-mail;
 *  - o próprio aluno logo depois de se cadastrar pelo link (página /cadastro):
 *    só para o e-mail da própria conta e até 15 minutos depois do login.
 */
'use strict';
const { preparar, corpo, verificarToken, chamarResend, remetente, esc, modeloEmail, SITE_URL, ADMIN_EMAIL } = require('./_comum');

async function autorizado(req, email) {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    try {
        const dados = await verificarToken(token);
        const emailToken = String(dados.email || '').toLowerCase();
        if (emailToken === ADMIN_EMAIL) { return true; }
        const agora = Math.floor(Date.now() / 1000);
        return emailToken === String(email || '').toLowerCase() &&
            Number(dados.auth_time) > agora - 15 * 60 &&
            (!dados.firebase || dados.firebase.sign_in_provider === 'password');
    } catch (e) {
        return false;
    }
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const { nome, email, senha } = corpo(req);
    if (!(await autorizado(req, email))) { return res.status(401).json({ ok: false, erro: 'Acesso negado.' }); }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !senha) {
        return res.status(400).json({ ok: false, erro: 'Informe e-mail e senha do aluno.' });
    }
    const linkLogin = SITE_URL + '/login';
    const html = modeloEmail(
        'Bem-vindo(a) à mentoria, ' + (nome || 'aluno(a)') + '!',
        '<p style="margin:0 0 12px;">Seu acesso à <strong style="color:#fff;">Mentoria Completa de Informática</strong> do professor Felipe Rodrigues está pronto.</p>' +
        '<table role="presentation" cellpadding="0" cellspacing="0" style="background:#071636;border:1px solid #1d3a74;border-radius:10px;margin:0 0 12px;width:100%;">' +
        '<tr><td style="padding:12px 16px;color:#8ea0c2;font-size:13px;">Página de login</td><td style="padding:12px 16px;"><a href="' + esc(linkLogin) + '" style="color:#2cc8ff;">' + esc(linkLogin.replace(/^https?:\/\//, '')) + '</a></td></tr>' +
        '<tr><td style="padding:0 16px 12px;color:#8ea0c2;font-size:13px;">E-mail</td><td style="padding:0 16px 12px;color:#fff;font-weight:bold;">' + esc(email) + '</td></tr>' +
        '<tr><td style="padding:0 16px 12px;color:#8ea0c2;font-size:13px;">Senha</td><td style="padding:0 16px 12px;color:#fff;font-weight:bold;font-family:monospace;font-size:16px;">' + esc(senha) + '</td></tr>' +
        '</table>' +
        '<p style="margin:0;">Por segurança, troque a senha no primeiro acesso usando a opção <em>Esqueci minha senha</em> na página de login.</p>',
        'Acessar a plataforma', linkLogin);
    try {
        const r = await chamarResend('/emails', {
            from: remetente(),
            to: [email],
            subject: 'Seu acesso à Mentoria de Informática',
            html
        });
        return res.status(200).json({ ok: true, id: r.id });
    } catch (e) {
        return res.status(502).json({ ok: false, erro: e.message });
    }
};
