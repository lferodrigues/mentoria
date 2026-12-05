/*
 * POST /api/vandinho  { mensagens: [{ papel: 'aluno'|'vandinho', texto }] }   (aluno logado)
 * Vandinho I.A: tira dúvidas de informática pela API do Groq, que tem plano gratuito (com limite de
 * perguntas por minuto e por dia). Os modelos Llama no Groq são só para clientes Enterprise, então o
 * padrão é o GPT-OSS 120B (modelo aberto); se ele não estiver liberado na conta, tenta o GPT-OSS 20B.
 * Endpoint compatível com o formato da OpenAI: https://console.groq.com/docs
 *
 * Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
 *   GROQ_API_KEY         chave da API do Groq (obrigatória)  https://console.groq.com/keys
 *   VANDINHO_MODELO      opcional, padrão openai/gpt-oss-120b (ou openai/gpt-oss-20b, mais rápido)
 *   VANDINHO_LIMITE_HORA opcional, perguntas por aluno por hora (padrão 30)
 */
'use strict';
const { preparar, corpo, verificarToken } = require('./_comum');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODELOS = [process.env.VANDINHO_MODELO || 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']
    .filter((m, i, lista) => lista.indexOf(m) === i);
const LIMITE_HORA = Number(process.env.VANDINHO_LIMITE_HORA || 30);

const SISTEMA = [
    'Você é o Vandinho I.A, assistente da Mentoria Completa de Informática do Prof. Felipe Rodrigues.',
    'Você ajuda alunos (muitos iniciantes) com dúvidas de informática: uso do computador, Windows, internet, e-mail,',
    'Word, Excel, PowerPoint, Google Docs/Planilhas, celular, segurança digital, golpes, digitação, arquivos e pastas,',
    'hardware, impressoras, redes, programação básica e temas parecidos.',
    '',
    'Como responder:',
    '- Responda SEMPRE no mesmo idioma da última mensagem do aluno: português do Brasil, inglês ou espanhol.',
    '  Se não der para saber o idioma, use português do Brasil. Linguagem simples, didática e acolhedora.',
    '- A resposta pode ser lida em voz alta: escreva frases claras, sem tabelas e sem emojis.',
    '- Para tarefas, dê o passo a passo numerado, com os nomes exatos dos menus e botões.',
    '- Seja objetivo: em geral até uns 250 palavras. Use **negrito** para nomes de botões e menus.',
    '- Você não tem acesso à internet. Se não tiver certeza ou se o assunto mudar com frequência (versões,',
    '  preços, notícias), diga isso com honestidade e sugira onde o aluno pode confirmar. Não invente links.',
    '- Se a pergunta não for sobre informática ou tecnologia, diga com gentileza (no idioma do aluno) que só ajuda com informática',
    '  e sugira que o aluno use "Pergunte ao professor" na aula para outros assuntos.',
    '- Nunca peça senhas, CPF ou dados pessoais.'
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

async function chamarGroq(modelo, mensagens) {
    const controle = new AbortController();
    const tempo = setTimeout(() => controle.abort(), 50000);
    try {
        const r = await fetch(GROQ_URL, {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: modelo,
                max_tokens: 3000,
                reasoning_effort: 'low',
                include_reasoning: false,
                messages: [{ role: 'system', content: SISTEMA }].concat(mensagens)
            }),
            signal: controle.signal
        });
        const json = await r.json().catch(() => ({}));
        if (!r.ok) {
            const erro = new Error((json.error && json.error.message) || ('status ' + r.status));
            erro.status = r.status;
            throw erro;
        }
        const escolha = (json.choices || [])[0] || {};
        return String((escolha.message && escolha.message.content) || '').trim();
    } finally {
        clearTimeout(tempo);
    }
}

// Tenta o modelo principal; se a conta não tiver acesso a ele (404), tenta o próximo
async function perguntarAoModelo(mensagens) {
    let ultimoErro;
    for (const modelo of MODELOS) {
        try { return await chamarGroq(modelo, mensagens); } catch (e) {
            ultimoErro = e;
            if (e.status !== 404) { throw e; }
            console.error('Groq', e.status, e.message);
        }
    }
    throw ultimoErro;
}

module.exports = async (req, res) => {
    if (preparar(req, res)) { return; }
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    let usuario;
    try { usuario = await verificarToken(token); } catch (e) { return res.status(401).json({ ok: false, erro: 'Faça login de novo.' }); }

    if (!process.env.GROQ_API_KEY) {
        return res.status(503).json({ ok: false, erro: 'O Vandinho ainda não foi configurado (falta GROQ_API_KEY na Vercel).' });
    }
    const mensagens = limparMensagens(corpo(req).mensagens);
    if (!mensagens.length) { return res.status(400).json({ ok: false, erro: 'Escreva sua dúvida.' }); }
    if (!dentroDoLimite(usuario.sub)) {
        return res.status(429).json({ ok: false, erro: 'Você fez muitas perguntas na última hora. Tente de novo daqui a pouco.' });
    }

    let texto;
    try {
        texto = await perguntarAoModelo(mensagens);
    } catch (e) {
        console.error('Groq', e.status, e.message);
        const status = e.status === 429 ? 429 : 502;
        return res.status(status).json({ ok: false, erro: status === 429 ? 'O Vandinho atingiu o limite de perguntas por agora. Tente de novo daqui a pouco.' : 'O Vandinho não conseguiu responder agora. Tente de novo.' });
    }
    return res.status(200).json({
        ok: true,
        texto: texto || 'Não consegui montar uma resposta. Pode reformular a pergunta?',
        fontes: []
    });
};

module.exports.limparMensagens = limparMensagens;
