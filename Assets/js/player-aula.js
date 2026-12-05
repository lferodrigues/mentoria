/*
 * player-aula.js - player próprio das aulas (mentoria.html).
 *
 * O vídeo continua vindo do YouTube (ou do Vimeo), mas fica "atrás do vidro":
 *  - os controles do YouTube ficam desligados (controls=0) e uma camada transparente
 *    cobre o vídeo inteiro, então nenhum clique chega no YouTube (sem "Assistir no YouTube",
 *    sem título clicável, sem vídeos sugeridos, sem menu do botão direito);
 *  - os botões são nossos: play/pausa, barra de progresso, volume, velocidade, qualidade
 *    legendas (liga/desliga e idioma) e tela cheia (a tela cheia é do quadro inteiro, então a proteção continua valendo);
 *  - no fim da aula aparece a nossa tela ("Assistir de novo" / "Próxima aula") por cima
 *    das sugestões do YouTube.
 * Atalhos (com o player em foco): espaço/K tocar ou pausar, ←/→ 5 s, ↑/↓ volume, M mudo, C legendas, F tela cheia.
 *
 * Limites (não dá para resolver no navegador):
 *  - o código do vídeo precisa ir para o navegador do aluno, então alguém com conhecimento
 *    técnico ainda consegue achá-lo. Deixe os vídeos como "Não listado" no YouTube.
 *  - o YouTube não deixa mais escolher a qualidade pela API (desde 2019 ele escolhe sozinho
 *    pela internet e pelo tamanho do player). No Vimeo a escolha funciona nos planos pagos.
 *  - Google Drive não tem API de player: o vídeo abre com os controles do Drive e só o
 *    botão "abrir em nova janela" fica bloqueado.
 *
 * Uso: window.PlayerAula.carregar(urlDoVideo)
 */
