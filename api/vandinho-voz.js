/*
 * POST /api/vandinho-voz  { audio: <base64>, tipo: 'audio/webm' }   (aluno logado)
 * Transcreve a pergunta falada no microfone do Vandinho I.A com o Whisper do Groq
 * (whisper-large-v3-turbo, detecta português, inglês, espanhol etc. sozinho).
 * Usa a mesma GROQ_API_KEY do chat.
 */
'use strict';
const { preparar, corpo, verificarToken } = require('./_comum');

const URL_GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MODELO = process.env.VANDINHO_MODELO_VOZ || 'whisper-large-v3-turbo';
const LIMITE_BYTES = 3 * 1024 * 1024; // ~3 MB (a Vercel aceita até 4,5 MB por requisição)
const EXTENSOES = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a' };

const usos = new Map();
function dentroDoLimite(uid) {
    const agora = Date.now();
    const lista = (usos.get(uid) || []).filter((t) => agora - t < 3600000);
    if (lista.length >= 40) { usos.set(uid, lista); return false; }
    lista.push(agora);
    usos.set(uid, lista);
    return true;
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    let usuario;
    try { usuario = await verificarToken(token); } catch (e) { return res.status(401).json({ ok: false, erro: 'Faça login de novo.' }); }
    if (!process.env.GROQ_API_KEY) {
        return res.status(503).json({ ok: false, erro: 'O Vandinho ainda não foi configurado (falta GROQ_API_KEY na Vercel).' });
    }
    const dados = corpo(req);
    const tipo = String(dados.tipo || 'audio/webm').split(';')[0].toLowerCase();
    let audio;
    try { audio = Buffer.from(String(dados.audio || ''), 'base64'); } catch (e) { audio = Buffer.alloc(0); }
    if (audio.length < 1000) { return res.status(400).json({ ok: false, erro: 'Não ouvi nada. Toque no microfone e fale de novo.' }); }
    if (audio.length > LIMITE_BYTES) { return res.status(413).json({ ok: false, erro: 'Áudio muito longo. Fale em até 1 minuto.' }); }
    if (!dentroDoLimite(usuario.sub)) {
        return res.status(429).json({ ok: false, erro: 'Muitos áudios na última hora. Tente de novo daqui a pouco.' });
    }

    const form = new FormData();
    form.append('file', new Blob([audio], { type: tipo }), 'pergunta.' + (EXTENSOES[tipo] || 'webm'));
    form.append('model', MODELO);
    form.append('response_format', 'json');
    form.append('temperature', '0');
    form.append('prompt', 'Pergunta de um aluno sobre informática: Windows, Excel, Word, internet, celular. Question about computers. Pregunta sobre informática.');
    try {
        const r = await fetch(URL_GROQ, { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY }, body: form });
        const json = await r.json().catch(() => ({}));
        if (!r.ok) {
            console.error('Groq voz', r.status, (json.error && json.error.message) || '');
            return res.status(r.status === 429 ? 429 : 502).json({ ok: false, erro: r.status === 429 ? 'O Vandinho atingiu o limite de áudios por agora. Tente de novo daqui a pouco.' : 'Não consegui entender o áudio. Tente de novo.' });
        }
        const texto = String(json.text || '').trim();
        if (!texto) { return res.status(200).json({ ok: false, erro: 'Não entendi o que você falou. Tente de novo, mais perto do microfone.' }); }
        return res.status(200).json({ ok: true, texto: texto.slice(0, 2000) });
    } catch (e) {
        console.error('Groq voz', e.message);
        return res.status(502).json({ ok: false, erro: 'Não consegui entender o áudio. Tente de novo.' });
    }
};
