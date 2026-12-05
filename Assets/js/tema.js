/*
 * tema.js - tema claro/escuro da área do aluno.
 * Carregue no <head> (sem defer) para não piscar. A escolha fica salva no navegador;
 * sem escolha, segue o tema do sistema. Botões: [data-tema-alternar].
 */
(function () {
    'use strict';
    var raiz = document.documentElement;
    function salvo() { try { return localStorage.getItem('tema-aluno'); } catch (e) { return null; } }
    function aplicar(t) { raiz.setAttribute('data-tema', t); }
    var inicial = salvo() || (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro');
    aplicar(inicial);

    function montarBotoes() {
        document.querySelectorAll('[data-tema-alternar]').forEach(function (b) {
            b.classList.add('botao-tema');
            b.type = 'button';
            b.innerHTML = '<span aria-hidden="true">☀</span><span aria-hidden="true">☾</span>';
            function rotulo() {
                var escuro = raiz.getAttribute('data-tema') === 'escuro';
                b.setAttribute('aria-label', escuro ? 'Usar tema claro' : 'Usar tema escuro');
                b.title = escuro ? 'Tema escuro (clique para o claro)' : 'Tema claro (clique para o escuro)';
            }
            rotulo();
            b.addEventListener('click', function () {
                var novo = raiz.getAttribute('data-tema') === 'escuro' ? 'claro' : 'escuro';
                aplicar(novo);
                try { localStorage.setItem('tema-aluno', novo); } catch (e) {}
                rotulo();
            });
        });
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', montarBotoes); } else { montarBotoes(); }
})();
