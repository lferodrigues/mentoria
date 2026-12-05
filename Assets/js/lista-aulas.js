/*
 * lista-aulas.js - quadro "Selecione a aula" (mentoria.html).
 *  - A lista fica parada ao lado do player, com a mesma altura dele: ao rolar a página
 *    ela não desce acompanhando; rola só por dentro.
 *  - Recolher: esconde a lista; no computador o vídeo ocupa a largura toda.
 * A escolha de recolher fica salva no navegador. Carregue no <head> (sem defer) para não piscar.
 */
(function () {
    'use strict';
    var raiz = document.documentElement;
    function ler(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }
    function gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) {} }

    // Aplica já no <head>, antes de desenhar a página
    raiz.classList.toggle('lista-recolhida', ler('lista-aulas-recolhida') === 'sim');

    function montar() {
        var recolher = document.getElementById('btn-recolher-lista');
        var abrir = document.getElementById('btn-abrir-lista');
        var player = document.querySelector('.player');
        var pagina = document.querySelector('.pagina-aula');

        // Altura da lista = altura do player
        if (player && pagina) {
            var medir = function () {
                var h = player.getBoundingClientRect().height;
                if (h) { pagina.style.setProperty('--altura-player', Math.round(h) + 'px'); }
            };
            if (window.ResizeObserver) { new ResizeObserver(medir).observe(player); }
            window.addEventListener('resize', medir);
            medir();
        }

        if (!recolher) { return; }
        function atualizar() {
            var recolhida = raiz.classList.contains('lista-recolhida');
            recolher.setAttribute('aria-expanded', recolhida ? 'false' : 'true');
            recolher.title = recolhida ? 'Mostrar a lista de aulas' : 'Recolher a lista (vídeo maior)';
            recolher.setAttribute('aria-label', recolhida ? 'Mostrar lista de aulas' : 'Recolher lista de aulas');
        }
        function definirRecolhida(sim) {
            raiz.classList.toggle('lista-recolhida', sim);
            gravar('lista-aulas-recolhida', sim ? 'sim' : 'nao');
            atualizar();
        }
        recolher.addEventListener('click', function () {
            definirRecolhida(!raiz.classList.contains('lista-recolhida'));
        });
        if (abrir) {
            abrir.addEventListener('click', function () {
                definirRecolhida(false);
                recolher.focus();
            });
        }
        atualizar();
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', montar); } else { montar(); }
})();
