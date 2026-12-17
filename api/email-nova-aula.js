/*
 * POST /api/email-nova-aula  { titulos: ["Aula 31 - ..."] }   (só o administrador)
 * Envia para todos os alunos cadastrados (/alunos e cada perfil das turmas, nunca o e-mail da turma) o aviso de aula nova.
 * A lista de alunos é lida com o próprio token do administrador (as regras do banco permitem).
 */
'use strict';
const { preparar, corpo, exigirAdmin, chamarResend, remetente, esc, modeloEmail, destinatariosAlunos, SITE_URL } = require('./_comum');

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = await exigirAdmin(req, res);
    if (!token) { return; }
    const titulos = (corpo(req).titulos || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 50);
    if (!titulos.length) { return res.status(400).json({ ok: false, erro: 'Informe o título da aula.' }); }

    let destinos;
    try {
        destinos = await destinatariosAlunos(token); // alunos + perfis das turmas, sem o e-mail da turma
    } catch (e) {
        return res.status(502).json({ ok: false, erro: 'Não foi possível ler a lista de alunos.' });
    }
    if (!destinos.length) { return res.status(200).json({ ok: true, enviados: 0 }); }

    const linkAulas = SITE_URL + '/login';
    const umaAula = titulos.length === 1;
    const assunto = umaAula ? 'Aula nova na mentoria: ' + titulos[0] : titulos.length + ' aulas novas na mentoria';
    const lista = '<ul style="margin:0 0 12px;padding-left:20px;">' +
        titulos.map((t) => '<li style="color:#222222;font-weight:bold;margin:4px 0;">' + esc(t) + '</li>').join('') + '</ul>';

    const emails = destinos.map((d) => ({
        from: remetente(),
        to: [d.email],
        subject: assunto,
        html: modeloEmail(
            (umaAula ? 'Tem aula nova' : 'Tem aulas novas') + (d.nome ? ', ' + d.nome : '') + '!',
            '<p style="margin:0 0 12px;">' + (umaAula ? 'Acabou de entrar uma aula nova' : 'Acabaram de entrar aulas novas') +
            ' na Mentoria Completa de Informática:</p>' + lista +
            '<p style="margin:0;">Entre na plataforma para assistir e marcar como concluída.</p>',
            'Assistir agora', linkAulas)
    }));

    // O Resend aceita até 100 e-mails por lote
    let enviados = 0;
    const erros = [];
    for (let i = 0; i < emails.length; i += 100) {
        try {
            await chamarResend('/emails/batch', emails.slice(i, i + 100));
            enviados += Math.min(100, emails.length - i);
        } catch (e) {
            erros.push(e.message);
        }
    }
    return res.status(erros.length && !enviados ? 502 : 200).json({ ok: !erros.length, enviados, total: emails.length, erros });
};
