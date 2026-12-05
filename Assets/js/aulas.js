/*
 * aulas.js
 * Carrega a lista de vídeo aulas do Firebase Realtime Database (nó /aulas),
 * na ordem definida pelo painel do administrador.
 * Só alunos logados conseguem ler as aulas. Quem não está logado vai para o login.
 * Se o banco ainda não tiver aulas, a lista que já está no HTML continua valendo.
 */
(function () {
    'use strict';

    var lista = document.querySelector('.video-list ul');
    var player = document.querySelector('.player iframe');
    if (!lista || !player || !window.firebase) { return; }

    function selecionar(li) {
        lista.querySelectorAll('li').forEach(function (item) { item.classList.remove('selected'); });
        li.classList.add('selected');
        player.src = li.dataset.video;
    }

    // Clique em qualquer aula (funciona também para itens criados depois)
    lista.addEventListener('click', function (e) {
        var li = e.target.closest('li');
        if (li && li.dataset.video) { selecionar(li); }
    });

    function desenhar(aulas) {
        lista.textContent = '';
        aulas.forEach(function (aula) {
            var li = document.createElement('li');
            li.dataset.video = window.SiteDados.converterVideo(aula.url);
            li.textContent = aula.titulo;
            lista.appendChild(li);
        });
        var primeira = lista.querySelector('li');
        if (primeira) { selecionar(primeira); }
    }

    firebase.auth().onAuthStateChanged(function (usuario) {
        if (!usuario) {
            window.location.href = './login';
            return;
        }
        firebase.database().ref('aulas').orderByChild('ordem').once('value')
            .then(function (snap) {
                var aulas = [];
                snap.forEach(function (filho) {
                    var a = filho.val();
                    if (a && !a.oculta && a.url && a.titulo) { aulas.push(a); }
                });
                if (aulas.length) { desenhar(aulas); }
            })
            .catch(function (erro) {
                console.warn('Não foi possível carregar as aulas do banco:', erro && erro.message);
            });
    });
})();
