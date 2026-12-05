/*
 * admin-painel.js
 * Painel do administrador: login (Firebase Auth), vídeo aulas (adicionar, editar,
 * ocultar, excluir, reordenar arrastando) e informações do site, tudo salvo no
 * Firebase Realtime Database.
 *
 * Estrutura no banco:
 *   /admins/{uid} = true                         -> quem pode editar
 *   /aulas/{id}   = { titulo, url, ordem, oculta }
 *   /site/{secao}/{campo} = "texto"              -> lido pelas páginas públicas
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
            { chave: 'mentoria/materialUrl', rotulo: 'Link do material do curso', padrao: 'https://drive.google.com/drive/folders/...' },
            { chave: 'mentoria/iaUrl', rotulo: 'Link do Vandinho I.A', padrao: 'https://aistudio.instagram.com/ai/950361277257786' }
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
            ? 'Sem permissão para salvar. Confira as regras do banco e o nó /admins.'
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
        auth.signInWithEmailAndPassword($('#email').value.trim(), $('#senha').value)
            .catch(function () { erro.textContent = 'E-mail ou senha incorretos.'; });
    });

    $('#esqueci-senha').addEventListener('click', function (e) {
        e.preventDefault();
        var email = $('#email').value.trim();
        if (!email) { $('#erro-login').textContent = 'Digite seu e-mail no campo acima primeiro.'; return; }
        auth.sendPasswordResetEmail(email)
            .then(function () { $('#erro-login').textContent = 'Enviamos um link de redefinição para ' + email + '.'; })
            .catch(function () { $('#erro-login').textContent = 'Não foi possível enviar o e-mail de redefinição.'; });
    });

    document.querySelectorAll('[data-sair]').forEach(function (b) {
        b.addEventListener('click', function () { auth.signOut(); });
    });

    $('#copiar-uid').addEventListener('click', function () {
        navigator.clipboard.writeText($('#uid-sem-permissao').textContent).then(function () { avisar('Código copiado.'); });
    });

    var painelIniciado = false;
    auth.onAuthStateChanged(function (usuario) {
        if (!usuario) { mostrarTela('tela-login'); return; }
        mostrarTela('tela-carregando');
        db.ref('admins/' + usuario.uid).once('value')
            .then(function (snap) { return snap.val() === true; })
            .catch(function () { return false; })
            .then(function (ehAdmin) {
                if (!ehAdmin) {
                    $('#email-sem-permissao').textContent = usuario.email;
                    $('#uid-sem-permissao').textContent = usuario.uid;
                    mostrarTela('tela-sem-permissao');
                    return;
                }
                $('#email-usuario').textContent = usuario.email;
                mostrarTela('tela-painel');
                if (!painelIniciado) { painelIniciado = true; iniciarPainel(); }
            });
    });

    // ---------- Abas ----------
    document.querySelectorAll('.aba').forEach(function (aba) {
        aba.addEventListener('click', function () {
            document.querySelectorAll('.aba').forEach(function (a) {
                var ativa = a === aba;
                a.setAttribute('aria-selected', ativa ? 'true' : 'false');
                document.getElementById('aba-' + a.dataset.aba).hidden = !ativa;
            });
        });
    });

    function iniciarPainel() {
        iniciarAulas();
        iniciarSite();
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
                novas.push({ id: f.key, titulo: v.titulo || '', url: v.url || '', ordem: Number(v.ordem) || 0, oculta: !!v.oculta });
            });
            novas.sort(function (a, b) { return a.ordem - b.ordem; });
            aulas = novas;
            if (editando) { redesenharDepois = true; } else { desenharAulas(); }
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
        $('#lista-vazia').hidden = aulas.length > 0;
        $('#importar').hidden = aulas.length > 0;

        aulas.forEach(function (aula, i) {
            var thumb = SD.miniatura(aula.url);
            var inputTitulo = el('input', { type: 'text', value: aula.titulo, maxlength: '200', 'aria-label': 'Título da aula' });
            var inputLink = el('input', { type: 'text', value: aula.url, classe: 'link', 'aria-label': 'Link do vídeo' });

            [inputTitulo, inputLink].forEach(function (inp) {
                inp.addEventListener('focus', function () { editando = true; });
                inp.addEventListener('blur', function () {
                    editando = false;
                    salvarCampos(aula, inputTitulo, inputLink);
                    if (redesenharDepois) { redesenharDepois = false; setTimeout(desenharAulas, 0); }
                });
                inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { inp.blur(); } });
            });

            var li = el('li', { classe: 'aula' + (aula.oculta ? ' oculta' : ''), 'data-id': aula.id }, [
                el('span', { classe: 'alca', title: 'Arraste para mudar a ordem', texto: '⠿' }),
                el('span', { classe: 'numero', texto: String(i + 1) }),
                thumb ? el('img', { classe: 'miniatura', src: thumb, alt: '', loading: 'lazy' })
                      : el('span', { classe: 'miniatura', texto: 'vídeo' }),
                el('div', { classe: 'campos' }, [inputTitulo, inputLink]),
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

    function salvarCampos(aula, inputTitulo, inputLink) {
        var titulo = inputTitulo.value.trim();
        var url = inputLink.value.trim();
        if (titulo === aula.titulo && url === aula.url) { return; }
        if (!titulo) { avisar('O título não pode ficar vazio.', true); inputTitulo.value = aula.titulo; return; }
        var convertido = SD.converterVideo(url);
        if (!convertido) { avisar('Link de vídeo inválido. Use um link que começa com https://', true); inputLink.value = aula.url; return; }
        db.ref('aulas/' + aula.id).update({ titulo: titulo, url: convertido })
            .then(function () { avisar('Aula atualizada.'); })
            .catch(falhou);
    }

    // Adiciona aulas no fim da lista
    function adicionar(itens) {
        var base = aulas.length ? aulas[aulas.length - 1].ordem + 1 : 0;
        var upd = {};
        itens.forEach(function (item, i) {
            var id = db.ref('aulas').push().key;
            upd[id] = { titulo: item.titulo, url: item.url, ordem: base + i, oculta: false };
        });
        return db.ref('aulas').update(upd);
    }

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
        var titulo = $('#aula-titulo').value.trim();
        var url = SD.converterVideo(inputLinkNovo.value);
        if (!url) { avisar('Link de vídeo inválido.', true); return; }
        var botao = this.querySelector('button');
        botao.disabled = true;
        adicionar([{ titulo: titulo, url: url }])
            .then(function () {
                avisar('Aula adicionada no fim da lista.');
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
})();
