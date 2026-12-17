/*
 * Funções compartilhadas pelas rotas /api (Vercel Serverless Functions).
 * Arquivos com "_" no começo não viram rota.
 *
 * Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
 *   RESEND_API_KEY        chave da API do Resend (obrigatória para e-mails)
 *   EMAIL_REMETENTE       ex.: "Prof. Felipe Rodrigues <contato@professorfeliperodrigues.com.br>" (domínio verificado no Resend)
 *   TURNSTILE_SECRET_KEY  chave secreta do Cloudflare Turnstile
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

// ---------- Resend ----------
function remetente() {
    return process.env.EMAIL_REMETENTE || 'Prof. Felipe Rodrigues <contato@professorfeliperodrigues.com.br>';
}

async function chamarResend(caminho, payload) {
    if (!process.env.RESEND_API_KEY) { throw new Error('RESEND_API_KEY não configurada na Vercel.'); }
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

// Modelo de e-mail com as cores do site
function modeloEmail(titulo, corpoHtml, botaoTexto, botaoLink) {
    return '<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:0;background:#040c22;font-family:Arial,Helvetica,sans-serif;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#040c22;padding:24px 12px;"><tr><td align="center">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0b1d45;border:1px solid #1d3a74;border-radius:14px;">' +
        '<tr><td style="padding:24px 28px 8px;text-align:center;">' +
        '<img src="' + SITE_URL + '/Assets/img/logo.png" width="56" height="56" alt="Felipe Rodrigues" style="border-radius:12px;">' +
        '<p style="margin:10px 0 0;color:#8ea0c2;font-size:12px;letter-spacing:2px;text-transform:uppercase;">Mentoria Completa de Informática</p>' +
        '</td></tr><tr><td style="padding:8px 28px 4px;">' +
        '<h1 style="margin:0 0 12px;color:#ffffff;font-size:22px;">' + esc(titulo) + '</h1>' +
        '<div style="color:#c9d6ee;font-size:15px;line-height:1.6;">' + corpoHtml + '</div>' +
        '</td></tr><tr><td style="padding:16px 28px 28px;">' +
        '<a href="' + esc(botaoLink) + '" style="display:inline-block;background:#2cc8ff;background-image:linear-gradient(135deg,#2cc8ff,#1f6bff);color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;">' + esc(botaoTexto) + '</a>' +
        '</td></tr></table>' +
        '<p style="color:#5f7194;font-size:12px;margin:16px 0 0;">Prof. Felipe Rodrigues · ' + esc(SITE_URL.replace(/^https?:\/\//, '')) + '</p>' +
        '</td></tr></table></body></html>';
}

module.exports = {
    DATABASE_URL, ADMIN_EMAIL, SITE_URL,
    preparar, corpo, verificarToken, exigirAdmin, chamarResend, remetente, esc, modeloEmail
};
