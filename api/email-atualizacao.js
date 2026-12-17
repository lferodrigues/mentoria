/*
 * POST /api/email-atualizacao   (só o administrador)
 *   { assunto, titulo, mensagem, botaoTexto, botaoLink, teste, previa }
 * Envia para todos os alunos cadastrados (/alunos) o aviso de uma atualização do site,
 * pelo Resend, no máximo EMAILS_POR_DIA (padrão 50) por dia: os primeiros 50 saem na hora
 * e os outros ficam agendados no próprio Resend (scheduled_at) para os dias seguintes.
 * Ex.: 120 alunos = 50 hoje, 50 amanhã e 20 depois de amanhã. O Resend agenda até 30 dias.
 * Com teste: true, envia só para o e-mail do administrador (para conferir antes).
 * Com previa: true, não envia nada: devolve o HTML do e-mail e quantos alunos vão receber.
 *
 * A mensagem é texto simples: linha em branco separa parágrafos, linhas que começam
 * com "- " viram lista, **texto** fica em negrito e {nome} vira o primeiro nome do aluno.
 */
'use strict';
const { preparar, corpo, exigirAdmin, verificarToken, chamarResend, remetente, esc, modeloEmail, DATABASE_URL, SITE_URL, ADMIN_EMAIL } = require('./_comum');

const POR_DIA = Math.max(1, Math.min(100, Number(process.env.EMAILS_POR_DIA) || 50));
const MAX_DIAS = 30; // limite de agendamento do Resend
const DIA_MS = 24 * 60 * 60 * 1000;

function texto(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }

function primeiroNome(nome) { return String(nome || '').trim().split(/\s+/)[0] || ''; }

// Troca {nome}; se o aluno não tiver nome, tira também a vírgula/espaço antes dele ("Olá, {nome}!" -> "Olá!")
function comNome(txt, nome) {
    return nome ? txt.replace(/\{nome\}/gi, nome) : txt.replace(/[,\s]*\{nome\}/gi, '');
}

function negrito(htmlEscapado) {
    return htmlEscapado.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#fff;">$1</strong>');
}

// Converte o texto simples da mensagem em HTML do e-mail
function mensagemHtml(msg) {
    return msg.split(/\n\s*\n/).map((bloco) => {
        const linhas = bloco.split('\n').map((l) => l.trim()).filter(Boolean);
        if (!linhas.length) { return ''; }
        if (linhas.every((l) => /^[-•*]\s+/.test(l))) {
            return '<ul style="margin:0 0 12px;padding-left:20px;">' + linhas.map((l) =>
                '<li style="margin:4px 0;">' + negrito(esc(l.replace(/^[-•*]\s+/, ''))) + '</li>').join('') + '</ul>';
        }
        return '<p style="margin:0 0 12px;">' + linhas.map((l) => negrito(esc(l))).join('<br>') + '</p>';
    }).join('');
}

function linkCompleto(link) {
    link = texto(link, 500) || '/mentoria';
    if (link.charAt(0) === '/') { return SITE_URL + link; }
    return /^https:\/\//i.test(link) ? link : null;
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = await exigirAdmin(req, res);
    if (!token) { return; }

    const dados = corpo(req);
    const assunto = texto(dados.assunto, 150);
    const titulo = texto(dados.titulo, 150);
    const mensagem = texto(dados.mensagem, 5000).replace(/\r/g, '');
    const botaoTexto = texto(dados.botaoTexto, 60) || 'Ver novidade';
    const botaoLink = linkCompleto(dados.botaoLink);
    if (!assunto || !titulo || !mensagem) {
        return res.status(400).json({ ok: false, erro: 'Preencha o assunto, o título e a mensagem.' });
    }
    if (!botaoLink) { return res.status(400).json({ ok: false, erro: 'O link do botão precisa começar com / ou https://.' }); }

    let destinos;
    if (dados.teste) {
        const quem = await verificarToken(token);
        destinos = [{ email: String(quem.email || ADMIN_EMAIL).toLowerCase(), nome: 'Felipe' }];
    } else {
        let alunos;
        try {
            const r = await fetch(DATABASE_URL + '/alunos.json?auth=' + encodeURIComponent(token));
            if (!r.ok) { throw new Error('status ' + r.status); }
            alunos = (await r.json()) || {};
        } catch (e) {
            return res.status(502).json({ ok: false, erro: 'Não foi possível ler a lista de alunos.' });
        }
        const vistos = new Set();
        destinos = Object.values(alunos)
            .map((a) => ({ email: String((a && a.email) || '').trim().toLowerCase(), nome: primeiroNome(a && a.nome) }))
            .filter((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) && !vistos.has(a.email) && vistos.add(a.email));
    }
    const montar = (d) => ({
        from: remetente(),
        to: [d.email],
        subject: (dados.teste ? '[TESTE] ' : '') + comNome(assunto, d.nome),
        html: modeloEmail(comNome(titulo, d.nome), mensagemHtml(comNome(mensagem, d.nome)), botaoTexto, botaoLink)
    });
    const dias = Math.ceil(destinos.length / POR_DIA);

    if (dados.previa) {
        const exemplo = montar(destinos[0] || { email: '', nome: 'Maria' });
        return res.status(200).json({ ok: true, assunto: exemplo.subject, html: exemplo.html, total: destinos.length, porDia: POR_DIA, dias });
    }
    if (!destinos.length) { return res.status(200).json({ ok: true, enviados: 0, agendados: 0, total: 0, dias: 0, cronograma: [] }); }
    if (dias > MAX_DIAS) {
        return res.status(400).json({ ok: false, erro: 'São ' + destinos.length + ' alunos: com ' + POR_DIA + ' por dia passaria de ' + MAX_DIAS + ' dias, o limite de agendamento do Resend.' });
    }

    // Um lote por dia: o do dia 0 sai agora, os outros com scheduled_at (mesmo horário nos dias seguintes)
    const agora = Date.now();
    let enviados = 0, agendados = 0;
    const erros = [], cronograma = [];
    for (let dia = 0; dia < dias; dia++) {
        const quando = dia ? new Date(agora + dia * DIA_MS).toISOString() : null;
        const lote = destinos.slice(dia * POR_DIA, (dia + 1) * POR_DIA).map((d) => {
            const e = montar(d);
            if (quando) { e.scheduled_at = quando; }
            return e;
        });
        const item = { dia: dia + 1, data: new Date(agora + dia * DIA_MS).toISOString(), quantidade: lote.length, ok: true };
        try {
            await chamarResend('/emails/batch', lote);
            if (dia) { agendados += lote.length; } else { enviados += lote.length; }
        } catch (e) {
            item.ok = false;
            item.erro = e.message;
            erros.push('Dia ' + (dia + 1) + ': ' + e.message);
        }
        cronograma.push(item);
    }
    const algum = enviados + agendados > 0;
    return res.status(algum ? 200 : 502).json({
        ok: !erros.length, enviados, agendados, total: destinos.length, porDia: POR_DIA, dias, cronograma, erros,
        erro: erros.length && !algum ? erros[0] : undefined
    });
};

// Usado pela prévia no painel e pelos testes
module.exports.mensagemHtml = mensagemHtml;
