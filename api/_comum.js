/*
 * Funções compartilhadas pelas rotas /api (Vercel Serverless Functions).
 * Arquivos com "_" no começo não viram rota.
 *
 * Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
 *   RESEND_API_KEY        chave da API do Resend (obrigatória para e-mails)
 *   EMAIL_REMETENTE       ex.: "Prof. Felipe Rodrigues <contato@professorfeliperodrigues.com.br>" (domínio verificado no Resend)
 *   TURNSTILE_SECRET_KEY  chave secreta do Cloudflare Turnstile
 *   EMAIL_RESPOSTA        opcional, endereço que recebe as respostas dos alunos (padrão: ADMIN_EMAIL)
 *   SITE_URL              opcional, padrão https://professorfeliperodrigues.com.br
 *   ORIGENS_PERMITIDAS    opcional, lista separada por vírgula de sites que podem chamar a API
 */
'use strict';

const crypto = require('crypto');

const PROJETO = process.env.FIREBASE_PROJECT_ID || 'cursos-online-b4f4a';
const DATABASE_URL = process.env.FIREBASE_DATABASE_URL || 'https://cursos-online-b4f4a-default-rtdb.firebaseio.com';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'contato@feliperodrigues.net').toLowerCase();
const SITE_URL = (process.env.SITE_URL || 'https://professorfeliperodrigues.com.br').replace(/\/$/, '');

