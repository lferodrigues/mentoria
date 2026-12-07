/*
 * Vandinho I.A: chat de dúvidas de informática na área do aluno.
 * Abre num painel lateral pelo botão [data-vandinho-abrir]. As perguntas vão para /api/vandinho
 * (função da Vercel), que responde pela API do Groq.
 * A conversa fica salva só neste navegador (sessionStorage) enquanto a aba estiver aberta.
 *
 * Voz: o botão de microfone grava a pergunta (MediaRecorder) e /api/vandinho-voz transcreve com o
 * Whisper do Groq, que reconhece português, inglês e espanhol. As respostas são lidas em voz alta pelo
 * próprio navegador (speechSynthesis), com voz masculina quando o aparelho tiver uma, no idioma da resposta.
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
    var AVATAR = '<img class="vd-mini" src="./Assets/img/vandinho/avatar.webp" alt="" width="28" height="28">';
    var CHAVE_VOZ = 'vandinho-voz';
    var conversa = [];
    var vozAuto = true;
    var gravador = null;
    var gravando = false;
    var transcrevendo = false;
    var falandoIndice = -1;
    var enviando = false;
    var aulaAberta = null; // { id, titulo } da aula aberta (evento de aulas.js)
    var el = {};

    document.addEventListener('aula-selecionada', function (e) { aulaAberta = e.detail || null; });

    // Guarda pergunta e resposta em /vandinho/{uid} para o professor acompanhar no painel.
    // Só o administrador lê; o aluno só consegue criar registros novos na própria pasta.
    function registrar(usuario, pergunta, resposta) {
        try {
            if (!window.firebase || !firebase.database) { return; }
            var dados = {
                pergunta: String(pergunta).slice(0, 2000),
                resposta: String(resposta || '').slice(0, 20000),
                nome: String(usuario.displayName || '').slice(0, 200),
                email: String(usuario.email || '').slice(0, 200),
                criadoEm: firebase.database.ServerValue.TIMESTAMP
            };
            if (aulaAberta && aulaAberta.id) {
                dados.aulaId = String(aulaAberta.id).slice(0, 100);
                dados.aulaTitulo = String(aulaAberta.titulo || '').slice(0, 200);
            }
            firebase.database().ref('vandinho/' + usuario.uid).push(dados).catch(function (e) {
                console.warn('Vandinho: conversa não registrada', e && e.code);
            });
        } catch (e) { /* registrar nunca atrapalha o chat */ }
    }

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
            '    <img class="vd-avatar" src="./Assets/img/vandinho/avatar.webp" alt="" width="44" height="44">' +
            '    <div><h2 id="vd-titulo">Vandinho I.A</h2><p>Tira suas dúvidas de informática</p></div>' +
            '    <button type="button" class="vd-som" aria-pressed="true" title="Ler as respostas em voz alta">🔊</button>' +
            '    <button type="button" class="vd-pdf" title="Baixar a conversa em PDF" aria-label="Baixar a conversa em PDF">PDF</button>' +
            '    <button type="button" class="vd-limpar" title="Nova conversa"><span class="vd-longo">Nova conversa</span><span class="vd-curto">Nova</span></button>' +
            '    <button type="button" class="vd-x" data-vandinho-fechar aria-label="Fechar">×</button>' +
            '  </header>' +
            '  <div class="vd-msgs" aria-live="polite"></div>' +
            '  <form class="vd-form">' +
            '    <textarea rows="1" maxlength="2000" placeholder="Digite ou fale sua dúvida..." aria-label="Sua dúvida"></textarea>' +
            '    <button type="button" class="vd-mic" aria-label="Falar com o Vandinho" title="Falar com o Vandinho" hidden>🎤</button>' +
            '    <button type="submit" class="vd-enviar" aria-label="Enviar">➤</button>' +
            '  </form>' +
            '  <p class="vd-aviso">O Vandinho pode errar. Se precisar, pergunte ao professor.</p>' +
            '</section>';
        while (painel.firstChild) { document.body.appendChild(painel.firstChild); }
        el.painel = document.getElementById('vandinho');
        el.fundo = document.querySelector('.vd-fundo');
        el.msgs = el.painel.querySelector('.vd-msgs');
        el.form = el.painel.querySelector('.vd-form');
        el.campo = el.form.querySelector('textarea');
        el.enviar = el.form.querySelector('.vd-enviar');
        el.mic = el.form.querySelector('.vd-mic');
        el.som = el.painel.querySelector('.vd-som');
        el.pdf = el.painel.querySelector('.vd-pdf');
        el.pdf.addEventListener('click', baixarPdf);
        el.mic.hidden = !podeGravar();
        el.mic.addEventListener('click', alternarGravacao);
        el.som.addEventListener('click', function () {
            vozAuto = !vozAuto;
            try { localStorage.setItem(CHAVE_VOZ, vozAuto ? '1' : '0'); } catch (e) { /* ignora */ }
            if (!vozAuto) { pararFala(); }
            atualizarSom();
        });
        atualizarSom();

        document.addEventListener('click', function (e) {
            if (e.target.closest('[data-vandinho-abrir]')) { abrir(); }
            else if (e.target.closest('[data-vandinho-fechar]')) { fechar(); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !el.painel.hidden) { fechar(); }
        });
        el.painel.querySelector('.vd-limpar').addEventListener('click', function () {
            if (enviando || transcrevendo) { return; }
            pararFala();
            conversa = []; salvar(); desenhar(); el.campo.focus();
        });
        el.form.addEventListener('submit', function (e) { e.preventDefault(); enviar(el.campo.value); });
        el.campo.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(el.campo.value); }
        });
        el.campo.addEventListener('input', ajustarAltura);
        el.msgs.addEventListener('click', function (e) {
            var ouvir = e.target.closest('[data-falar]');
            if (ouvir) {
                var i = Number(ouvir.getAttribute('data-falar'));
                if (falandoIndice === i) { pararFala(); } else { falar(conversa[i] && conversa[i].texto, i); }
                return;
            }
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
        pararFala();
        if (gravando) { cancelarGravacao(); }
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

    function htmlMensagem(m, i) {
        if (m.papel === 'aluno') {
            return '<div class="vd-msg vd-msg--aluno"><div class="vd-balao">' + esc(m.texto).replace(/\n/g, '<br>') + '</div></div>';
        }
        if (m.erro) {
            return '<div class="vd-msg vd-msg--erro"><div class="vd-balao">' + esc(m.texto) + '</div></div>';
        }
        var fontes = m.fontes || [];
        var html = '<div class="vd-msg vd-msg--bot">' + AVATAR + '<div class="vd-balao">' + markdown(m.texto, fontes.length);
        if (podeFalar()) {
            var ativo = falandoIndice === i;
            html += '<button type="button" class="vd-ouvir' + (ativo ? ' vd-ouvir--ativo' : '') + '" data-falar="' + i + '">' +
                (ativo ? '⏹ Parar' : '🔊 Ouvir') + '</button>';
        }
        if (fontes.length) {
            html += '<div class="vd-fontes"><h5>Fontes pesquisadas</h5><ol>' + fontes.map(function (f) {
                return '<li><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' +
                    '<span class="vd-fonte-titulo">' + esc(f.titulo) + '</span><span class="vd-fonte-site">' + esc(dominio(f.url)) + '</span></a></li>';
            }).join('') + '</ol></div>';
        }
        return html + '</div></div>';
    }

    function desenhar() {
        var html;
        if (!conversa.length) {
            html = '<div class="vd-boasvindas"><img class="vd-foto" src="./Assets/img/vandinho/vandinho.webp" alt="Vandinho, o assistente de informática" width="800" height="600"><p><strong>Oi! Eu sou o Vandinho.</strong> Me pergunte qualquer coisa de informática: ' +
                'eu explico passo a passo, do jeito mais simples.' +
                (podeGravar() ? ' Você pode digitar ou tocar no 🎤 e falar comigo' : ' Pode escrever') + ' em português, inglês ou espanhol.</p>' +
                '<div class="vd-sugestoes">' + SUGESTOES.map(function (s) {
                    return '<button type="button" data-sugestao="' + esc(s) + '">' + esc(s) + '</button>';
                }).join('') + '</div></div>';
        } else {
            html = conversa.map(function (m, i) { return htmlMensagem(m, i); }).join('');
        }
        if (transcrevendo) {
            html += '<div class="vd-msg vd-msg--aluno"><div class="vd-balao vd-pensando"><span></span><span></span><span></span> Entendendo o áudio...</div></div>';
        }
        if (enviando) {
            html += '<div class="vd-msg vd-msg--bot">' + AVATAR + '<div class="vd-balao vd-pensando"><span></span><span></span><span></span> Pensando...</div></div>';
        }
        el.msgs.innerHTML = html;
        if (el.pdf) { el.pdf.disabled = !conversa.some(function (m) { return !m.erro && m.papel === 'vandinho'; }); }
        el.msgs.scrollTop = conversa.length || enviando || transcrevendo ? el.msgs.scrollHeight : 0;
    }

    function enviar(texto) {
        texto = String(texto || '').trim();
        if (!texto || enviando) { return; }
        pararFala();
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
            conversa.push({ papel: 'vandinho', texto: j.texto, fontes: j.fontes || [] });
            registrar(usuario, texto, j.texto);
            if (vozAuto) { falar(j.texto, conversa.length - 1); }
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

    // ===================== Voz: ouvir (microfone) =====================
    function podeGravar() {
        return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    }
    function tipoGravacao() {
        var tipos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
        for (var i = 0; i < tipos.length; i++) {
            if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(tipos[i])) { return tipos[i]; }
        }
        return '';
    }
    function marcarMic(ligado) {
        gravando = ligado;
        el.mic.classList.toggle('vd-mic--gravando', ligado);
        el.mic.textContent = ligado ? '⏹' : '🎤';
        el.mic.setAttribute('aria-label', ligado ? 'Parar e enviar o áudio' : 'Falar com o Vandinho');
        el.mic.title = el.mic.getAttribute('aria-label');
        el.campo.placeholder = ligado ? 'Ouvindo... toque no ⏹ para enviar' : 'Digite ou fale sua dúvida...';
        el.campo.disabled = ligado;
    }
    function cancelarGravacao() {
        if (gravador) { gravador.cancelado = true; try { gravador.stop(); } catch (e) { /* já parou */ } }
    }
    function alternarGravacao() {
        if (enviando || transcrevendo) { return; }
        if (gravando) { if (gravador) { gravador.stop(); } return; }
        pararFala();
        var usuario = window.firebase && firebase.auth && firebase.auth().currentUser;
        if (!usuario) {
            conversa.push({ papel: 'vandinho', erro: true, texto: 'Faça login para conversar com o Vandinho.' });
            desenhar();
            return;
        }
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
            var tipo = tipoGravacao();
            var rec = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream);
            var partes = [];
            gravador = rec;
            rec.ondataavailable = function (e) { if (e.data && e.data.size) { partes.push(e.data); } };
            rec.onstop = function () {
                stream.getTracks().forEach(function (t) { t.stop(); });
                clearTimeout(rec.limite);
                marcarMic(false);
                gravador = null;
                if (rec.cancelado) { return; }
                var blob = new Blob(partes, { type: (rec.mimeType || tipo || 'audio/webm') });
                transcrever(blob, usuario);
            };
            rec.start();
            rec.limite = setTimeout(function () { if (rec.state === 'recording') { rec.stop(); } }, 60000);
            marcarMic(true);
        }).catch(function () {
            conversa.push({ papel: 'vandinho', erro: true, texto: 'Não consegui usar o microfone. Libere o acesso ao microfone no navegador (ícone do cadeado ao lado do endereço) e tente de novo.' });
            desenhar();
        });
    }
    function transcrever(blob, usuario) {
        if (blob.size < 1500) {
            conversa.push({ papel: 'vandinho', erro: true, texto: 'Não ouvi nada. Toque no 🎤, fale sua dúvida e depois toque no ⏹.' });
            desenhar();
            return;
        }
        transcrevendo = true;
        el.enviar.disabled = true;
        desenhar();
        var base = (window.API_BASE || '').replace(/\/$/, '');
        var leitor = new FileReader();
        new Promise(function (ok, falha) {
            leitor.onload = function () { ok(String(leitor.result).split(',')[1] || ''); };
            leitor.onerror = falha;
            leitor.readAsDataURL(blob);
        }).then(function (audio64) {
            return usuario.getIdToken().then(function (token) {
                return fetch(base + '/api/vandinho-voz', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                    body: JSON.stringify({ audio: audio64, tipo: blob.type })
                });
            });
        }).then(function (r) {
            return r.json().catch(function () { return { ok: false }; }).then(function (j) {
                if (!r.ok || !j.ok) { throw new Error(j.erro || 'Não consegui entender o áudio. Tente de novo.'); }
                return j.texto;
            });
        }).then(function (texto) {
            transcrevendo = false;
            el.enviar.disabled = false;
            enviar(texto);
        }).catch(function (e) {
            transcrevendo = false;
            el.enviar.disabled = false;
            var msg = e && e.message && !/fetch|network/i.test(e.message) ? e.message : 'Sem conexão com o Vandinho. Verifique sua internet e tente de novo.';
            conversa.push({ papel: 'vandinho', erro: true, texto: msg });
            salvar();
            desenhar();
        });
    }

    // ===================== Voz: falar (respostas em áudio) =====================
    var MASCULINAS = /\b(male|masculin[oa]|homem|daniel|ant[oó]nio|antonio|felipe|f[aá]bio|ricardo|diego|jorge|pablo|[aá]lvaro|ra[uú]l|enrique|carlos|juan|jos[eé]|guilherme|thiago|bruno|humberto|duarte|cristiano|gonzalo|tom[aá]s|nicol[aá]s|jorge|guy|david|mark|george|james|brian|eric|thomas|fred|alex|aaron|tom|arthur|christopher|roger|andrew|ryan|reed|rocko|eddy|grandpa|oliver|william)\b/i;
    var FEMININAS = /\b(female|feminin[oa]|mulher|luciana|francisca|maria|joana|helena|helo[ií]sa|thalita|camila|vit[oó]ria|leila|let[ií]cia|m[oó]nica|paulina|laura|elvira|dalia|sabina|zira|aria|jenny|samantha|victoria|karen|moira|tessa|fiona|susan|hazel|ava|allison|emma|salli|kimberly|joanna|ivy|kendra|luc[ií]a|conchita|pen[eé]lope|lupe|mia|in[eê]s|catarina|raquel|sandy|shelley|flo|grandma|ximena|elena|ana|sara|marta)\b/i;
    var vozes = [];
    function podeFalar() { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); }
    function carregarVozes() { if (podeFalar()) { vozes = speechSynthesis.getVoices() || []; } }

    // Descobre o idioma pelo texto (português, espanhol ou inglês)
    function idiomaDo(texto) {
        var t = ' ' + String(texto || '').toLowerCase().replace(/[^a-zà-ÿ\s]/g, ' ') + ' ';
        function conta(lista) { return lista.reduce(function (n, p) { return n + (t.split(' ' + p + ' ').length - 1); }, 0); }
        var pt = conta(['você', 'não', 'é', 'os', 'as', 'um', 'uma', 'para', 'com', 'que', 'do', 'da', 'no', 'na', 'em', 'seu', 'sua', 'clique', 'isso', 'também', 'então', 'ou', 'mais', 'como', 'computador']);
        var es = conta(['usted', 'tú', 'no', 'es', 'los', 'las', 'un', 'una', 'para', 'con', 'que', 'del', 'el', 'en', 'su', 'haz', 'esto', 'también', 'entonces', 'o', 'más', 'cómo', 'puedes', 'ordenador', 'computadora', 'y']);
        var en = conta(['you', 'the', 'is', 'are', 'a', 'an', 'to', 'with', 'that', 'of', 'in', 'on', 'your', 'click', 'this', 'also', 'then', 'or', 'more', 'how', 'can', 'computer', 'and', 'it']);
        // letras que só existem num idioma
        if (/[ãõç]/.test(t)) { pt += 3; }
        if (/[ñ¿¡]/.test(t)) { es += 3; }
        if (en > pt && en > es) { return 'en'; }
        if (es > pt) { return 'es'; }
        return 'pt';
    }
    function escolherVoz(idioma) {
        var preferidas = { pt: ['pt-br', 'pt'], es: ['es-mx', 'es-us', 'es-es', 'es'], en: ['en-us', 'en-gb', 'en'] }[idioma];
        var melhor = null;
        var pontos = -Infinity;
        vozes.forEach(function (v) {
            var lang = String(v.lang || '').toLowerCase().replace('_', '-');
            var idx = -1;
            preferidas.forEach(function (p, i) { if (idx < 0 && (lang === p || lang.indexOf(p + '-') === 0 || (p.length === 2 && lang.slice(0, 2) === p))) { idx = i; } });
            if (idx < 0) { return; }
            var n = 10 - idx * 2;
            if (MASCULINAS.test(v.name)) { n += 20; }
            if (FEMININAS.test(v.name)) { n -= 20; }
            if (v.localService) { n += 1; }
            if (n > pontos) { pontos = n; melhor = v; }
        });
        return melhor ? { voz: melhor, masculina: MASCULINAS.test(melhor.name) } : null;
    }
    function textoParaFala(texto) {
        return String(texto || '')
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/`([^`]+)`/g, '$1')
            .replace(/\*\*?([^*]+)\*\*?/g, '$1')
            .replace(/\[\d{1,2}\]/g, '')
            .replace(/^#{1,4}\s+/gm, '')
            .replace(/^\s*[-*•]\s+/gm, '')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
            .replace(/([.!?:;])\s*\n+/g, '$1 ')
            .replace(/\n+/g, '. ')
            .replace(/\.\s*\./g, '.')
            .trim();
    }
    // O Chrome corta falas longas: divide em frases de até ~220 caracteres
    function pedacos(texto) {
        var frases = texto.match(/[^.!?;:]+[.!?;:]*/g) || [texto];
        var lista = [];
        var atual = '';
        frases.forEach(function (f) {
            if ((atual + f).length > 220 && atual) { lista.push(atual); atual = ''; }
            atual += f;
        });
        if (atual.trim()) { lista.push(atual); }
        return lista;
    }
    function falar(texto, indice) {
        if (!podeFalar() || !texto) { return; }
        speechSynthesis.cancel();
        carregarVozes();
        var idioma = idiomaDo(texto);
        var escolha = escolherVoz(idioma);
        var limpo = textoParaFala(texto);
        var lista = pedacos(limpo);
        falandoIndice = indice;
        lista.forEach(function (parte, i) {
            var u = new SpeechSynthesisUtterance(parte);
            u.lang = escolha ? escolha.voz.lang : ({ pt: 'pt-BR', es: 'es-ES', en: 'en-US' }[idioma]);
            if (escolha) { u.voice = escolha.voz; }
            // Sem voz masculina no aparelho: deixa a voz mais grave
            u.pitch = escolha && escolha.masculina ? 1 : 0.7;
            u.rate = 1;
            if (i === lista.length - 1) {
                u.onend = function () { if (falandoIndice === indice) { falandoIndice = -1; desenhar(); } };
            }
            speechSynthesis.speak(u);
        });
        desenhar();
    }
    function pararFala() {
        if (podeFalar()) { speechSynthesis.cancel(); }
        if (falandoIndice !== -1) { falandoIndice = -1; if (el.msgs) { desenhar(); } }
    }
    function atualizarSom() {
        el.som.hidden = !podeFalar();
        el.som.textContent = vozAuto ? '🔊' : '🔇';
        el.som.setAttribute('aria-pressed', vozAuto ? 'true' : 'false');
        el.som.title = vozAuto ? 'Respostas em voz alta: ligado (toque para desligar)' : 'Respostas em voz alta: desligado (toque para ligar)';
    }

    // ===================== Baixar a conversa em PDF =====================
    var jspdfCarregando = null;
    function carregarJsPdf() {
        if (window.jspdf) { return Promise.resolve(window.jspdf); }
        if (!jspdfCarregando) {
            jspdfCarregando = new Promise(function (ok, falha) {
                var s = document.createElement('script');
                s.src = './Assets/js/vendor/jspdf.umd.min.js';
                s.onload = function () { ok(window.jspdf); };
                s.onerror = function () { jspdfCarregando = null; falha(new Error('Não consegui gerar o PDF. Tente de novo.')); };
                document.head.appendChild(s);
            });
        }
        return jspdfCarregando;
    }
    function imagemJpeg(src, lado) {
        return new Promise(function (ok) {
            var img = new Image();
            img.onload = function () {
                try {
                    var c = document.createElement('canvas');
                    c.width = lado; c.height = lado;
                    var ctx = c.getContext('2d');
                    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, lado, lado);
                    ctx.beginPath(); ctx.arc(lado / 2, lado / 2, lado / 2, 0, Math.PI * 2); ctx.clip();
                    ctx.drawImage(img, 0, 0, lado, lado);
                    ok(c.toDataURL('image/jpeg', 0.9));
                } catch (e) { ok(null); }
            };
            img.onerror = function () { ok(null); };
            img.src = src;
        });
    }
    // Texto simples para o PDF (sem marcações de negrito, código e números de fonte)
    function textoPdf(texto) {
        return String(texto || '')
            .replace(/```([\s\S]*?)```/g, '$1')
            .replace(/`([^`]+)`/g, '"$1"')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2')
            .replace(/^#{1,4}\s+/gm, '')
            .replace(/^\s*[-*•]\s+/gm, '• ')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
            .trim();
    }
    function baixarPdf() {
        var mensagens = conversa.filter(function (m) { return !m.erro; });
        if (!mensagens.length) { return; }
        el.pdf.disabled = true;
        el.pdf.textContent = '...';
        Promise.all([carregarJsPdf(), imagemJpeg('./Assets/img/vandinho/avatar.webp', 160)]).then(function (r) {
            var doc = new r[0].jsPDF({ unit: 'mm', format: 'a4' });
            var avatar = r[1];
            var M = 18, L = 210 - M * 2, y = M;
            var agora = new Date();
            var usuario = window.firebase && firebase.auth && firebase.auth().currentUser;
            var nome = usuario && (usuario.displayName || usuario.email) || '';
            function novaPagina() { doc.addPage(); y = M; }
            function garantir(h) { if (y + h > 297 - M) { novaPagina(); } }
            // Cabeçalho
            if (avatar) { doc.addImage(avatar, 'JPEG', M, y, 16, 16); }
            doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(20, 24, 32);
            doc.text('Conversa com o Vandinho I.A', M + (avatar ? 20 : 0), y + 7);
            doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(104, 112, 131);
            doc.text('Mentoria Completa de Informática · Prof. Felipe Rodrigues', M + (avatar ? 20 : 0), y + 12.5);
            y += 20;
            doc.text((nome ? 'Aluno: ' + nome + '  ·  ' : '') + agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), M, y);
            y += 4;
            doc.setDrawColor(217, 154, 18); doc.setLineWidth(0.6); doc.line(M, y, M + L, y);
            y += 8;
            mensagens.forEach(function (m) {
                var aluno = m.papel === 'aluno';
                garantir(14);
                doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
                if (aluno) { doc.setTextColor(168, 116, 10); } else { doc.setTextColor(20, 24, 32); }
                doc.text(aluno ? 'Você perguntou:' : 'Vandinho respondeu:', M, y);
                y += 5.5;
                doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(43, 50, 64);
                textoPdf(m.texto).split('\n').forEach(function (par) {
                    var linhas = par.trim() ? doc.splitTextToSize(par, L) : [''];
                    linhas.forEach(function (linha) { garantir(5.2); doc.text(linha, M, y); y += 5.2; });
                });
                if (!aluno && m.fontes && m.fontes.length) {
                    y += 1.5;
                    doc.setFontSize(9); doc.setTextColor(104, 112, 131);
                    garantir(5); doc.text('Fontes:', M, y); y += 4.6;
                    m.fontes.forEach(function (f, i) {
                        doc.splitTextToSize((i + 1) + '. ' + f.titulo + ' - ' + f.url, L).forEach(function (linha) {
                            garantir(4.6); doc.text(linha, M + 2, y); y += 4.6;
                        });
                    });
                }
                y += 5;
            });
            var paginas = doc.getNumberOfPages();
            for (var p = 1; p <= paginas; p++) {
                doc.setPage(p);
                doc.setFontSize(8.5); doc.setTextColor(150, 156, 170);
                doc.text('professorfeliperodrigues.com.br · O Vandinho pode errar: confira as informações importantes.', M, 297 - 9);
                doc.text(p + '/' + paginas, 210 - M, 297 - 9, { align: 'right' });
            }
            var data = agora.toISOString().slice(0, 10);
            doc.save('conversa-vandinho-' + data + '.pdf');
        }).catch(function (e) {
            conversa.push({ papel: 'vandinho', erro: true, texto: (e && e.message) || 'Não consegui gerar o PDF. Tente de novo.' });
            desenhar();
        }).then(function () {
            el.pdf.textContent = 'PDF';
            el.pdf.disabled = !conversa.some(function (m) { return !m.erro && m.papel === 'vandinho'; });
        });
    }

    function iniciar() {
        try { vozAuto = localStorage.getItem(CHAVE_VOZ) !== '0'; } catch (e) { vozAuto = true; }
        if (podeFalar()) {
            carregarVozes();
            if ('onvoiceschanged' in speechSynthesis) { speechSynthesis.onvoiceschanged = carregarVozes; }
        }
        carregar();
        montar();
        if (/[?&#]vandinho\b/.test(location.search + location.hash)) { abrir(); }
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', iniciar); } else { iniciar(); }
})();
