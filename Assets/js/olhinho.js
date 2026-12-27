// Olhinho de mostrar/esconder a senha.
// Uso: <button type="button" data-olhinho="id-do-campo"></button> (aceita mais de um id, separados por espaço)
(function () {
    'use strict';

    var TRACO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    var OLHO = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
    var ABERTO = TRACO + OLHO + '</svg>';
    var RISCADO = TRACO + OLHO + '<path d="M4 4l16 16"/></svg>';

    document.querySelectorAll('[data-olhinho]').forEach(function (botao) {
        var campos = botao.dataset.olhinho.split(' ').map(function (id) { return document.getElementById(id); });

        function mudar(visivel) {
            campos.forEach(function (c) { c.type = visivel ? 'text' : 'password'; });
            botao.innerHTML = visivel ? RISCADO : ABERTO;
            botao.title = visivel ? 'Esconder senha' : 'Mostrar senha';
            botao.setAttribute('aria-label', botao.title);
        }

        botao.addEventListener('click', function () { mudar(campos[0].type === 'password'); });

        // Computador compartilhado: ao fechar a janela, a senha volta a ficar escondida
        var janela = botao.closest('dialog');
        if (janela) { janela.addEventListener('close', function () { mudar(false); }); }

        mudar(false);
    });
})();
