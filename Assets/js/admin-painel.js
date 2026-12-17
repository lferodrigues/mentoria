/*
 * admin-painel.js
 * Painel do administrador: login (Firebase Auth), vídeo aulas (adicionar, editar,
 * ocultar, excluir, reordenar arrastando) e informações do site, tudo salvo no
 * Firebase Realtime Database.
 *
 * Estrutura no banco:
 *   (só o e-mail ADMIN_EMAIL, definido em firebase-config.js, pode editar)
 *   /aulas/{id}   = { titulo, url, ordem, oculta, duracao (segundos) }
 *   /alunos/{uid} = { nome, sobrenome, email, cpf, nascimento, telefone, criadoEm, certificadoEm }
 *   /progresso/{uid}/{aulaId} = data em que o aluno concluiu a aula
 *   /convites/{codigo} = { ativo, criadoEm, expiraEm, nota }  -> links de cadastro
 *   /comentarios/{aulaId}/{id} = { uid, nome, texto, criadoEm }
 *   /perguntas/{uid}/{id} = { nome, email, aulaId, aulaTitulo, texto, criadoEm, resposta, respondidaEm }
 *   /vandinho/{uid}/{id}  = { nome, email, pergunta, resposta, aulaId, aulaTitulo, criadoEm }  -> perguntas ao Vandinho I.A
 *   /site/{secao}/{campo} = "texto"              -> lido pelas páginas públicas
 *   /turmas/{uid}  = { nome, email, limite, ativa, criadoEm, perfis: { p01..p40: { uid, nome, email, foto } } }
 *                    -> turmas com login compartilhado (veja turma-comum.js)
 */
