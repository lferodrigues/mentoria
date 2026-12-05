/*
 * aulas.js
 * Área do aluno (mentoria.html):
 *  - carrega as vídeo aulas do Realtime Database (/aulas), na ordem do painel;
 *  - botão "Marcar como concluída", salvo em /progresso/{uid}/{aulaId};
 *  - barra de progresso;
 *  - ao concluir um módulo (ou o curso todo) gera o certificado sozinho
 *    (certificados-comum.js) e mostra o atalho "Meus certificados".
 * Quem não está logado vai para o login.
 * Se o banco ainda não tiver aulas, a lista que já está no HTML continua valendo
 * (nesse caso o controle de conclusão fica escondido).
 */
(function () {
    'use strict';

    var lista = document.querySelector('.video-list ul');
    var player = document.querySelector('.player iframe');
    if (!lista || !player || !window.firebase) { return; }

    var barra = document.getElementById('barra-progresso');
    var btnConcluir = document.getElementById('btn-concluir');
    var textoProgresso = document.getElementById('texto-progresso');
    var preenchimento = document.getElementById('progresso-preenchimento');
    var btnCertificado = document.getElementById('btn-certificado');

    var aulas = [];       // [{id, titulo, url}]
    var concluidas = {};  // {aulaId: timestamp}
    var atual = null;     // id da aula aberta
    var refProgresso = null;
    var uidAtual = null;
    var temCertificado = false;
    var timerSinc = null;

    function selecionar(li) {
        lista.querySelectorAll('li').forEach(function (item) { item.classList.remove('selected'); });
        li.classList.add('selected');
        player.src = li.dataset.video;
        atual = li.dataset.id || null;
        atualizarBarra();
        // Avisa os comentários e perguntas (interacoes.js) qual aula está aberta
        if (atual) {
            var aula = aulas.find(function (x) { return x.id === atual; });
            document.dispatchEvent(new CustomEvent('aula-selecionada', { detail: { id: atual, titulo: aula ? aula.titulo : '' } }));
        }
    }

    // Clique em qualquer aula (funciona também para itens criados depois)
    lista.addEventListener('click', function (e) {
        var li = e.target.closest('li');
        if (li && li.dataset.video) { selecionar(li); }
    });

    function desenhar() {
        var idAnterior = atual;
        lista.textContent = '';
        aulas.forEach(function (aula) {
            var li = document.createElement('li');
            li.dataset.video = window.SiteDados.converterVideo(aula.url);
            li.dataset.id = aula.id;
            if (concluidas[aula.id]) { li.classList.add('concluida'); }
            var marca = document.createElement('span');
            marca.className = 'marca-concluida';
            marca.setAttribute('aria-hidden', 'true');
            marca.textContent = concluidas[aula.id] ? '✓' : '';
            li.appendChild(marca);
            li.appendChild(document.createTextNode(aula.titulo));
            if (concluidas[aula.id]) { li.title = 'Aula concluída'; }
            lista.appendChild(li);
        });
        var escolhida = (idAnterior && lista.querySelector('li[data-id="' + idAnterior + '"]')) || lista.querySelector('li');
        if (escolhida) {
            if (escolhida.dataset.id === idAnterior) {
                escolhida.classList.add('selected');
                atualizarBarra();
            } else {
                selecionar(escolhida);
            }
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
        btnConcluir.textContent = ok ? '✓ Aula concluída (desmarcar)' : 'Marcar aula como concluída';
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
                var aviso = document.getElementById('aviso-certificado');
                if (!aviso) { return; }
                if (r.novos.length) {
                    aviso.textContent = '🎓 Parabéns! Novo certificado disponível: ' +
                        r.novos.map(function (it) { return it.titulo; }).join(', ') + '. Clique para ver e baixar.';
                    aviso.hidden = false;
                } else if (r.faltaCadastro) {
                    aviso.textContent = '🎓 Você já tem certificado para liberar! Complete seu cadastro (nome, sobrenome e CPF) para gerá-lo.';
                    aviso.href = './perfil';
                    aviso.hidden = false;
                }
            }).catch(function (erro) { console.warn('Certificados:', erro && erro.message); });
        }, 600);
    }

    if (btnConcluir) {
        btnConcluir.addEventListener('click', function () {
            if (!atual || !refProgresso) { return; }
            btnConcluir.disabled = true;
            var ref = refProgresso.child(atual);
            var marcando = !concluidas[atual]; // calcular antes: o banco atualiza a lista na hora
            var acao = marcando ? ref.set(firebase.database.ServerValue.TIMESTAMP) : ref.remove();
            acao.then(function () {
                // Depois de concluir, abre a próxima aula que ainda falta
                if (marcando) {
                    var i = aulas.findIndex(function (a) { return a.id === atual; });
                    var proxima = aulas.slice(i + 1).find(function (a) { return !concluidas[a.id]; });
                    var li = proxima && lista.querySelector('li[data-id="' + proxima.id + '"]');
                    if (li) { selecionar(li); li.scrollIntoView({ block: 'nearest' }); }
                }
            }).catch(function (erro) {
                alert('Não foi possível salvar. Tente de novo.');
                console.warn(erro && erro.message);
            }).then(function () { btnConcluir.disabled = false; });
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
                        novas.push({ id: filho.key, titulo: a.titulo, url: a.url });
                    }
                });
                if (!novas.length) { return; }
                aulas = novas;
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