(function () {
    'use strict';

    var raiz = document.querySelector('.player');
    if (!raiz) { return; }

    // ---------- Utilidades ----------
    function el(tag, attrs, filhos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            if (k === 'html') { e.innerHTML = attrs[k]; } else { e.setAttribute(k, attrs[k]); }
        });
        (filhos || []).forEach(function (f) { e.appendChild(f); });
        return e;
    }
    function ler(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }
    function gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) {} }
    function relogio(seg) {
        seg = Math.max(0, Math.floor(Number(seg) || 0));
        var h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
        var dd = function (n) { return String(n).padStart(2, '0'); };
        return h ? h + ':' + dd(m) + ':' + dd(s) : m + ':' + dd(s);
    }
    function carregarScript(src) {
        carregarScript.cache = carregarScript.cache || {};
        if (!carregarScript.cache[src]) {
            carregarScript.cache[src] = new Promise(function (ok, falha) {
                var s = document.createElement('script');
                s.src = src;
                s.onload = ok;
                s.onerror = function () { delete carregarScript.cache[src]; falha(new Error('Falha ao carregar ' + src)); };
                document.head.appendChild(s);
            });
        }
        return carregarScript.cache[src];
    }

    var ICONES = {
        play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
        pausa: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
        volume: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="t" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
        mudo: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="t" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
        engrenagem: '<svg viewBox="0 0 24 24"><path class="t" d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"/><path class="t" d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4z"/></svg>',
        cheia: '<svg viewBox="0 0 24 24"><path class="t" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
        sair: '<svg viewBox="0 0 24 24"><path class="t" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
        cc: '<svg viewBox="0 0 24 24"><rect class="t" x="3" y="5.5" width="18" height="13" rx="2.5"/><path class="t" d="M10.5 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4"/></svg>',
        denovo: '<svg viewBox="0 0 24 24"><path class="t" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"/></svg>'
    };

    // ---------- Montagem da interface ----------
    raiz.textContent = '';
    raiz.classList.add('pa');
    raiz.setAttribute('data-estado', 'parado');

    var caixaVideo = el('div', { 'class': 'pa-video' });
    var escudo = el('div', { 'class': 'pa-escudo', tabindex: '0', role: 'application',
        'aria-label': 'Vídeo da aula. Espaço toca ou pausa, setas avançam ou voltam.' });
    var grande = el('button', { type: 'button', 'class': 'pa-grande', 'aria-label': 'Assistir', html: ICONES.play });
    var carregando = el('div', { 'class': 'pa-carregando', 'aria-hidden': 'true' });
    var aviso = el('div', { 'class': 'pa-aviso', role: 'status', hidden: '' });
    var bloqueioDrive = el('div', { 'class': 'pa-bloqueio-drive', hidden: '' });

    var btnDeNovo = el('button', { type: 'button', 'class': 'pa-fim-btn', html: ICONES.denovo + '<span>Assistir de novo</span>' });
    var btnProxima = el('button', { type: 'button', 'class': 'pa-fim-btn pa-fim-btn--principal', html: '<span>Próxima aula</span> ›' });
    var fim = el('div', { 'class': 'pa-fim', hidden: '' }, [
        el('p', { html: '✓ Fim da aula' }),
        el('div', { 'class': 'pa-fim-botoes' }, [btnDeNovo, btnProxima])
    ]);

    var progresso = el('input', { type: 'range', 'class': 'pa-progresso', min: '0', max: '1000', step: '1', value: '0',
        'aria-label': 'Posição do vídeo' });
    var dica = el('span', { 'class': 'pa-dica', hidden: '' });
    var btnPlay = el('button', { type: 'button', 'class': 'pa-btn', title: 'Assistir (K)', 'aria-label': 'Assistir', html: ICONES.play });
    var btnSom = el('button', { type: 'button', 'class': 'pa-btn', title: 'Sem som (M)', 'aria-label': 'Tirar o som', html: ICONES.volume });
    var volume = el('input', { type: 'range', 'class': 'pa-volume', min: '0', max: '100', step: '1', value: '100', 'aria-label': 'Volume' });
    var tempo = el('span', { 'class': 'pa-tempo' });
    var btnVel = el('button', { type: 'button', 'class': 'pa-btn pa-btn--texto', title: 'Velocidade', 'aria-haspopup': 'true', 'aria-expanded': 'false' });
    var btnCC = el('button', { type: 'button', 'class': 'pa-btn pa-btn--cc', title: 'Legendas (C)', 'aria-label': 'Legendas', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-pressed': 'false', html: ICONES.cc });
    var menuCC = el('div', { 'class': 'pa-menu', role: 'menu', hidden: '' });
    var btnQual = el('button', { type: 'button', 'class': 'pa-btn', title: 'Qualidade', 'aria-label': 'Qualidade', 'aria-haspopup': 'true', 'aria-expanded': 'false', html: ICONES.engrenagem });
    var btnCheia = el('button', { type: 'button', 'class': 'pa-btn', title: 'Tela cheia (F)', 'aria-label': 'Tela cheia', html: ICONES.cheia });
    var menuVel = el('div', { 'class': 'pa-menu', role: 'menu', hidden: '' });
    var menuQual = el('div', { 'class': 'pa-menu', role: 'menu', hidden: '' });

    var barra = el('div', { 'class': 'pa-barra' }, [
        el('div', { 'class': 'pa-trilho' }, [progresso, dica]),
        el('div', { 'class': 'pa-linha' }, [
            btnPlay,
            el('div', { 'class': 'pa-som' }, [btnSom, volume]),
            tempo,
            el('span', { 'class': 'pa-espaco' }),
            el('div', { 'class': 'pa-menu-caixa' }, [btnVel, menuVel]),
            el('div', { 'class': 'pa-menu-caixa' }, [btnCC, menuCC]),
            el('div', { 'class': 'pa-menu-caixa' }, [btnQual, menuQual]),
            btnCheia
        ])
    ]);

    [caixaVideo, bloqueioDrive, escudo, carregando, grande, fim, aviso, barra].forEach(function (n) { raiz.appendChild(n); });

    // ---------- Estado ----------
    var motor = null;          // adaptador do vídeo atual (YouTube / Vimeo)
    var tipo = '';             // 'youtube' | 'vimeo' | 'outro'
    var urlAtual = '';
    var jaTocou = false;       // depois do primeiro play, trocar de aula já começa tocando
    var arrastando = false;
    var timerTempo = null;
    var timerOcultar = null;
    var timerAviso = null;
    var velocidade = Number(ler('player-velocidade')) || 1;
    var nivelVolume = ler('player-volume') === null ? 100 : Math.min(100, Math.max(0, Number(ler('player-volume')) || 0));
    var mudo = ler('player-mudo') === 'sim';
    var qualidadeEscolhida = 'auto';
    // Legendas: 'off' (desligadas, padrão) ou o código do idioma ('pt', 'en'...); 'on' = idioma padrão do vídeo
    var legenda = ler('player-legenda') || 'off';

    var NOMES_QUALIDADE = { highres: '4K+', hd2160: '2160p (4K)', hd1440: '1440p', hd1080: '1080p HD', hd720: '720p HD',
        large: '480p', medium: '360p', small: '240p', tiny: '144p', auto: 'Automática' };

    function estado(nome) {
        raiz.setAttribute('data-estado', nome);
        var tocando = nome === 'tocando';
        btnPlay.innerHTML = tocando ? ICONES.pausa : ICONES.play;
        btnPlay.setAttribute('aria-label', tocando ? 'Pausar' : 'Assistir');
        btnPlay.title = tocando ? 'Pausar (K)' : 'Assistir (K)';
        fim.hidden = nome !== 'fim';
        if (nome === 'fim') {
            var prox = document.getElementById('btn-proxima');
            btnProxima.hidden = !prox || prox.disabled;
        }
        clearInterval(timerTempo);
        if (tocando) { timerTempo = setInterval(atualizarTempo, 250); mostrarControles(); }
        else { mostrarControles(true); }
        atualizarTempo();
    }

    function mostrarAviso(texto) {
        aviso.textContent = texto;
        aviso.hidden = false;
        clearTimeout(timerAviso);
        timerAviso = setTimeout(function () { aviso.hidden = true; }, 1800);
    }

    function atualizarTempo() {
        if (!motor) { tempo.textContent = ''; return; }
        var d = motor.duracao(), t = motor.tempo();
        if (!arrastando) {
            progresso.value = d ? Math.round((t / d) * 1000) : 0;
        }
        progresso.style.setProperty('--feito', (progresso.value / 10) + '%');
        progresso.style.setProperty('--carregado', Math.round((motor.carregado() || 0) * 100) + '%');
        tempo.textContent = relogio(arrastando ? (progresso.value / 1000) * d : t) + ' / ' + relogio(d);
    }

    function atualizarSom() {
        var semSom = mudo || nivelVolume === 0;
        btnSom.innerHTML = semSom ? ICONES.mudo : ICONES.volume;
        btnSom.setAttribute('aria-label', semSom ? 'Ligar o som' : 'Tirar o som');
        btnSom.title = semSom ? 'Ligar o som (M)' : 'Sem som (M)';
        volume.value = semSom ? 0 : nivelVolume;
        volume.style.setProperty('--feito', volume.value + '%');
    }

    function aplicarSom() {
        if (!motor) { return; }
        motor.volume(nivelVolume);
        motor.mudo(mudo || nivelVolume === 0);
        atualizarSom();
    }

    // ---------- Menus (velocidade e qualidade) ----------
    function fecharMenus() {
        [menuVel, menuQual, menuCC].forEach(function (m) { m.hidden = true; });
        btnCC.setAttribute('aria-expanded', 'false');
        btnVel.setAttribute('aria-expanded', 'false');
        btnQual.setAttribute('aria-expanded', 'false');
        raiz.classList.remove('pa-menu-aberto');
    }
    function abrirMenu(menu, botao) {
        var aberto = !menu.hidden;
        fecharMenus();
        if (aberto) { return; }
        menu.hidden = false;
        botao.setAttribute('aria-expanded', 'true');
        raiz.classList.add('pa-menu-aberto');
        var marcado = menu.querySelector('[aria-checked="true"]') || menu.querySelector('button');
        if (marcado) { marcado.focus(); }
    }
    function preencherMenu(menu, titulo, opcoes, atual, aoEscolher, nota) {
        menu.textContent = '';
        menu.appendChild(el('p', { 'class': 'pa-menu-titulo' }, [document.createTextNode(titulo)]));
        opcoes.forEach(function (op) {
            var b = el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(op.valor === atual) });
            b.textContent = op.nome;
            b.addEventListener('click', function () { aoEscolher(op.valor); fecharMenus(); escudo.focus(); });
            menu.appendChild(b);
        });
        if (nota) { menu.appendChild(el('p', { 'class': 'pa-menu-nota' }, [document.createTextNode(nota)])); }
    }

    function montarMenuVelocidade() {
        var lista = (motor && motor.velocidades()) || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
        btnVel.textContent = (velocidade === 1 ? '1' : String(velocidade).replace('.', ',')) + 'x';
        btnVel.setAttribute('aria-label', 'Velocidade: ' + btnVel.textContent);
        preencherMenu(menuVel, 'Velocidade', lista.map(function (v) {
            return { valor: v, nome: v === 1 ? 'Normal' : String(v).replace('.', ',') + 'x' };
        }), velocidade, function (v) {
            velocidade = v;
            gravar('player-velocidade', String(v));
            if (motor) { motor.velocidade(v); }
            montarMenuVelocidade();
            mostrarAviso('Velocidade ' + (v === 1 ? 'normal' : String(v).replace('.', ',') + 'x'));
        });
    }

    function montarMenuQualidade() {
        var niveis = (motor && motor.qualidades()) || [];
        var opcoes = [{ valor: 'auto', nome: 'Automática' }];
        niveis.forEach(function (q) {
            if (q !== 'auto') { opcoes.push({ valor: q, nome: NOMES_QUALIDADE[q] || q }); }
        });
        var nota = '';
        if (opcoes.length === 1) {
            nota = tipo === 'youtube'
                ? 'O YouTube ajusta a qualidade sozinho, conforme a sua internet e o tamanho do vídeo na tela. Em tela cheia ela costuma subir.'
                : 'A qualidade é ajustada automaticamente.';
        }
        preencherMenu(menuQual, 'Qualidade', opcoes, qualidadeEscolhida, function (q) {
            qualidadeEscolhida = q;
            if (motor) { motor.qualidade(q); }
            montarMenuQualidade();
            mostrarAviso('Qualidade: ' + (NOMES_QUALIDADE[q] || q));
        }, nota);
    }

    function nomeIdioma(cod) {
        try { return new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(cod).replace(/^./, function (c) { return c.toUpperCase(); }); }
        catch (e) { return cod; }
    }
    function atualizarBotaoCC() {
        var ligada = legenda !== 'off';
        btnCC.classList.toggle('pa-ligado', ligada);
        btnCC.setAttribute('aria-pressed', String(ligada));
        btnCC.setAttribute('aria-label', ligada ? 'Legendas ligadas' : 'Legendas desligadas');
    }
    function escolherLegenda(cod, avisar) {
        legenda = cod;
        gravar('player-legenda', cod);
        if (cod !== 'off') { gravar('player-legenda-ultima', cod); }
        if (motor && motor.legenda) { motor.legenda(cod); }
        atualizarBotaoCC();
        montarMenuLegendas();
        if (avisar) {
            mostrarAviso(cod === 'off' ? 'Legendas desligadas' : 'Legendas: ' + (cod === 'on' ? 'ligadas' : nomeIdioma(cod)));
        }
    }
    function montarMenuLegendas() {
        var faixas = (motor && motor.legendas && motor.legendas()) || [];
        var opcoes = [{ valor: 'off', nome: 'Desligadas' }];
        faixas.forEach(function (f) { opcoes.push({ valor: f.codigo, nome: f.nome || nomeIdioma(f.codigo) }); });
        if (!faixas.length) { opcoes.push({ valor: 'on', nome: 'Ligadas' }); }
        var atual = legenda;
        if (legenda !== 'off' && !opcoes.some(function (o) { return o.valor === legenda; })) {
            atual = faixas.length ? ((motor.legendaAtual && motor.legendaAtual()) || '') : 'on';
        }
        preencherMenu(menuCC, 'Legendas', opcoes, atual, function (cod) { escolherLegenda(cod, true); },
            faixas.length ? '' : 'Se o vídeo tiver legenda (ou legenda automática), ela aparece ao ligar.');
    }

    // ---------- Tela cheia (do quadro todo, para a proteção continuar valendo) ----------
    function emTelaCheia() {
        return (document.fullscreenElement || document.webkitFullscreenElement) === raiz || raiz.classList.contains('pa-cheia-css');
    }
    function alternarTelaCheia() {
        if (emTelaCheia()) {
            if (raiz.classList.contains('pa-cheia-css')) { raiz.classList.remove('pa-cheia-css'); document.documentElement.classList.remove('pa-trava-rolagem'); }
            else if (document.exitFullscreen) { document.exitFullscreen(); }
            else if (document.webkitExitFullscreen) { document.webkitExitFullscreen(); }
        } else if (raiz.requestFullscreen) {
            raiz.requestFullscreen().catch(function () { telaCheiaCss(); });
        } else if (raiz.webkitRequestFullscreen) {
            raiz.webkitRequestFullscreen();
        } else {
            telaCheiaCss(); // iPhone: não deixa tela cheia em elementos, então ocupamos a janela
        }
        setTimeout(atualizarTelaCheia, 60);
    }
    function telaCheiaCss() {
        raiz.classList.add('pa-cheia-css');
        document.documentElement.classList.add('pa-trava-rolagem');
        atualizarTelaCheia();
    }
    function atualizarTelaCheia() {
        var sim = emTelaCheia();
        btnCheia.innerHTML = sim ? ICONES.sair : ICONES.cheia;
        btnCheia.setAttribute('aria-label', sim ? 'Sair da tela cheia' : 'Tela cheia');
        btnCheia.title = sim ? 'Sair da tela cheia (F)' : 'Tela cheia (F)';
    }
    document.addEventListener('fullscreenchange', atualizarTelaCheia);
    document.addEventListener('webkitfullscreenchange', atualizarTelaCheia);

    // ---------- Controles somem enquanto o vídeo toca ----------
    function mostrarControles(fixo) {
        raiz.classList.remove('pa-ocioso');
        clearTimeout(timerOcultar);
        if (fixo) { return; }
        timerOcultar = setTimeout(function () {
            if (raiz.getAttribute('data-estado') === 'tocando' && !arrastando && !raiz.classList.contains('pa-menu-aberto') &&
                !barra.matches(':hover') && !barra.contains(document.activeElement)) {
                raiz.classList.add('pa-ocioso');
            }
        }, 2600);
    }

    // ---------- Ações ----------
    function tocarOuPausar() {
        if (!motor || tipo === 'outro') { return; }
        fecharMenus();
        var e = raiz.getAttribute('data-estado');
        if (e === 'tocando' || e === 'carregando') { motor.pausar(); }
        else {
            if (e === 'fim') { motor.ir(0); }
            jaTocou = true;
            motor.tocar();
        }
    }
    function pular(seg) {
        if (!motor) { return; }
        var d = motor.duracao();
        motor.ir(Math.min(Math.max(0, motor.tempo() + seg), d ? d - 0.5 : Infinity));
        mostrarAviso((seg > 0 ? '+' : '−') + Math.abs(seg) + ' s');
        setTimeout(atualizarTempo, 120);
    }

    // No celular, com os controles escondidos, o primeiro toque só mostra os controles
    var toqueSoMostra = false;
    escudo.addEventListener('touchstart', function () { toqueSoMostra = raiz.classList.contains('pa-ocioso'); }, { passive: true });
    escudo.addEventListener('click', function () {
        if (toqueSoMostra) { toqueSoMostra = false; return; }
        if (!raiz.classList.contains('pa-menu-aberto')) { tocarOuPausar(); } else { fecharMenus(); }
        escudo.focus();
    });
    escudo.addEventListener('dblclick', function (e) { e.preventDefault(); alternarTelaCheia(); });
    grande.addEventListener('click', function () { tocarOuPausar(); escudo.focus(); });
    btnPlay.addEventListener('click', tocarOuPausar);
    btnSom.addEventListener('click', function () {
        if (mudo || nivelVolume === 0) { mudo = false; if (nivelVolume === 0) { nivelVolume = 50; } }
        else { mudo = true; }
        gravar('player-mudo', mudo ? 'sim' : 'nao');
        gravar('player-volume', String(nivelVolume));
        aplicarSom();
    });
    volume.addEventListener('input', function () {
        nivelVolume = Number(volume.value);
        mudo = nivelVolume === 0;
        gravar('player-volume', String(nivelVolume));
        gravar('player-mudo', mudo ? 'sim' : 'nao');
        aplicarSom();
    });
    progresso.addEventListener('input', function () {
        arrastando = true;
        var d = motor ? motor.duracao() : 0;
        dica.textContent = relogio((progresso.value / 1000) * d);
        dica.style.left = (progresso.value / 10) + '%';
        dica.hidden = false;
        atualizarTempo();
    });
    progresso.addEventListener('change', function () {
        arrastando = false;
        dica.hidden = true;
        if (motor) { motor.ir((progresso.value / 1000) * motor.duracao()); }
        setTimeout(atualizarTempo, 150);
    });
    btnVel.addEventListener('click', function () { abrirMenu(menuVel, btnVel); });
    btnCC.addEventListener('click', function () { montarMenuLegendas(); abrirMenu(menuCC, btnCC); });
    btnQual.addEventListener('click', function () { montarMenuQualidade(); abrirMenu(menuQual, btnQual); });
    btnCheia.addEventListener('click', alternarTelaCheia);
    btnDeNovo.addEventListener('click', function () { if (motor) { motor.ir(0); jaTocou = true; motor.tocar(); } });
    btnProxima.addEventListener('click', function () {
        var prox = document.getElementById('btn-proxima');
        if (prox && !prox.disabled) { jaTocou = true; prox.click(); }
    });

    raiz.addEventListener('mousemove', function () { mostrarControles(raiz.getAttribute('data-estado') !== 'tocando'); });
    raiz.addEventListener('mouseleave', function () { if (raiz.getAttribute('data-estado') === 'tocando') { mostrarControles(); } });
    raiz.addEventListener('touchstart', function () { mostrarControles(raiz.getAttribute('data-estado') !== 'tocando'); }, { passive: true });
    document.addEventListener('click', function (e) { if (!raiz.contains(e.target)) { fecharMenus(); } });

    // Botão direito e arrastar: nada acontece em cima do player
    raiz.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation(); // não deixa o aviso genérico da página (sec.js) aparecer
        mostrarAviso('Função desabilitada');
    });
    raiz.addEventListener('dragstart', function (e) { e.preventDefault(); });

    // Atalhos de teclado
    raiz.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) { return; }
        var alvo = e.target;
        var emCampo = alvo.tagName === 'INPUT';
        var k = e.key;
        if (k === 'Escape') {
            if (raiz.classList.contains('pa-menu-aberto')) { fecharMenus(); escudo.focus(); e.preventDefault(); }
            else if (raiz.classList.contains('pa-cheia-css')) { alternarTelaCheia(); }
            return;
        }
        if (alvo.closest('.pa-menu')) { return; }
        if ((k === ' ' && alvo.tagName !== 'BUTTON') || k === 'k' || k === 'K') { e.preventDefault(); tocarOuPausar(); }
        else if ((k === 'ArrowRight' || k === 'ArrowLeft') && !emCampo) { e.preventDefault(); pular(k === 'ArrowRight' ? 5 : -5); }
        else if ((k === 'ArrowUp' || k === 'ArrowDown') && !emCampo) {
            e.preventDefault();
            nivelVolume = Math.min(100, Math.max(0, nivelVolume + (k === 'ArrowUp' ? 10 : -10)));
            mudo = nivelVolume === 0;
            gravar('player-volume', String(nivelVolume));
            aplicarSom();
            mostrarAviso('Volume ' + nivelVolume + '%');
        }
        else if (k === 'm' || k === 'M') { btnSom.click(); }
        else if (k === 'c' || k === 'C') {
            var ultima = ler('player-legenda-ultima') || 'on';
            escolherLegenda(legenda === 'off' ? ultima : 'off', true);
        }
        else if (k === 'f' || k === 'F') { alternarTelaCheia(); }
        mostrarControles(raiz.getAttribute('data-estado') !== 'tocando');
    });

    // ---------- Adaptador YouTube (IFrame Player API) ----------
    var ytPlayer = null;
    var ytPronto = null;

    function apiYoutube() {
        if (window.YT && window.YT.Player) { return Promise.resolve(); }
        return new Promise(function (ok, falha) {
            var anterior = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = function () { if (anterior) { anterior(); } ok(); };
            carregarScript('https://www.youtube.com/iframe_api').catch(falha);
        });
    }

    function idYoutube(url) {
        var m = String(url).match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        return m ? m[1] : null;
    }

    function motorYoutube(id, tocarJa) {
        var adaptador = {
            tocar: function () { ytPlayer.playVideo(); },
            pausar: function () { ytPlayer.pauseVideo(); },
            tempo: function () { try { return ytPlayer.getCurrentTime() || 0; } catch (e) { return 0; } },
            duracao: function () { try { return ytPlayer.getDuration() || 0; } catch (e) { return 0; } },
            carregado: function () { try { return ytPlayer.getVideoLoadedFraction() || 0; } catch (e) { return 0; } },
            ir: function (s) { ytPlayer.seekTo(s, true); },
            volume: function (v) { ytPlayer.setVolume(v); },
            mudo: function (sim) { if (sim) { ytPlayer.mute(); } else { ytPlayer.unMute(); } },
            velocidade: function (r) { ytPlayer.setPlaybackRate(r); },
            velocidades: function () {
                try { var l = ytPlayer.getAvailablePlaybackRates(); return l && l.length > 1 ? l : null; } catch (e) { return null; }
            },
            qualidades: function () {
                try { return ytPlayer.getAvailableQualityLevels() || []; } catch (e) { return []; }
            },
            qualidade: function (q) {
                // O YouTube ignora esse pedido na maior parte dos casos (ele decide sozinho)
                try { ytPlayer.setPlaybackQuality(q === 'auto' ? 'default' : q); } catch (e) { /* ignora */ }
            },
            legendas: function () {
                try {
                    var l = ytPlayer.getOption('captions', 'tracklist') || [];
                    var vistos = {};
                    return l.map(function (f) {
                        return { codigo: f.languageCode, nome: f.displayName || nomeIdioma(f.languageCode) };
                    }).filter(function (f) { if (!f.codigo || vistos[f.codigo]) { return false; } vistos[f.codigo] = 1; return true; });
                } catch (e) { return []; }
            },
            legendaAtual: function () {
                try { return (ytPlayer.getOption('captions', 'track') || {}).languageCode || ''; } catch (e) { return ''; }
            },
            legenda: function (cod) {
                try {
                    if (cod === 'off') {
                        ytPlayer.unloadModule('captions');
                        ytPlayer.unloadModule('cc');
                    } else {
                        ytPlayer.loadModule('captions');
                        if (cod !== 'on') { ytPlayer.setOption('captions', 'track', { languageCode: cod }); }
                    }
                } catch (e) { /* vídeo sem legenda */ }
            },
            destruir: function () { /* o mesmo player do YouTube é reaproveitado entre as aulas */ }
        };

        function aoMudar(ev) {
            if (motor !== adaptador) { return; }
            var S = window.YT.PlayerState;
            if (ev.data === S.PLAYING) { estado('tocando'); aplicarSom(); }
            else if (ev.data === S.PAUSED) { estado('pausado'); }
            else if (ev.data === S.ENDED) { estado('fim'); }
            else if (ev.data === S.BUFFERING) { if (raiz.getAttribute('data-estado') !== 'parado' || jaTocou) { estado('carregando'); } }
            else if (ev.data === S.CUED) { estado('parado'); }
            if (ev.data === S.PLAYING) {
                ytPlayer.setPlaybackRate(velocidade);
                montarMenuVelocidade();
                adaptador.legenda(legenda);
            }
        }

        if (!ytPlayer) {
            var alvo = el('div');
            caixaVideo.textContent = '';
            caixaVideo.appendChild(alvo);
            ytPronto = new Promise(function (ok) {
                ytPlayer = new window.YT.Player(alvo, {
                    host: 'https://www.youtube-nocookie.com',
                    width: '100%', height: '100%',
                    videoId: id,
                    playerVars: {
                        cc_lang_pref: 'pt', controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1,
                        modestbranding: 1, cc_load_policy: 0, enablejsapi: 1, origin: location.origin,
                        autoplay: tocarJa ? 1 : 0
                    },
                    events: {
                        onReady: function () {
                            var f = ytPlayer.getIframe();
                            f.setAttribute('tabindex', '-1');
                            f.setAttribute('title', 'Vídeo da aula');
                            ok();
                        },
                        onStateChange: function (ev) { if (ytPlayer.__aoMudar) { ytPlayer.__aoMudar(ev); } },
                        // A lista de idiomas das legendas chega depois que o vídeo começa
                        onApiChange: function () { if (!menuCC.hidden) { montarMenuLegendas(); } },
                        onError: function () {
                            if (motor === adaptador) { estado('parado'); mostrarAviso('Não foi possível abrir este vídeo.'); }
                        }
                    }
                });
            });
            ytPlayer.__aoMudar = aoMudar;
            ytPronto.then(function () {
                if (motor !== adaptador) { return; }
                aplicarSom();
                montarMenuVelocidade();
                estado(tocarJa ? 'carregando' : 'parado');
            });
        } else {
            ytPlayer.__aoMudar = aoMudar;
            ytPronto.then(function () {
                if (motor !== adaptador) { return; }
                if (tocarJa) { ytPlayer.loadVideoById(id); estado('carregando'); }
                else { ytPlayer.cueVideoById(id); estado('parado'); }
                aplicarSom();
            });
        }
        return adaptador;
    }

    // ---------- Adaptador Vimeo (player.js) ----------
    function motorVimeo(id, tocarJa) {
        var p = null, t = 0, d = 0, carg = 0, rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2], quals = [], faixas = [];
        var adaptador = {
            tocar: function () { if (p) { p.play().catch(function () {}); } },
            pausar: function () { if (p) { p.pause().catch(function () {}); } },
            tempo: function () { return t; },
            duracao: function () { return d; },
            carregado: function () { return carg; },
            ir: function (s) { t = s; if (p) { p.setCurrentTime(s).catch(function () {}); } },
            volume: function (v) { if (p) { p.setVolume(v / 100).catch(function () {}); } },
            mudo: function (sim) { if (p) { p.setMuted(sim).catch(function () {}); } },
            velocidade: function (r) { if (p) { p.setPlaybackRate(r).catch(function () {}); } },
            velocidades: function () { return rates; },
            qualidades: function () { return quals; },
            qualidade: function (q) {
                if (p) { p.setQuality(q).catch(function () { mostrarAviso('Este vídeo não permite trocar a qualidade.'); }); }
            },
            legendas: function () { return faixas; },
            legenda: function (cod) {
                if (!p) { return; }
                if (cod === 'off') { p.disableTextTrack().catch(function () {}); return; }
                var alvo = cod === 'on' ? (faixas[0] && faixas[0].codigo) : cod;
                if (alvo) { p.enableTextTrack(alvo).catch(function () {}); }
            },
            destruir: function () { if (p) { p.destroy().catch(function () {}); } }
        };
        carregarScript('https://player.vimeo.com/api/player.js').then(function () {
            if (motor !== adaptador) { return; }
            caixaVideo.textContent = '';
            var alvo = el('div');
            caixaVideo.appendChild(alvo);
            p = new window.Vimeo.Player(alvo, {
                id: Number(id), controls: false, title: false, byline: false, portrait: false,
                dnt: true, playsinline: true, keyboard: false, pip: false, autoplay: !!tocarJa, responsive: false
            });
            p.on('play', function () { estado('tocando'); });
            p.on('playing', function () { estado('tocando'); });
            p.on('pause', function () { estado('pausado'); });
            p.on('ended', function () { estado('fim'); });
            p.on('bufferstart', function () { estado('carregando'); });
            p.on('bufferend', function () { if (raiz.getAttribute('data-estado') === 'carregando') { estado('tocando'); } });
            p.on('timeupdate', function (x) { t = x.seconds; d = x.duration || d; atualizarTempo(); });
            p.on('progress', function (x) { carg = x.percent || carg; });
            p.ready().then(function () {
                var f = caixaVideo.querySelector('iframe');
                if (f) { f.setAttribute('tabindex', '-1'); f.setAttribute('title', 'Vídeo da aula'); }
                p.getDuration().then(function (x) { d = x; atualizarTempo(); });
                p.getQualities().then(function (l) {
                    quals = (l || []).map(function (q) { return q.id; }).filter(function (q) { return q !== 'auto'; });
                }).catch(function () {});
                p.getTextTracks().then(function (l) {
                    faixas = (l || []).map(function (f) { return { codigo: f.language, nome: f.label }; });
                    adaptador.legenda(legenda);
                }).catch(function () {});
                p.setPlaybackRate(velocidade).catch(function () { rates = [1]; montarMenuVelocidade(); });
                aplicarSom();
                montarMenuVelocidade();
                estado(tocarJa ? 'carregando' : 'parado');
            });
        }).catch(function () { mostrarAviso('Não foi possível carregar o vídeo.'); });
        return adaptador;
    }

    // ---------- Outros (Google Drive etc.): controles do próprio serviço ----------
    function motorOutro(url) {
        caixaVideo.textContent = '';
        var f = el('iframe', { src: url, title: 'Vídeo da aula', allow: 'autoplay; encrypted-media; fullscreen',
            allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' });
        caixaVideo.appendChild(f);
        bloqueioDrive.hidden = !/drive\.google\.com/.test(url);
        return null;
    }

    // ---------- Trocar de vídeo ----------
    function carregar(url) {
        url = String(url || '').trim();
        if (!url || url === urlAtual) { return; }
        urlAtual = url;
        fecharMenus();
        if (motor) { motor.destruir(); }
        motor = null;
        clearInterval(timerTempo);
        bloqueioDrive.hidden = true;
        qualidadeEscolhida = 'auto';
        progresso.value = 0;

        var yt = idYoutube(url);
        var vimeo = !yt && url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
        var tocarJa = jaTocou;

        if (yt) {
            if (tipo !== 'youtube') { ytPlayer = null; caixaVideo.textContent = ''; }
            tipo = 'youtube';
            raiz.setAttribute('data-tipo', tipo);
            estado('carregando');
            apiYoutube().then(function () {
                if (urlAtual !== url) { return; }
                motor = motorYoutube(yt, tocarJa);
            }).catch(function () {
                // Sem a API (bloqueada por extensão/rede): mostra o vídeo simples, ainda sem link para o YouTube
                if (urlAtual !== url) { return; }
                tipo = 'outro';
                raiz.setAttribute('data-tipo', tipo);
                motorOutro('https://www.youtube-nocookie.com/embed/' + yt + '?rel=0&iv_load_policy=3&playsinline=1');
            });
        } else if (vimeo) {
            ytPlayer = null;
            tipo = 'vimeo';
            raiz.setAttribute('data-tipo', tipo);
            estado('carregando');
            motor = motorVimeo(vimeo[1], tocarJa);
        } else {
            ytPlayer = null;
            tipo = 'outro';
            raiz.setAttribute('data-tipo', tipo);
            estado('parado');
            motorOutro(url);
        }
        montarMenuVelocidade();
        atualizarSom();
    }

    atualizarSom();
    montarMenuVelocidade();
    atualizarBotaoCC();
    atualizarTelaCheia();

    window.PlayerAula = { carregar: carregar };
})();