function origemPermitida(origem) {
    if (!origem) { return false; }
    const lista = (process.env.ORIGENS_PERMITIDAS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const padrao = [SITE_URL, 'https://professorfeliperodrigues.com.br', 'https://www.professorfeliperodrigues.com.br'];
    if (lista.concat(padrao).includes(origem)) { return true; }
    // Pré-visualizações da Vercel deste projeto
    return /^https:\/\/mentoria[a-z0-9-]*\.vercel\.app$/.test(origem);
}

// Libera o acesso (CORS) e trata o preflight. Retorna true se a requisição já foi respondida.
function preparar(req, res) {
    const origem = req.headers.origin;
    if (origemPermitida(origem)) {
        res.setHeader('Access-Control-Allow-Origin', origem);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
    if (req.method !== 'POST') { res.status(405).json({ ok: false, erro: 'Use POST.' }); return true; }
    if (origem && !origemPermitida(origem)) { res.status(403).json({ ok: false, erro: 'Origem não permitida.' }); return true; }
    return false;
}

function corpo(req) {
    if (req.body && typeof req.body === 'object') { return req.body; }
    try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
}

// ---------- Token do Firebase (verificação sem service account) ----------
let cacheChaves = { chaves: null, ate: 0 };
async function chavesGoogle() {
    if (cacheChaves.chaves && Date.now() < cacheChaves.ate) { return cacheChaves.chaves; }
    const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    if (!r.ok) { throw new Error('Não foi possível obter as chaves do Google.'); }
    const json = await r.json();
    const idade = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
    cacheChaves = { chaves: json.keys || [], ate: Date.now() + (idade ? Number(idade[1]) * 1000 : 3600000) };
    return cacheChaves.chaves;
}

function b64url(txt) { return Buffer.from(txt, 'base64url'); }

async function verificarToken(token) {
    const partes = String(token || '').split('.');
    if (partes.length !== 3) { throw new Error('Token inválido.'); }
    const cab = JSON.parse(b64url(partes[0]).toString('utf8'));
    const dados = JSON.parse(b64url(partes[1]).toString('utf8'));
    if (cab.alg !== 'RS256') { throw new Error('Token inválido.'); }
    const jwk = (await chavesGoogle()).find((k) => k.kid === cab.kid);
    if (!jwk) { throw new Error('Token inválido.'); }
    const ok = crypto.verify('RSA-SHA256', Buffer.from(partes[0] + '.' + partes[1]),
        crypto.createPublicKey({ key: jwk, format: 'jwk' }), b64url(partes[2]));
    const agora = Math.floor(Date.now() / 1000);
    if (!ok || dados.aud !== PROJETO || dados.iss !== 'https://securetoken.google.com/' + PROJETO ||
        !dados.sub || dados.exp <= agora || dados.iat > agora + 300) {
        throw new Error('Token inválido.');
    }
    return dados;
}

// Exige o token do administrador no cabeçalho Authorization. Retorna o token bruto ou null (já respondeu).
async function exigirAdmin(req, res) {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    try {
        const dados = await verificarToken(token);
        if (String(dados.email || '').toLowerCase() !== ADMIN_EMAIL) { throw new Error('Sem permissão.'); }
        return token;
    } catch (e) {
        res.status(401).json({ ok: false, erro: 'Acesso negado.' });
        return null;
    }
}

// ---------- Lista de quem recebe os e-mails para todos os alunos ----------
// Junta os alunos (/alunos) com os perfis das turmas (/turmas/{uid}/perfis, cada um com o e-mail
// da própria pessoa) e tira o login compartilhado da turma: o e-mail da turma nunca recebe aviso.
// E-mails repetidos contam uma vez. Lido com o token do administrador (as regras permitem).
function emailValido(e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); }

async function destinatariosAlunos(token) {
    const ler = async (caminho) => {
        const r = await fetch(DATABASE_URL + '/' + caminho + '.json?auth=' + encodeURIComponent(token));
        if (!r.ok) { throw new Error('status ' + r.status); }
        return (await r.json()) || {};
    };
    const [alunos, turmas] = await Promise.all([ler('alunos'), ler('turmas').catch(() => ({}))]);
    const emailsTurma = new Set(), lista = [];
    Object.keys(turmas).forEach((uid) => {
        const t = turmas[uid] || {};
        if (t.email) { emailsTurma.add(String(t.email).trim().toLowerCase()); }
        Object.values(t.perfis || {}).forEach((p) => lista.push({ uid: p && p.uid, email: p && p.email, nome: p && p.nome }));
    });
    Object.keys(alunos).forEach((uid) => {
        if (turmas[uid]) { return; } // conta que é o login de uma turma
        const a = alunos[uid] || {};
        lista.push({ uid, email: a.email, nome: a.nome });
    });
    const vistos = new Set();
    return lista
        .map((a) => ({ email: String(a.email || '').trim().toLowerCase(), nome: String(a.nome || '').trim().split(/\s+/)[0] || '' }))
        .filter((a) => emailValido(a.email) && !emailsTurma.has(a.email) && !vistos.has(a.email) && vistos.add(a.email));
}

// ---------- Resend ----------
function remetente() {
    return process.env.EMAIL_REMETENTE || 'Prof. Felipe Rodrigues <contato@professorfeliperodrigues.com.br>';
}

// Endereço que recebe as respostas dos alunos (e-mail pessoal parece conversa, não propaganda)
function responderPara() {
    return process.env.EMAIL_RESPOSTA || ADMIN_EMAIL;
}

// Versão em texto puro do e-mail (o Gmail trata melhor e-mails que têm as duas versões)
function htmlParaTexto(html) {
    return String(html || '')
        .replace(/<(style|head)[\s\S]*?<\/\1>/gi, '')
        .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, url, txt) => {
            const t = txt.replace(/<[^>]+>/g, '').trim();
            return t && t !== url ? t + ': ' + url : url;
        })
        .replace(/<li[^>]*>/gi, '\n- ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|h1|h2|ul|tr)>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
        .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Completa cada e-mail com texto puro e "responder para" antes de mandar ao Resend
function completar(email) {
    if (!email || typeof email !== 'object') { return email; }
    const e = Object.assign({}, email);
    if (e.html && !e.text) { e.text = htmlParaTexto(e.html); }
    if (!e.reply_to) { e.reply_to = responderPara(); }
    return e;
}

async function chamarResend(caminho, payload) {
    if (!process.env.RESEND_API_KEY) { throw new Error('RESEND_API_KEY não configurada na Vercel.'); }
    payload = Array.isArray(payload) ? payload.map(completar) : completar(payload);
    const r = await fetch('https://api.resend.com' + caminho, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) { throw new Error('Resend: ' + (json.message || r.status)); }
    return json;
}

function esc(txt) {
    return String(txt == null ? '' : txt).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Modelo de e-mail: cara de mensagem pessoal (o que o Gmail deixa na Caixa de entrada), com um toque
// da marca: faixa dourada fina, nome da mentoria em texto (sem imagem), boa tipografia, link discreto
// e assinatura. Evitar voltar ao layout escuro com logo e botão grande, que cai na aba Promoções.
function modeloEmail(titulo, corpoHtml, botaoTexto, botaoLink) {
    const fonte = "font-family:'Segoe UI',Helvetica,Arial,sans-serif;";
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
        '<body style="margin:0;padding:0;background:#f6f5f2;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f2;"><tr><td align="center" style="padding:24px 12px;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #e8e4da;border-top:4px solid #e8b130;border-radius:10px;">' +
        '<tr><td style="padding:22px 32px 0;' + fonte + '">' +
        '<p style="margin:0;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#b07d10;font-weight:bold;">Mentoria Completa de Informática</p>' +
        '<p style="margin:4px 0 0;font-size:13px;color:#8a857a;">Prof. Felipe Rodrigues</p>' +
        '</td></tr>' +
        '<tr><td style="padding:18px 32px 8px;' + fonte + 'font-size:16px;line-height:1.65;color:#2b2a27;">' +
        '<p style="margin:0 0 16px;font-size:20px;font-weight:bold;color:#111111;">' + esc(titulo) + '</p>' +
        corpoHtml +
        (botaoLink ? '<p style="margin:20px 0 22px;"><a href="' + esc(botaoLink) + '" style="display:inline-block;padding:10px 18px;border:1px solid #e8b130;border-radius:8px;background:#fdf6e3;color:#7a5608;font-weight:bold;text-decoration:none;">' + esc(botaoTexto || 'Acessar') + ' &rarr;</a></p>' : '') +
        '</td></tr>' +
        '<tr><td style="padding:4px 32px 26px;' + fonte + '">' +
        '<table role="presentation" cellpadding="0" cellspacing="0" style="border-top:1px solid #eeeae0;width:100%;"><tr><td style="padding-top:16px;' + fonte + 'font-size:15px;line-height:1.5;color:#2b2a27;">' +
        'Abraço,<br><strong style="color:#111111;">Felipe Rodrigues</strong><br><span style="font-size:13px;color:#8a857a;">Professor e instrutor de informática</span>' +
        '</td></tr></table>' +
        '</td></tr></table>' +
        '<p style="margin:14px 0 0;' + fonte + 'font-size:12px;line-height:1.5;color:#9a968c;">Você recebeu este e-mail por ser aluno da mentoria · ' +
        '<a href="' + esc(SITE_URL) + '" style="color:#9a968c;">' + esc(SITE_URL.replace(/^https?:\/\//, '')) + '</a><br>Ficou com alguma dúvida? É só responder este e-mail.</p>' +
        '</td></tr></table></body></html>';
}

module.exports = {
    DATABASE_URL, ADMIN_EMAIL, SITE_URL,
    preparar, corpo, verificarToken, exigirAdmin, chamarResend, remetente, esc, modeloEmail, htmlParaTexto, destinatariosAlunos
};
