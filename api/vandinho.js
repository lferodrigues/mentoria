/*
 * POST /api/vandinho  { mensagens: [{ papel: 'aluno'|'vandinho', texto }] }   (aluno logado)
 * Vandinho I.A: tira dúvidas de informática. Pesquisa na web (ferramenta web_search do Claude),
 * responde citando as fontes e traz vídeos do YouTube relacionados (YouTube Data API v3).
 *
 * Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
 *   ANTHROPIC_API_KEY   chave da API da Anthropic (obrigatória)  https://console.anthropic.com
 *   YOUTUBE_API_KEY     chave da YouTube Data API v3 (opcional; sem ela o chat responde sem vídeos)
 *   VANDINHO_MODELO     opcional, padrão claude-opus-5-5
 *   VANDINHO_LIMITE_HORA opcional, perguntas por aluno por hora (padrão 30)
 */
'use strict';
const Anthropic = require('@anthropic-ai/sdk');
const { preparar, corpo, verificarToken } = require('./_comum');

const AnthropicCliente = Anthropic.default || Anthropic;
const MODELO = process.env.VANDINHO_MODELO || 'claude-opus-5-5';
const LIMITE_HORA = Number(process.env.VANDINHO_LIMITE_HORA || 30);

const SISTEMA = [
    'Você é o Vandinho I.A, assistente da Mentoria Completa de Informática do Prof. Felipe Rodrigues.',
    'Você ajuda alunos (muitos iniciantes) com dúvidas de informática: uso do computador, Windows, internet, e-mail,',
    'Word, Excel, PowerPoint, Google Docs/Planilhas, celular, segurança digital, golpes, digitação, arquivos e pastas,',
    'hardware, impressoras, redes, programação básica e temas parecidos.',
    '',
    'Como responder:',
    '- Sempre em português do Brasil, com linguagem simples, didática e acolhedora.',
    '- Use a ferramenta de busca na web para confirmar a resposta em fontes confiáveis (documentação oficial,',
    '  sites de tecnologia conhecidos) e baseie a resposta no que encontrou. Faça no máximo 2 ou 3 buscas.',
    '- Para tarefas, dê o passo a passo numerado, com os nomes exatos dos menus e botões.',
    '- Seja objetivo: em geral até uns 250 palavras. Use **negrito** para nomes de botões e menus.',
    '- Não escreva uma seção de fontes nem links no texto: o site mostra as fontes automaticamente.',
    '- Se a pergunta não for sobre informática ou tecnologia, diga com gentileza que só ajuda com informática',
    '  e sugira que o aluno use "Pergunte ao professor" na aula para outros assuntos. Nesse caso não pesquise.',
    '- Nunca peça senhas, CPF ou dados pessoais.',
    '',
    'Na ÚLTIMA linha da resposta, escreva exatamente: [[YOUTUBE: termos]] com 3 a 6 palavras em português para',
    'buscar um vídeo-tutorial sobre a dúvida (ex.: [[YOUTUBE: como fazer procv no excel]]).',
    'Se a pergunta não for de informática, escreva [[YOUTUBE: nenhum]].'
].join('\n');

// Limite simples por aluno (por instância da função; evita abuso básico)
const usos = new Map();
function dentroDoLimite(uid) {
    const agora = Date.now();
    const lista = (usos.get(uid) || []).filter((t) => agora - t < 3600000);
    if (lista.length >= LIMITE_HORA) { usos.set(uid, lista); return false; }
    lista.push(agora);
    usos.set(uid, lista);
    return true;
}

function limparMensagens(lista) {
    if (!Array.isArray(lista)) { return []; }
    const msgs = lista.slice(-10).map((m) => ({
        role: m && m.papel === 'vandinho' ? 'assistant' : 'user',
        content: String((m && m.texto) || '').trim().slice(0, 2000)
    })).filter((m) => m.content);
    // A conversa precisa começar e terminar com o aluno, alternando os papéis
    while (msgs.length && msgs[0].role !== 'user') { msgs.shift(); }
    const final = [];
    msgs.forEach((m) => {
        if (final.length && final[final.length - 1].role === m.role) {
            final[final.length - 1].content += '\n\n' + m.content;
        } else { final.push(m); }
    });
    if (!final.length || final[final.length - 1].role !== 'user') { return []; }
    return final;
}

