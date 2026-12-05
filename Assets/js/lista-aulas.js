/*
 * lista-aulas.js - opções do quadro "Selecione a aula" (mentoria.html).
 *  - Fixar: a lista fica parada na tela enquanto a página rola (padrão) ou rola junto.
 *  - Recolher: esconde a lista; no computador o vídeo ocupa a largura toda.
 * As escolhas ficam salvas no navegador. Carregue no <head> (sem defer) para não piscar.
 */
(function () {
    'use strict';
    var raiz = document.documentElement;
    function ler(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }
    function gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) {} }

    // Aplica já no <head>, antes de desenhar a página
    raiz.classList.toggle('lista-solta', ler('lista-aulas-fixa') === 'nao');
    raiz.classList.toggle('lista-recolhida', ler('lista-aulas-recolhida') === 'sim');

    function montar() {
        var fixar = document.getElementById('btn-fixar-lista');
        var recolher = document.getElementById('btn-recolher-lista');
        var abrir = document.getElementById('btn-abrir-lista');
        if (!fixar || !recolher) { return; }

        function atualizar() {
            var fixa = !raiz.classList.contains('lista-solta');
            var recolhida = raiz.classList.contains('lista-recolhida');
            fixar.setAttribute('aria-pressed', fixa ? 'true' : 'false');
            fixar.title = fixa ? 'Lista fixa: clique para ela rolar junto com a página' : 'Clique para fixar a lista na tela';
            recolher.setAttribute('aria-expanded', recolhida ? 'false' : 'true');
            recolher.title = recolhida ? 'Mostrar a lista de aulas' : 'Recolher a lista (vídeo maior)';
            recolher.setAttribute('aria-label', recolhida ? 'Mostrar lista de aulas' : 'Recolher lista de aulas');
        }

        function definirRecolhida(sim) {
            raiz.classList.toggle('lista-recolhida', sim);
            gravar('lista-aulas-recolhida', sim ? 'sim' : 'nao');
            atualizar();
        }

        fixar.addEventListener('click', function () {
            var soltar = !raiz.classList.contains('lista-solta');
            raiz.classList.toggle('lista-solta', soltar);
            gravar('lista-aulas-fixa', soltar ? 'nao' : 'sim');
            atualizar();
        });
        recolher.addEventListener('click', function () {
            definirRecolhida(!raiz.classList.contains('lista-recolhida'));
        });
        if (abrir) {
            abrir.addEventListener('click', function () {
                definirRecolhida(false);
                fixar.focus();
            });
        }
        atualizar();
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', montar); } else { montar(); }
})();
