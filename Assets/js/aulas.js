/*
 * aulas.js
 * Área do aluno (mentoria.html):
 *  - carrega as vídeo aulas do Realtime Database (/aulas), na ordem do painel;
 *  - lista com círculo de concluída, duração e busca; título e ações abaixo do vídeo;
 *  - "Marcar como concluída" (ou clique no círculo), salvo em /progresso/{uid}/{aulaId};
 *  - barra de progresso; ao concluir um módulo (ou o curso todo) gera o certificado
 *    sozinho (certificados-comum.js) e mostra o atalho "Certificados".
 * Quem não está logado vai para o login.
 * Se o banco ainda não tiver aulas, a lista que já está no HTML continua valendo
 * (nesse caso o controle de conclusão fica escondido).
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var lista = document.querySelector('.video-list ul');
    var player = document.querySelector('.player');
    if (!lista || !player || !window.firebase) { return; }

    // Troca o vídeo no player próprio (player-aula.js); sem ele, usa um iframe simples
    function trocarVideo(url) {
        if (window.PlayerAula) { window.PlayerAula.carregar(url); return; }
        var f = player.querySelector('iframe');
        if (!f) { f = document.createElement('iframe'); f.title = 'Vídeo da aula'; f.allowFullscreen = true; player.appendChild(f); }
        f.src = url;
    }

    var barra = $('barra-progresso');
    var btnConcluir = $('btn-concluir');
    var btnAnterior = $('btn-anterior');
    var btnProxima = $('btn-proxima');
    var textoProgresso = $('texto-progresso');
    var preenchimento = $('progresso-preenchimento');
    var btnCertificado = $('btn-certificado');
    var busca = $('busca-aula');

    var aulas = [];       // [{id, titulo, url, duracao}]
    var concluidas = {};  // {aulaId: timestamp}
    var atual = null;     // id da aula aberta (ou índice "r0", "r1"... na lista reserva)
    var refProgresso = null;
    var uidAtual = null;
    var temCertificado = false;
    var timerSinc = null;
    var videoAtual = null;

    function duracaoTexto(seg) {
        seg = Math.round(Number(seg) || 0);
        if (!seg) { return ''; }
        var h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
        var dd = function (n) { return String(n).padStart(2, '0'); };
        return (h ? h + ':' + dd(m) : m) + ':' + dd(s);
    }

    function itens() { return Array.prototype.slice.call(lista.querySelectorAll('li')); }

    function tituloDo(li) {
        var t = li.querySelector('.titulo-aula');
        return (t ? t.textContent : li.textContent).trim();
    }

    // ---------- Seleção da aula ----------
    function selecionar(li, rolar) {
        if (!li) { return; }
        itens().forEach(function (item) {
            item.classList.remove('selected');
            var a = item.querySelector('.assistindo');
            if (a) { a.remove(); }
        });
        li.classList.add('selected');
        if (videoAtual !== li.dataset.video) { videoAtual = li.dataset.video; trocarVideo(videoAtual); }
        atual = li.dataset.id;
        var texto = li.querySelector('.texto-aula');
        if (texto) {
            var tag = document.createElement('span');
            tag.className = 'assistindo';
            tag.textContent = 'Assistindo';
            texto.insertBefore(tag, texto.firstChild);
        }
        if (rolar) { li.scrollIntoView({ block: 'nearest' }); }
        atualizarInfo();
        atualizarBarra();
        // Avisa os comentários e perguntas (interacoes.js) qual aula está aberta
        var aula = aulas.find(function (x) { return x.id === atual; });
        if (aula) {
            document.dispatchEvent(new CustomEvent('aula-selecionada', { detail: { id: aula.id, titulo: aula.titulo } }));
        }
    }

    function atualizarInfo() {
        var todos = itens();
        var li = lista.querySelector('li.selected');
        var i = todos.indexOf(li);
        $('aula-titulo').textContent = li ? tituloDo(li) : '';
        var partes = [];
        if (i >= 0) { partes.push('Aula ' + (i + 1) + ' de ' + todos.length); }
        var aula = aulas.find(function (x) { return x.id === atual; });
        if (aula && aula.duracao) { partes.push(duracaoTexto(aula.duracao)); }
        if (aula && concluidas[aula.id]) { partes.push('✓ Concluída'); }
        partes.push('Prof. Felipe Rodrigues');
        $('aula-meta').textContent = partes.join(' · ');
        btnAnterior.disabled = i <= 0;
        btnProxima.disabled = i < 0 || i >= todos.length - 1;
        document.title = (li ? tituloDo(li) + ' | ' : '') + 'Mentoria de Informática';
    }

    // Clique em qualquer aula (funciona também para itens criados depois)
    lista.addEventListener('click', function (e) {
        var marca = e.target.closest('.marca');
        var li = e.target.closest('li');
        if (!li) { return; }
        if (marca) { e.stopPropagation(); alternarConclusao(li.dataset.id, false); return; }
        if (li.dataset.video) { selecionar(li); }
    });

    btnAnterior.addEventListener('click', function () {
        var li = lista.querySelector('li.selected');
        selecionar(li && li.previousElementSibling, true);
    });
    btnProxima.addEventListener('click', function () {
        var li = lista.querySelector('li.selected');
        selecionar(li && li.nextElementSibling, true);
    });

    // Busca
    if (busca) {
        busca.addEventListener('input', function () {
            var termo = busca.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
            var visiveis = 0;
            itens().forEach(function (li) {
                var t = tituloDo(li).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
                var ok = !termo || t.indexOf(termo) >= 0;
                li.hidden = !ok;
                if (ok) { visiveis++; }
            });
            $('sem-resultado').hidden = visiveis > 0;
        });
    }

    // Lista reserva (antes de carregar o banco): dá um id a cada item e abre a primeira
    itens().forEach(function (li, i) { li.dataset.id = 'r' + i; });
    selecionar(lista.querySelector('li'));

    // ---------- Lista vinda do banco ----------
    function desenhar() {
        var idAnterior = atual;
        lista.textContent = '';
        aulas.forEach(function (aula) {
            var feita = !!concluidas[aula.id];
            var li = document.createElement('li');
            li.dataset.video = window.SiteDados.converterVideo(aula.url);
            li.dataset.id = aula.id;
            if (feita) { li.classList.add('concluida'); }

            var marca = document.createElement('button');
            marca.type = 'button';
            marca.className = 'marca';
            marca.textContent = feita ? '✓' : '';
            marca.title = feita ? 'Concluída (clique para desmarcar)' : 'Marcar como concluída';
            marca.setAttribute('aria-label', marca.title + ': ' + aula.titulo);

            var texto = document.createElement('span');
            texto.className = 'texto-aula';
            var titulo = document.createElement('span');
            titulo.className = 'titulo-aula';
            titulo.textContent = aula.titulo;
            titulo.title = aula.titulo;
            texto.appendChild(titulo);
            if (aula.duracao) {
                var dur = document.createElement('span');
                dur.className = 'duracao-aula';
                dur.textContent = duracaoTexto(aula.duracao);
                texto.appendChild(dur);
            }
            li.appendChild(marca);
            li.appendChild(texto);
            lista.appendChild(li);
        });
        if (busca && busca.value) { busca.dispatchEvent(new Event('input')); }
        var escolhida = (idAnterior && lista.querySelector('li[data-id="' + idAnterior + '"]')) ||
            lista.querySelector('li:not(.concluida)') || lista.querySelector('li');
        if (escolhida) {
            var mesma = escolhida.dataset.id === idAnterior;
            selecionar(escolhida, !mesma);
        }
    }

    function atualizarBarra() {
        if (!barra || !aulas.length) { return; }
        barra.hidden = false;
        var total = aulas.length;
        var feitas = aulas.filter(function (a) { return concluidas[a.id]; }).length;
        var pct = Math.round((feitas / total) * 100);
        textoProgresso.textContent = feitas + ' de ' + total + ' aulas concluídas (' + pct + '%)';
        preenchimento.style.width = pct + '%';
        var ok = !!(atual && concluidas[atual]);
        btnConcluir.textContent = ok ? '✓ Concluída' : 'Marcar como concluída';
        btnConcluir.title = ok ? 'Clique para desmarcar' : '';
        btnConcluir.classList.toggle('feito', ok);
        btnCertificado.hidden = !(temCertificado || feitas === total);
    }

    // Confere se algum módulo (ou o curso) foi concluído e gera o certificado
    function sincronizarCertificados() {
        if (!window.Certificados || !uidAtual) { return; }
        clearTimeout(timerSinc);
        timerSinc = setTimeout(function () {
            window.Certificados.sincronizar(firebase.database(), uidAtual).then(function (r) {
                temCertificado = r.itens.some(function (it) { return it.codigo; });
                atualizarBarra();
                var aviso = $('aviso-certificado');
                if (!aviso) { return; }
                if (r.novos.length) {
                    aviso.textContent = '🎓 Parabéns! Novo certificado disponível: ' +
                        r.novos.map(function (it) { return it.titulo; }).join(', ') + '. Clique para ver e baixar.';
                    aviso.href = './certificados';
                    aviso.hidden = false;
                } else if (r.faltaCadastro) {
                    aviso.textContent = '🎓 Você já tem certificado para liberar! Complete seu cadastro (nome, sobrenome e CPF) para gerá-lo.';
                    aviso.href = './perfil';
                    aviso.hidden = false;
                }
            }).catch(function (erro) { console.warn('Certificados:', erro && erro.message); });
        }, 600);
    }

    // Marca/desmarca uma aula. avancar = abrir a próxima pendente depois de concluir.
    function alternarConclusao(id, avancar) {
        if (!id || !refProgresso || !aulas.some(function (a) { return a.id === id; })) { return; }
        btnConcluir.disabled = true;
        var ref = refProgresso.child(id);
        var marcando = !concluidas[id]; // calcular antes: o banco atualiza a lista na hora
        var acao = marcando ? ref.set(firebase.database.ServerValue.TIMESTAMP) : ref.remove();
        acao.then(function () {
            if (marcando && avancar) {
                var i = aulas.findIndex(function (a) { return a.id === id; });
                var proxima = aulas.slice(i + 1).find(function (a) { return !concluidas[a.id]; });
                var li = proxima && lista.querySelector('li[data-id="' + proxima.id + '"]');
                if (li) { selecionar(li, true); }
            }
        }).catch(function (erro) {
            alert('Não foi possível salvar. Tente de novo.');
            console.warn(erro && erro.message);
        }).then(function () { btnConcluir.disabled = false; });
    }

    btnConcluir.addEventListener('click', function () {
        if (!aulas.length) {
            // As aulas ainda não estão no banco (painel > Vídeo aulas > Importar), então não há onde salvar
            var aviso = $('aviso-aula');
            aviso.textContent = refProgresso === null && uidAtual
                ? 'Ainda não dá para marcar esta aula: as aulas estão sendo atualizadas pelo professor. Tente de novo mais tarde.'
                : 'Carregando suas aulas... tente de novo em alguns segundos.';
            aviso.hidden = false;
            return;
        }
        $('aviso-aula').hidden = true;
        alternarConclusao(atual, true);
    });

    // ---------- Abas: comentários / perguntas ----------
    document.querySelectorAll('.aba-interacao').forEach(function (aba) {
        aba.addEventListener('click', function () {
            document.querySelectorAll('.aba-interacao').forEach(function (a) {
                var ativa = a === aba;
                a.setAttribute('aria-selected', ativa ? 'true' : 'false');
                $(a.dataset.painel).hidden = !ativa;
            });
        });
    });

    // ---------- Mostrar / ocultar comentários (a escolha fica salva) ----------
    var alternar = $('alternar-comentarios');
    if (alternar) {
        var aplicarComentarios = function (aberto) {
            $('conteudo-interacoes').hidden = !aberto;
            alternar.setAttribute('aria-expanded', aberto ? 'true' : 'false');
            alternar.querySelector('.texto').textContent = aberto ? 'Ocultar comentários' : 'Mostrar comentários';
            alternar.classList.toggle('fechado', !aberto);
        };
        var salvo = null;
        try { salvo = localStorage.getItem('comentarios-abertos'); } catch (e) {}
        aplicarComentarios(salvo !== 'nao');
        alternar.addEventListener('click', function () {
            var aberto = $('conteudo-interacoes').hidden;
            aplicarComentarios(aberto);
            try { localStorage.setItem('comentarios-abertos', aberto ? 'sim' : 'nao'); } catch (e) {}
        });
    }

    firebase.auth().onAuthStateChanged(function (usuario) {
        if (!usuario) {
            window.location.href = './login';
            return;
        }
        uidAtual = usuario.uid;
        var db = firebase.database();
        db.ref('aulas').orderByChild('ordem').once('value')
            .then(function (snap) {
                var novas = [];
                snap.forEach(function (filho) {
                    var a = filho.val();
                    if (a && !a.oculta && a.url && a.titulo) {
                        novas.push({ id: filho.key, titulo: a.titulo, url: a.url, duracao: Number(a.duracao) || 0 });
                    }
                });
                if (!novas.length) { return; }
                aulas = novas;
                atual = null;
                refProgresso = db.ref('progresso/' + usuario.uid);
                refProgresso.on('value', function (s) {
                    concluidas = s.val() || {};
                    desenhar();
                    sincronizarCertificados();
                }, function () { desenhar(); });
            })
            .catch(function (erro) {
                console.warn('Não foi possível carregar as aulas do banco:', erro && erro.message);
            });
    });
})();