// A YouTube API devolve títulos com entidades HTML (&quot; &#39; &amp;)
function desescapar(t) {
    return String(t || '').replace(/&(quot|#39|amp|lt|gt);/g, (m, e) => ({ quot: '"', '#39': "'", amp: '&', lt: '<', gt: '>' }[e]));
}

function separarResposta(resposta) {
    let texto = '';
    const fontes = [];
    const vistas = new Map();
    const resultadosBusca = [];
    function addFonte(url, titulo) {
        if (!/^https?:\/\//i.test(url || '')) { return 0; }
        if (!vistas.has(url)) {
            fontes.push({ url, titulo: String(titulo || url).slice(0, 200) });
            vistas.set(url, fontes.length);
        }
        return vistas.get(url);
    }
    (resposta.content || []).forEach((b) => {
        if (b.type === 'text') {
            const refs = [];
            (b.citations || []).forEach((c) => {
                if (c.type === 'web_search_result_location') {
                    const n = addFonte(c.url, c.title);
                    if (n && !refs.includes(n)) { refs.push(n); }
                }
            });
            texto += b.text + (refs.length ? refs.map((n) => '[' + n + ']').join('') : '');
        } else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
            b.content.forEach((r) => { if (r.type === 'web_search_result') { resultadosBusca.push(r); } });
        }
    });
    // Se o modelo não citou trechos, mostra os primeiros resultados que ele consultou
    if (!fontes.length) { resultadosBusca.slice(0, 4).forEach((r) => addFonte(r.url, r.title)); }

    let busca = '';
    texto = texto.replace(/\[\[\s*YOUTUBE\s*:\s*([^\]]*)\]\](\[\d+\])*/gi, (m, termos) => { busca = termos.trim(); return ''; }).trim();
    if (/^nenhum$/i.test(busca)) { busca = null; }
    return { texto, fontes, busca };
}

async function perguntarAoClaude(mensagens) {
    const cliente = new AnthropicCliente({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 55000, maxRetries: 1 });
    const conversa = mensagens.slice();
    let resposta;
    // pause_turn: a busca demorou e o servidor pede para continuar o mesmo turno
    for (let i = 0; i < 3; i++) {
        resposta = await cliente.beta.messages.create({
            model: MODELO,
            max_tokens: 4000,
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            output_config: { effort: 'low' },
            system: SISTEMA,
            tools: [{
                type: 'web_search_20260318',
                name: 'web_search',
                max_uses: 3,
                user_location: { type: 'approximate', country: 'BR', timezone: 'America/Sao_Paulo' }
            }],
            messages: conversa
        });
        if (resposta.stop_reason !== 'pause_turn') { break; }
        conversa.push({ role: 'assistant', content: resposta.content });
    }
    return resposta;
}

async function buscarVideos(termos) {
    const chave = process.env.YOUTUBE_API_KEY;
    if (!chave || !termos) { return []; }
    const params = new URLSearchParams({
        part: 'snippet', type: 'video', maxResults: '3', q: termos.slice(0, 120),
        relevanceLanguage: 'pt', regionCode: 'BR', safeSearch: 'strict', videoEmbeddable: 'true', key: chave
    });
    try {
        const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + params.toString());
        if (!r.ok) { console.error('YouTube', r.status, (await r.text()).slice(0, 300)); return []; }
        const json = await r.json();
        return (json.items || []).filter((v) => v.id && v.id.videoId).map((v) => ({
            id: v.id.videoId,
            titulo: desescapar(v.snippet.title),
            canal: desescapar(v.snippet.channelTitle),
            thumb: (v.snippet.thumbnails && (v.snippet.thumbnails.medium || v.snippet.thumbnails.default) || {}).url ||
                'https://i.ytimg.com/vi/' + v.id.videoId + '/mqdefault.jpg'
        }));
    } catch (e) {
        console.error('YouTube', e.message);
        return [];
    }
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    let usuario;
    try { usuario = await verificarToken(token); } catch (e) { return res.status(401).json({ ok: false, erro: 'Faça login de novo.' }); }

    if (!process.env.ANTHROPIC_API_KEY) {
        return res.status(503).json({ ok: false, erro: 'O Vandinho ainda não foi configurado (falta ANTHROPIC_API_KEY na Vercel).' });
    }
    const mensagens = limparMensagens(corpo(req).mensagens);
    if (!mensagens.length) { return res.status(400).json({ ok: false, erro: 'Escreva sua dúvida.' }); }
    if (!dentroDoLimite(usuario.sub)) {
        return res.status(429).json({ ok: false, erro: 'Você fez muitas perguntas na última hora. Tente de novo daqui a pouco.' });
    }

    const ultima = mensagens[mensagens.length - 1].content;
    let resposta;
    try {
        resposta = await perguntarAoClaude(mensagens);
    } catch (e) {
        console.error('Anthropic', e.status, e.message);
        const status = e.status === 429 ? 429 : 502;
        return res.status(status).json({ ok: false, erro: status === 429 ? 'O Vandinho está com muitas perguntas agora. Tente de novo em instantes.' : 'O Vandinho não conseguiu responder agora. Tente de novo.' });
    }

    if (resposta.stop_reason === 'refusal') {
        return res.status(200).json({ ok: true, texto: 'Desculpe, não posso ajudar com essa pergunta. Que tal perguntar algo sobre informática?', fontes: [], videos: [] });
    }
    const { texto, fontes, busca } = separarResposta(resposta);
    const videos = busca === null ? [] : await buscarVideos(busca || ultima);
    return res.status(200).json({
        ok: true,
        texto: texto || 'Não consegui montar uma resposta. Pode reformular a pergunta?',
        fontes,
        videos
    });
};

module.exports.separarResposta = separarResposta;
module.exports.limparMensagens = limparMensagens;
