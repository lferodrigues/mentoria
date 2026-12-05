/*
 * verificacao.js
 * "Não sou robô" com Cloudflare Turnstile.
 * O token é conferido no servidor (/api/turnstile) antes do login.
 * Se TURNSTILE_SITE_KEY (firebase-config.js) estiver vazia, a verificação fica desligada.
 */
(function () {
    'use strict';

    var chave = window.TURNSTILE_SITE_KEY || '';
    var base = (window.API_BASE || '').replace(/\/$/, '');
    var token = null;
    var widget = null;

    function iniciar(seletor) {
        var alvo = document.querySelector(seletor);
        if (!chave || !alvo) { return; }
        alvo.hidden = false;
        window.aoCarregarTurnstile = function () {
            widget = window.turnstile.render(alvo, {
                sitekey: chave,
                theme: 'dark',
                language: 'pt-br',
                callback: function (t) { token = t; },
                'expired-callback': function () { token = null; },
                'error-callback': function () { token = null; }
            });
        };
        var s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=aoCarregarTurnstile';
        s.async = true;
        s.defer = true;
        document.head.appendChild(s);
    }

    function reiniciar() {
        token = null;
        if (widget !== null && window.turnstile) { try { window.turnstile.reset(widget); } catch (e) { /* ignora */ } }
    }

    // Resolve se a verificação passou; rejeita com a mensagem para mostrar ao usuário.
    function verificar() {
        if (!chave) { return Promise.resolve(); }
        if (!token) { return Promise.reject(new Error('Marque a caixa "Não sou robô" antes de entrar.')); }
        var enviado = token;
        reiniciar(); // cada token só vale uma vez
        return fetch(base + '/api/turnstile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: enviado })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                // Servidor ainda sem a chave secreta (ou sem a pasta /api): não trava o login de ninguém
                if (r.status === 404 || (r.status === 500 && /TURNSTILE_SECRET_KEY/.test(j.erro || ''))) {
                    console.warn('Turnstile: verificação no servidor ainda não configurada.');
                    return;
                }
                if (!r.ok || !j.ok) { throw new Error(j.erro || 'Não foi possível confirmar que você não é um robô.'); }
            });
        }, function () {
            throw new Error('Sem conexão com o servidor de verificação. Tente de novo.');
        });
    }

    window.Verificacao = { iniciar: iniciar, verificar: verificar, reiniciar: reiniciar, ativa: !!chave };
})();
