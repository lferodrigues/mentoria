/*
 * login.js
 * Login dos alunos e do administrador.
 * 1) confere o "Não sou robô" (Cloudflare Turnstile) no servidor;
 * 2) entra com o Firebase Auth;
 * 3) o administrador vai para o painel, os alunos para as aulas e o e-mail de uma turma
 *    para a escolha de perfil (/turma, veja turma-comum.js).
 * Também tem "Continuar com Google / Apple" (login-social.js). Uma conta nova criada
 * pelo Google/Apple sem matrícula é apagada na hora: o cadastro é feito pelo link do professor.
 */
(function () {
    'use strict';

    var form = document.getElementById('form-login');
    var botao = document.getElementById('login-btn');
    var erro = document.getElementById('erro-login');
    var email = document.getElementById('email');
    var senha = document.getElementById('password');

    document.getElementById('ano').textContent = new Date().getFullYear();

    // Computador com a turma conectada (aluno saiu do perfil): volta para a escolha de perfis
    if (window.Turma) {
        var pararTurma = window.Turma.app().auth().onAuthStateChanged(function (u) {
            pararTurma();
            if (u) { window.location.replace('./turma'); }
        });
    }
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

    function destino(usuario) {
        var ehAdmin = (usuario.email || '').toLowerCase() === window.ADMIN_EMAIL;
        window.location.href = ehAdmin ? './admin' : './mentoria';
    }

    if (window.LoginSocial) {
        window.LoginSocial.montar(function (cred) {
            erro.textContent = '';
            var usuario = cred.user;
            var ehAdmin = (usuario.email || '').toLowerCase() === window.ADMIN_EMAIL;
            var novo = cred.additionalUserInfo && cred.additionalUserInfo.isNewUser;
            if (novo && !ehAdmin) {
                // Não é aluno: desfaz a conta criada agora
                return usuario.delete().catch(function () { return firebase.auth().signOut(); }).then(function () {
                    erro.textContent = 'Não encontramos uma matrícula com este e-mail. Para se cadastrar, use o link de cadastro enviado pelo professor.';
                });
            }
            destino(usuario);
        }, function (msg) { erro.textContent = msg; });
    }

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
                if (ehAdmin || !window.Turma) { return destino(cred.user); }
                // E-mail de turma: guarda a sessão da turma e abre a escolha de perfil
                return window.Turma.ehTurma(firebase.database(), cred.user.uid).then(function (turma) {
                    if (!turma) { return destino(cred.user); }
                    return window.Turma.entrarComoTurma(em, senha.value).then(function () { window.location.href = './turma'; });
                });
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
