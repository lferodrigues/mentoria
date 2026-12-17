/*
 * menu-aluno.js
 * Ícone de menu no topo da área do aluno. Ao clicar mostra a foto, o nome e o e-mail
 * do aluno, com os atalhos: Aulas, Questões, Editar cadastro, Certificados e Sair.
 * Aluno de turma (alunos/{uid}.turma) também vê "Trocar perfil", e "Sair" volta para a
 * escolha de perfis da turma (/turma) em vez do login.
 * Uso: <div data-menu-aluno></div> no cabeçalho da página.
 */
(function () {
    'use strict';

    var alvo = document.querySelector('[data-menu-aluno]');
    if (!alvo || !window.firebase) { return; }

    var ICONE_MENU = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>';
    var pagina = (window.location.pathname.split('/').pop() || '').replace(/\.html$/, '');

    function el(tag, classe, texto) {
        var e = document.createElement(tag);
        if (classe) { e.className = classe; }
        if (texto) { e.textContent = texto; }
        return e;
    }

    function iniciais(nome) {
        var p = String(nome || '').trim().split(/\s+/).filter(Boolean);
        return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
    }

    alvo.classList.add('menu-aluno');
    var botao = el('button', 'menu-botao');
    botao.type = 'button';
    botao.setAttribute('aria-label', 'Abrir menu da conta');
    botao.setAttribute('aria-expanded', 'false');
    botao.setAttribute('aria-haspopup', 'true');
    botao.innerHTML = ICONE_MENU;

    var painel = el('div', 'menu-painel');
    painel.hidden = true;
    painel.setAttribute('role', 'menu');

    var perfil = el('div', 'menu-perfil');
    var avatar = el('div', 'menu-avatar');
    var info = el('div', 'menu-info');
    var nome = el('strong', 'menu-nome', 'Carregando...');
    var email = el('span', 'menu-email');
    info.appendChild(nome);
    info.appendChild(email);
    perfil.appendChild(avatar);
    perfil.appendChild(info);
    painel.appendChild(perfil);

    function item(texto, icone, href, pag) {
        var a = el('a', 'menu-item' + (pag === pagina ? ' atual' : ''));
        a.href = href;
        a.setAttribute('role', 'menuitem');
        a.appendChild(el('span', 'menu-icone', icone));
        a.appendChild(document.createTextNode(texto));
        painel.appendChild(a);
        return a;
    }
    item('Aulas', '▶', './mentoria', 'mentoria');
    item('Questões', '✍', './questoes', 'questoes');
    item('Editar cadastro', '✎', './perfil', 'perfil');
    item('Certificados', '🎓', './certificados', 'certificados');
    var trocar = el('button', 'menu-item');
    trocar.type = 'button';
    trocar.setAttribute('role', 'menuitem');
    trocar.hidden = true;
    trocar.appendChild(el('span', 'menu-icone', '⇄'));
    trocar.appendChild(document.createTextNode('Trocar perfil'));
    painel.appendChild(trocar);
    var sair = el('button', 'menu-item menu-sair');
    sair.type = 'button';
    sair.setAttribute('role', 'menuitem');
    sair.appendChild(el('span', 'menu-icone', '⎋'));
    sair.appendChild(document.createTextNode('Sair'));
    painel.appendChild(sair);

    alvo.appendChild(botao);
    alvo.appendChild(painel);

    function abrir(sim) {
        painel.hidden = !sim;
        botao.setAttribute('aria-expanded', sim ? 'true' : 'false');
    }
    botao.addEventListener('click', function (e) { e.stopPropagation(); abrir(painel.hidden); });
    document.addEventListener('click', function (e) { if (!alvo.contains(e.target)) { abrir(false); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { abrir(false); } });

    var daTurma = false;
    function sairDoPerfil() {
        firebase.auth().signOut().then(function () { window.location.href = daTurma ? './turma' : './login'; });
    }
    sair.addEventListener('click', sairDoPerfil);
    trocar.addEventListener('click', sairDoPerfil);

    function mostrar(usuario, aluno) {
        var n = ((aluno.nome || '') + ' ' + (aluno.sobrenome || '')).trim() || usuario.displayName || 'Aluno';
        nome.textContent = n;
        email.textContent = aluno.email || usuario.email || '';
        avatar.textContent = '';
        var foto = aluno.foto || usuario.photoURL;
        if (foto) {
            var img = document.createElement('img');
            img.src = foto;
            img.alt = '';
            avatar.appendChild(img);
        } else {
            avatar.textContent = iniciais(n);
        }
        botao.title = n;
    }

    firebase.auth().onAuthStateChanged(function (usuario) {
        if (!usuario) { return; }
        mostrar(usuario, {});
        var conferiu = false;
        firebase.database().ref('alunos/' + usuario.uid).on('value', function (s) {
            var aluno = s.val() || {};
            daTurma = !!aluno.turma;
            trocar.hidden = !daTurma;
            mostrar(usuario, aluno);
            // Entrou com o e-mail da turma direto nas aulas: manda para a escolha de perfil
            if (!s.exists() && !conferiu) {
                conferiu = true;
                firebase.database().ref('turmas/' + usuario.uid + '/nome').once('value').then(function (t) {
                    if (t.exists()) { window.location.href = './turma'; }
                }).catch(function () {});
            }
        }, function () {});
    });
})();