(function () {
    'use strict';

    var auth = firebase.auth();
    var db = firebase.database();
    var SD = window.SiteDados;

    var $ = function (sel) { return document.querySelector(sel); };

    // ---------- Campos editáveis do site ----------
    // O "padrao" é o que já está no HTML hoje; aparece como exemplo no campo vazio.
    var CAMPOS_SITE = [
        { titulo: 'Página inicial (vendas)', campos: [
            { chave: 'landing/heroTitulo', rotulo: 'Título principal', tipo: 'textarea', largo: true,
              padrao: 'Descubra como usar a *tecnologia* para conquistar seu espaço no mercado de trabalho',
              dica: 'Coloque *entre asteriscos* a palavra que deve ficar colorida.' },
            { chave: 'landing/heroSubtitulo', rotulo: 'Texto abaixo do título', tipo: 'textarea', largo: true,
              padrao: 'Aprenda Excel, Word, PowerPoint, Power BI, Canva e Inteligência Artificial com aulas práticas, acompanhamento do professor Felipe Rodrigues e certificado de conclusão.' },
            { chave: 'landing/linkCompra', rotulo: 'Link de compra (todos os botões "Quero minha vaga")', padrao: 'https://pay.kiwify.com.br/zqPkf1Y' },
            { chave: 'landing/videoApresentacao', rotulo: 'Vídeo de apresentação', padrao: 'https://youtu.be/teqAhdP3GC4',
              dica: 'Cole o link do YouTube.' },
            { chave: 'landing/preco', rotulo: 'Preço (deixe vazio para não mostrar)', padrao: '12x de R$ 00,00' },
            { chave: 'landing/selo', rotulo: 'Selo do cartão de matrícula', padrao: 'Vagas limitadas' }
        ] },
        { titulo: 'Área do aluno (página das aulas)', campos: [
            { chave: 'mentoria/aviso', rotulo: 'Aviso para os alunos (aparece no topo; vazio = sem aviso)', tipo: 'textarea', largo: true,
              padrao: 'Ex.: Nova aula liberada! Encontro ao vivo sexta às 19h.' },
            { chave: 'mentoria/materialTexto', rotulo: 'Texto do link do material', padrao: 'Clique aqui para baixar o material do curso' },
            { chave: 'mentoria/materialUrl', rotulo: 'Link do material do curso', padrao: 'https://drive.google.com/drive/folders/...' }
        ] },
        { titulo: 'Redes sociais', campos: [
            { chave: 'redes/instagram', rotulo: 'Instagram', padrao: 'https://www.instagram.com/prof_lferodrigues/' },
            { chave: 'redes/whatsapp', rotulo: 'WhatsApp', padrao: 'https://wa.me/5532998409798' },
            { chave: 'redes/youtube', rotulo: 'YouTube', padrao: 'https://www.youtube.com/@lferodrigues' },
            { chave: 'redes/tiktok', rotulo: 'TikTok', padrao: 'https://www.tiktok.com/@proflferodrigues' },
            { chave: 'redes/linkedin', rotulo: 'LinkedIn', padrao: 'https://www.linkedin.com/in/felipe-rodrigues-12732b235' },
            { chave: 'redes/twitter', rotulo: 'Twitter / X', padrao: 'https://twitter.com/lferodrigues' }
        ] }
    ];

    // ---------- Utilidades ----------
    function el(tag, attrs, filhos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            if (k === 'texto') { e.textContent = attrs[k]; }
            else if (k === 'classe') { e.className = attrs[k]; }
            else if (k.indexOf('on') === 0) { e.addEventListener(k.slice(2), attrs[k]); }
            else { e.setAttribute(k, attrs[k]); }
        });
        (filhos || []).forEach(function (f) { if (f) { e.appendChild(f); } });
        return e;
    }

    var timerAviso;
    function avisar(msg, erro) {
        var a = $('.aviso') || document.body.appendChild(el('div', { classe: 'aviso', role: 'status' }));
        a.textContent = msg;
        a.classList.toggle('erro-aviso', !!erro);
        a.hidden = false;
        clearTimeout(timerAviso);
        timerAviso = setTimeout(function () { a.hidden = true; }, erro ? 6000 : 2500);
    }

    function falhou(erro) {
        console.error(erro);
        var msg = erro && erro.code === 'PERMISSION_DENIED'
            ? 'Sem permissão para salvar. Confira se as regras do banco foram publicadas.'
            : 'Erro: ' + (erro && erro.message ? erro.message : erro);
        avisar(msg, true);
    }

    function mostrarTela(id) {
        ['tela-carregando', 'tela-login', 'tela-sem-permissao', 'tela-painel'].forEach(function (t) {
            document.getElementById(t).hidden = (t !== id);
        });
    }

    // ---------- Login ----------
    $('#form-login').addEventListener('submit', function (e) {
        e.preventDefault();
        var erro = $('#erro-login');
        erro.textContent = '';
        var email = $('#email').value.trim(), senha = $('#senha').value;
        window.Verificacao.verificar()
            .then(function () {
                return auth.signInWithEmailAndPassword(email, senha)
                    .catch(function () { throw new Error('E-mail ou senha incorretos.'); });
            })
            .catch(function (falha) { erro.textContent = falha.message; });
    });
    window.Verificacao.iniciar('#turnstile');

    // ---------- API (pasta /api na Vercel): e-mails pelo Resend ----------
    function chamarApi(rota, dados) {
        var base = (window.API_BASE || '').replace(/\/$/, '');
        return auth.currentUser.getIdToken().then(function (token) {
            return fetch(base + '/api/' + rota, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify(dados)
            });
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok || !j.ok) { throw new Error(j.erro || ('erro ' + r.status)); }
                return j;
            });
        }, function () { throw new Error('sem conexão com a API'); });
    }

    // Usado pelos módulos do painel em arquivos separados (admin-atualizacoes.js)
    window.AdminPainel = { avisar: avisar, falhou: falhou, el: el, dataHora: function (ms) { return dataHora(ms); }, abrirAba: function (n, a) { abrirAba(n, a); } };

    function avisarAlunos(titulos) {
        if (!$('#avisar-alunos').checked || !titulos.length) { return; }
        chamarApi('email-nova-aula', { titulos: titulos })
            .then(function (j) { avisar('E-mail de aula nova enviado para ' + j.enviados + ' aluno(s).'); })
            .catch(function (e) { avisar('Aula salva, mas o e-mail para os alunos falhou: ' + e.message, true); });
    }

    $('#esqueci-senha').addEventListener('click', function (e) {
        e.preventDefault();
        var email = $('#email').value.trim();
        if (!email) { $('#erro-login').textContent = 'Digite seu e-mail no campo acima primeiro.'; return; }
        auth.sendPasswordResetEmail(email)
            .then(function () { $('#erro-login').textContent = 'Enviamos um link de redefinição para ' + email + '.'; })
            .catch(function () { $('#erro-login').textContent = 'Não foi possível enviar o e-mail de redefinição.'; });
    });

    document.querySelectorAll('[data-sair]').forEach(function (b) {
        // Recarrega a página ao sair para desligar as leituras do banco do administrador
        b.addEventListener('click', function () { auth.signOut().then(function () { window.location.reload(); }); });
    });

    $('#voltar-login').addEventListener('click', function () { mostrarTela('tela-login'); });

    var painelIniciado = false;
    auth.onAuthStateChanged(function (usuario) {
        if (!usuario) {
            if (document.getElementById('tela-sem-permissao').hidden) { mostrarTela('tela-login'); }
            return;
        }
        var ehAdmin = (usuario.email || '').toLowerCase() === ADMIN_EMAIL;
        if (!ehAdmin) {
            // Qualquer outra conta é desconectada na hora
            $('#email-sem-permissao').textContent = usuario.email || '';
            mostrarTela('tela-sem-permissao');
            auth.signOut();
            return;
        }
        $('#email-usuario').textContent = usuario.email;
        var nomeAdmin = (usuario.displayName || 'Felipe Rodrigues').trim().split(/\s+/);
        $('#ola-nome').textContent = nomeAdmin[0];
        $('#avatar').textContent = (nomeAdmin[0][0] + (nomeAdmin.length > 1 ? nomeAdmin[nomeAdmin.length - 1][0] : '')).toUpperCase();
        mostrarTela('tela-painel');
        if (!painelIniciado) { painelIniciado = true; iniciarPainel(); }
    });

    // ---------- Menu lateral (abas) ----------
    var ABAS = ['inicio', 'acompanhamento', 'atualizacoes', 'aulas', 'modulos', 'certificado', 'site', 'alunos', 'turmas', 'perguntas'];
    var celular = window.matchMedia('(max-width: 900px)');

    function fecharMenuCelular() {
        if (celular.matches) { document.body.classList.remove('sb-aberta'); $('#sb-fundo').hidden = true; }
    }

    function abrirAba(nome, alvo) {
        if (ABAS.indexOf(nome) < 0) { nome = 'inicio'; }
        ABAS.forEach(function (a) { document.getElementById('aba-' + a).hidden = a !== nome; });
        // Se a aba tem item próprio no menu (sem data-alvo), os atalhos de outros grupos só acendem quando apontados
        var itemDireto = !!document.querySelector('#sb-menu [data-aba="' + nome + '"]:not([data-alvo])');
        document.querySelectorAll('#sb-menu [data-aba]').forEach(function (el) {
            var ativo = el.dataset.aba === nome && (!el.dataset.alvo || (alvo ? el.dataset.alvo === alvo : !itemDireto));
            el.classList.toggle('ativo', ativo);
        });
        document.querySelectorAll('#sb-menu .sb-grupo').forEach(function (g) {
            var temAtivo = !!g.querySelector('.ativo[data-aba="' + nome + '"]');
            g.querySelector('.sb-pai').classList.toggle('ativo', temAtivo);
            if (temAtivo) { abrirGrupo(g, true); }
        });
        if (history.replaceState) { history.replaceState(null, '', '#' + nome); }
        var el = alvo && document.getElementById(alvo);
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } else { window.scrollTo(0, 0); }
        fecharMenuCelular();
    }

    function abrirGrupo(g, abrir) {
        g.classList.toggle('aberto', abrir);
        g.querySelector('.sb-pai').setAttribute('aria-expanded', abrir ? 'true' : 'false');
    }

    document.querySelectorAll('#sb-menu [data-aba]').forEach(function (el) {
        el.addEventListener('click', function (e) { e.preventDefault(); abrirAba(el.dataset.aba, el.dataset.alvo); });
    });
    document.querySelectorAll('[data-ir-aba]').forEach(function (el) {
        el.addEventListener('click', function (e) {
            e.preventDefault();
            abrirAba(el.dataset.irAba);
            if (el.dataset.irAba === 'turmas') { setTimeout(function () { var c = document.getElementById('tu-nome'); if (c) { c.focus(); } }, 50); }
        });
    });
    document.querySelectorAll('#sb-menu .sb-pai').forEach(function (b) {
        b.addEventListener('click', function () { var g = b.parentNode; abrirGrupo(g, !g.classList.contains('aberto')); });
    });
    $('#sb-expandir').addEventListener('click', function () { document.querySelectorAll('#sb-menu .sb-grupo').forEach(function (g) { abrirGrupo(g, true); }); });
    $('#sb-recolher').addEventListener('click', function () { document.querySelectorAll('#sb-menu .sb-grupo').forEach(function (g) { abrirGrupo(g, false); }); });

    function semAcento(t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    $('#sb-busca').addEventListener('input', function () {
        var q = semAcento(this.value.trim()), algum = false;
        document.querySelectorAll('#sb-menu > .sb-item').forEach(function (it) {
            var ok = !q || semAcento(it.textContent).indexOf(q) >= 0;
            it.hidden = !ok; algum = algum || ok;
        });
        document.querySelectorAll('#sb-menu .sb-grupo').forEach(function (g) {
            var pai = semAcento(g.querySelector('.sb-pai').textContent).indexOf(q) >= 0, filhos = 0;
            g.querySelectorAll('.sb-subitem').forEach(function (s) {
                var ok = !q || pai || semAcento(s.textContent).indexOf(q) >= 0;
                s.hidden = !ok; if (ok) { filhos++; }
            });
            g.hidden = !!q && !filhos;
            if (q && filhos) { abrirGrupo(g, true); }
            algum = algum || !g.hidden;
        });
        $('#sb-nada').hidden = algum;
    });

    // Fechar/abrir o menu: no computador recolhe a barra; no celular é uma gaveta
    $('#sb-fechar').addEventListener('click', function () {
        if (celular.matches) { fecharMenuCelular(); } else { document.body.classList.add('sb-oculta'); }
    });
    $('#sb-abrir').addEventListener('click', function () {
        if (celular.matches) { document.body.classList.add('sb-aberta'); $('#sb-fundo').hidden = false; }
        else { document.body.classList.toggle('sb-oculta'); }
    });
    $('#sb-fundo').addEventListener('click', fecharMenuCelular);

    // Sino = perguntas sem resposta; avatar abre o menu da conta
    $('#sino').addEventListener('click', function () { abrirAba('perguntas', 'card-perguntas'); });
    $('#avatar').addEventListener('click', function (e) {
        e.stopPropagation();
        var m = $('#avatar-menu'); m.hidden = !m.hidden;
        this.setAttribute('aria-expanded', m.hidden ? 'false' : 'true');
    });
    document.addEventListener('click', function (e) {
        if (!e.target.closest('.avatar-caixa')) { $('#avatar-menu').hidden = true; $('#avatar').setAttribute('aria-expanded', 'false'); }
    });

    abrirAba((window.location.hash || '').slice(1));
    window.addEventListener('hashchange', function () { abrirAba((window.location.hash || '').slice(1)); });

    function iniciarPainel() {
        iniciarAulas();
        iniciarModulos();
        iniciarCertificado();
        iniciarSite();
        iniciarAlunos();
        iniciarConvites();
        iniciarTurmas();
        iniciarPerguntas();
        iniciarAcompanhamento();
        if (window.AdminAtualizacoes) { window.AdminAtualizacoes.iniciar(); }
    }

    function dataHora(ms) {
        return ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    }

    // ---------- Duração (segundos <-> "h:mm:ss") ----------
    function formatarDuracao(seg) {
        seg = Math.round(Number(seg) || 0);
        if (!seg) { return ''; }
        var h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
        var dd = function (n) { return String(n).padStart(2, '0'); };
        return h ? h + ':' + dd(m) + ':' + dd(s) : m + ':' + dd(s);
    }

    // Aceita "1:05:00", "12:30" ou só minutos ("45"). Retorna segundos, 0 para vazio, null se inválido.
    function lerDuracao(txt) {
        txt = String(txt || '').trim().replace(',', '.');
        if (!txt) { return 0; }
        if (/^\d+(\.\d+)?$/.test(txt)) { return Math.round(parseFloat(txt) * 60); }
        var p = txt.split(':');
        if (p.length < 2 || p.length > 3 || p.some(function (x) { return !/^\d+$/.test(x); })) { return null; }
        return p.reduce(function (t, x) { return t * 60 + parseInt(x, 10); }, 0);
    }

    function textoCarga(seg) {
        var h = Math.floor(seg / 3600), m = Math.round((seg % 3600) / 60);
        var certificado = Math.max(1, Math.round(seg / 3600));
        return 'carga horária ' + h + 'h' + String(m).padStart(2, '0') + ' (certificado: ' + certificado + 'h)';
    }

    // ---------- Duração automática pelo player do YouTube (não precisa de chave de API) ----------
    var apiYoutube = null;
    function carregarApiYoutube() {
        if (apiYoutube) { return apiYoutube; }
        apiYoutube = new Promise(function (ok) {
            if (window.YT && window.YT.Player) { ok(); return; }
            var anterior = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = function () { if (anterior) { anterior(); } ok(); };
            document.head.appendChild(el('script', { src: 'https://www.youtube.com/iframe_api' }));
        });
        return apiYoutube;
    }

    function duracaoYoutube(videoId) {
        return carregarApiYoutube().then(function () {
            return new Promise(function (ok) {
                var caixa = el('div', { style: 'position:fixed;left:-9999px;top:0;width:320px;height:180px' });
                var alvo = el('div');
                caixa.appendChild(alvo);
                document.body.appendChild(caixa);
                var fim = false, tentativas = 0, player;
                function terminar(seg) {
                    if (fim) { return; }
                    fim = true;
                    try { player.destroy(); } catch (e) { /* ignora */ }
                    caixa.remove();
                    ok(Math.round(seg || 0));
                }
                player = new YT.Player(alvo, {
                    videoId: videoId,
                    playerVars: { mute: 1, controls: 0 },
                    events: {
                        onReady: function () {
                            var timer = setInterval(function () {
                                var d = 0;
                                try { d = player.getDuration(); } catch (e) { d = 0; }
                                if (d > 0) { clearInterval(timer); terminar(d); return; }
                                tentativas++;
                                if (tentativas === 4) { try { player.mute(); player.playVideo(); } catch (e) { /* ignora */ } }
                                if (tentativas > 40) { clearInterval(timer); terminar(0); }
                            }, 300);
                        },
                        onError: function () { terminar(0); }
                    }
                });
                setTimeout(function () { terminar(0); }, 20000);
            });
        }).catch(function () { return 0; });
    }

    // Preenche a duração das aulas do YouTube que ainda estão sem duração
    var buscandoDuracoes = false;
    function preencherDuracoes(somenteIds) {
        if (buscandoDuracoes) { return Promise.resolve(); }
        var pendentes = aulas.filter(function (a) {
            return !a.duracao && SD.extrairIdYoutube(a.url) && (!somenteIds || somenteIds.indexOf(a.id) !== -1);
        });
        if (!pendentes.length) { return Promise.resolve(0); }
        buscandoDuracoes = true;
        var botao = $('#buscar-duracoes');
        botao.disabled = true;
        var cache = {}, feitas = 0, achadas = 0;
        return pendentes.reduce(function (cadeia, aula) {
            return cadeia.then(function () {
                var id = SD.extrairIdYoutube(aula.url);
                var p = cache[id] ? Promise.resolve(cache[id]) : duracaoYoutube(id);
                return p.then(function (seg) {
                    cache[id] = seg;
                    feitas++;
                    botao.textContent = 'Buscando durações... ' + feitas + '/' + pendentes.length;
                    if (seg > 0) {
                        achadas++;
                        return db.ref('aulas/' + aula.id + '/duracao').set(seg);
                    }
                });
            });
        }, Promise.resolve()).then(function () {
            avisar(achadas + ' de ' + pendentes.length + ' durações encontradas.' +
                (achadas < pendentes.length ? ' Preencha as que faltam à mão.' : ''), achadas < pendentes.length);
        }).catch(falhou).then(function () {
            buscandoDuracoes = false;
            botao.disabled = false;
            botao.textContent = 'Buscar durações do YouTube';
        });
    }

    // =====================================================================
    // VÍDEO AULAS
    // =====================================================================
    var aulas = [];          // [{id, titulo, url, ordem, oculta}] em ordem
    var editando = false;    // evita redesenhar a lista enquanto um campo está em edição
    var redesenharDepois = false;
    var lista = $('#lista-aulas');

    function iniciarAulas() {
        db.ref('aulas').on('value', function (snap) {
            var novas = [];
            snap.forEach(function (f) {
                var v = f.val() || {};
                novas.push({ id: f.key, titulo: v.titulo || '', url: v.url || '', ordem: Number(v.ordem) || 0, oculta: !!v.oculta, duracao: Number(v.duracao) || 0 });
            });
            novas.sort(function (a, b) { return a.ordem - b.ordem; });
            aulas = novas;
            if (editando) { redesenharDepois = true; } else { desenharAulas(); }
            desenharAlunos();
            desenharModulos();
        }, falhou);

        if (window.Sortable) {
            Sortable.create(lista, {
                handle: '.alca',
                animation: 150,
                forceFallback: true,
                fallbackOnBody: true,
                ghostClass: 'fantasma',
                chosenClass: 'arrastando',
                onEnd: function (ev) {
                    if (ev.oldIndex === ev.newIndex) { return; }
                    var movida = aulas.splice(ev.oldIndex, 1)[0];
                    aulas.splice(ev.newIndex, 0, movida);
                    salvarOrdem();
                }
            });
        }
    }

    function salvarOrdem() {
        var upd = {};
        aulas.forEach(function (a, i) { upd[a.id + '/ordem'] = i; });
        return db.ref('aulas').update(upd)
            .then(function () { avisar('Ordem salva.'); })
            .catch(falhou);
    }

    function mover(indice, delta) {
        var destino = indice + delta;
        if (destino < 0 || destino >= aulas.length) { return; }
        var a = aulas.splice(indice, 1)[0];
        aulas.splice(destino, 0, a);
        salvarOrdem();
    }

    function desenharAulas() {
        lista.textContent = '';
        $('#total-aulas').textContent = aulas.length;
        var somaSeg = aulas.reduce(function (t, a) { return t + (a.oculta ? 0 : a.duracao); }, 0);
        var semDuracao = aulas.filter(function (a) { return !a.oculta && !a.duracao; }).length;
        $('#carga-horaria').textContent = textoCarga(somaSeg) + (semDuracao ? ' · ' + semDuracao + ' sem duração' : '');
        $('#lista-vazia').hidden = aulas.length > 0;
        $('#importar').hidden = aulas.length > 0;

        aulas.forEach(function (aula, i) {
            var thumb = SD.miniatura(aula.url);
            var inputTitulo = el('input', { type: 'text', value: aula.titulo, maxlength: '200', 'aria-label': 'Título da aula' });
            var inputLink = el('input', { type: 'text', value: aula.url, classe: 'link', 'aria-label': 'Link do vídeo' });
            var inputDuracao = el('input', { type: 'text', value: formatarDuracao(aula.duracao), classe: 'duracao' + (aula.duracao ? '' : ' faltando'),
                placeholder: 'duração', title: 'Duração do vídeo (ex.: 12:30 ou 1:05:00)', 'aria-label': 'Duração do vídeo' });

            [inputTitulo, inputLink, inputDuracao].forEach(function (inp) {
                inp.addEventListener('focus', function () { editando = true; });
                inp.addEventListener('blur', function () {
                    editando = false;
                    salvarCampos(aula, inputTitulo, inputLink, inputDuracao);
                    if (redesenharDepois) { redesenharDepois = false; setTimeout(desenharAulas, 0); }
                });
                inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { inp.blur(); } });
            });

            var li = el('li', { classe: 'aula' + (aula.oculta ? ' oculta' : ''), 'data-id': aula.id }, [
                el('span', { classe: 'alca', title: 'Arraste para mudar a ordem', texto: '⠿' }),
                el('span', { classe: 'numero', texto: String(i + 1) }),
                thumb ? el('img', { classe: 'miniatura', src: thumb, alt: '', loading: 'lazy' })
                      : el('span', { classe: 'miniatura', texto: 'vídeo' }),
                el('div', { classe: 'campos' }, [inputTitulo, el('div', { classe: 'linha2' }, [inputLink, inputDuracao])]),
                el('div', { classe: 'acoes' }, [
                    el('button', { classe: 'icone', type: 'button', title: 'Subir', 'aria-label': 'Subir', texto: '↑', onclick: function () { mover(i, -1); } }),
                    el('button', { classe: 'icone', type: 'button', title: 'Descer', 'aria-label': 'Descer', texto: '↓', onclick: function () { mover(i, 1); } }),
                    el('button', { classe: 'icone', type: 'button', title: aula.oculta ? 'Mostrar para os alunos' : 'Esconder dos alunos',
                        'aria-label': aula.oculta ? 'Mostrar' : 'Esconder', texto: aula.oculta ? '🙈' : '👁',
                        onclick: function () {
                            db.ref('aulas/' + aula.id + '/oculta').set(!aula.oculta)
                                .then(function () { avisar(aula.oculta ? 'Aula visível para os alunos.' : 'Aula escondida dos alunos.'); })
                                .catch(falhou);
                        } }),
                    el('a', { classe: 'icone', href: SD.converterVideo(aula.url) || '#', target: '_blank', rel: 'noopener', title: 'Assistir', 'aria-label': 'Assistir', texto: '▶' }),
                    el('button', { classe: 'icone icone--perigo', type: 'button', title: 'Excluir', 'aria-label': 'Excluir', texto: '🗑',
                        onclick: function () {
                            if (!confirm('Excluir a aula "' + aula.titulo + '"?')) { return; }
                            db.ref('aulas/' + aula.id).remove()
                                .then(function () { avisar('Aula excluída.'); })
                                .catch(falhou);
                        } })
                ])
            ]);
            lista.appendChild(li);
        });
    }

    function salvarCampos(aula, inputTitulo, inputLink, inputDuracao) {
        var titulo = inputTitulo.value.trim();
        var url = inputLink.value.trim();
        var duracao = lerDuracao(inputDuracao.value);
        if (duracao === null) { avisar('Duração inválida. Use 12:30, 1:05:00 ou só os minutos.', true); inputDuracao.value = formatarDuracao(aula.duracao); return; }
        if (titulo === aula.titulo && url === aula.url && duracao === aula.duracao) { return; }
        if (!titulo) { avisar('O título não pode ficar vazio.', true); inputTitulo.value = aula.titulo; return; }
        var convertido = SD.converterVideo(url);
        if (!convertido) { avisar('Link de vídeo inválido. Use um link que começa com https://', true); inputLink.value = aula.url; return; }
        var mudouLink = convertido !== aula.url;
        db.ref('aulas/' + aula.id).update({ titulo: titulo, url: convertido, duracao: (mudouLink && duracao === aula.duracao) ? 0 : duracao })
            .then(function () { if (mudouLink) { setTimeout(function () { preencherDuracoes([aula.id]); }, 300); } })
            .then(function () { avisar('Aula atualizada.'); })
            .catch(falhou);
    }

    // Adiciona aulas no fim da lista
    function adicionar(itens) {
        var base = aulas.length ? aulas[aulas.length - 1].ordem + 1 : 0;
        var upd = {};
        var ids = [];
        itens.forEach(function (item, i) {
            var id = db.ref('aulas').push().key;
            ids.push(id);
            upd[id] = { titulo: item.titulo, url: item.url, ordem: base + i, oculta: false, duracao: item.duracao || 0 };
        });
        return db.ref('aulas').update(upd).then(function () {
            // Busca a duração dos vídeos do YouTube em segundo plano
            setTimeout(function () { preencherDuracoes(ids); }, 300);
        });
    }

    $('#buscar-duracoes').addEventListener('click', function () {
        if (!aulas.some(function (a) { return !a.duracao && SD.extrairIdYoutube(a.url); })) {
            avisar('Todas as aulas do YouTube já têm duração.');
            return;
        }
        preencherDuracoes();
    });

    // Prévia do link enquanto digita
    var inputLinkNovo = $('#aula-link');
    var previa = $('#previa-link');
    inputLinkNovo.addEventListener('input', function () {
        var url = inputLinkNovo.value.trim();
        previa.textContent = '';
        if (!url) { previa.hidden = true; return; }
        previa.hidden = false;
        var convertido = SD.converterVideo(url);
        var thumb = SD.miniatura(url);
        if (thumb) { previa.appendChild(el('img', { src: thumb, alt: '' })); }
        previa.appendChild(convertido
            ? el('span', { classe: 'ok', texto: '✓ Link reconhecido' + (thumb ? ' (YouTube)' : /drive\.google/.test(convertido) ? ' (Google Drive)' : '') })
            : el('span', { classe: 'ruim', texto: '✗ Link não reconhecido. Cole o endereço completo do vídeo (começando com https://).' }));
    });

    // Sugere o próximo número de aula no título
    $('#aula-titulo').addEventListener('focus', function () {
        if (this.value) { return; }
        var maior = -1;
        aulas.forEach(function (a) {
            var m = a.titulo.match(/^Aula\s+(\d+)/i);
            if (m) { maior = Math.max(maior, parseInt(m[1], 10)); }
        });
        if (maior >= 0) { this.value = 'Aula ' + String(maior + 1).padStart(2, '0') + ' - '; }
    });

    $('#form-aula').addEventListener('submit', function (e) {
        e.preventDefault();
        // Se colou um título que já tem "Aula NN" depois da sugestão automática, tira a sugestão
        var titulo = $('#aula-titulo').value.trim().replace(/^Aula\s+\d+\s*-\s*(?=Aula\s+\d+)/i, '');
        var url = SD.converterVideo(inputLinkNovo.value);
        if (!url) { avisar('Link de vídeo inválido.', true); return; }
        var botao = this.querySelector('button');
        botao.disabled = true;
        adicionar([{ titulo: titulo, url: url }])
            .then(function () {
                avisar('Aula adicionada no fim da lista.');
                avisarAlunos([titulo]);
                $('#form-aula').reset();
                previa.hidden = true;
            })
            .catch(falhou)
            .then(function () { botao.disabled = false; });
    });

    $('#adicionar-lote').addEventListener('click', function () {
        var linhas = $('#lote').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
        var itens = [];
        var ruins = [];
        linhas.forEach(function (linha) {
            var partes = linha.split('|');
            var url = SD.converterVideo(partes.pop());
            var titulo = partes.join('|').trim();
            if (titulo && url) { itens.push({ titulo: titulo, url: url }); } else { ruins.push(linha); }
        });
        if (!itens.length) { avisar('Nenhuma linha válida. Use: Título | link', true); return; }
        adicionar(itens)
            .then(function () {
                $('#lote').value = ruins.join('\n');
                avisarAlunos(itens.map(function (i) { return i.titulo; }));
                avisar(itens.length + ' aula(s) adicionada(s).' + (ruins.length ? ' ' + ruins.length + ' linha(s) com problema ficaram no campo.' : ''), ruins.length > 0);
            })
            .catch(falhou);
    });

    // Renumera "Aula NN - " no começo dos títulos conforme a ordem
    $('#renumerar').addEventListener('click', function () {
        if (!aulas.length) { return; }
        var primeiro = prompt('Começar a numeração em qual número?', '0');
        if (primeiro === null) { return; }
        var n = parseInt(primeiro, 10) || 0;
        var upd = {};
        aulas.forEach(function (a) {
            if (a.oculta) { return; }
            var resto = a.titulo.replace(/^Aula\s+\d+\s*[-–:]?\s*/i, '');
            upd[a.id + '/titulo'] = 'Aula ' + String(n++).padStart(2, '0') + ' - ' + resto;
        });
        db.ref('aulas').update(upd).then(function () { avisar('Títulos renumerados.'); }).catch(falhou);
    });

    // Importa a lista que hoje está escrita no mentoria.html
    $('#importar').addEventListener('click', function () {
        var botao = this;
        botao.disabled = true;
        fetch('./mentoria.html', { cache: 'no-store' })
            .then(function (r) { return r.text(); })
            .then(function (html) {
                var doc = new DOMParser().parseFromString(html, 'text/html');
                var itens = [];
                doc.querySelectorAll('.video-list li[data-video]').forEach(function (li) {
                    var url = SD.converterVideo(li.getAttribute('data-video'));
                    var titulo = li.textContent.trim();
                    if (url && titulo) { itens.push({ titulo: titulo, url: url }); }
                });
                if (!itens.length) { throw new Error('nenhuma aula encontrada na página'); }
                return adicionar(itens).then(function () { avisar(itens.length + ' aulas importadas.'); });
            })
            .catch(falhou)
            .then(function () { botao.disabled = false; });
    });

    // =====================================================================
    // ALUNOS
    // =====================================================================
    function formatarCpf(v) {
        var n = String(v || '').replace(/\D/g, '');
        return n.length === 11 ? n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : String(v || '');
    }

    function cpfValido(v) {
        var n = String(v || '').replace(/\D/g, '');
        if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) { return false; }
        for (var t = 9; t < 11; t++) {
            var soma = 0;
            for (var i = 0; i < t; i++) { soma += Number(n[i]) * (t + 1 - i); }
            if (((soma * 10) % 11) % 10 !== Number(n[t])) { return false; }
        }
        return true;
    }

    // Um segundo "app" do Firebase cria a conta do aluno sem desconectar o administrador
    var appCadastro = null;
    function obterAppCadastro() {
        if (!appCadastro) { appCadastro = firebase.initializeApp(firebase.app().options, 'cadastro-alunos'); }
        return appCadastro;
    }

    var alunos = {}, progressoGeral = {};
    function iniciarAlunos() {
        db.ref('alunos').on('value', function (s) { alunos = s.val() || {}; desenharAlunos(); }, falhou);
        db.ref('progresso').on('value', function (s) { progressoGeral = s.val() || {}; desenharAlunos(); }, falhou);

        $('#form-aluno').addEventListener('submit', function (e) {
            e.preventDefault();
            var form = this;
            var cpf = $('#al-cpf').value;
            if (!cpfValido(cpf)) { avisar('CPF inválido.', true); $('#al-cpf').focus(); return; }
            var botao = form.querySelector('button');
            botao.disabled = true;
            var app = obterAppCadastro();
            var nome = $('#al-nome').value.trim(), sobrenome = $('#al-sobrenome').value.trim();
            var email = $('#al-email').value.trim().toLowerCase();
            var senha = $('#al-senha').value;
            var enviarEmail = $('#enviar-boas-vindas').checked;
            app.auth().createUserWithEmailAndPassword(email, senha)
                .then(function (cred) {
                    return cred.user.updateProfile({ displayName: nome + ' ' + sobrenome }).then(function () {
                        // Grava os dados com a conta do próprio aluno (as regras permitem)
                        return app.database().ref('alunos/' + cred.user.uid).set({
                            nome: nome,
                            sobrenome: sobrenome,
                            email: email,
                            cpf: formatarCpf(cpf),
                            nascimento: $('#al-nascimento').value || '',
                            telefone: $('#al-telefone').value.trim(),
                            criadoEm: firebase.database.ServerValue.TIMESTAMP
                        });
                    });
                })
                .then(function () {
                    form.reset();
                    $('#enviar-boas-vindas').checked = enviarEmail;
                    if (!enviarEmail) { avisar('Aluno ' + nome + ' cadastrado.'); return; }
                    avisar('Aluno ' + nome + ' cadastrado. Enviando e-mail...');
                    return chamarApi('email-boas-vindas', { nome: nome, email: email, senha: senha })
                        .then(function () { avisar('Aluno ' + nome + ' cadastrado e e-mail de acesso enviado.'); })
                        .catch(function (e) { avisar('Aluno cadastrado, mas o e-mail não foi enviado: ' + e.message, true); });
                })
                .catch(function (erro) {
                    var msgs = {
                        'auth/email-already-in-use': 'Esse e-mail já tem cadastro.',
                        'auth/invalid-email': 'E-mail inválido.',
                        'auth/weak-password': 'A senha precisa de pelo menos 6 caracteres.'
                    };
                    if (erro && msgs[erro.code]) { avisar(msgs[erro.code], true); } else { falhou(erro); }
                })
                .then(function () {
                    app.auth().signOut().catch(function () {});
                    botao.disabled = false;
                });
        });
    }

    function desenharAlunos() {
        agendarAcompanhamento();
        var corpo = $('#lista-alunos');
        if (!corpo) { return; }
        corpo.textContent = '';
        var visiveis = aulas.filter(function (a) { return !a.oculta; });
        var ids = Object.keys(alunos).sort(function (a, b) {
            return ((alunos[a].nome || '') + (alunos[a].sobrenome || '')).localeCompare((alunos[b].nome || '') + (alunos[b].sobrenome || ''));
        });
        $('#total-alunos').textContent = ids.length;
        ids.forEach(function (uid) {
            var a = alunos[uid] || {};
            var feitas = progressoGeral[uid] || {};
            var n = visiveis.filter(function (x) { return feitas[x.id]; }).length;
            var cert = a.certificadoEm ? new Date(a.certificadoEm).toLocaleDateString('pt-BR')
                : (visiveis.length && n === visiveis.length ? 'Liberado' : '—');
            corpo.appendChild(el('tr', {}, [
                el('td', { texto: ((a.nome || '') + ' ' + (a.sobrenome || '')).trim() || '(sem nome)' }),
                el('td', { texto: a.email || '' }),
                el('td', { texto: a.telefone || '' }),
                el('td', { texto: a.cpf || '' }),
                el('td', { texto: a.turma ? ((turmas[a.turma] || {}).nome || 'Turma') : '—' }),
                el('td', { texto: n + ' / ' + visiveis.length }),
                el('td', { classe: a.certificadoEm ? 'ok' : '', texto: cert })
            ]));
        });
    }

    // =====================================================================
    // LINK DE CADASTRO (convites)
    // =====================================================================
    function codigoAleatorio() {
        var letras = 'abcdefghijkmnpqrstuvwxyz23456789';
        var bytes = new Uint8Array(20);
        crypto.getRandomValues(bytes);
        return Array.prototype.map.call(bytes, function (b) { return letras[b % letras.length]; }).join('');
    }

    function linkDoConvite(codigo) {
        return window.location.origin + '/cadastro?convite=' + codigo;
    }

    function mostrarLink(codigo) {
        var link = linkDoConvite(codigo);
        $('#link-gerado').hidden = false;
        $('#link-convite').value = link;
        $('#whatsapp-convite').href = 'https://wa.me/?text=' + encodeURIComponent(
            'Olá! Faça seu cadastro na Mentoria Completa de Informática do professor Felipe Rodrigues: ' + link);
    }

    function iniciarConvites() {
        $('#form-convite').addEventListener('submit', function (e) {
            e.preventDefault();
            var dias = parseInt($('#convite-validade').value, 10);
            var codigo = codigoAleatorio();
            var dados = { ativo: true, criadoEm: firebase.database.ServerValue.TIMESTAMP, nota: $('#convite-nota').value.trim() };
            if (dias > 0) { dados.expiraEm = Date.now() + dias * 86400000; }
            db.ref('convites/' + codigo).set(dados)
                .then(function () {
                    mostrarLink(codigo);
                    $('#link-convite').select();
                    avisar('Link de cadastro gerado.');
                    $('#convite-nota').value = '';
                })
                .catch(falhou);
        });

        $('#copiar-convite').addEventListener('click', function () {
            navigator.clipboard.writeText($('#link-convite').value).then(function () { avisar('Link copiado.'); });
        });

        db.ref('convites').on('value', function (snap) {
            var lista = $('#lista-convites');
            lista.textContent = '';
            var itens = [];
            snap.forEach(function (f) { itens.push({ codigo: f.key, v: f.val() || {} }); });
            itens.sort(function (a, b) { return (b.v.criadoEm || 0) - (a.v.criadoEm || 0); });
            itens.forEach(function (c) {
                var vencido = c.v.expiraEm && c.v.expiraEm < Date.now();
                var valido = c.v.ativo && !vencido;
                var status = !c.v.ativo ? 'Desativado' : vencido ? 'Vencido' : (c.v.expiraEm ? 'Vale até ' + dataHora(c.v.expiraEm) : 'Sem prazo');
                lista.appendChild(el('li', { classe: valido ? '' : 'inativo' }, [
                    el('span', { classe: 'etiqueta' + (valido ? '' : ' ruim'), texto: valido ? 'Ativo' : 'Inativo' }),
                    el('span', { classe: 'info', texto: (c.v.nota ? c.v.nota + ' · ' : '') + 'criado em ' + dataHora(c.v.criadoEm) + ' · ' + status }),
                    valido ? el('button', { classe: 'btn btn--sec', type: 'button', texto: 'Mostrar link', onclick: function () { mostrarLink(c.codigo); } }) : null,
                    valido ? el('button', { classe: 'btn btn--perigo', type: 'button', texto: 'Desativar', onclick: function () {
                        if (!confirm('Desativar este link? Quem ainda não se cadastrou não vai conseguir usar.')) { return; }
                        db.ref('convites/' + c.codigo + '/ativo').set(false).then(function () { avisar('Link desativado.'); }).catch(falhou);
                    } }) : null
                ]));
            });
        }, falhou);
    }

    // =====================================================================
    // TURMAS (um login para até 40 alunos, cada um com o próprio perfil)
    // =====================================================================
    var turmas = {};
    var turmasAbertas = {};

    function iniciarTurmas() {
        db.ref('turmas').on('value', function (s) { turmas = s.val() || {}; desenharTurmas(); desenharAlunos(); }, falhou);

        $('#form-turma').addEventListener('submit', function (e) {
            e.preventDefault();
            var form = this;
            var nome = $('#tu-nome').value.trim();
            var email = $('#tu-email').value.trim().toLowerCase();
            var senha = $('#tu-senha').value;
            var limite = parseInt($('#tu-limite').value, 10);
            if (!nome) { avisar('Dê um nome para a turma.', true); return; }
            if (!(limite >= 1 && limite <= 40)) { avisar('As vagas vão de 1 a 40.', true); return; }
            if (email === window.ADMIN_EMAIL) { avisar('Use outro e-mail: este é o do administrador.', true); return; }
            var botao = form.querySelector('button[type="submit"]');
            botao.disabled = true;
            var app = obterAppCadastro();
            app.auth().createUserWithEmailAndPassword(email, senha)
                .catch(function (erro) {
                    if (!erro || erro.code !== 'auth/email-already-in-use') { throw erro; }
                    // Já existe conta com esse e-mail: com a senha certa, ela vira o login da turma
                    return app.auth().signInWithEmailAndPassword(email, senha).catch(function () {
                        throw { code: 'turma/email-em-uso' };
                    });
                })
                .then(function (cred) {
                    var uid = cred.user.uid;
                    if (turmas[uid]) { throw { code: 'turma/ja-existe' }; }
                    if (alunos[uid]) { throw { code: 'turma/eh-aluno' }; }
                    return db.ref('turmas/' + uid).set({
                        nome: nome,
                        email: email,
                        limite: limite,
                        ativa: true,
                        criadoEm: firebase.database.ServerValue.TIMESTAMP
                    }).then(function () { turmasAbertas[uid] = true; });
                })
                .then(function () {
                    form.reset();
                    $('#tu-limite').value = 40;
                    avisar('Turma "' + nome + '" criada. Login: ' + email);
                })
                .catch(function (erro) {
                    var msgs = {
                        'turma/email-em-uso': 'Esse e-mail já tem conta no site e a senha não confere. Use outro e-mail ou a senha atual dessa conta.',
                        'turma/ja-existe': 'Esse e-mail já é o login de uma turma.',
                        'turma/eh-aluno': 'Esse e-mail é de um aluno cadastrado. Use outro e-mail para a turma.',
                        'auth/invalid-email': 'E-mail inválido.',
                        'auth/weak-password': 'A senha precisa de pelo menos 6 caracteres.'
                    };
                    if (erro && msgs[erro.code]) { avisar(msgs[erro.code], true); } else { falhou(erro); }
                })
                .then(function () {
                    app.auth().signOut().catch(function () {});
                    botao.disabled = false;
                });
        });
    }

    function perfisDaTurma(t) {
        var p = (t && t.perfis) || {};
        return Object.keys(p).sort().map(function (k) { var v = p[k] || {}; v.chave = k; return v; });
    }

    function desenharTurmas() {
        var caixa = $('#lista-turmas');
        if (!caixa) { return; }
        caixa.textContent = '';
        var ids = Object.keys(turmas).sort(function (a, b) { return (turmas[a].nome || '').localeCompare(turmas[b].nome || ''); });
        $('#total-turmas').textContent = ids.length;
        if (!ids.length) { caixa.appendChild(el('p', { classe: 'dica', texto: 'Nenhuma turma ainda. Crie a primeira acima.' })); return; }
        ids.forEach(function (uid) {
            var t = turmas[uid] || {};
            var perfis = perfisDaTurma(t);
            var ativa = t.ativa !== false;
            var aberta = !!turmasAbertas[uid];
            var lista = null;
            if (aberta) {
                lista = el('ul', { classe: 'turma-perfis' });
                if (!perfis.length) { lista.appendChild(el('li', {}, [el('span', { classe: 'dica', texto: 'Nenhum aluno entrou ainda.' })])); }
                perfis.forEach(function (p) {
                    var mini = el('span', { classe: 'mini' });
                    if (p.foto) { mini.appendChild(el('img', { src: p.foto, alt: '' })); }
                    else { mini.textContent = String(p.nome || '?').trim().split(/\s+/).map(function (x) { return x[0]; }).slice(0, 2).join('').toUpperCase(); }
                    lista.appendChild(el('li', {}, [
                        mini,
                        el('span', { classe: 'dados' }, [el('strong', { texto: p.nome || '(sem nome)' }), el('span', { texto: p.email || '' })]),
                        el('button', { classe: 'btn btn--perigo', type: 'button', texto: 'Remover', title: 'Remover da turma', onclick: function () { removerPerfil(uid, p); } })
                    ]));
                });
            }
            caixa.appendChild(el('div', { classe: 'turma' + (ativa ? '' : ' inativa') }, [
                el('div', { classe: 'turma-topo' }, [
                    el('h3', { texto: t.nome || 'Turma' }),
                    el('span', { classe: 'etiqueta' + (ativa ? '' : ' ruim'), texto: ativa ? 'Ativa' : 'Desativada' })
                ]),
                el('div', { classe: 'turma-topo' }, [
                    el('span', { classe: 'info', texto: 'Login: ' + (t.email || '') + ' · ' + perfis.length + ' de ' + (t.limite || 40) + ' alunos · criada em ' + dataHora(t.criadoEm) })
                ]),
                el('div', { classe: 'turma-acoes' }, [
                    el('button', { classe: 'btn btn--sec', type: 'button', texto: (aberta ? 'Esconder alunos' : 'Ver alunos') + ' (' + perfis.length + ')', onclick: function () {
                        turmasAbertas[uid] = !aberta; desenharTurmas();
                    } }),
                    el('button', { classe: 'btn btn--sec', type: 'button', texto: 'Alterar vagas', onclick: function () {
                        var v = prompt('Quantas vagas esta turma deve ter? (de ' + Math.max(1, perfis.length) + ' a 40)', t.limite || 40);
                        if (v === null) { return; }
                        var n = parseInt(v, 10);
                        if (!(n >= Math.max(1, perfis.length) && n <= 40)) { avisar('Número de vagas inválido.', true); return; }
                        db.ref('turmas/' + uid + '/limite').set(n).then(function () { avisar('Vagas atualizadas.'); }).catch(falhou);
                    } }),
                    el('button', { classe: 'btn btn--sec', type: 'button', texto: ativa ? 'Desativar' : 'Ativar', onclick: function () {
                        if (ativa && !confirm('Desativar a turma? O login da turma para de mostrar os perfis. Os alunos ainda podem entrar em /login com o e-mail e a senha deles.')) { return; }
                        db.ref('turmas/' + uid + '/ativa').set(!ativa).then(function () { avisar(ativa ? 'Turma desativada.' : 'Turma ativada.'); }).catch(falhou);
                    } }),
                    el('button', { classe: 'btn btn--perigo', type: 'button', texto: 'Excluir turma', onclick: function () { excluirTurma(uid, t); } })
                ]),
                lista
            ]));
        });
    }

    function removerPerfil(uidTurma, p) {
        if (!confirm('Remover ' + (p.nome || 'este aluno') + ' da turma?\n\nA vaga fica livre. O aluno não perde o progresso nem os certificados e ainda pode entrar em /login com o e-mail e a senha dele.')) { return; }
        var mudancas = {};
        mudancas['turmas/' + uidTurma + '/perfis/' + p.chave] = null;
        if (p.uid && alunos[p.uid]) {
            mudancas['alunos/' + p.uid + '/turma'] = null;
            mudancas['alunos/' + p.uid + '/perfil'] = null;
        }
        db.ref().update(mudancas).then(function () { avisar('Aluno removido da turma.'); }).catch(falhou);
    }

    function excluirTurma(uidTurma, t) {
        if (!confirm('Excluir a turma "' + (t.nome || '') + '"?\n\nOs alunos continuam com as contas, o progresso e os certificados, e entram em /login com o e-mail e a senha deles. O e-mail da turma deixa de abrir a escolha de perfis.')) { return; }
        var mudancas = {};
        mudancas['turmas/' + uidTurma] = null;
        perfisDaTurma(t).forEach(function (p) {
            if (p.uid && alunos[p.uid]) {
                mudancas['alunos/' + p.uid + '/turma'] = null;
                mudancas['alunos/' + p.uid + '/perfil'] = null;
            }
        });
        db.ref().update(mudancas).then(function () { avisar('Turma excluída.'); }).catch(falhou);
    }

    // =====================================================================
    // PERGUNTAS E COMENTÁRIOS
    // =====================================================================
    var perguntas = [];
    function iniciarPerguntas() {
        db.ref('perguntas').on('value', function (snap) {
            perguntas = [];
            snap.forEach(function (aluno) {
                aluno.forEach(function (p) {
                    perguntas.push(Object.assign({ uid: aluno.key, id: p.key }, p.val()));
                });
            });
            perguntas.sort(function (a, b) { return (b.criadoEm || 0) - (a.criadoEm || 0); });
            desenharPerguntas();
            agendarAcompanhamento();
        }, falhou);
        $('#so-pendentes').addEventListener('change', desenharPerguntas);

        db.ref('comentarios').on('value', function (snap) {
            var todos = [];
            snap.forEach(function (aula) {
                aula.forEach(function (c) { todos.push(Object.assign({ aulaId: aula.key, id: c.key }, c.val())); });
            });
            todos.sort(function (a, b) { return (b.criadoEm || 0) - (a.criadoEm || 0); });
            desenharComentarios(todos.slice(0, 50));
        }, falhou);
    }

    function desenharPerguntas() {
        var caixa = $('#lista-perguntas');
        if (editandoResposta) { redesenharPerguntas = true; return; }
        caixa.textContent = '';
        var pendentes = perguntas.filter(function (p) { return !p.resposta; }).length;
        $('#contador-perguntas').textContent = pendentes;
        $('#contador-perguntas').classList.toggle('zero', !pendentes);
        $('#sino').title = pendentes ? pendentes + ' pergunta(s) sem resposta' : 'Nenhuma pergunta sem resposta';
        var lista = $('#so-pendentes').checked ? perguntas.filter(function (p) { return !p.resposta; }) : perguntas;
        $('#perguntas-vazio').hidden = lista.length > 0;
        lista.forEach(function (p) {
            var campo = el('textarea', { placeholder: 'Escreva a resposta para o aluno...', maxlength: '3000' });
            campo.value = rascunhos[p.id] !== undefined ? rascunhos[p.id] : (p.resposta || '');
            campo.addEventListener('input', function () { rascunhos[p.id] = campo.value; });
            campo.addEventListener('focus', function () { editandoResposta = true; });
            campo.addEventListener('blur', function () {
                editandoResposta = false;
                if (redesenharPerguntas) { redesenharPerguntas = false; setTimeout(desenharPerguntas, 0); }
            });
            var salvar = el('button', { classe: 'btn', type: 'button', texto: p.resposta ? 'Atualizar resposta' : 'Responder' });
            salvar.addEventListener('mousedown', function (e) { e.preventDefault(); });
            salvar.addEventListener('click', function () {
                var texto = campo.value.trim();
                if (!texto) { avisar('Escreva a resposta.', true); return; }
                editandoResposta = false;
                delete rascunhos[p.id];
                db.ref('perguntas/' + p.uid + '/' + p.id).update({ resposta: texto, respondidaEm: firebase.database.ServerValue.TIMESTAMP })
                    .then(function () { avisar('Resposta salva. O aluno vê na aula.'); })
                    .catch(falhou);
            });
            caixa.appendChild(el('div', { classe: 'pergunta' + (p.resposta ? ' respondida' : '') }, [
                el('p', { classe: 'meta' }, [
                    el('strong', { texto: p.nome || 'Aluno' }),
                    document.createTextNode(' (' + (p.email || '') + ') · ' + (p.aulaTitulo || 'Aula') + ' · ' + dataHora(p.criadoEm) +
                        (p.resposta ? ' · respondida em ' + dataHora(p.respondidaEm) : ''))
                ]),
                el('p', { classe: 'texto', texto: p.texto || '' }),
                campo,
                el('div', { classe: 'acoes' }, [
                    salvar,
                    p.email ? el('a', { classe: 'btn btn--sec', href: 'mailto:' + p.email + '?subject=' + encodeURIComponent('Sua pergunta: ' + (p.aulaTitulo || '')), texto: 'Responder por e-mail' }) : null,
                    el('button', { classe: 'btn btn--perigo', type: 'button', texto: 'Apagar', onclick: function () {
                        if (!confirm('Apagar esta pergunta?')) { return; }
                        db.ref('perguntas/' + p.uid + '/' + p.id).remove().then(function () { avisar('Pergunta apagada.'); }).catch(falhou);
                    } })
                ])
            ]));
        });
    }
    var editandoResposta = false, redesenharPerguntas = false, rascunhos = {};

    function desenharComentarios(lista) {
        var caixa = $('#lista-comentarios');
        caixa.textContent = '';
        if (!lista.length) { caixa.appendChild(el('p', { classe: 'vazio', texto: 'Nenhum comentário ainda.' })); return; }
        var titulos = {};
        aulas.forEach(function (a) { titulos[a.id] = a.titulo; });
        lista.forEach(function (c) {
            caixa.appendChild(el('div', { classe: 'comentario-admin' }, [
                el('div', { classe: 'corpo' }, [
                    el('div', { classe: 'dica', texto: (c.nome || 'Aluno') + ' · ' + (titulos[c.aulaId] || 'Aula') + ' · ' + dataHora(c.criadoEm) }),
                    el('p', { texto: c.texto || '' })
                ]),
                el('button', { classe: 'icone icone--perigo', type: 'button', title: 'Apagar comentário', 'aria-label': 'Apagar comentário', texto: '🗑', onclick: function () {
                    if (!confirm('Apagar este comentário?')) { return; }
                    db.ref('comentarios/' + c.aulaId + '/' + c.id).remove().then(function () { avisar('Comentário apagado.'); }).catch(falhou);
                } })
            ]));
        });
    }

    // =====================================================================
    // ACOMPANHAR ALUNOS: progresso, perguntas ao professor e ao Vandinho I.A
    // =====================================================================
    var vandinho = [];          // [{uid, id, pergunta, resposta, aulaTitulo, criadoEm, nome, email}]
    var alunoAberto = null;     // uid do aluno com o detalhe aberto
    var DIA = 86400000;

    function iniciarAcompanhamento() {
        db.ref('vandinho').on('value', function (snap) {
            vandinho = [];
            snap.forEach(function (aluno) {
                aluno.forEach(function (c) { vandinho.push(Object.assign({ uid: aluno.key, id: c.key }, c.val())); });
            });
            vandinho.sort(function (a, b) { return (b.criadoEm || 0) - (a.criadoEm || 0); });
            agendarAcompanhamento();
        }, falhou);
        $('#ac-busca').addEventListener('input', desenharAcompanhamento);
        $('#ac-filtro').addEventListener('change', desenharAcompanhamento);
        $('#vd-busca').addEventListener('input', desenharVandinhoRecentes);
    }

    var timerAcomp = null;
    function agendarAcompanhamento() {
        if (timerAcomp) { return; }
        timerAcomp = setTimeout(function () { timerAcomp = null; desenharAcompanhamento(); }, 30);
    }

    function nomeCompleto(a) { return ((a.nome || '') + ' ' + (a.sobrenome || '')).trim(); }

    function tempoAtras(ms) {
        if (!ms) { return '—'; }
        var dias = Math.floor((Date.now() - ms) / DIA);
        if (dias <= 0) { return 'hoje'; }
        if (dias === 1) { return 'ontem'; }
        if (dias < 30) { return 'há ' + dias + ' dias'; }
        return new Date(ms).toLocaleDateString('pt-BR');
    }

    // Junta tudo por aluno. Inclui quem tem progresso/perguntas mas ainda não completou o cadastro.
    function resumoAlunos() {
        var visiveis = aulas.filter(function (a) { return !a.oculta; });
        var mapa = {};
        function pegar(uid) {
            if (!mapa[uid]) { mapa[uid] = { uid: uid, nome: '', email: '', perguntas: [], vandinho: [], ultima: 0 }; }
            return mapa[uid];
        }
        Object.keys(alunos).forEach(function (uid) {
            var a = alunos[uid] || {}, r = pegar(uid);
            r.cadastro = a; r.nome = nomeCompleto(a); r.email = a.email || ''; r.ultima = Math.max(r.ultima, a.criadoEm || 0);
        });
        Object.keys(progressoGeral).forEach(function (uid) {
            var r = pegar(uid), feitas = progressoGeral[uid] || {};
            Object.keys(feitas).forEach(function (id) { r.ultima = Math.max(r.ultima, Number(feitas[id]) || 0); });
        });
        perguntas.forEach(function (p) {
            var r = pegar(p.uid);
            r.perguntas.push(p);
            r.ultima = Math.max(r.ultima, p.criadoEm || 0);
            if (!r.nome && p.nome) { r.nome = p.nome; }
            if (!r.email && p.email) { r.email = p.email; }
        });
        vandinho.forEach(function (c) {
            var r = pegar(c.uid);
            r.vandinho.push(c);
            r.ultima = Math.max(r.ultima, c.criadoEm || 0);
            if (!r.nome && c.nome) { r.nome = c.nome; }
            if (!r.email && c.email) { r.email = c.email; }
        });
        return Object.keys(mapa).map(function (uid) {
            var r = mapa[uid], feitas = progressoGeral[uid] || {};
            r.feitas = visiveis.filter(function (x) { return feitas[x.id]; }).length;
            r.total = visiveis.length;
            r.pct = r.total ? Math.round((r.feitas / r.total) * 100) : 0;
            r.pendentes = r.perguntas.filter(function (p) { return !p.resposta; }).length;
            r.status = !r.feitas ? 'nao-comecou' : (r.feitas >= r.total ? 'concluiu' : 'andamento');
            r.parado = !r.ultima || Date.now() - r.ultima > 15 * DIA;
            return r;
        });
    }

    function barra(pct) {
        var b = el('span', { classe: 'ac-barra', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) });
        var f = el('span', { classe: 'ac-barra-feito' + (pct >= 100 ? ' completo' : '') });
        f.style.width = pct + '%';
        b.appendChild(f);
        return b;
    }

    var ROTULO_STATUS = { 'nao-comecou': 'Não começou', andamento: 'Em andamento', concluiu: 'Concluiu' };

    function desenharAcompanhamento() {
        if (!$('#ac-lista')) { return; }
        var lista = resumoAlunos();
        var semana = Date.now() - 7 * DIA;

        // Resumo no topo
        var total = lista.length;
        var media = total ? Math.round(lista.reduce(function (s, r) { return s + r.pct; }, 0) / total) : 0;
        var concluiram = lista.filter(function (r) { return r.status === 'concluiu'; }).length;
        var ativos = lista.filter(function (r) { return r.ultima && r.ultima >= semana; }).length;
        var pendentes = perguntas.filter(function (p) { return !p.resposta; }).length;
        var vdSemana = vandinho.filter(function (c) { return (c.criadoEm || 0) >= semana; }).length;
        var cartoes = [
            { n: total, t: 'Alunos inscritos' },
            { n: media + '%', t: 'Progresso médio' },
            { n: concluiram, t: 'Concluíram o curso' },
            { n: ativos, t: 'Ativos nos últimos 7 dias' },
            { n: pendentes, t: 'Perguntas ao professor sem resposta', alerta: pendentes > 0, ir: function () { abrirAba('perguntas', 'card-perguntas'); } },
            { n: vandinho.length, t: 'Perguntas ao Vandinho (' + vdSemana + ' nesta semana)', ir: function () { abrirAba('acompanhamento', 'card-vandinho-recentes'); } }
        ];
        var resumo = $('#ac-resumo');
        resumo.textContent = '';
        cartoes.forEach(function (c) {
            var caixa = el(c.ir ? 'button' : 'div', { classe: 'ac-num' + (c.alerta ? ' alerta' : ''), type: c.ir ? 'button' : null }, [
                el('strong', { texto: String(c.n) }), el('span', { texto: c.t })
            ]);
            if (!c.ir) { caixa.removeAttribute('type'); } else { caixa.addEventListener('click', c.ir); }
            resumo.appendChild(caixa);
        });

        // Tabela
        var q = semAcento($('#ac-busca').value.trim());
        var filtro = $('#ac-filtro').value;
        var visiveis = lista.filter(function (r) {
            if (q && semAcento(r.nome + ' ' + r.email).indexOf(q) < 0) { return false; }
            if (filtro === 'parado') { return r.parado && r.status !== 'concluiu'; }
            return filtro === 'todos' || r.status === filtro;
        }).sort(function (a, b) { return (b.ultima || 0) - (a.ultima || 0); });

        var corpo = $('#ac-lista');
        corpo.textContent = '';
        $('#ac-vazio').hidden = visiveis.length > 0;
        visiveis.forEach(function (r) {
            var abrir = function () { abrirAluno(r.uid); };
            var tr = el('tr', { classe: 'ac-linha' + (alunoAberto === r.uid ? ' aberta' : '') }, [
                el('td', {}, [
                    el('div', { classe: 'ac-nome', texto: r.nome || '(sem nome)' }),
                    el('div', { classe: 'ac-email', texto: r.email || (r.cadastro ? '' : 'cadastro incompleto') })
                ]),
                el('td', {}, [
                    el('div', { classe: 'ac-prog' }, [barra(r.pct), el('span', { texto: r.feitas + '/' + r.total + ' · ' + r.pct + '%' })]),
                    el('span', { classe: 'ac-status ' + r.status, texto: ROTULO_STATUS[r.status] })
                ]),
                el('td', { classe: r.parado && r.status !== 'concluiu' ? 'ac-parado' : '', texto: tempoAtras(r.ultima) }),
                el('td', {}, [
                    document.createTextNode(String(r.perguntas.length)),
                    r.pendentes ? el('span', { classe: 'etiqueta ruim ac-pend', texto: r.pendentes + ' sem resposta' }) : null
                ]),
                el('td', { texto: String(r.vandinho.length) }),
                el('td', {}, [el('button', { classe: 'btn btn--sec', type: 'button', texto: 'Ver detalhes', onclick: abrir })])
            ]);
            corpo.appendChild(tr);
        });

        if (alunoAberto) { desenharAluno(lista.find(function (r) { return r.uid === alunoAberto; })); }
        desenharVandinhoRecentes();
    }

    function abrirAluno(uid) {
        alunoAberto = uid;
        desenharAcompanhamento();
        var card = $('#card-aluno-detalhe');
        if (!card.hidden) { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }

    function itemConversa(c, mostrarAluno) {
        var resposta = el('details', { classe: 'vd-resposta' }, [
            el('summary', { texto: 'Ver resposta do Vandinho' }),
            el('p', { texto: c.resposta || '(sem resposta)' })
        ]);
        var meta = [];
        if (mostrarAluno) { meta.push(c.nome || c.email || 'Aluno'); }
        if (c.aulaTitulo) { meta.push(c.aulaTitulo); }
        meta.push(dataHora(c.criadoEm));
        return el('div', { classe: 'vd-item' }, [
            el('p', { classe: 'meta', texto: meta.join(' · ') }),
            el('p', { classe: 'texto', texto: c.pergunta || '' }),
            resposta
        ]);
    }

    function desenharAluno(r) {
        var card = $('#card-aluno-detalhe');
        card.textContent = '';
        if (!r) { card.hidden = true; alunoAberto = null; return; }
        card.hidden = false;
        var cad = r.cadastro || {};
        var feitas = progressoGeral[r.uid] || {};
        var visiveis = aulas.filter(function (a) { return !a.oculta; });

        var info = [];
        if (r.email) { info.push(r.email); }
        if (cad.telefone) { info.push(cad.telefone); }
        if (cad.criadoEm) { info.push('inscrito em ' + new Date(cad.criadoEm).toLocaleDateString('pt-BR')); }
        info.push('última atividade: ' + tempoAtras(r.ultima));

        card.appendChild(el('div', { classe: 'ac-det-topo' }, [
            el('div', {}, [el('h2', { texto: r.nome || '(sem nome)' }), el('p', { classe: 'dica', texto: info.join(' · ') })]),
            cad.telefone ? el('a', { classe: 'btn btn--sec', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + String(cad.telefone).replace(/\D/g, '').replace(/^(?!55)(\d{10,11})$/, '55$1'), texto: 'WhatsApp' }) : null,
            r.email ? el('a', { classe: 'btn btn--sec', href: 'mailto:' + r.email, texto: 'E-mail' }) : null,
            el('button', { classe: 'btn btn--sec', type: 'button', texto: 'Fechar', onclick: function () { alunoAberto = null; desenharAcompanhamento(); } })
        ]));
        card.appendChild(el('div', { classe: 'ac-prog grande' }, [barra(r.pct), el('span', { texto: r.feitas + ' de ' + r.total + ' aulas concluídas (' + r.pct + '%)' })]));

        // Aulas
        var ul = el('ol', { classe: 'ac-aulas' });
        visiveis.forEach(function (a) {
            var quando = feitas[a.id];
            ul.appendChild(el('li', { classe: quando ? 'feita' : '' }, [
                el('span', { classe: 'ac-check', 'aria-hidden': 'true', texto: quando ? '✓' : '' }),
                el('span', { classe: 'ac-aula-titulo', texto: a.titulo }),
                el('span', { classe: 'ac-aula-data', texto: quando ? 'concluída em ' + dataHora(Number(quando)) : 'não concluída' })
            ]));
        });

        // Perguntas ao professor
        var caixaP = el('div', { classe: 'ac-coluna' });
        if (!r.perguntas.length) { caixaP.appendChild(el('p', { classe: 'vazio', texto: 'Nenhuma pergunta ao professor.' })); }
        r.perguntas.forEach(function (p) {
            caixaP.appendChild(el('div', { classe: 'pergunta' + (p.resposta ? ' respondida' : '') }, [
                el('p', { classe: 'meta', texto: (p.aulaTitulo || 'Aula') + ' · ' + dataHora(p.criadoEm) + (p.resposta ? ' · respondida' : ' · sem resposta') }),
                el('p', { classe: 'texto', texto: p.texto || '' }),
                p.resposta ? el('p', { classe: 'ac-resp', texto: 'Sua resposta: ' + p.resposta })
                    : el('button', { classe: 'btn', type: 'button', texto: 'Responder', onclick: function () { $('#so-pendentes').checked = true; desenharPerguntas(); abrirAba('perguntas', 'card-perguntas'); } })
            ]));
        });

        // Vandinho
        var caixaV = el('div', { classe: 'ac-coluna' });
        if (!r.vandinho.length) { caixaV.appendChild(el('p', { classe: 'vazio', texto: 'Nenhuma pergunta ao Vandinho.' })); }
        r.vandinho.forEach(function (c) { caixaV.appendChild(itemConversa(c, false)); });

        card.appendChild(el('div', { classe: 'ac-det-grade' }, [
            el('div', {}, [el('h3', { texto: 'Aulas' }), ul]),
            el('div', {}, [el('h3', { texto: 'Perguntas ao professor (' + r.perguntas.length + ')' }), caixaP]),
            el('div', {}, [el('h3', { texto: 'Perguntas ao Vandinho I.A (' + r.vandinho.length + ')' }), caixaV])
        ]));
    }

    function desenharVandinhoRecentes() {
        var caixa = $('#vd-recentes');
        if (!caixa) { return; }
        caixa.textContent = '';
        var q = semAcento($('#vd-busca').value.trim());
        var lista = vandinho.filter(function (c) {
            return !q || semAcento([c.pergunta, c.resposta, c.nome, c.email, c.aulaTitulo].join(' ')).indexOf(q) >= 0;
        }).slice(0, 60);
        if (!lista.length) {
            caixa.appendChild(el('p', { classe: 'vazio', texto: vandinho.length ? 'Nada encontrado.' : 'Nenhuma pergunta ao Vandinho ainda. Elas aparecem aqui a partir de agora.' }));
            return;
        }
        lista.forEach(function (c) {
            var item = itemConversa(c, true);
            item.appendChild(el('div', { classe: 'acoes' }, [
                el('button', { classe: 'btn btn--sec', type: 'button', texto: 'Ver aluno', onclick: function () { abrirAluno(c.uid); } }),
                el('button', { classe: 'btn btn--perigo', type: 'button', texto: 'Apagar', onclick: function () {
                    if (!confirm('Apagar este registro de conversa?')) { return; }
                    db.ref('vandinho/' + c.uid + '/' + c.id).remove().then(function () { avisar('Registro apagado.'); }).catch(falhou);
                } })
            ]));
            caixa.appendChild(item);
        });
    }

    // =====================================================================
    // INFORMAÇÕES DO SITE
    // =====================================================================
    function iniciarSite() {
        var caixa = $('#campos-site');
        CAMPOS_SITE.forEach(function (grupo) {
            var grade = el('div', { classe: 'grade-campos' });
            grupo.campos.forEach(function (c) {
                var id = 'site-' + c.chave.replace('/', '-');
                var campo = c.tipo === 'textarea'
                    ? el('textarea', { id: id, 'data-chave': c.chave, rows: '3', placeholder: c.padrao, maxlength: '2000' })
                    : el('input', { id: id, type: 'text', 'data-chave': c.chave, placeholder: c.padrao, maxlength: '2000' });
                grade.appendChild(el('div', { classe: c.largo ? 'largo' : '' }, [
                    el('label', { for: id, texto: c.rotulo }),
                    campo,
                    c.dica ? el('p', { classe: 'dica', texto: c.dica }) : null
                ]));
            });
            caixa.appendChild(el('div', { classe: 'cartao' }, [el('h2', { texto: grupo.titulo }), grade]));
        });
        caixa.insertBefore(el('p', { classe: 'dica', style: 'margin-bottom:16px',
            texto: 'Campos vazios mantêm o texto que já está no site (o exemplo em cinza). Preencha só o que quiser mudar.' }), caixa.firstChild);

        db.ref('site').once('value').then(function (snap) {
            var dados = snap.val() || {};
            caixa.querySelectorAll('[data-chave]').forEach(function (campo) {
                var partes = campo.dataset.chave.split('/');
                var v = dados[partes[0]] && dados[partes[0]][partes[1]];
                campo.value = typeof v === 'string' ? v : '';
            });
        }).catch(falhou);

        $('#form-site').addEventListener('submit', function (e) {
            e.preventDefault();
            var upd = {};
            var invalido = null;
            caixa.querySelectorAll('[data-chave]').forEach(function (campo) {
                var v = campo.value.trim();
                var chave = campo.dataset.chave;
                var ehLink = /Url$|link|video|^redes\//i.test(chave.split('/')[1]) || chave.indexOf('redes/') === 0;
                if (v && ehLink && !/^https:\/\//i.test(v)) { invalido = invalido || campo; }
                upd[chave] = v || null; // vazio apaga e volta ao texto original
            });
            if (invalido) {
                invalido.focus();
                avisar('Os links precisam começar com https://', true);
                return;
            }
            db.ref('site').update(upd)
                .then(function () { avisar('Informações salvas. Já aparecem no site.'); })
                .catch(falhou);
        });
    }
    // ---------- Módulos (certificados por módulo) ----------
    // /modulos/{id} = { nome, ordem, criadoEm, aulas: { aulaId: true } }
    var modulos = [];
    var editandoModulo = false;

    function iniciarModulos() {
        db.ref('modulos').on('value', function (snap) {
            var novos = [];
            snap.forEach(function (f) {
                var v = f.val() || {};
                novos.push({ id: f.key, nome: v.nome || '', ordem: Number(v.ordem) || 0, aulas: v.aulas || {} });
            });
            novos.sort(function (a, b) { return a.ordem - b.ordem; });
            modulos = novos;
            desenharModulos();
        }, falhou);

        $('#form-modulo').addEventListener('submit', function (e) {
            e.preventDefault();
            var nome = $('#modulo-nome').value.trim();
            if (!nome) { return; }
            var ordem = modulos.reduce(function (m, x) { return Math.max(m, x.ordem); }, -1) + 1;
            db.ref('modulos').push({ nome: nome, ordem: ordem, criadoEm: firebase.database.ServerValue.TIMESTAMP })
                .then(function () { $('#modulo-nome').value = ''; avisar('Módulo criado. Agora marque as aulas dele.'); })
                .catch(falhou);
        });
    }

    function desenharModulos() {
        var caixa = $('#lista-modulos');
        if (!caixa || editandoModulo) { return; }
        caixa.textContent = '';
        $('#modulos-vazio').hidden = modulos.length > 0;

        // Em qual módulo cada aula já está (para mostrar ao lado)
        var dono = {};
        modulos.forEach(function (m) { Object.keys(m.aulas).forEach(function (id) { (dono[id] = dono[id] || []).push(m.nome); }); });

        modulos.forEach(function (m, i) {
            var noModulo = aulas.filter(function (a) { return m.aulas[a.id] && !a.oculta; });
            var seg = noModulo.reduce(function (t, a) { return t + a.duracao; }, 0);
            var resumo = el('span', { classe: 'modulo-resumo', texto: noModulo.length + ' aula(s) · ' + textoCarga(seg) });

            var nome = el('input', { type: 'text', value: m.nome, maxlength: '150', 'aria-label': 'Nome do módulo' });
            nome.addEventListener('focus', function () { editandoModulo = true; });
            nome.addEventListener('keydown', function (e) { if (e.key === 'Enter') { nome.blur(); } });
            nome.addEventListener('blur', function () {
                editandoModulo = false;
                var v = nome.value.trim();
                if (!v) { nome.value = m.nome; return; }
                if (v !== m.nome) { db.ref('modulos/' + m.id + '/nome').set(v).then(function () { avisar('Nome do módulo salvo.'); }).catch(falhou); }
            });

            function trocarOrdem(delta) {
                var outro = modulos[i + delta];
                if (!outro) { return; }
                var upd = {};
                upd[m.id + '/ordem'] = outro.ordem;
                upd[outro.id + '/ordem'] = m.ordem === outro.ordem ? m.ordem + delta : m.ordem;
                db.ref('modulos').update(upd).catch(falhou);
            }

            var grade = el('div', { classe: 'modulo-aulas' });
            aulas.forEach(function (a) {
                var marcado = !!m.aulas[a.id];
                var cx = el('input', { type: 'checkbox' });
                cx.checked = marcado;
                cx.addEventListener('change', function () {
                    db.ref('modulos/' + m.id + '/aulas/' + a.id).set(cx.checked ? true : null).catch(falhou);
                });
                var outros = (dono[a.id] || []).filter(function (n) { return n !== m.nome; });
                var rotulo = el('label', { classe: marcado ? 'marcada' : (outros.length ? 'outro' : '') }, [
                    cx,
                    el('span', { texto: a.titulo + (a.oculta ? ' (escondida)' : '') }, [
                        outros.length ? el('small', { texto: ' · em: ' + outros.join(', ') }) : null
                    ])
                ]);
                grade.appendChild(rotulo);
            });
            if (!aulas.length) { grade.appendChild(el('p', { classe: 'dica', texto: 'Cadastre as aulas primeiro na aba Vídeo aulas.' })); }

            caixa.appendChild(el('div', { classe: 'cartao' }, [
                el('div', { classe: 'modulo-topo' }, [
                    nome,
                    resumo,
                    el('button', { classe: 'icone', type: 'button', title: 'Subir', 'aria-label': 'Subir módulo', texto: '↑', onclick: function () { trocarOrdem(-1); } }),
                    el('button', { classe: 'icone', type: 'button', title: 'Descer', 'aria-label': 'Descer módulo', texto: '↓', onclick: function () { trocarOrdem(1); } }),
                    el('button', { classe: 'icone icone--perigo', type: 'button', title: 'Excluir módulo', 'aria-label': 'Excluir módulo', texto: '🗑',
                        onclick: function () {
                            if (!confirm('Excluir o módulo "' + m.nome + '"? Os certificados já emitidos continuam válidos.')) { return; }
                            db.ref('modulos/' + m.id).remove().then(function () { avisar('Módulo excluído.'); }).catch(falhou);
                        } })
                ]),
                grade
            ]));
        });
    }
    // ---------- Certificado: assinatura e dados do emissor ----------
    // /certificadoConfig = { assinatura (PNG em data URL), instrutor, cargo, emissor, documento }
    // Leitura pública: a página do certificado lê na hora, então vale para todos os certificados.
    function iniciarCertificado() {
        var canvas = $('#assinatura-canvas');
        if (!canvas) { return; }
        var ctx = canvas.getContext('2d');
        var desenhando = false, ultimo = null, alterada = false;
        var atual = {};

        function ponto(e) {
            var r = canvas.getBoundingClientRect();
            return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
        }
        canvas.addEventListener('pointerdown', function (e) {
            desenhando = true; alterada = true; ultimo = ponto(e);
            canvas.setPointerCapture(e.pointerId);
            ctx.beginPath(); ctx.arc(ultimo.x, ultimo.y, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#14213d'; ctx.fill();
        });
        canvas.addEventListener('pointermove', function (e) {
            if (!desenhando) { return; }
            var p = ponto(e);
            ctx.strokeStyle = '#14213d';
            ctx.lineWidth = 4.5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(ultimo.x, ultimo.y);
            ctx.quadraticCurveTo(ultimo.x, ultimo.y, (ultimo.x + p.x) / 2, (ultimo.y + p.y) / 2);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            ultimo = p;
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
            canvas.addEventListener(ev, function () { desenhando = false; });
        });

        function limpar() { ctx.clearRect(0, 0, canvas.width, canvas.height); alterada = false; }
        $('#assinatura-limpar').addEventListener('click', limpar);

        $('#assinatura-arquivo').addEventListener('change', function () {
            var arq = this.files && this.files[0];
            this.value = '';
            if (!arq) { return; }
            var leitor = new FileReader();
            leitor.onload = function () {
                var img = new Image();
                img.onload = function () {
                    limpar();
                    var esc = Math.min(canvas.width * 0.9 / img.width, canvas.height * 0.85 / img.height);
                    var w = img.width * esc, h = img.height * esc;
                    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
                    if ($('#assinatura-fundo').checked) {
                        var dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        var d = dados.data;
                        for (var i = 0; i < d.length; i += 4) {
                            var claro = (d[i] + d[i + 1] + d[i + 2]) / 3;
                            if (claro > 200) { d[i + 3] = 0; } else if (claro > 150) { d[i + 3] = Math.round(d[i + 3] * (200 - claro) / 50); }
                        }
                        ctx.putImageData(dados, 0, 0);
                    }
                    alterada = true;
                };
                img.src = leitor.result;
            };
            leitor.readAsDataURL(arq);
        });

        // Recorta só a parte desenhada e reduz para no máximo 600 px de largura
        function exportar() {
            var d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            var x0 = canvas.width, y0 = canvas.height, x1 = -1, y1 = -1;
            for (var y = 0; y < canvas.height; y++) {
                for (var x = 0; x < canvas.width; x++) {
                    if (d[(y * canvas.width + x) * 4 + 3] > 20) {
                        if (x < x0) { x0 = x; } if (x > x1) { x1 = x; }
                        if (y < y0) { y0 = y; } if (y > y1) { y1 = y; }
                    }
                }
            }
            if (x1 < 0) { return null; }
            var m = 8;
            x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
            x1 = Math.min(canvas.width - 1, x1 + m); y1 = Math.min(canvas.height - 1, y1 + m);
            var w = x1 - x0 + 1, h = y1 - y0 + 1;
            var esc = Math.min(1, 600 / w);
            var saida = document.createElement('canvas');
            saida.width = Math.round(w * esc);
            saida.height = Math.round(h * esc);
            saida.getContext('2d').drawImage(canvas, x0, y0, w, h, 0, 0, saida.width, saida.height);
            return saida.toDataURL('image/png');
        }

        function mostrarAtual() {
            $('#assinatura-salva').hidden = !atual.assinatura;
            if (atual.assinatura) { $('#assinatura-atual').src = atual.assinatura; }
        }

        db.ref('certificadoConfig').on('value', function (snap) {
            atual = snap.val() || {};
            $('#cert-instrutor').value = atual.instrutor || '';
            $('#cert-cargo').value = atual.cargo || '';
            $('#cert-emissor').value = atual.emissor || '';
            $('#cert-documento').value = atual.documento || '';
            mostrarAtual();
        }, falhou);

        $('#form-certificado').addEventListener('submit', function (e) {
            e.preventDefault();
            var upd = {
                instrutor: $('#cert-instrutor').value.trim() || null,
                cargo: $('#cert-cargo').value.trim() || null,
                emissor: $('#cert-emissor').value.trim() || null,
                documento: $('#cert-documento').value.trim() || null,
                atualizadoEm: firebase.database.ServerValue.TIMESTAMP
            };
            if (alterada) {
                var png = exportar();
                if (png && png.length > 200000) { avisar('A assinatura ficou grande demais. Desenhe menor ou use uma imagem mais simples.', true); return; }
                upd.assinatura = png;
            }
            db.ref('certificadoConfig').update(upd)
                .then(function () { limpar(); avisar('Salvo! Todos os certificados já usam esta assinatura.'); })
                .catch(falhou);
        });

        $('#assinatura-remover').addEventListener('click', function () {
            if (!confirm('Remover a assinatura de todos os certificados?')) { return; }
            db.ref('certificadoConfig/assinatura').remove().then(function () { avisar('Assinatura removida.'); }).catch(falhou);
        });
    }
})();
