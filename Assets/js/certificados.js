/*
 * certificados.js - "Meus certificados".
 * Gera os certificados que faltam (módulos concluídos e curso completo) e lista
 * todos com os botões de ver/baixar e de validação.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var C = window.Certificados;

    function el(tag, classe, texto) {
        var e = document.createElement(tag);
        if (classe) { e.className = classe; }
        if (texto !== undefined) { e.textContent = texto; }
        return e;
    }

    function botao(texto, href, classe) {
        var a = el('a', 'botao ' + (classe || ''), texto);
        a.href = href;
        return a;
    }

    function desenhar(r) {
        var lista = $('lista-cert');
        lista.textContent = '';
        $('carregando').hidden = true;
        $('aviso-cadastro').hidden = !r.faltaCadastro;

        // Curso completo primeiro, depois os módulos na ordem do painel
        var itens = r.itens.slice().sort(function (a, b) { return (a.tipo === 'curso' ? 0 : 1) - (b.tipo === 'curso' ? 0 : 1); });
        itens.forEach(function (it) {
            if (it.tipo === 'modulo' && !it.total) { return; }
            var card = el('article', 'cert' + (it.codigo ? ' liberado' : '') + (it.tipo === 'curso' ? ' curso' : ''));
            card.appendChild(el('span', 'tipo', it.tipo === 'curso' ? 'Certificado da mentoria completa' : 'Certificado de módulo'));
            card.appendChild(el('h3', '', it.titulo));
            var pct = it.total ? Math.round(it.feitas / it.total * 100) : 0;
            card.appendChild(el('span', 'dica', it.feitas + ' de ' + it.total + ' aulas concluídas (' + pct + '%)'));
            var trilho = el('div', 'trilho');
            var barra = el('span');
            barra.style.width = pct + '%';
            trilho.appendChild(barra);
            card.appendChild(trilho);
            var acoes = el('div', 'acoes-linha');
            if (it.codigo) {
                card.appendChild(el('span', 'codigo', 'Código: ' + it.codigo));
                acoes.appendChild(botao('Ver e baixar', './certificado?c=' + encodeURIComponent(it.codigo), 'botao--ouro'));
                acoes.appendChild(botao('Validar', './validar?c=' + encodeURIComponent(it.codigo), 'botao--sec'));
                var copiar = el('button', 'botao botao--sec', 'Copiar link');
                copiar.type = 'button';
                copiar.addEventListener('click', function () {
                    var link = C.linkValidacao(it.codigo);
                    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject())
                        .then(function () { copiar.textContent = 'Link copiado!'; })
                        .catch(function () { window.prompt('Copie o link de validação:', link); });
                });
                acoes.appendChild(copiar);
            } else if (it.completo) {
                acoes.appendChild(botao('Completar cadastro para liberar', './perfil', 'botao--sec'));
            } else {
                acoes.appendChild(el('span', 'dica', 'Conclua as aulas que faltam para liberar este certificado.'));
            }
            card.appendChild(acoes);
            lista.appendChild(card);
        });
        if (!lista.children.length) {
            lista.appendChild(el('p', 'vazio', 'Ainda não há aulas cadastradas.'));
        }
    }

    firebase.auth().onAuthStateChanged(function (u) {
        if (!u) { window.location.href = './login'; return; }
        C.sincronizar(firebase.database(), u.uid).then(desenhar).catch(function (erro) {
            console.warn(erro && erro.message);
            $('carregando').textContent = 'Não foi possível carregar seus certificados. Tente novamente mais tarde.';
        });
    });
})();
