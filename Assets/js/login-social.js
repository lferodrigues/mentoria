/*
 * login-social.js
 * Botões "Continuar com Google" e "Continuar com Apple" (Firebase Authentication).
 * Uso: <div data-login-social></div> e LoginSocial.montar(função(cred, provedor), função(erro)).
 * Para funcionar, ative Google e Apple em Firebase > Authentication > Sign-in method
 * e confira se o domínio do site está em Authentication > Settings > Authorized domains.
 */
(function () {
    'use strict';

    var ICONES = {
        google: '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
        apple: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.37 12.62c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.78.74 2.99.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.42-3.66zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"/></svg>'
    };

    var MENSAGENS = {
        'auth/operation-not-allowed': 'Este tipo de login ainda não foi ativado. Use e-mail e senha.',
        'auth/unauthorized-domain': 'Este endereço do site ainda não foi autorizado no Firebase. Use e-mail e senha.',
        'auth/account-exists-with-different-credential': 'Este e-mail já tem acesso com outro método. Entre com e-mail e senha (ou com o Google).',
        'auth/popup-blocked': 'O navegador bloqueou a janela de login. Permita pop-ups e tente de novo.',
        'auth/network-request-failed': 'Sem conexão. Verifique sua internet.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
        'auth/user-disabled': 'Este acesso foi desativado. Fale com o professor.'
    };

    function provedor(nome) {
        if (nome === 'google') {
            var g = new firebase.auth.GoogleAuthProvider();
            g.setCustomParameters({ prompt: 'select_account' });
            return g;
        }
        var a = new firebase.auth.OAuthProvider('apple.com');
        a.addScope('email');
        a.addScope('name');
        a.setCustomParameters({ locale: 'pt_BR' });
        return a;
    }

    function mensagem(erro) {
        if (!erro) { return ''; }
        if (erro.code === 'auth/popup-closed-by-user' || erro.code === 'auth/cancelled-popup-request' ||
            erro.code === 'auth/user-cancelled') { return ''; }
        return MENSAGENS[erro.code] || 'Não foi possível entrar agora. Tente de novo ou use e-mail e senha.';
    }

    function montar(aoEntrar, aoFalhar, rotulo) {
        var alvo = document.querySelector('[data-login-social]');
        if (!alvo) { return; }
        alvo.classList.add('social');
        var texto = rotulo || 'Continuar com';
        [['google', 'Google'], ['apple', 'Apple']].forEach(function (p) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'botao-social botao-social--' + p[0];
            b.innerHTML = ICONES[p[0]];
            b.appendChild(document.createTextNode(texto + ' ' + p[1]));
            // A janela precisa abrir direto no clique (senão o navegador bloqueia)
            b.addEventListener('click', function () {
                alvo.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
                firebase.auth().signInWithPopup(provedor(p[0]))
                    .then(function (cred) { return aoEntrar(cred, p[0]); })
                    .catch(function (erro) { aoFalhar(mensagem(erro), erro); })
                    .then(function () { alvo.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); });
            });
            alvo.appendChild(b);
        });
        var ou = document.createElement('div');
        ou.className = 'divisor';
        ou.innerHTML = '<span>ou com e-mail e senha</span>';
        alvo.appendChild(ou);
    }

    window.LoginSocial = { montar: montar, mensagem: mensagem };
})();
