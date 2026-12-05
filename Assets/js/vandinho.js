/*
 * Vandinho I.A: chat de dúvidas de informática na área do aluno.
 * Abre num painel lateral pelo botão [data-vandinho-abrir]. As perguntas vão para /api/vandinho
 * (função da Vercel), que pesquisa na web, responde com as fontes e traz vídeos do YouTube.
 * A conversa fica salva só neste navegador (sessionStorage) enquanto a aba estiver aberta.
 */
(function () {
    'use strict';

    var CHAVE = 'vandinho-conversa';
    var SUGESTOES = [
        'Como faço um PROCV no Excel?',
        'Como tirar print da tela no Windows?',
        'Como saber se um link é golpe?',
        'Meu computador está lento, o que fazer?'
    ];
    var conversa = [];
    var enviando = false;
    var el = {};

    function esc(t) {
        return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // Markdown simples e seguro (o texto é escapado antes)
    function inline(t, nFontes) {
        return t
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
            .replace(/\[(\d{1,2})\]/g, function (m, n) {
                return Number(n) >= 1 && Number(n) <= nFontes ? '<a class="vd-ref" href="#" data-ref="' + n + '">' + n + '</a>' : m;
            });
    }
    function markdown(texto, nFontes) {
        var linhas = esc(texto).split('\n');
        var html = '';
        var lista = null;
        var bloco = null;
        function fecharLista() { if (lista) { html += '</' + lista + '>'; lista = null; } }
        linhas.forEach(function (l) {
            if (/^```/.test(l.trim())) {
                if (bloco === null) { fecharLista(); bloco = ''; } else { html += '<pre><code>' + bloco + '</code></pre>'; bloco = null; }
                return;
            }
            if (bloco !== null) { bloco += l + '\n'; return; }
            var m;
            if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(l))) {
                if (lista !== 'ol') { fecharLista(); html += '<ol>'; lista = 'ol'; }
                html += '<li>' + inline(m[2], nFontes) + '</li>';
            } else if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) {
                if (lista !== 'ul') { fecharLista(); html += '<ul>'; lista = 'ul'; }
                html += '<li>' + inline(m[1], nFontes) + '</li>';
            } else if ((m = /^#{1,4}\s+(.*)$/.exec(l))) {
                fecharLista(); html += '<h4>' + inline(m[1], nFontes) + '</h4>';
            } else if (l.trim()) {
                fecharLista(); html += '<p>' + inline(l, nFontes) + '</p>';
            }
        });
        if (bloco !== null) { html += '<pre><code>' + bloco + '</code></pre>'; }
        fecharLista();
        return html;
    }

    function dominio(url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
    }

    function montar() {
        var painel = document.createElement('div');
        painel.innerHTML =
            '<div class="vd-fundo" data-vandinho-fechar hidden></div>' +
            '<section class="vd" id="vandinho" role="dialog" aria-modal="true" aria-labelledby="vd-titulo" hidden>' +
            '  <header class="vd-topo">' +
            '    <span class="vd-avatar" aria-hidden="true">🤖</span>' +
            '    <div><h2 id="vd-titulo">Vandinho I.A</h2><p>Tira dúvidas de informática pesquisando na internet</p></div>' +
            '    <button type="button" class="vd-limpar" title="Nova conversa">Nova conversa</button>' +
            '    <button type="button" class="vd-x" data-vandinho-fechar aria-label="Fechar">×</button>' +
            '  </header>' +
            '  <div class="vd-msgs" aria-live="polite"></div>' +
            '  <form class="vd-form">' +
            '    <textarea rows="1" maxlength="2000" placeholder="Digite sua dúvida de informática..." aria-label="Sua dúvida"></textarea>' +
            '    <button type="submit" class="vd-enviar" aria-label="Enviar">➤</button>' +
            '  </form>' +
            '  <p class="vd-aviso">O Vandinho pode errar. Confira as fontes e, se precisar, pergunte ao professor.</p>' +
            '</section>';
        while (painel.firstChild) { document.body.appendChild(painel.firstChild); }
        el.painel = document.getElementById('vandinho');
        el.fundo = document.querySelector('.vd-fundo');
        el.msgs = el.painel.querySelector('.vd-msgs');
        el.form = el.painel.querySelector('.vd-form');
        el.campo = el.form.querySelector('textarea');
        el.enviar = el.form.querySelector('.vd-enviar');

        document.addEventListener('click', function (e) {
            if (e.target.closest('[data-vandinho-abrir]')) { abrir(); }
            else if (e.target.closest('[data-vandinho-fechar]')) { fechar(); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !el.painel.hidden) { fechar(); }
        });
        el.painel.querySelector('.vd-limpar').addEventListener('click', function () {
            if (enviando) { return; }
            conversa = []; salvar(); desenhar(); el.campo.focus();
        });
        el.form.addEventListener('submit', function (e) { e.preventDefault(); enviar(el.campo.value); });
        el.campo.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(el.campo.value); }
        });
        el.campo.addEventListener('input', ajustarAltura);
        el.msgs.addEventListener('click', function (e) {
            var sug = e.target.closest('[data-sugestao]');
            if (sug) { enviar(sug.getAttribute('data-sugestao')); return; }
            var ref = e.target.closest('.vd-ref');
            if (ref) {
                e.preventDefault();
                var item = ref.closest('.vd-msg').querySelector('.vd-fontes li:nth-child(' + ref.getAttribute('data-ref') + ') a');
                if (item) { item.focus(); item.classList.add('vd-pisca'); setTimeout(function () { item.classList.remove('vd-pisca'); }, 1200); }
            }
        });
    }

    function ajustarAltura() {
        el.campo.style.height = 'auto';
        el.campo.style.height = Math.min(el.campo.scrollHeight, 140) + 'px';
    }

    function abrir() {
        el.painel.hidden = false;
        el.fundo.hidden = false;
        document.documentElement.classList.add('vd-aberto');
        desenhar();
        setTimeout(function () { el.campo.focus(); }, 50);
    }
    function fechar() {
        el.painel.hidden = true;
        el.fundo.hidden = true;
        document.documentElement.classList.remove('vd-aberto');
        var botao = document.querySelector('[data-vandinho-abrir]');
        if (botao) { botao.focus(); }
    }

    function salvar() {
        try { sessionStorage.setItem(CHAVE, JSON.stringify(conversa.slice(-20))); } catch (e) { /* sem espaço */ }
    }
    function carregar() {
        try { conversa = JSON.parse(sessionStorage.getItem(CHAVE) || '[]') || []; } catch (e) { conversa = []; }
    }

    function htmlMensagem(m) {
        if (m.papel === 'aluno') {
            return '<div class="vd-msg vd-msg--aluno"><div class="vd-balao">' + esc(m.texto).replace(/\n/g, '<br>') + '</div></div>';
        }
        if (m.erro) {
            return '<div class="vd-msg vd-msg--erro"><div class="vd-balao">' + esc(m.texto) + '</div></div>';
        }
        var fontes = m.fontes || [];
        var html = '<div class="vd-msg vd-msg--bot"><div class="vd-balao">' + markdown(m.texto, fontes.length);
        if (fontes.length) {
            html += '<div class="vd-fontes"><h5>Fontes pesquisadas</h5><ol>' + fontes.map(function (f) {
                return '<li><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' +
                    '<span class="vd-fonte-titulo">' + esc(f.titulo) + '</span><span class="vd-fonte-site">' + esc(dominio(f.url)) + '</span></a></li>';
            }).join('') + '</ol></div>';
        }
        if (m.videos && m.videos.length) {
            html += '<div class="vd-videos"><h5>Vídeos no YouTube</h5>' + m.videos.map(function (v) {
                return '<a class="vd-video" href="https://www.youtube.com/watch?v=' + encodeURIComponent(v.id) + '" target="_blank" rel="noopener noreferrer">' +
                    '<img src="' + esc(v.thumb) + '" alt="" loading="lazy"><span><strong>' + esc(v.titulo) + '</strong><small>' + esc(v.canal) + '</small></span></a>';
            }).join('') + '</div>';
        }
        return html + '</div></div>';
    }

    function desenhar() {
        var html;
        if (!conversa.length) {
            html = '<div class="vd-boasvindas"><span aria-hidden="true">👋</span><p><strong>Oi! Eu sou o Vandinho.</strong> Me pergunte qualquer coisa de informática: ' +
                'eu pesquiso na internet, explico passo a passo, mostro as fontes e indico vídeos.</p>' +
                '<div class="vd-sugestoes">' + SUGESTOES.map(function (s) {
                    return '<button type="button" data-sugestao="' + esc(s) + '">' + esc(s) + '</button>';
                }).join('') + '</div></div>';
        } else {
            html = conversa.map(htmlMensagem).join('');
        }
        if (enviando) {
            html += '<div class="vd-msg vd-msg--bot"><div class="vd-balao vd-pensando"><span></span><span></span><span></span> Pesquisando na internet...</div></div>';
        }
        el.msgs.innerHTML = html;
        el.msgs.scrollTop = el.msgs.scrollHeight;
    }

    function enviar(texto) {
        texto = String(texto || '').trim();
        if (!texto || enviando) { return; }
        var usuario = window.firebase && firebase.auth && firebase.auth().currentUser;
        if (!usuario) {
            conversa.push({ papel: 'vandinho', erro: true, texto: 'Faça login para conversar com o Vandinho.' });
            desenhar();
            return;
        }
        conversa.push({ papel: 'aluno', texto: texto.slice(0, 2000) });
        el.campo.value = '';
        ajustarAltura();
        enviando = true;
        el.enviar.disabled = true;
        salvar();
        desenhar();

        var historico = conversa.filter(function (m) { return !m.erro; }).slice(-10).map(function (m) {
            return { papel: m.papel, texto: m.texto };
        });
        var base = (window.API_BASE || '').replace(/\/$/, '');
        usuario.getIdToken().then(function (token) {
            return fetch(base + '/api/vandinho', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ mensagens: historico })
            });
        }).then(function (r) {
            return r.json().catch(function () { return { ok: false }; }).then(function (j) {
                if (!r.ok || !j.ok) { throw new Error(j.erro || 'O Vandinho não conseguiu responder agora. Tente de novo.'); }
                return j;
            });
        }).then(function (j) {
            conversa.push({ papel: 'vandinho', texto: j.texto, fontes: j.fontes || [], videos: j.videos || [] });
        }).catch(function (e) {
            var msg = e && e.message && !/fetch|network/i.test(e.message) ? e.message : 'Sem conexão com o Vandinho. Verifique sua internet e tente de novo.';
            conversa.push({ papel: 'vandinho', erro: true, texto: msg });
        }).then(function () {
            enviando = false;
            el.enviar.disabled = false;
            salvar();
            desenhar();
            el.campo.focus();
        });
    }

    function iniciar() {
        carregar();
        montar();
        if (/[?&#]vandinho\b/.test(location.search + location.hash)) { abrir(); }
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', iniciar); } else { iniciar(); }
})();
