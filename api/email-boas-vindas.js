/*
 * POST /api/email-boas-vindas  { nome, email, senha? }  (sem senha = cadastro pelo Google/Apple)
 * Envia ao aluno recém-cadastrado o e-mail com login, senha e o link da página de login.
 * Quem pode chamar:
 *  - o administrador (cadastro feito no painel), para qualquer e-mail;
 *  - o próprio aluno logo depois de se cadastrar pelo link (página /cadastro):
 *    só para o e-mail da própria conta e até 15 minutos depois do login.
 */
'use strict';
const { preparar, corpo, verificarToken, chamarResend, remetente, esc, modeloEmail, SITE_URL, ADMIN_EMAIL } = require('./_comum');

const PROVEDORES = { password: 'E-mail e senha', 'google.com': 'Google', 'apple.com': 'Apple' };

// Retorna null (sem permissão) ou { admin, provedor }
async function autorizado(req, email) {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    try {
        const dados = await verificarToken(token);
        const emailToken = String(dados.email || '').toLowerCase();
        if (emailToken === ADMIN_EMAIL) { return { admin: true, provedor: 'password' }; }
        const agora = Math.floor(Date.now() / 1000);
        const provedor = (dados.firebase && dados.firebase.sign_in_provider) || 'password';
        const ok = emailToken === String(email || '').toLowerCase() &&
            Number(dados.auth_time) > agora - 15 * 60 && Boolean(PROVEDORES[provedor]);
        return ok ? { admin: false, provedor } : null;
    } catch (e) {
        return null;
    }
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const { nome, email, senha } = corpo(req);
    const quem = await autorizado(req, email);
    if (!quem) { return res.status(401).json({ ok: false, erro: 'Acesso negado.' }); }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || (!senha && quem.provedor === 'password')) {
        return res.status(400).json({ ok: false, erro: 'Informe e-mail e senha do aluno.' });
    }
    const linhaSenha = senha
        ? '<tr><td style="padding:0 16px 12px;color:#666666;font-size:13px;">Senha</td><td style="padding:0 16px 12px;color:#222222;font-weight:bold;font-family:monospace;font-size:16px;">' + esc(senha) + '</td></tr>'
        : '<tr><td style="padding:0 16px 12px;color:#666666;font-size:13px;">Como entrar</td><td style="padding:0 16px 12px;color:#222222;font-weight:bold;">Botão "Continuar com ' + esc(PROVEDORES[quem.provedor]) + '"</td></tr>';
    const dicaFinal = senha
        ? '<p style="margin:0;">Por segurança, troque a senha no primeiro acesso usando a opção <em>Esqueci minha senha</em> na página de login.</p>'
        : '<p style="margin:0;">Na página de login, use o botão da sua conta ' + esc(PROVEDORES[quem.provedor]) + '. Não é preciso senha.</p>';
    const linkLogin = SITE_URL + '/login';
    const html = modeloEmail(
        'Bem-vindo(a) à mentoria, ' + (nome || 'aluno(a)') + '!',
        '<p style="margin:0 0 12px;">Seu acesso à <strong style="color:#222222;">Mentoria Completa de Informática</strong> do professor Felipe Rodrigues está pronto.</p>' +
        '<table role="presentation" cellpadding="0" cellspacing="0" style="background:#f5f5f5;border:1px solid #dddddd;border-radius:10px;margin:0 0 12px;width:100%;">' +
        '<tr><td style="padding:12px 16px;color:#666666;font-size:13px;">Página de login</td><td style="padding:12px 16px;"><a href="' + esc(linkLogin) + '" style="color:#2cc8ff;">' + esc(linkLogin.replace(/^https?:\/\//, '')) + '</a></td></tr>' +
        '<tr><td style="padding:0 16px 12px;color:#666666;font-size:13px;">E-mail</td><td style="padding:0 16px 12px;color:#222222;font-weight:bold;">' + esc(email) + '</td></tr>' +
        linhaSenha +
        '</table>' +
        dicaFinal,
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
