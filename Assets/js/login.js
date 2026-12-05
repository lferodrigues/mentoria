/*
 * login.js
 * Login dos alunos e do administrador.
 * 1) confere o "Não sou robô" (Cloudflare Turnstile) no servidor;
 * 2) entra com o Firebase Auth;
 * 3) o administrador vai para o painel, os alunos para as aulas.
 */
(function () {
    'use strict';

    var form = document.getElementById('form-login');
    var botao = document.getElementById('login-btn');
    var erro = document.getElementById('erro-login');
    var email = document.getElementById('email');
    var senha = document.getElementById('password');

    document.getElementById('ano').textContent = new Date().getFullYear();
    window.Verificacao.iniciar('#turnstile');

    document.getElementById('mostrar-senha').addEventListener('click', function () {
        var mostrar = senha.type === 'password';
        senha.type = mostrar ? 'text' : 'password';
        this.textContent = mostrar ? 'Ocultar' : 'Mostrar';
        this.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
    });

    function carregando(sim) {
        botao.disabled = sim;
        botao.classList.toggle('carregando', sim);
    }

    var MENSAGENS = {
        'auth/invalid-email': 'E-mail inválido.',
        'auth/user-disabled': 'Este acesso foi desativado. Fale com o professor.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
        'auth/network-request-failed': 'Sem conexão. Verifique sua internet.'
    };

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        erro.textContent = '';
        var em = email.value.trim();
        if (!em || !senha.value) { erro.textContent = 'Preencha e-mail e senha.'; return; }
        carregando(true);
        window.Verificacao.verificar()
            .then(function () { return firebase.auth().signInWithEmailAndPassword(em, senha.value); })
            .then(function (cred) {
                var ehAdmin = (cred.user.email || '').toLowerCase() === window.ADMIN_EMAIL;
                window.location.href = ehAdmin ? './admin' : './mentoria';
            })
            .catch(function (falha) {
                carregando(false);
                if (falha && falha.code) {
                    erro.textContent = MENSAGENS[falha.code] || 'E-mail e/ou senha incorretos.';
                } else {
                    erro.textContent = (falha && falha.message) || 'Não foi possível entrar.';
                }
            });
    });
})();
